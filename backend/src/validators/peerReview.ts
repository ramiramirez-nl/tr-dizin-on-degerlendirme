import type { PeerReviewData, ValidationContext } from '../types/formData';
import type { ReportItem } from '../types/report';
import { checkUrl, declaration, pick } from './shared';
import { KEYWORDS } from './keywords';

const SECTION = 'Peer Review';

/**
 * Review files TR Dizin requests for one issue (K 16): 15% of the articles in
 * the issue, never fewer than 2. The criterion does not say how a fraction is
 * rounded; rounding up is an assumption (the safe side for the editor).
 */
export function requiredReviewFiles(articles: number): number {
  return Math.max(2, Math.ceil(articles * 0.15));
}

function reviewFileItems(data: PeerReviewData, language?: string): ReportItem[] {
  const articles = Number(data.articlesInLatestIssue) || 0;
  const ready = Number(data.reviewFilesReady) || 0;
  const rejected = declaration({
    section: SECTION,
    field: 'hasRejectedArticleReport',
    ok: data.hasRejectedArticleReport,
    severity: 'fail',
    language,
    pass: {
      tr: 'İlk sayı döneminden reddedilmiş bir makalenin hakem raporu sunulabiliyor. (K 16)',
      en: 'The review report of a rejected article from the first issue can be supplied. (K 16)',
    },
    fail: {
      tr: 'İlk sayı döneminden reddedilmiş bir makalenin hakem raporunun sunulabildiği beyan edilmedi. (K 16)',
      en: 'It was not declared that the review report of a rejected article from the first issue can be supplied. (K 16)',
    },
    suggestion: {
      tr: 'TR Dizin, ilk sayıdan bir adet ret makale hakem raporu da ister. Reddedilen makalelerin hakem süreçlerini de saklayın.',
      en: 'TR Dizin also requests one review report of a rejected article from the first issue. Keep the review records of rejected articles as well.',
    },
  });
  if (articles === 0) {
    return [
      {
        section: SECTION,
        field: 'reviewFilesReady',
        status: 'warning',
        message: pick(language, {
          tr: 'Son sayıdaki makale sayısı girilmediği için istenecek hakem dosyası sayısı hesaplanamadı. (K 16)',
          en: 'The number of articles in the latest issue was not entered, so the number of review files requested could not be calculated. (K 16)',
        }),
        suggestion: pick(language, {
          tr: 'Son sayıdaki makale sayısını ve bu sayı için hazır hakem dosyası sayısını girin.',
          en: 'Enter the number of articles in the latest issue and how many review files are ready for it.',
        }),
      },
      rejected,
    ];
  }
  const required = requiredReviewFiles(articles);
  const ok = ready >= required;
  return [
    {
      section: SECTION,
      field: 'reviewFilesReady',
      status: ok ? 'pass' : 'fail',
      message: pick(language, {
        tr: `Son sayıda ${articles} makale var; TR Dizin bu sayı için ${required} hakem dosyası ister (%15, en az 2), hazır olan ${ready}. (K 16)`,
        en: `The latest issue has ${articles} articles; TR Dizin requests ${required} review files for it (15%, at least 2), and ${ready} are ready. (K 16)`,
      }),
      suggestion: ok
        ? ''
        : pick(language, {
            tr: `En az ${required} makale için hakem sürecinin tamamını (ilk hal, hakem görüşleri, düzeltmeler, hakem adları, kurumları ve tarihleri) birer PDF'te toplayın.`,
            en: `Compile the whole review process (original submission, reviewer reports, revisions, reviewer names, institutions and dates) into one PDF for each of at least ${required} articles.`,
          }),
    },
    rejected,
  ];
}

