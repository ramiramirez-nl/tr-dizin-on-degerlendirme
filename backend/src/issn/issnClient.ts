import axios from 'axios';
import * as cheerio from 'cheerio';
import { withRetry } from '../utils/retry';
import { TtlCache } from '../utils/ttlCache';

export interface IssnLookupResult {
  valid: boolean;
  registeredTitle: string;
  issn: string;
  /**
   * Country of the record ("Turkey", "Türkiye", ...) when the page shows one.
   * ISSNs are assigned by the national centre of the publisher's country, so
   * a Turkish record is the best public proxy for "obtained from the Ministry
   * of Culture ISSN Office" (ÖK 4).
   */
  country?: string;
  /** True when issn.org could not be reached — validity is unknown, not refuted. */
  lookupFailed?: boolean;
}

/**
 * Look up an ISSN at portal.issn.org.
 * portal.issn.org no longer exposes ?format=json publicly — instead we fetch
 * the public HTML page and parse the <title> tag, which contains:
 *   "ISSN 1234-5678 - Journal Title (Print|Online)"
 * Missing/unregistered ISSNs return a "Page not found" title (or 404).
 */
// Registered ISSN metadata rarely changes — cache definitive lookups for 24h
// (failed lookups are never cached so transient outages self-heal).
const issnCache = new TtlCache<IssnLookupResult>(24 * 60 * 60 * 1000, 500);

export function clearIssnCache(): void {
  issnCache.clear();
}

/**
 * Read the "Country" field of an issn.org record page. The page layout is
 * not documented, so this looks for a label element first and falls back to
 * a "Country: X" pattern in the page text. Returns undefined when neither is
 * found, so a layout change silently disables the check instead of failing it.
 */
export function parseIssnCountry(html: string): string | undefined {
  const $ = cheerio.load(html);
  let value: string | undefined;
  $('body *').each((_, el) => {
    if (value) return false;
    const node = $(el);
    if (node.children().length > 0) return;
    if (!/^\s*Country\s*:?\s*$/i.test(node.text())) return;
    const next = node.next().text().trim() || node.parent().text().replace(/^\s*Country\s*:?/i, '').trim();
    if (next) value = next;
  });
  if (!value) {
    const text = $('body').text().replace(/\s+/g, ' ');
    // Stop at the next "Label:" (one to three words) or at punctuation.
    value = /\bCountry\s*:\s*([\p{L} .'-]{2,40}?)(?=\s+\p{Lu}\p{L}*(?:\s+\p{L}+){0,2}\s*:|\s*(?:$|[,;|]))/u.exec(text)?.[1];
  }
  const cleaned = value?.replace(/\s+/g, ' ').trim();
  return cleaned && cleaned.length <= 60 ? cleaned : undefined;
}

/** True when an issn.org country value names Turkey. */
export function isTurkey(country: string | undefined): boolean {
  return !!country && /t[uü]rk(?:ey|iye)/i.test(country);
}

export async function lookupIssn(issn: string): Promise<IssnLookupResult> {
  const cleanIssn = issn.replace(/[^0-9X-]/gi, '').toUpperCase();

  // Add the hyphen back if missing (8 digits -> 1234-5678)
  const formatted =
    cleanIssn.length === 8 && !cleanIssn.includes('-')
      ? `${cleanIssn.slice(0, 4)}-${cleanIssn.slice(4)}`
      : cleanIssn;

  const cached = issnCache.get(formatted);
  if (cached) return cached;

  try {
    const url = `https://portal.issn.org/resource/ISSN/${formatted}`;
    // Retry once when no HTTP response arrived (timeout / connection error).
    const response = await withRetry(
      () =>
        axios.get(url, {
          timeout: 10000,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
              '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
          },
          validateStatus: (s) => s < 500,
          responseType: 'text',
        }),
      {
        attempts: 2,
        shouldRetry: (err) => axios.isAxiosError(err) && !err.response,
      }
    );

    const html = String(response.data ?? '');

    const remember = (result: IssnLookupResult): IssnLookupResult => {
      issnCache.set(formatted, result);
      return result;
    };

    // 404 / not-found page
    if (
      response.status === 404 ||
      /Resource not found|Page not found/i.test(html)
    ) {
      return remember({ valid: false, registeredTitle: '', issn: formatted });
    }

    // Parse <title>ISSN 2636-8536 - Eskiyeni (Online)</title>. Cheerio decodes
    // HTML entities such as &#39;.
    const title = cheerio.load(html)('title').first().text().replace(/\s+/g, ' ').trim();

    // A record page title always starts with "ISSN xxxx-xxxx - ". Anything else
    // (a bot challenge such as "Making sure you're not a bot!", a maintenance
    // page) proves nothing about the ISSN: report the lookup as failed and do
    // not cache it.
    if (!/^ISSN\s+[0-9]{4}-[0-9]{3}[0-9X]\s*-\s*\S/i.test(title)) {
      console.warn(`ISSN lookup for ${formatted} returned an unexpected page: ${title.slice(0, 80)}`);
      return { valid: false, registeredTitle: '', issn: formatted, lookupFailed: true };
    }

    // Strip leading "ISSN xxxx-xxxx - " and trailing "(Online|Print)"
    const cleaned = title
      .replace(/^ISSN\s+[0-9]{4}-[0-9]{3}[0-9X]\s*-\s*/i, '')
      .replace(/\s*\((Online|Print|Electronic|Linking)\)\s*$/i, '')
      .trim();

    if (!cleaned || /not found/i.test(cleaned)) {
      return remember({ valid: false, registeredTitle: '', issn: formatted });
    }

    return remember({
      valid: true,
      registeredTitle: cleaned,
      issn: formatted,
      country: parseIssnCountry(html),
    });
  } catch (err) {
    if (axios.isAxiosError(err) && err.response && err.response.status < 500) {
      return { valid: false, registeredTitle: '', issn: cleanIssn };
    }
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`ISSN lookup failed for ${cleanIssn}: ${message.slice(0, 200)}`);
    return { valid: false, registeredTitle: '', issn: cleanIssn, lookupFailed: true };
  }
}
