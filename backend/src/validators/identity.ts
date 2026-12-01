import { scrapeUrl } from '../scraper/pageScraper';
import type { ScrapeResult } from '../scraper/pageScraper';
import { isTurkey, lookupIssn } from '../issn/issnClient';
import { analyzePageContent } from '../ai/aiClient';
import type { IdentityData, ValidationContext } from '../types/formData';
import type { ReportItem } from '../types/report';
import { describeAccessFailure, inconclusive, pick, withRef } from './shared';
import { HOMEPAGE_CHECKS } from './homepageChecks';

const SECTION = 'Identity';

/** Minimum issues per year by subject area (ÖK 2). */
const MIN_ISSUES: Record<string, number> = {
  health: 3,
  engineering_science_vet: 2,
  social_humanities: 1,
  review_only: 1,
  case_report_only: 1,
};

async function homepageItems(url: string, language?: string): Promise<ReportItem[]> {
  const field = 'homepageUrl';
  if (!url) {
    return [
      {
        section: SECTION,
        field,
        status: 'fail',
        message: pick(language, {
          tr: 'Dergi ana sayfasının URL’si girilmedi. (ÖK 6)',
          en: 'No journal homepage URL provided. (ÖK 6)',
        }),
        suggestion: pick(language, {
          tr: 'Derginin ana sayfasına giden doğrudan bağlantıyı girin.',
          en: 'Provide the direct URL to the journal homepage.',
        }),
      },
      ...unverifiedItems(language),
    ];
  }
  const scraped: ScrapeResult = await scrapeUrl(url);
  if (!scraped.accessible) {
    const failure = describeAccessFailure(url, scraped, language, 'ÖK 6');
    return [
      {
        section: SECTION,
        field,
        status: scraped.errorType === 'timeout' ? 'warning' : 'fail',
        message: failure.message,
        suggestion: failure.suggestion,
        url,
      },
      ...unverifiedItems(language),
    ];
  }
  const accessible: ReportItem = {
    section: SECTION,
    field,
    status: 'pass',
    message: pick(language, {
      tr: 'Dergi ana sayfasına erişilebiliyor. (ÖK 6)',
      en: 'Journal homepage is accessible. (ÖK 6)',
    }),
    suggestion: '',
    url,
  };
  const aiItems = await Promise.all(
    HOMEPAGE_CHECKS.map(async (check): Promise<ReportItem> => {
      const analysis = await analyzePageContent({
        pageText: scraped.text,
        pageMeta: scraped.meta,
        criteria: check.criteria,
        keywords: check.keywords,
        url,
        language,
      });
      if (analysis.found) {
        return {
          section: SECTION,
          field: check.field,
          status: 'pass',
          message: pick(language, check.pass),
          suggestion: '',
          url,
          confidence: analysis.confidence,
          evidence: analysis.evidence || undefined,
        };
      }
      if (analysis.skipped) {
        return {
          section: SECTION,
          field: check.field,
          status: 'warning',
          message: withRef(
            pick(language, {
              tr: `Sayfa erişilebilir, ancak içeriğin yapay zeka ile doğrulanması çalıştırılamadı. ${analysis.evidence}`,
              en: `The page is accessible, but AI verification of its content could not run. ${analysis.evidence}`,
            }),
            check.ref,
            language
          ),
          suggestion: pick(language, {
            tr: `Sayfa içeriğini elle doğrulayın. ${check.suggestion.tr}`,
            en: `Verify the page content manually. ${check.suggestion.en}`,
          }),
          url,
        };
      }
      if (inconclusive(analysis)) {
        return {
          section: SECTION,
          field: check.field,
          status: 'warning',
          message: withRef(
            pick(language, {
              tr: 'Bu bilgi ana sayfanın incelenen bölümlerinde bulunamadı. Sayfa uzun olduğundan bazı bölümler incelenmemiş olabilir, elle doğrulayın.',
              en: 'This information was not found in the parts of the homepage that were examined. The page is long, so some parts may not have been examined; please check manually.',
            }),
            check.ref,
            language
          ),
          suggestion: pick(language, check.suggestion),
          url,
          confidence: 'low',
        };
      }
      return {
        section: SECTION,
        field: check.field,
        status: 'fail',
        message: pick(language, check.fail),
        suggestion: pick(language, check.suggestion),
        url,
        confidence: analysis.confidence,
        evidence: analysis.evidence || undefined,
      };
    })
  );
  return [accessible, ...aiItems];
}

function unverifiedItems(language?: string): ReportItem[] {
  return HOMEPAGE_CHECKS.map((check) => ({
    section: SECTION,
    field: check.field,
    status: 'warning',
    message: pick(language, check.unverified),
    suggestion: pick(language, check.suggestion),
  }));
}

