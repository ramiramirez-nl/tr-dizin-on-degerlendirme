# DergiPark regression fixtures

Raw pages of real journals whose reports were disputed. The tests in
`tests/fixtures.test.ts` check that the passage selector still hands the AI the
sentences that prove each requirement. No AI call is made.

## Adding a page

1. Open the page in a browser and save it with "Save page as", format
   "Webpage, HTML only". Do not use a reader view or an extractor: DergiPark
   keeps policy sections in collapsed panels, and only the raw HTML has them.
2. Put the file here under the name used in `cases.json`.
3. For a PDF, save the file itself (right-click the PDF button, "Save link as").
4. Add a case to `cases.json`: the file, the keyword list in
   `src/validators/keywords.ts`, and sentences that must reach the AI.

A case whose file is missing is skipped, so cases can be written before the
pages are collected.

## Source and licence

The AKÜ files were taken on 18 November 2026 during a manual Chrome test. Each
page was requested with `fetch` from a tab on the journal site and the raw
response was saved unchanged, which keeps the collapsed policy sections. The
journal publishes all content under CC BY-NC 4.0; the files are kept here only
for non-commercial regression testing of this tool.

## AKÜ İİBF Dergisi case (November 2026)

| File | URL |
|---|---|
| `akuiibfd-home.html` | https://dergipark.org.tr/tr/pub/akuiibfd |
| `akuiibfd-author-guide.html` | https://dergipark.org.tr/tr/pub/akuiibfd/page/5292 |
| `akuiibfd-policy.html` | https://dergipark.org.tr/tr/pub/akuiibfd/policy |
| `akuiibfd-aim-and-scope.html` | https://dergipark.org.tr/tr/pub/akuiibfd/aim-and-scope |
| `akuiibfd-article.html` | https://dergipark.org.tr/tr/pub/akuiibfd/article/1921151 |
| `akuiibfd-article.pdf` | https://dergipark.org.tr/tr/download/article-file/5869418 |

## Cases added in December 2026 (pages still to collect)

These cases were written on 1 December 2026 from a reading of the live pages.
The raw files are not here yet, so the tests skip them until someone saves
each page with the method above (a `fetch` from a tab on the journal site, or
"Save page as", HTML only). The `mustContain` phrases were read from the
pages on that date; if a test fails once its file is added, check the page
first, since journals edit their policies.

The matching live cases are `eval/jhsm.json`, `eval/politeknik.json`,
`eval/bilig.json` and the constructed fail case
`eval/politeknik-yanlis-baglantilar.json`.

| File | URL | Pattern it covers |
|---|---|---|
| `jhsm-home.html` | https://dergipark.org.tr/tr/pub/jhsm | English homepage that states the publication language |
| `jhsm-price-policy.html` | https://dergipark.org.tr/tr/pub/jhsm/price-policy | Separate fee page that names an amount |
| `jhsm-writing-rules.html` | https://dergipark.org.tr/tr/pub/jhsm/writing-rules | Review stages inside the author guide |
| `jhsm-policy.html` | https://dergipark.org.tr/tr/pub/jhsm/policy | ICMJE and COPE, health sciences ethics |
| `politeknik-home.html` | https://dergipark.org.tr/tr/pub/politeknik | Homepage with e-ISSN but no language or "hakemli" line |
| `politeknik-policy.html` | https://dergipark.org.tr/tr/pub/politeknik/policy | Fee, deadlines, iThenticate and role sections on one page |
| `bilig-home.html` | https://bilig.yesevi.edu.tr/ | Own website outside DergiPark, ISSN in the header |
| `bilig-author-guide.html` | https://bilig.yesevi.edu.tr/yazar-rehberi | APA 7 and abstract word limit |
| `bilig-fee-policy.html` | https://bilig.yesevi.edu.tr/ilkeler-ve-politikalar/ucret-politikasi | Separate no-fee page |
| `bilig-publication-principles.html` | https://bilig.yesevi.edu.tr/ilkeler-ve-politikalar/yayin-ilkeleri | Review steps without a named blinding type |
| `bilig-ethics.html` | https://bilig.yesevi.edu.tr/ilkeler-ve-politikalar/etik-ilkeler-ve-yayin-politikasi | Role sections in collapsed panels |

All three journals publish under Creative Commons licences or as open access;
the files are kept only for non-commercial regression testing of this tool.
