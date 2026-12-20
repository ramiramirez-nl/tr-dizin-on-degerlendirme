import { expect, type Page } from '@playwright/test';

/** Journal pages served by the fixture proxy (see stubs/server.mjs). */
export const JOURNAL = 'https://dergipark.org.tr/tr/pub/akuiibfd';
export const JOURNAL_TITLE = 'Afyon Kocatepe Üniversitesi İktisadi ve İdari Bilimler Fakültesi Dergisi';
export const ARTICLE_PDF = 'https://dergipark.org.tr/tr/download/article-file/5869418';
/** Not among the fixtures: the proxy answers 404, which the report shows as a failed check. */
export const MISSING_BOARD_PAGE = `${JOURNAL}/editorial-board`;

export const field = (page: Page, name: string) => page.locator(`[name="${name}"]`);

async function checkAll(page: Page, names: string[]) {
  for (const name of names) await field(page, name).check();
}

/** Opens the app with an empty draft and the given UI language. */
export async function openApp(page: Page, language: 'tr' | 'en' = 'tr') {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  if (language !== 'tr') await page.locator('header select').selectOption(language);
}

/**
 * Fills all eight steps for the AKÜ İİBF journal and stops on the review step.
 * Every declaration that applies is ticked, so the only failed check comes from the
 * editorial board page, which does not exist.
 */
export async function fillAllSteps(
  page: Page,
  { next, ethicsPolicyUrl = `${JOURNAL}/policy` }: { next: string; ethicsPolicyUrl?: string },
) {
  const goNext = async (heading: number) => {
    await page.getByRole('button', { name: next, exact: true }).click();
    await expect(page.locator('nav[aria-label="Progress"] [aria-current="step"]')).toContainText(String(heading));
  };

  // 1. Identity
  await field(page, 'identity.journalTitle').fill(JOURNAL_TITLE);
  await field(page, 'identity.homepageUrl').fill(JOURNAL);
  await field(page, 'identity.issnOnline').fill('2651-4117');
  await field(page, 'identity.subjectArea').selectOption('social_humanities');
  await field(page, 'identity.issuesPerYear').fill('2');
  await field(page, 'identity.publishedIssueCount').fill('12');
  // The language chip input is the only field on this step outside react-hook-form.
  const languages = page.locator('form section input:not([name])');
  await languages.fill('Türkçe');
  await languages.press('Enter');
  await languages.fill('İngilizce');
  await languages.press('Enter');
  await goNext(2);

  // 2. Website and policies
  await field(page, 'website.aimsAndScopeUrl').fill(`${JOURNAL}/aim-and-scope`);
  await field(page, 'website.authorGuidelinesUrl').fill(`${JOURNAL}/page/5292`);
  await field(page, 'website.publicationPolicyUrl').fill(`${JOURNAL}/policy`);
  await checkAll(page, ['website.journalInfoComplete', 'website.indexingClaimsAccurate', 'website.abbreviationShown']);
  await goNext(3);

  // 3. Editorial boards
  await field(page, 'editorialBoards.editorialBoardUrl').fill(MISSING_BOARD_PAGE);
  await checkAll(page, [
    'editorialBoards.boardOneThirdExternal',
    'editorialBoards.hasFieldEditors',
    'editorialBoards.hasLanguageEditors',
    'editorialBoards.boardCompetenceStated',
  ]);
  await goNext(4);

  // 4. Peer review (ticking plagiarism screening reveals a required URL field)
  await field(page, 'peerReview.peerReviewPolicyUrl').fill(`${JOURNAL}/page/5292`);
  await checkAll(page, [
    'peerReview.minTwoReviewers',
    'peerReview.reviewersFromDifferentInstitutions',
    'peerReview.thirdReviewerOnDisagreement',
    'peerReview.reportsKeptFiveYears',
    'peerReview.reportsShowScientificEvaluation',
    'peerReview.canUploadReviewReportsPdf',
    'peerReview.hasRejectedArticleReport',
    'peerReview.screensPlagiarism',
  ]);
  await field(page, 'peerReview.plagiarismPolicyUrl').fill(`${JOURNAL}/policy`);
  await goNext(5);

  // 5. Article format: the sample article is the PDF fixture
  await field(page, 'articleFormat.sampleArticleUrl').fill(ARTICLE_PDF);
  await field(page, 'articleFormat.referenceStyle').selectOption('APA');
  await checkAll(page, [
    'articleFormat.abstractAndKeywordsInArticleLanguage',
    'articleFormat.abstractWordLimitStated',
    'articleFormat.articleTypeOnTocAndFirstPage',
    'articleFormat.datesSubmissionAcceptanceShown',
    'articleFormat.affiliationsAndOrcidShown',
    'articleFormat.noAdsInsideArticles',
    'articleFormat.referencesLatinScript',
    'articleFormat.footnoteReferencesListed',
    'articleFormat.citationLineOnFirstPage',
    'articleFormat.issueCoverHasNameYearVolumeIssue',
    'articleFormat.pageNumberingContinuous',
    'articleFormat.pdfTextCopyable',
    'articleFormat.bilingualTitleAbstractKeywords',
    'articleFormat.bilingualTocTitles',
  ]);
  await goNext(6);

  // 6. Ethics
  await field(page, 'ethics.ethicsPolicyUrl').fill(ethicsPolicyUrl);
  await checkAll(page, [
    'ethics.separateSectionsForRoles',
    'ethics.referencesCopeOrIcmje',
    'ethics.statesResearchPublicationEthicsCompliance',
    'ethics.requiresEthicsCommitteeApproval',
    'ethics.requiresInformedConsentForCaseReports',
    'ethics.requiresDeclarationsAtArticleEnd',
    'ethics.respectsCopyrightForWorksUsed',
    'ethics.editorialTeamDoesNotPublish',
    'ethics.editorsOwnArticlesIndependentlyReviewed',
  ]);
  await goNext(7);

  // 7. Content and regularity
  await checkAll(page, ['content.publishesOnTime', 'content.articleCountsBalanced', 'content.authorInstitutionDiversity']);
  await field(page, 'content.researchArticlesLastYear').fill('18');
  await field(page, 'content.totalScientificArticlesLastYear').fill('20');
  await field(page, 'content.metadataSubmissionMethod').selectOption('dergipark');
  await goNext(8);
}