async function issnItems(data: IdentityData, language?: string): Promise<ReportItem[]> {
  const issnToCheck = data.issnOnline || data.issnPrint;
  if (!issnToCheck) {
    return [
      {
        section: SECTION,
        field: 'issnOnline',
        status: 'fail',
        message: pick(language, {
          tr: 'ISSN veya e-ISSN girilmedi. (ÖK 4)',
          en: 'No ISSN provided. (ÖK 4)',
        }),
        suggestion: pick(language, {
          tr: 'Derginin en az bir ISSN’i (basılı veya elektronik) bulunmalıdır. ISSN, T.C. Kültür ve Turizm Bakanlığı ISSN Ofisi’nden alınmış olmalıdır.',
          en: 'The journal must have at least one ISSN (print or online). The ISSN must be obtained from the ISSN Office of the Turkish Ministry of Culture and Tourism.',
        }),
      },
    ];
  }
  const field = data.issnOnline ? 'issnOnline' : 'issnPrint';
  const lookup = await lookupIssn(issnToCheck);
  const items: ReportItem[] = [
    {
      section: SECTION,
      field,
      status: lookup.valid ? 'pass' : lookup.lookupFailed ? 'warning' : 'fail',
      message: lookup.valid
        ? pick(language, {
            tr: `${issnToCheck} numaralı ISSN, issn.org kaydında “${lookup.registeredTitle}” adıyla görünüyor. (ÖK 4)`,
            en: `ISSN ${issnToCheck} is registered at issn.org as "${lookup.registeredTitle}". (ÖK 4)`,
          })
        : lookup.lookupFailed
          ? pick(language, {
              tr: `${issnToCheck} numaralı ISSN doğrulanamadı: issn.org yanıt vermedi. Bu, ISSN’in geçersiz olduğu anlamına gelmez. (ÖK 4)`,
              en: `ISSN ${issnToCheck} could not be verified: issn.org did not respond. This does not mean the ISSN is invalid. (ÖK 4)`,
            })
          : pick(language, {
              tr: `${issnToCheck} numaralı ISSN issn.org kaydında doğrulanamadı. (ÖK 4)`,
              en: `ISSN ${issnToCheck} is not confirmed at issn.org. (ÖK 4)`,
            }),
      suggestion: lookup.valid
        ? ''
        : lookup.lookupFailed
          ? pick(language, {
              tr: 'Değerlendirmeyi daha sonra yeniden çalıştırın veya ISSN’i https://portal.issn.org adresinden elle kontrol edin.',
              en: 'Re-run the assessment later, or check the ISSN manually at https://portal.issn.org.',
            })
          : pick(language, {
              tr: 'ISSN, T.C. Kültür ve Turizm Bakanlığı ISSN Ofisi’nden alınmış ve issn.org’da kayıtlı olmalıdır (ÖK 4). Derginin kapakta ve web sitesinde kullanılan adı ISSN kaydındaki adla aynı olmalıdır (ÖK 5).',
              en: 'The ISSN must be obtained from the ISSN Office of the Turkish Ministry of Culture and Tourism and be registered at issn.org (ÖK 4). The journal name on the cover and website must match the ISSN record (ÖK 5).',
            }),
    },
  ];
  if (lookup.valid && lookup.country) {
    const turkish = isTurkey(lookup.country);
    items.push({
      section: SECTION,
      field: 'issnCountry',
      status: turkish ? 'pass' : 'warning',
      message: turkish
        ? pick(language, {
            tr: `issn.org kaydında ülke “${lookup.country}” görünüyor; ISSN büyük olasılıkla Türkiye ISSN Ofisi’nden alınmış. Kültür ve Turizm Bakanlığı kaydı ayrıca sorgulanmadı. (ÖK 4)`,
            en: `The issn.org record lists the country as "${lookup.country}", so the ISSN was most likely assigned by the Turkish ISSN Office. The Ministry of Culture and Tourism record itself was not queried. (ÖK 4)`,
          })
        : pick(language, {
            tr: `issn.org kaydında ülke “${lookup.country}” görünüyor; ISSN, Türkiye ISSN Ofisi dışında bir merkezden alınmış olabilir. (ÖK 4)`,
            en: `The issn.org record lists the country as "${lookup.country}"; the ISSN may have been assigned by a centre other than the Turkish ISSN Office. (ÖK 4)`,
          }),
      suggestion: turkish
        ? ''
        : pick(language, {
            tr: 'TR Dizin, ISSN’in T.C. Kültür ve Turizm Bakanlığı Kütüphaneler ve Yayımlar Genel Müdürlüğü ISSN Ofisi’nden alınmasını şart koşar. Kaydı ofisle doğrulayın; gerekirse ISSN’i oradan alın.',
            en: 'TR Dizin requires the ISSN to come from the ISSN Office of the Turkish Ministry of Culture and Tourism. Confirm the record with that office and obtain the ISSN there if needed.',
          }),
    });
  }
  // issn.org often appends qualifiers such as "(Online)", so compare the
  // normalised titles in both directions.
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const registered = normalize(lookup.registeredTitle ?? '');
  const provided = normalize(data.journalTitle ?? '');
  const match =
    registered.length > 0 &&
    provided.length > 0 &&
    (registered.includes(provided) || provided.includes(registered));
  if (lookup.valid && lookup.registeredTitle && !match) {
    items.push({
      section: SECTION,
      field: 'journalTitle',
      status: 'warning',
      message: pick(language, {
        tr: `Girilen dergi adı “${data.journalTitle}”, ISSN kaydındaki “${lookup.registeredTitle}” adıyla uyuşmuyor olabilir. (ÖK 5)`,
        en: `Journal title "${data.journalTitle}" may not match the ISSN-registered title "${lookup.registeredTitle}". (ÖK 5)`,
      }),
      suggestion: pick(language, {
        tr: 'Derginin kapağında, web sitesinde ve başvuruda kullanılan ad ISSN kaydındaki adla aynı olmalıdır.',
        en: 'The journal name on the cover, on the website and in the application must match the ISSN record.',
      }),
    });
  }
  return items;
}

