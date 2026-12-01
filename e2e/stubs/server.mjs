/**
 * Stand-ins for everything the backend reaches over the network during the
 * end-to-end tests, so a run never touches a journal site, issn.org or a paid
 * AI API.
 *
 * - Fixture proxy (FIXTURE_PROXY_PORT): the backend runs with HTTP(S)_PROXY
 *   pointing here. Axios then sends every scrape and ISSN request to this
 *   server with the full target URL, which is answered from the DergiPark
 *   regression fixtures in backend/tests/fixtures/dergipark/. Unknown URLs
 *   get a 404, so a stray request shows up as a failed check, not a live call.
 * - AI stub (AI_STUB_PORT): an OpenAI-compatible /v1/chat/completions
 *   endpoint. The backend reaches it directly through NO_PROXY.
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(here, '../../backend/tests/fixtures/dergipark');

export const FIXTURE_PROXY_PORT = Number(process.env.FIXTURE_PROXY_PORT ?? 4010);
export const AI_STUB_PORT = Number(process.env.AI_STUB_PORT ?? 4011);

const JOURNAL_TITLE = 'Afyon Kocatepe Üniversitesi İktisadi ve İdari Bilimler Fakültesi Dergisi';

const html = (file) => ({ type: 'text/html; charset=utf-8', body: readFileSync(path.join(FIXTURES, file)) });

/** Target URL (without trailing slash) → response. */
const ROUTES = new Map([
  ['https://dergipark.org.tr/tr/pub/akuiibfd', html('akuiibfd-home.html')],
  ['https://dergipark.org.tr/tr/pub/akuiibfd/aim-and-scope', html('akuiibfd-aim-and-scope.html')],
  ['https://dergipark.org.tr/tr/pub/akuiibfd/page/5292', html('akuiibfd-author-guide.html')],
  ['https://dergipark.org.tr/tr/pub/akuiibfd/policy', html('akuiibfd-policy.html')],
  ['https://dergipark.org.tr/tr/pub/akuiibfd/article/1921151', html('akuiibfd-article.html')],
  [
    'https://dergipark.org.tr/tr/download/article-file/5869418',
    { type: 'application/pdf', body: readFileSync(path.join(FIXTURES, 'akuiibfd-article.pdf')) },
  ],
  [
    'https://portal.issn.org/resource/ISSN/2651-4117',
    {
      type: 'text/html; charset=utf-8',
      body: Buffer.from(`<html><head><title>ISSN 2651-4117 - ${JOURNAL_TITLE} (Online)</title></head><body></body></html>`),
    },
  ],
]);

/**
 * A request carrying `e2e-slow` in its query is answered after a delay, so a
 * test can watch the other sections stream in while that one is still being
 * checked. The query also gives the URL its own scrape cache entry, so the
 * delay applies even when the backend has seen the page before.
 */
const SLOW_DELAY_MS = Number(process.env.FIXTURE_SLOW_MS ?? 3000);

const fixtureProxy = createServer((req, res) => {
  const requested = new URL(req.url ?? '', 'http://invalid');
  const slow = requested.searchParams.has('e2e-slow');
  const target = `${requested.origin}${requested.pathname}`.replace(/\/+$/, '');
  const route = ROUTES.get(target);
  if (!route) {
    console.log(`[fixture-proxy] 404 ${req.method} ${req.url}`);
    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end('<html><head><title>Not found</title></head><body>Not found</body></html>');
    return;
  }
  const send = () => {
    res.writeHead(200, { 'Content-Type': route.type, 'Content-Length': route.body.length });
    res.end(route.body);
  };
  setTimeout(send, slow ? SLOW_DELAY_MS : 0);
});

/** A line of the page excerpt, so the backend's verbatim check keeps it as evidence. */
function quoteFrom(prompt) {
  const content = prompt.split(/PAGE CONTENT \([^)]*\):\n/)[1] ?? '';
  const excerpt = content.split('\n\nThe criterion may list')[0];
  return (
    excerpt
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length >= 20 && l.length <= 160 && !l.includes('[...]')) ?? ''
  );
}

const aiStub = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"status":"ok"}');
    return;
  }
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    res.writeHead(404).end();
    return;
  }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const prompt = body.messages?.[0]?.content ?? '';
    const verdict = { found: true, confidence: 'high', evidence: quoteFrom(prompt), issues: [] };
    const reply = () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'e2e-stub',
          object: 'chat.completion',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(verdict) }, finish_reason: 'stop' }],
        }),
      );
    };
    setTimeout(reply, 50);
  });
});

fixtureProxy.listen(FIXTURE_PROXY_PORT, '127.0.0.1', () =>
  console.log(`[fixture-proxy] listening on http://127.0.0.1:${FIXTURE_PROXY_PORT}`),
);
aiStub.listen(AI_STUB_PORT, '127.0.0.1', () =>
  console.log(`[ai-stub] listening on http://127.0.0.1:${AI_STUB_PORT}`),
);
