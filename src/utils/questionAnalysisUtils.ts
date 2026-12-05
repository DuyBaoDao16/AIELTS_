import { IELTSQuestion, AIAnalysisResult, CounterArgumentItem } from '../types';
import { formatFriendlyGeminiError, parseApiResponse } from './geminiResilience';
import {
  areAnswersEquivalent,
  areOptionsValidForQuestionType,
  cleanLeadingQuestionPunctuation,
  isBogusLetterOnlyQuestionNumber,
  isGroupedMultiQuestionTextOrAnswers,
  isMissingAnswer,
  normalizeAnswerPlaceholder,
  normalizeQuestionTextForDedup,
} from './wordBankUtils';

const LEGACY_STEP_PATTERNS: RegExp[] = [
  /^Đoạn văn gốc:\s*"/i,
  /Đối chiếu trực tiếp cấu trúc \[Chủ thể – Động từ – Phạm vi\]/i,
  /^Đối chiếu trực tiếp bằng chứng trên văn bản xác nhận đáp án chuẩn là/i,
  /^Đoạn văn trích dẫn rõ:/i,
  /^Căn cứ theo bài đọc, đối chiếu ngữ cảnh câu hỏi xác nhận đáp án đúng chuẩn xác là/i,
  /Examiner đặt mồi bằng từ khóa giống bề mặt hoặc phương án hợp lý ngoài đời/i,
  /^Bạn chọn "[^"]+" do bị nhiễu bởi từ khóa bề mặt hoặc suy đoán quá xa/i,
  /^Bẫy distractor điển hình: Đề thi cố tình đưa các từ khóa gây nhiễu/i,
  /^Bẫy Examiner: Đáp án nhiễu giữ lại từ khóa quen thuộc/i,
];

export function isLegacyFallbackStepText(text?: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return true;
  return LEGACY_STEP_PATTERNS.some((re) => re.test(trimmed));
}

export function getCleanCounterArguments(question: IELTSQuestion): CounterArgumentItem[] {
  const raw = question.counterArguments || question.aiAnalysis?.counterArguments || [];
  if (!Array.isArray(raw)) return [];
  return raw.filter((ca) => ca && ((ca.objection || '').trim() || (ca.rebuttal || '').trim()));
}

