import { expect, test, type Page } from '@playwright/test';
import { field, fillAllSteps, openApp, JOURNAL, MISSING_BOARD_PAGE } from './helpers';

const SECTIONS_TR = ['Kimlik', 'Web Sitesi', 'Kurullar', 'Hakemlik', 'Makale Biçimi', 'Etik', 'İçerik'];

function progressRow(page: Page, label: string) {
  return page.locator('ul[aria-live="polite"] li').filter({ has: page.getByText(label, { exact: true }) });
}

test.describe('assessment with the streamed report', () => {
  test('fills all eight steps and shows sections as they stream in (Turkish)', async ({ page }) => {
    await openApp(page);
    // The fixture proxy holds this page back (see stubs/server.mjs), so the
    // ethics section is still running when the others have reported.
    await fillAllSteps(page, { next: 'İleri', ethicsPolicyUrl: `${JOURNAL}/policy?e2e-slow=${Date.now()}` });
    await field(page, 'agreement.acceptedCriteria').check();

    const request = page.waitForRequest('**/api/assess');
    await page.getByRole('button', { name: 'Değerlendirmeyi Başlat' }).click();
    const sent = await request;
    expect(sent.headers()['accept']).toContain('text/event-stream');
    const body = sent.postDataJSON();
    expect(body.language).toBe('tr');
    expect(body.identity.publicationLanguages).toEqual(['Türkçe', 'İngilizce']);
    expect(body.peerReview.hasRejectedArticleReport).toBe(true);
    expect(body).not.toHaveProperty('agreement');

    // Live progress: sections report one by one while ethics is still running.
    await expect(page.getByRole('heading', { name: 'Değerlendirme çalışıyor…' })).toBeVisible();
    for (const label of SECTIONS_TR) await expect(progressRow(page, label)).toBeVisible();
    await expect(progressRow(page, 'Kimlik')).toContainText('Geçti');
    await expect(progressRow(page, 'Kurullar')).toContainText('Başarısız');
    await expect(progressRow(page, 'Etik')).not.toContainText(/Geçti|Başarısız|Dikkat/);

    // Final report
    await expect(page.getByRole('heading', { name: 'Henüz hazır değil' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/\d+ kontrol geçti · 1 başarısız · \d+ uyarı/)).toBeVisible();

    const failCard = page.locator('article').filter({ hasText: 'FAIL' });
    await expect(failCard).toHaveCount(1);
    await expect(failCard).toContainText('Kurullar');
    await expect(failCard).toContainText(`${MISSING_BOARD_PAGE} adresi HTTP 404 döndürdü. (Kriter 4)`);
    await expect(failCard.getByRole('link', { name: /TR Dizin kriterini görüntüle/ })).toHaveAttribute(
      'href',
      /trdizin\.gov\.tr/,
    );

    // Passed checks are behind a toggle; they include the ISSN found in the
    // registry stub and the PDF fixture's sample article check.
    const toggle = page.getByRole('button', { name: /geçen kontrolü göster/ });
    await toggle.click();
    await expect(page.getByText(/2651-4117 numaralı ISSN, issn\.org kaydında/)).toBeVisible();
    await expect(page.getByText(/download\/article-file\/5869418 adresinde bulundu/).first()).toBeVisible();
    await expect(page.getByText('Örnek makale PDF\'inin metni okunabiliyor', { exact: false })).toBeVisible();

    // Back to the review step with the answers intact.
    await page.getByRole('button', { name: '← Verileri Düzenle' }).click();
    await expect(page.locator('nav[aria-label="Progress"] [aria-current="step"]')).toContainText('Gözden Geçir');
    await expect(page.getByText(MISSING_BOARD_PAGE)).toBeVisible();
  });

  test('produces the report in English when the UI is in English', async ({ page }) => {
    await openApp(page, 'en');
    await fillAllSteps(page, { next: 'Next' });
    await field(page, 'agreement.acceptedCriteria').check();
    await page.getByRole('button', { name: 'Run Assessment' }).click();

    await expect(page.getByRole('heading', { name: 'Not yet ready' })).toBeVisible({ timeout: 30_000 });
    const failCard = page.locator('article').filter({ hasText: 'FAIL' });
    await expect(failCard).toContainText('Boards');
    await expect(failCard).toContainText('(Criterion 4)');

    // Switching the UI language afterwards keeps the report text and says so.
    await page.locator('header select').selectOption('tr');
    await expect(page.getByRole('status').filter({ hasText: 'Rapor metni değerlendirme sırasında' })).toBeVisible();
    await expect(failCard).toContainText('(Criterion 4)');
  });
});