export async function validatePeerReview(
  data: PeerReviewData,
  language?: string,
  _context?: ValidationContext
): Promise<ReportItem[]> {
  const review = await checkUrl(
    data.peerReviewPolicyUrl,
    SECTION,
    'peerReviewPolicyUrl',
    'Does this page describe the journal\'s peer review (hakemlik) process and state that each article is reviewed by at least two reviewers? Wording such as "en az iki hakem", "iki hakeme gönderilir" or "at least two reviewers" counts. The type of blinding is NOT required here. The page may be in Turkish or English.',
    {
      tr: 'Hakemlik sürecini anlatan ve her makalenin en az iki hakem tarafından değerlendirildiğini belirten bir sayfa yayımlayın. (K 15)',
      en: 'Publish a page that describes the peer review process and states that every article is reviewed by at least two reviewers. (K 15)',
    },
    language,
    { ref: 'K 15', keywords: [...KEYWORDS.peerReview] }
  );

  const results: ReportItem[] = [
    review,
    declaration({
      section: SECTION,
      field: 'minTwoReviewers',
      ok: data.minTwoReviewers,
      severity: 'fail',
      language,
      pass: {
        tr: 'Her makale en az iki hakem tarafından değerlendiriliyor. (K 15)',
        en: 'Every article is reviewed by at least two reviewers. (K 15)',
      },
      fail: {
        tr: 'Her makalenin en az iki hakem tarafından değerlendirildiği beyan edilmedi. (K 15)',
        en: 'It was not declared that every article is reviewed by at least two reviewers. (K 15)',
      },
      suggestion: {
        tr: 'Her makale için en az iki bağımsız hakem görevlendirin.',
        en: 'Assign at least two independent reviewers to every article.',
      },
    }),
    declaration({
      section: SECTION,
      field: 'reviewersFromDifferentInstitutions',
      ok: data.reviewersFromDifferentInstitutions,
      severity: 'fail',
      language,
      pass: {
        tr: 'Hakemler birbirinden ve yazarlardan farklı kurumlardan seçiliyor. (K 6, K 15)',
        en: 'Reviewers come from different institutions from each other and from the authors. (K 6, K 15)',
      },
      fail: {
        tr: 'Hakemlerin farklı kurumlardan seçildiği beyan edilmedi. (K 6, K 15)',
        en: 'It was not declared that reviewers come from different institutions. (K 6, K 15)',
      },
      suggestion: {
        tr: 'Hakemleri farklı kurumlardan seçin; yazarlarla ve birbirleriyle aynı kurumda çalışan hakemler görevlendirmeyin.',
        en: 'Select reviewers from different institutions; do not assign reviewers from the authors’ institution or from the same institution as each other.',
      },
    }),
    declaration({
      section: SECTION,
      field: 'thirdReviewerOnDisagreement',
      ok: data.thirdReviewerOnDisagreement,
      severity: 'warning',
      language,
      pass: {
        tr: 'Hakem görüşleri çeliştiğinde üçüncü bir hakem görevlendiriliyor. (GH 14)',
        en: 'A third reviewer is appointed when reviewers disagree. (GH 14)',
      },
      fail: {
        tr: 'Hakem görüşleri çeliştiğinde üçüncü hakem görevlendirildiği beyan edilmedi. (GH 14)',
        en: 'It was not declared that a third reviewer is appointed when reviewers disagree. (GH 14)',
      },
      suggestion: {
        tr: 'Hakem raporları birbiriyle çeliştiğinde üçüncü bir hakemden görüş alınmasını hakemlik politikanıza ekleyin.',
        en: 'Add to your review policy that a third reviewer is consulted when reviewer reports conflict.',
      },
    }),
    declaration({
      section: SECTION,
      field: 'reportsKeptFiveYears',
      ok: data.reportsKeptFiveYears,
      severity: 'fail',
      language,
      pass: {
        tr: 'Hakem raporları en az beş yıl saklanıyor. (GH 4)',
        en: 'Review reports are kept for at least five years. (GH 4)',
      },
      fail: {
        tr: 'Hakem raporlarının en az beş yıl saklandığı beyan edilmedi. (GH 4)',
        en: 'It was not declared that review reports are kept for at least five years. (GH 4)',
      },
      suggestion: {
        tr: 'Hakem raporlarını ve değerlendirme sürecine ait kayıtları en az beş yıl saklayın.',
        en: 'Keep review reports and process records for at least five years.',
      },
    }),
    declaration({
      section: SECTION,
      field: 'reportsShowScientificEvaluation',
      ok: data.reportsShowScientificEvaluation,
      severity: 'fail',
      language,
      pass: {
        tr: 'Hakem raporları yalnızca biçim denetimi değil, bilimsel değerlendirme içeriyor. (K 16)',
        en: 'Review reports contain a scientific evaluation, not just a format check. (K 16)',
      },
      fail: {
        tr: 'Hakem raporlarının bilimsel değerlendirme içerdiği beyan edilmedi. (K 16)',
        en: 'It was not declared that review reports contain a scientific evaluation. (K 16)',
      },
      suggestion: {
        tr: 'Hakem raporlarında makalenin yöntemi, bulguları ve katkısına ilişkin bilimsel değerlendirme bulunduğundan emin olun; yalnızca yazım/biçim denetimi yeterli değildir.',
        en: 'Make sure reports evaluate the method, findings and contribution of the article; a spelling or format check alone is not enough.',
      },
    }),
    declaration({
      section: SECTION,
      field: 'canUploadReviewReportsPdf',
      ok: data.canUploadReviewReportsPdf,
      severity: 'warning',
      language,
      pass: {
        tr: 'Hakemlik sürecinin tamamı tek bir PDF olarak sunulabiliyor. (K 16)',
        en: 'The full review process can be supplied as a single PDF. (K 16)',
      },
      fail: {
        tr: 'Hakemlik sürecinin tamamının tek PDF olarak sunulabildiği beyan edilmedi. (K 16)',
        en: 'It was not declared that the full review process can be supplied as a single PDF. (K 16)',
      },
      suggestion: {
        tr: 'İlk gönderim, iki hakem raporu, düzeltmeler, hakem adları ve tarihleri tek bir PDF’te toplayabilecek şekilde kayıtları düzenleyin.',
        en: 'Organise records so that the original submission, both reports, revisions, reviewer names and dates can be compiled in one PDF.',
      },
    }),
    ...reviewFileItems(data, language),
    declaration({
      section: SECTION,
      field: 'screensPlagiarism',
      ok: data.screensPlagiarism,
      severity: 'warning',
      language,
      pass: {
        tr: 'Makaleler intihal denetiminden geçiriliyor. (T 3)',
        en: 'Articles are screened for plagiarism. (T 3)',
      },
      fail: {
        tr: 'Makalelerin intihal denetiminden geçirildiği beyan edilmedi. (T 3)',
        en: 'It was not declared that articles are screened for plagiarism. (T 3)',
      },
      suggestion: {
        tr: 'Makaleleri iThenticate veya benzeri bir yazılımla taratın ve intihal politikanızı yayımlayın.',
        en: 'Screen articles with iThenticate or a similar tool and publish your plagiarism policy.',
      },
    }),
  ];

  // Detail is a quality judgement, so a miss is a warning, not a fail. Only
  // run when the first check passed: otherwise the same page problem would
  // be reported twice.
  if (review.status === 'pass') {
    const detail = await checkUrl(
      data.peerReviewPolicyUrl,
      SECTION,
      'peerReviewProcessDetailed',
      'Does this page describe the peer review process in detail: the type of blinding (single-blind, double-blind or open), the steps from submission to decision, the expected timing or deadlines, how the editor decides, and how the reviewers\' opinions are used and returned to the authors? The page may be in Turkish or English.',
      {
        tr: 'Hakemlik sürecini körleme türü (tek kör, çift kör veya açık), başvurudan karara kadarki adımlar, süreler ve hakem görüşlerinin nasıl kullanıldığıyla birlikte hakemlik sayfasında ayrıntılandırın. (K 15)',
        en: 'Describe the peer review process on the review page with the type of blinding (single-blind, double-blind or open), the steps from submission to decision, timing and how reviewer opinions are used. (K 15)',
      },
      language,
      { ref: 'K 15', keywords: [...KEYWORDS.peerReviewDetail] }
    );
    results.push(detail.status === 'fail' ? { ...detail, status: 'warning' } : detail);
  }

  if (data.screensPlagiarism === true && data.plagiarismPolicyUrl) {
    results.push(
      await checkUrl(
        data.plagiarismPolicyUrl,
        SECTION,
        'plagiarismPolicyUrl',
        'Does this page describe the journal\'s plagiarism screening policy (intihal politikası), for example the software used and the similarity threshold or actions taken? The page may be in Turkish or English.',
        {
          tr: 'İntihal denetiminin nasıl yapıldığını (kullanılan yazılım, benzerlik sınırı, uygulanan işlemler) açıklayan bir sayfa yayımlayın. (T 3)',
          en: 'Publish a page explaining how plagiarism is screened (software, similarity threshold, actions taken). (T 3)',
        },
        language,
        { required: false, ref: 'T 3', keywords: [...KEYWORDS.plagiarism] }
      )
    );
  }

  return results;
}