function extractOptionLetter(ans?: string): string | null {
  const trimmed = (ans || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^([A-H])(?:\s*[.):,\-·(]|\s*$)/i);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Detects if a saved MCQ question's pre-emptive counter-arguments hallucinated
 * defending a completely different wrong option letter (e.g., user chose B,
 * correct is A, yet counterArgument #2 argues "Phương án D có nhắc tới...").
 */
export function hasCorruptedCounterArguments(question: IELTSQuestion): boolean {
  const userLetter = extractOptionLetter(question.userAns);
  if (!userLetter) return false;
  const correctLetter = extractOptionLetter(question.correctAns);
  const counterArgs = getCleanCounterArguments(question);
  if (counterArgs.length === 0) return false;

  const optionMentionRe = /(?:Phương án|Đáp án|Lựa chọn|Câu)\s+([A-H])\b/gi;
  for (const ca of counterArgs) {
    const obj = ca.objection || '';
    let m: RegExpExecArray | null;
    optionMentionRe.lastIndex = 0;
    while ((m = optionMentionRe.exec(obj)) !== null) {
      const mentioned = m[1].toUpperCase();
      if (mentioned !== userLetter && mentioned !== correctLetter) {
        return true;
      }
    }
  }
  return false;
}

export function hasEnrichableContext(question: IELTSQuestion, fallbackPassageText?: string): boolean {
  const hasQuestionOrQuote = Boolean(
    (question.qText || '').trim() ||
      (question.pText || '').trim() ||
      (fallbackPassageText || '').trim() ||
      (question.images && question.images.length > 0)
  );
  const hasAnswerOrImage = Boolean(
    (question.userAns || '').trim() ||
      (question.correctAns || '').trim() ||
      (question.images && question.images.length > 0)
  );
  return hasQuestionOrQuote && hasAnswerOrImage;
}

export function needsDeepPreemptiveEnrichment(question: IELTSQuestion): boolean {
  const ai = question.aiAnalysis;
  const s1 = (ai?.step1_correctExplanation || ai?.correctExplanation || question.analysis || '').trim();
  const s2 = (ai?.step2_distractorTrap || ai?.userMistakeExplanation || '').trim();
  const counterArgs = getCleanCounterArguments(question);

  if (counterArgs.length < 2) return true;
  if (hasCorruptedCounterArguments(question)) return true;
  if (isLegacyFallbackStepText(s1)) return true;
  if (isLegacyFallbackStepText(s2)) return true;
  return false;
}

export interface ReadingPassageImagesBucket {
  p1: string[];
  p2: string[];
  p3: string[];
}

export function extractQuestionNumberInt(qNum?: string | number | null): number | null {
  if (qNum === null || qNum === undefined) return null;
  const match = String(qNum).match(/\d+/);
  if (!match) return null;
  const parsed = parseInt(match[0], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Maps an IELTS Reading question number in a 40-question full test to Passage 1 (1-13),
 * Passage 2 (14-26), or Passage 3 (27-40).
 */
export function getPassageRefFromQuestionNumber(
  qNum?: string | number | null,
  fallbackRef: 1 | 2 | 3 = 1
): 1 | 2 | 3 {
  const numVal = extractQuestionNumberInt(qNum);
  if (numVal !== null && numVal <= 45) {
    if (numVal <= 13) return 1;
    if (numVal <= 26) return 2;
    return 3;
  }
  return fallbackRef;
}

/**
 * Resolves the authoritative passageRef (1|2|3):
 * - In single-passage mode, always uses forcedPassageNumber.
 * - In full_test mode, prioritizes the explicit question number range (Q1-13, Q14-26, Q27-40)
 *   over any noisy AI tag or whichever passage tab the image happened to be pasted in.
 */
export function resolveStrictQuestionPassageRef(
  qNum: string | number | undefined,
  aiPassageRef: unknown,
  testMode: 'full_test' | 'passage',
  forcedPassageNumber: 1 | 2 | 3 = 1,
  targetPassageHint?: 1 | 2 | 3
): 1 | 2 | 3 {
  if (testMode === 'passage') {
    return forcedPassageNumber;
  }
  const numVal = extractQuestionNumberInt(qNum);
  if (numVal !== null && numVal <= 45) {
    if (numVal <= 13) return 1;
    if (numVal <= 26) return 2;
    return 3;
  }
  const aiNum = Number(aiPassageRef);
  if (aiNum === 1 || aiNum === 2 || aiNum === 3) {
    return aiNum;
  }
  return targetPassageHint || 1;
}

/**
 * Resolves a stored question's Passage. An explicit `passageRef` (set from the
 * Passage image bucket or by the user in the review UI) is authoritative; only
 * questions without one fall back to the Q-number ranges.
 */
export function resolveQuestionPassageRef(
  qNum?: string | number | null,
  explicitPassageRef?: unknown
): 1 | 2 | 3 {
  const explicit = Number(explicitPassageRef);
  if (explicit === 1 || explicit === 2 || explicit === 3) return explicit;
  return getPassageRefFromQuestionNumber(qNum, 1);
}

export function getTotalPassageImagesCount(bucket?: Partial<ReadingPassageImagesBucket>): number {
  if (!bucket) return 0;
  return (bucket.p1?.length || 0) + (bucket.p2?.length || 0) + (bucket.p3?.length || 0);
}

export interface PassageImageScanChunk {
  targetPassage: 1 | 2 | 3;
  images: string[];
  chunkIndexInPassage: number;
  totalChunksInPassage: number;
}

export function createPassageImageScanChunks(
  bucket: Partial<ReadingPassageImagesBucket>,
  chunkSize: number = 2
): PassageImageScanChunk[] {
  const safeSize = Math.max(1, chunkSize);
  const chunks: PassageImageScanChunk[] = [];
  ([1, 2, 3] as const).forEach((pNum) => {
    const imgs = bucket[`p${pNum}` as keyof ReadingPassageImagesBucket] || [];
    if (imgs.length === 0) return;
    const totalForPassage = Math.ceil(imgs.length / safeSize);
    for (let i = 0; i < imgs.length; i += safeSize) {
      chunks.push({
        targetPassage: pNum,
        images: imgs.slice(i, i + safeSize),
        chunkIndexInPassage: Math.floor(i / safeSize),
        totalChunksInPassage: totalForPassage,
      });
    }
  });
  return chunks;
}

function getSpecificQuestionInt(num?: string | null): number | null {
  const s = String(num || '').trim();
  if (!s || /\d+\s*[-–—]\s*\d+/.test(s) || isBogusLetterOnlyQuestionNumber(s)) return null;
  const m = s.match(/^\s*(?:Câu|Questions?|Q)?\s*(\d{1,2})\b/i);
  if (!m) return null;
  const parsed = parseInt(m[1], 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 45 ? parsed : null;
}

function areNormalizedQuestionTextsSimilar(aRaw?: string | null, bRaw?: string | null): boolean {
  const normA = normalizeQuestionTextForDedup(aRaw);
  const normB = normalizeQuestionTextForDedup(bRaw);
  if (!normA || !normB) return false;
  if (normA === normB && normA.length >= 10) return true;

  const minLen = Math.min(normA.length, normB.length);
  if (minLen >= 20 && (normA.includes(normB) || normB.includes(normA))) {
    return true;
  }

  const wordsA = Array.from(new Set(normA.replace(/___/g, ' ').split(/\s+/).filter((w) => w.length >= 2)));
  const wordsB = Array.from(new Set(normB.replace(/___/g, ' ').split(/\s+/).filter((w) => w.length >= 2)));
  if (wordsA.length < 4 || wordsB.length < 4) return false;
  const setB = new Set(wordsB);
  let overlap = 0;
  for (const w of wordsA) {
    if (setB.has(w)) overlap++;
  }
  const jaccard = overlap / (wordsA.length + wordsB.length - overlap);
  const containmentRatio = overlap / Math.min(wordsA.length, wordsB.length);
  return overlap >= 4 && (jaccard >= 0.72 || containmentRatio >= 0.85);
}

function mergeTwoExtractedQuestions(prev: IELTSQuestion, incoming: IELTSQuestion): IELTSQuestion {
  const specPrev = getSpecificQuestionInt(prev.num);
  const specInc = getSpecificQuestionInt(incoming.num);

  // Prefer specific numeric num (e.g., "38") over range ("36-40") over bogus ("H")
  const bestNum =
    specInc !== null
      ? incoming.num
      : specPrev !== null
      ? prev.num
      : !isBogusLetterOnlyQuestionNumber(incoming.num)
      ? incoming.num
      : prev.num;

  const prevUserMissing = isMissingAnswer(prev.userAns);
  const incUserMissing = isMissingAnswer(incoming.userAns);
  const bestUserAns = !incUserMissing
    ? normalizeAnswerPlaceholder(incoming.userAns, 'Chưa chọn')
    : !prevUserMissing
    ? normalizeAnswerPlaceholder(prev.userAns, 'Chưa chọn')
    : 'Chưa chọn';

  const prevCorrectMissing = isMissingAnswer(prev.correctAns);
  const incCorrectMissing = isMissingAnswer(incoming.correctAns);
  const bestCorrectAns = !incCorrectMissing
    ? normalizeAnswerPlaceholder(incoming.correctAns, 'Chưa rõ')
    : !prevCorrectMissing
    ? normalizeAnswerPlaceholder(prev.correctAns, 'Chưa rõ')
    : 'Chưa rõ';

  const prevQClean = cleanLeadingQuestionPunctuation(prev.qText);
  const incQClean = cleanLeadingQuestionPunctuation(incoming.qText);
  const isPrevBoilerplate = /^complete\s+the\s+summary/i.test(prevQClean) && prevQClean.length > 220;
  const isIncBoilerplate = /^complete\s+the\s+summary/i.test(incQClean) && incQClean.length > 220;
  const bestQText =
    incQClean && !isIncBoilerplate
      ? isPrevBoilerplate || incQClean.length >= prevQClean.length * 0.6
        ? incQClean
        : prevQClean
      : prevQClean || incQClean;

  const mergedImages = Array.from(
    new Set([...(incoming.images || []), ...(prev.images || [])].filter(Boolean))
  ).slice(0, 3);

  const prevAnalysisLen =
    (prev.aiAnalysis?.step1_correctExplanation || '').length +
    (prev.aiAnalysis?.step2_distractorTrap || '').length;
  const incAnalysisLen =
    (incoming.aiAnalysis?.step1_correctExplanation || '').length +
    (incoming.aiAnalysis?.step2_distractorTrap || '').length;

  const keepPrevAnalysis = !incUserMissing === !prevUserMissing && prevAnalysisLen > incAnalysisLen * 1.25;

  return {
    ...incoming,
    id: prev.id,
    num: bestNum,
    qText: bestQText,
    userAns: bestUserAns,
    correctAns: bestCorrectAns,
    images: mergedImages.length > 0 ? mergedImages : incoming.images || prev.images,
    options:
      incoming.options && incoming.options.length > 0
        ? incoming.options
        : prev.options,
    pText: incoming.pText || prev.pText,
    kwQ: incoming.kwQ || prev.kwQ,
    kwP: incoming.kwP || prev.kwP,
    analysis: keepPrevAnalysis ? prev.analysis : incoming.analysis || prev.analysis,
    counterArguments:
      keepPrevAnalysis && (prev.counterArguments?.length || 0) >= (incoming.counterArguments?.length || 0)
        ? prev.counterArguments
        : incoming.counterArguments && incoming.counterArguments.length > 0
        ? incoming.counterArguments
        : prev.counterArguments,
    lesson: incoming.lesson || prev.lesson,
    aiAnalysis: keepPrevAnalysis ? prev.aiAnalysis : incoming.aiAnalysis || prev.aiAnalysis,
    debateHistory: prev.debateHistory || incoming.debateHistory,
    debateSummary: prev.debateSummary || incoming.debateSummary,
    customErrorNote: prev.customErrorNote || incoming.customErrorNote,
    markedForReview: prev.markedForReview ?? incoming.markedForReview,
  };
}

export function filterWrongQuestionsOnly(questions: IELTSQuestion[]): IELTSQuestion[] {
  return (questions || []).filter((q) => {
    if (!q) return false;
    if (isGroupedMultiQuestionTextOrAnswers(q)) return false;
    if (areAnswersEquivalent(q.userAns, q.correctAns, q.options)) return false;
    return true;
  });
}

export function mergeExtractedQuestionsDeduplicated(
  existing: IELTSQuestion[],
  incoming: IELTSQuestion[]
): IELTSQuestion[] {
  const incomingPassages = new Set(
    incoming.map((q) => resolveQuestionPassageRef(q.num, q.passageRef))
  );

  // Drop stale grouped mega-cards & correct-only items in passages being re-scanned
  const cleanExisting = existing.filter((q) => {
    const pRef = resolveQuestionPassageRef(q.num, q.passageRef);
    if (incomingPassages.has(pRef)) {
      if (isGroupedMultiQuestionTextOrAnswers(q)) return false;
      if (areAnswersEquivalent(q.userAns, q.correctAns, q.options)) return false;
    }
    return true;
  });

  const cleanIncoming = filterWrongQuestionsOnly(incoming);

  const dedupList: IELTSQuestion[] = [];

  const upsert = (candidate: IELTSQuestion, isIncoming: boolean) => {
    const candPRef = resolveQuestionPassageRef(candidate.num, candidate.passageRef);
    const candSpec = getSpecificQuestionInt(candidate.num);

    const matchIdx = dedupList.findIndex((prev) => {
      const prevPRef = resolveQuestionPassageRef(prev.num, prev.passageRef);
      if (prevPRef !== candPRef) return false;

      const prevSpec = getSpecificQuestionInt(prev.num);
      if (prevSpec !== null && candSpec !== null) {
        if (prevSpec === candSpec) return true;
        // Different explicit question numbers should never collapse unless texts are near-identical
        return false;
      }

      // Either one or both has range/bogus number (e.g., "36-40" or "H") -> match by sentence similarity!
      return areNormalizedQuestionTextsSimilar(prev.qText, candidate.qText);
    });

    if (matchIdx === -1) {
      dedupList.push(
        isIncoming
          ? {
              ...candidate,
              qText: cleanLeadingQuestionPunctuation(candidate.qText),
              userAns: normalizeAnswerPlaceholder(candidate.userAns, 'Chưa chọn'),
              correctAns: normalizeAnswerPlaceholder(candidate.correctAns, 'Chưa rõ'),
            }
          : candidate
      );
      return;
    }

    dedupList[matchIdx] = mergeTwoExtractedQuestions(dedupList[matchIdx], candidate);
  };

  for (const q of cleanExisting) {
    upsert(q, false);
  }
  for (const q of cleanIncoming) {
    upsert(q, true);
  }

  return dedupList.sort((a, b) => {
    const pA = resolveQuestionPassageRef(a.num, a.passageRef);
    const pB = resolveQuestionPassageRef(b.num, b.passageRef);
    if (pA !== pB) return pA - pB;
    const numA = extractQuestionNumberInt(a.num);
    const numB = extractQuestionNumberInt(b.num);
    if (numA !== null && numB === null) return -1;
    if (numA === null && numB !== null) return 1;
    if (numA !== null && numB !== null && numA !== numB) return numA - numB;
    const specA = getSpecificQuestionInt(a.num);
    const specB = getSpecificQuestionInt(b.num);
    if (specA !== null && specB === null) return -1;
    if (specA === null && specB !== null) return 1;
    return 0;
  });
}

export function resolveQuestionPassageText(
  question: IELTSQuestion,
  testMode: 'full_test' | 'passage',
  passageText: string,
  passages?: { p1?: string; p2?: string; p3?: string }
): string {
  if (testMode === 'full_test' && passages) {
    const pRef = resolveQuestionPassageRef(question.num, question.passageRef);
    const key = `p${pRef}` as keyof typeof passages;
    const matched = passages[key];
    if (matched && matched.trim()) return matched;
  }
  return passageText || '';
}

export function mergeEnrichedAnalysisIntoQuestion(
  latestQ: IELTSQuestion,
  d: Partial<AIAnalysisResult> & Record<string, any>,
  options?: { forceReplace?: boolean }
): IELTSQuestion {
  const forceReplace = Boolean(options?.forceReplace);
  const s1 = (d.step1_correctExplanation || d.correctExplanation || '').trim();
  const s2 = (d.step2_distractorTrap || d.userMistakeExplanation || '').trim();
  const s3 = (d.step3_cognitiveDiagnosis || d.cognitiveDiagnosis || '').trim();
  const s3Sug =
    (Array.isArray(d.step3_suggestedErrors) && d.step3_suggestedErrors.length > 0
      ? d.step3_suggestedErrors
      : d.suggestedErrors) || [];
  const s4 = (d.step4_actionableRule || d.lesson || '').trim();
  const pCode = d.primaryErrorCode || (s3Sug[0] ? s3Sug[0].code : 'E1');

  const existingErrors = latestQ.errors || {};
  const errObj =
    Object.keys(existingErrors).length > 0
      ? { ...existingErrors }
      : pCode
      ? { [pCode]: 1 }
      : {};

  const incomingCA = Array.isArray(d.counterArguments)
    ? d.counterArguments.filter((ca: any) => ca && (ca.objection || ca.rebuttal))
    : [];
  const existingCA = getCleanCounterArguments(latestQ);
  const existingCorrupted = hasCorruptedCounterArguments(latestQ);
  const cleanCounterArgs =
    forceReplace || existingCorrupted
      ? incomingCA.length > 0
        ? incomingCA
        : existingCA
      : incomingCA.length >= existingCA.length
      ? incomingCA
      : existingCA;

  const prevS1 = (latestQ.aiAnalysis?.step1_correctExplanation || latestQ.aiAnalysis?.correctExplanation || '').trim();
  const prevS2 = (latestQ.aiAnalysis?.step2_distractorTrap || latestQ.aiAnalysis?.userMistakeExplanation || '').trim();

  const pickRicherText = (incoming: string, existing: string): string => {
    const validExisting = existing && !isLegacyFallbackStepText(existing) ? existing : '';
    if (!incoming || isLegacyFallbackStepText(incoming)) return validExisting || incoming;
    if (forceReplace || !validExisting) return incoming;
    // Only protect existing deep prose against an unusually brief replacement
    if (validExisting.length > 420 && incoming.length < validExisting.length * 0.55) {
      return validExisting;
    }
    return incoming;
  };

  const resolvedS1 = pickRicherText(s1, prevS1);
  const resolvedS2 = pickRicherText(s2, prevS2);
  const resolvedS3 = s3 || latestQ.aiAnalysis?.step3_cognitiveDiagnosis || latestQ.aiAnalysis?.cognitiveDiagnosis || '';
  const resolvedS4 = s4 || latestQ.lesson || latestQ.aiAnalysis?.step4_actionableRule || '';

  return {
    ...latestQ,
    options: Array.isArray(d.options) && d.options.length > 0 ? d.options : latestQ.options,
    pText: d.quote || latestQ.pText,
    kwQ: d.kwQ || latestQ.kwQ,
    kwP: d.kwP || latestQ.kwP,
    analysis: [resolvedS1, resolvedS2].filter(Boolean).join('\n\n') || latestQ.analysis,
    counterArguments: cleanCounterArgs,
    lesson: latestQ.lesson || resolvedS4,
    errors: errObj,
    aiAnalysis: {
      ...(latestQ.aiAnalysis || {}),
      ...d,
      correctExplanation: resolvedS1,
      userMistakeExplanation: resolvedS2,
      counterArguments: cleanCounterArgs,
      cognitiveDiagnosis: resolvedS3,
      suggestedErrors: s3Sug.length > 0 ? s3Sug : latestQ.aiAnalysis?.suggestedErrors || [],
      primaryErrorCode: pCode,
      lesson: resolvedS4,
      step1_correctExplanation: resolvedS1,
      step2_distractorTrap: resolvedS2,
      step3_cognitiveDiagnosis: resolvedS3,
      step3_suggestedErrors: s3Sug.length > 0 ? s3Sug : latestQ.aiAnalysis?.step3_suggestedErrors || [],
      step4_actionableRule: resolvedS4,
    },
  };
}

/** Phân tích lại một câu Reading theo đúng cấu trúc 4 bước của phiên bản split review. */
export async function reAnalyzeSingleQuestionApi(
  currentQ: IELTSQuestion,
  passageText?: string,
  testName?: string
): Promise<{ ok: true; updated: IELTSQuestion } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/gemini/analyze-question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questionNum: currentQ.num,
        questionType: currentQ.type,
        userAns: currentQ.userAns,
        correctAns: currentQ.correctAns,
        questionText: currentQ.qText,
        images: currentQ.images || [],
        testName: testName || 'IELTS Reading',
        passageText: passageText || '',
        customNote: currentQ.customErrorNote || '',
        options: areOptionsValidForQuestionType(currentQ.type, currentQ.options, currentQ.qText)
          ? currentQ.options
          : undefined,
      }),
    });
    const data = await parseApiResponse(res);
    if (data.success && data.data) {
      return {
        ok: true,
        updated: mergeEnrichedAnalysisIntoQuestion(currentQ, data.data, { forceReplace: true }),
      };
    }
    return {
      ok: false,
      error: formatFriendlyGeminiError(
        data.error,
        'Không thể phân tích lại câu này lúc này. Vui lòng thử lại.'
      ),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: formatFriendlyGeminiError(err, 'Lỗi kết nối khi phân tích lại câu hỏi.'),
    };
  }
}
