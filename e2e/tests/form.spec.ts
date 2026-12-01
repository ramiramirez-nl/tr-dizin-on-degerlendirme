import { expect, test } from '@playwright/test';
import { field, fillAllSteps, openApp, JOURNAL } from './helpers';

test.describe('form navigation and validation', () => {
  test('blocks the first step until required fields are valid', async ({ page }) => {
    await openApp(page);
    const current = page.locator('nav[aria-label="Progress"] [aria-current="step"]');
    await expect(current).toContainText('Kimlik');

    await page.getByRole('button', { name: 'İleri', exact: true }).click();
    await expect(page.getByText('Bu alan zorunludur.').first()).toBeVisible();
    await expect(page.getByText('En az bir ISSN (basılı veya çevrimiçi) gereklidir.')).toBeVisible();
    await expect(current).toContainText('Kimlik');

    await field(page, 'identity.journalTitle').fill('Deneme Dergisi');
    await field(page, 'identity.homepageUrl').fill('dergipark.org.tr');
    await field(page, 'identity.issnPrint').fill('12345678');
    await page.getByRole('button', { name: 'İleri', exact: true }).click();
    await expect(page.getByText('http(s):// ile başlayan geçerli bir URL girin.')).toBeVisible();
    await expect(page.getByText('1234-5678 biçiminde geçerli bir ISSN girin.')).toBeVisible();

    await field(page, 'identity.homepageUrl').fill(JOURNAL);
    await field(page, 'identity.issnPrint').fill('2651-4117');
    // Errors clear on blur (mode: 'onBlur'). Clicking "İleri" straight from the
    // field removes the error lines on mousedown, the button moves up and the
    // click is lost, so leave the field first. Real users hit the same thing.
    await field(page, 'identity.issnPrint').blur();
    await expect(page.getByText('1234-5678 biçiminde geçerli bir ISSN girin.')).toBeHidden();
    await page.getByRole('button', { name: 'İleri', exact: true }).click();
    await expect(current).toContainText('Web Sitesi');
  });

  test('keeps the submit button disabled until the agreement is accepted', async ({ page }) => {
    await openApp(page);
    await fillAllSteps(page, { next: 'İleri' });

    await expect(page.getByRole('heading', { level: 3, name: 'Kimlik' })).toBeVisible();
    await expect(page.getByText('2651-4117')).toBeVisible();

    const submit = page.getByRole('button', { name: 'Değerlendirmeyi Başlat' });
    await expect(submit).toBeDisabled();
    await field(page, 'agreement.acceptedCriteria').check();
    await expect(submit).toBeEnabled();
  });

  test('restores the draft after a reload', async ({ page }) => {
    await openApp(page);
    await field(page, 'identity.journalTitle').fill('Taslak Dergisi');
    // The draft is saved 500 ms after the last change.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('trdizin-on-degerlendirme-draft-v1') ?? ''))
      .toContain('Taslak Dergisi');

    await page.reload();
    await expect(page.getByText('Kaydedilmiş taslak geri yüklendi.', { exact: false })).toBeVisible();
    await expect(field(page, 'identity.journalTitle')).toHaveValue('Taslak Dergisi');
  });
});
