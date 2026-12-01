import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

vi.mock('../src/scraper/pageScraper', () => ({
  scrapeUrl: vi.fn().mockResolvedValue({ accessible: true, text: 'ok', links: [], statusCode: 200 }),
}));
vi.mock('../src/issn/issnClient', () => ({
  lookupIssn: vi.fn().mockResolvedValue({ valid: true, registeredTitle: '', issn: '' }),
}));
vi.mock('../src/ai/aiClient', () => ({
  analyzePageContent: vi.fn().mockResolvedValue({ found: true, confidence: 'high', evidence: '', issues: [] }),
}));

import { assessRequestSchema } from '../src/schemas/formData';
import { validateIdentity } from '../src/validators/identity';
import type { IdentityData } from '../src/types/formData';

/**
 * Offline guard for the live golden set in eval/. It does not judge pages
 * (that is `npm run eval:live`); it checks that every case still parses, names
 * fields the validators really emit, and that the identity verdicts which need
 * no network (ÖK 1, ÖK 2, missing ISSN) match what the case expects.
 */
const EVAL_DIR = join(__dirname, '..', 'eval');
const VALIDATOR_DIR = join(__dirname, '..', 'src', 'validators');
const STATUSES = ['pass', 'warning', 'fail'];
/** Identity fields whose status follows from the request alone. */
const OFFLINE_FIELDS = ['issuesPerYear', 'publishedIssueCount'];

interface EvalCase {
  name: string;
  request: unknown;
  expect: Record<string, string | string[]>;
}

const validatorSource = readdirSync(VALIDATOR_DIR)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => readFileSync(join(VALIDATOR_DIR, f), 'utf8'))
  .join('\n');

const files = readdirSync(EVAL_DIR).filter((f) => f.endsWith('.json'));

describe('live golden set (offline checks)', () => {
  it('has several cases', () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  for (const file of files) {
    const c = JSON.parse(readFileSync(join(EVAL_DIR, file), 'utf8')) as EvalCase;

    describe(file, () => {
      it('parses with the request schema', () => {
        expect(() => assessRequestSchema.parse(c.request)).not.toThrow();
      });

      it('expects only known fields and statuses', () => {
        for (const [field, wanted] of Object.entries(c.expect)) {
          expect(validatorSource, `unknown field "${field}"`).toContain(`'${field}'`);
          for (const s of Array.isArray(wanted) ? wanted : [wanted]) expect(STATUSES).toContain(s);
        }
      });

      it('matches the identity verdicts that need no network', async () => {
        const { identity } = assessRequestSchema.parse(c.request) as { identity: IdentityData };
        const items = await validateIdentity(identity, 'tr', {
          subjectArea: identity.subjectArea,
          issuesPerYear: identity.issuesPerYear,
        });
        const offline = [...OFFLINE_FIELDS];
        if (!identity.issnOnline && !identity.issnPrint) offline.push('issnOnline');
        for (const field of offline) {
          if (!(field in c.expect)) continue;
          const wanted = c.expect[field];
          const got = items.find((i) => i.field === field)?.status;
          expect(Array.isArray(wanted) ? wanted : [wanted], `${field} got ${got}`).toContain(got);
        }
      });
    });
  }
});