function metadataItems(
  data: IdentityData,
  language: string | undefined,
  context?: ValidationContext
): ReportItem[] {
  const items: ReportItem[] = [];
  const hasLanguages = data.publicationLanguages.length > 0;
  items.push({
    section: SECTION,
    field: 'publicationLanguages',
    status: hasLanguages ? 'pass' : 'fail',
    message: hasLanguages
      ? pick(language, {
          tr: `Formda yayın dilleri girildi: ${data.publicationLanguages.join(', ')}. Bu dillerin dergi sitesinde yazması ayrıca kontrol edilir. (ÖK 8)`,
          en: `Publication languages entered in the form: ${data.publicationLanguages.join(', ')}. Whether the journal website states them is checked separately. (ÖK 8)`,
        })
      : pick(language, {
          tr: 'Dergi yayın dili belirtilmedi. (ÖK 8)',
          en: 'No publication language provided. (ÖK 8)',
        }),
    suggestion: hasLanguages
      ? ''
      : pick(language, {
          tr: 'Derginin yayın dilini veya dillerini ekleyin.',
          en: 'Add the journal’s publication language(s).',
        }),
  });

  const area = context?.subjectArea ?? data.subjectArea;
  const min = area ? MIN_ISSUES[area] : undefined;
  if (min === undefined) {
    items.push({
      section: SECTION,
      field: 'issuesPerYear',
      status: 'warning',
      message: pick(language, {
        tr: 'Yıllık sayı sayısı için gereken asgari değer bilinmiyor çünkü bilim alanı seçilmedi. (ÖK 2)',
        en: 'The minimum number of issues per year cannot be determined because no subject area was chosen. (ÖK 2)',
      }),
      suggestion: pick(language, {
        tr: 'Derginin kapsadığı bilim alanını seçin.',
        en: 'Choose the journal’s subject area.',
      }),
    });
  } else {
    const issues = context?.issuesPerYear ?? data.issuesPerYear;
    const ok = issues >= min;
    items.push({
      section: SECTION,
      field: 'issuesPerYear',
      status: ok ? 'pass' : 'fail',
      message: ok
        ? pick(language, {
            tr: `Yılda ${issues} sayı yayımlanıyor; bu alan için asgari ${min} sayı gerekir. (ÖK 2)`,
            en: `${issues} issue(s) per year meets the minimum of ${min} for this subject area. (ÖK 2)`,
          })
        : pick(language, {
            tr: `Yılda ${issues} sayı yayımlanıyor; bu alan için asgari ${min} sayı gerekir. (ÖK 2)`,
            en: `${issues} issue(s) per year is below the minimum of ${min} for this subject area. (ÖK 2)`,
          }),
      suggestion: ok
        ? ''
        : pick(language, {
            tr: `TR Dizin; Sağlık Bilimleri için yılda en az 3, Mühendislik/Temel Bilimler/Veterinerlik için en az 2, Sosyal ve Beşeri Bilimler ile derleme/olgu sunumu dergileri için en az 1 sayı şartı arar. Yayın sıklığını bu düzeye çıkarın.`,
            en: 'TR Dizin requires at least 3 issues per year for health sciences, 2 for engineering/basic sciences/veterinary, and 1 for social sciences and humanities as well as review or case-report journals.',
          }),
    });
  }

  const published = data.publishedIssueCount >= 1;
  items.push({
    section: SECTION,
    field: 'publishedIssueCount',
    status: published ? 'pass' : 'fail',
    message: published
      ? pick(language, {
          tr: `Dergi bugüne kadar ${data.publishedIssueCount} sayı yayımlamış. (ÖK 1)`,
          en: `The journal has published ${data.publishedIssueCount} issue(s). (ÖK 1)`,
        })
      : pick(language, {
          tr: 'Yayımlanmış sayı bulunmuyor; başvuru için en az bir sayının yayımlanmış olması gerekir. (ÖK 1)',
          en: 'No published issue; at least one issue must have been published before applying. (ÖK 1)',
        }),
    suggestion: published
      ? ''
      : pick(language, {
          tr: 'Başvurudan önce en az bir sayı yayımlayın.',
          en: 'Publish at least one issue before applying.',
        }),
  });
  return items;
}

export async function validateIdentity(
  data: IdentityData,
  language?: string,
  context?: ValidationContext
): Promise<ReportItem[]> {
  const [homepage, issn] = await Promise.all([
    homepageItems(data.homepageUrl, language),
    issnItems(data, language),
  ]);
  return [...homepage, ...issn, ...metadataItems(data, language, context)];
}
