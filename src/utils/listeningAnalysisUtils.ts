import {
  ListeningTest,
  ListeningQuestion,
  ListeningAIAnalysis,
  ListeningCounterArgument,
  ListeningDetectedTrap,
  LISTENING_TRAP_TYPES,
  normalizeListeningErrorCode,
  normalizeListeningTrapCode,
  getListeningErrorMeta,
  getListeningTrapMeta,
} from '../listeningTypes';
import { formatFriendlyGeminiError, parseApiResponse } from './geminiResilience';

const LEGACY_LISTENING_PATTERNS: RegExp[] = [
  /^1\.\s*Học viên sai do/i,
  /^1\.\s*Bẫy\s+(E\d+|T\d+)/i,
  /bị dính bẫy từ nối phủ định/i,
  /mắc bẫy\s+(E\d+|T\d+|S\d+)/i,
  /Examiner đặt mồi bằng từ khóa giống bề mặt/i,
];

export function isLegacyListeningFallbackText(text?: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return true;
  return LEGACY_LISTENING_PATTERNS.some((re) => re.test(trimmed));
}

export function getCleanListeningCounterArguments(question: ListeningQuestion): ListeningCounterArgument[] {
  const raw = question.counterArguments || question.aiDetailed?.counterArguments || [];
  if (!Array.isArray(raw)) return [];
  return raw.filter((ca) => ca && ((ca.objection || '').trim() || (ca.rebuttal || '').trim()));
}

export function getCanonicalListeningDetectedTraps(question: ListeningQuestion): ListeningDetectedTrap[] {
  const raw = question.detectedTraps || question.aiDetailed?.detectedTraps || [];
  if (!Array.isArray(raw)) return [];
  const validCodes = new Set(LISTENING_TRAP_TYPES.map((t) => t.code));
  const seen = new Set<string>();
  const out: ListeningDetectedTrap[] = [];

  for (const item of raw) {
    if (!item) continue;
    const code = normalizeListeningTrapCode(typeof item === 'string' ? item : item.code || '');
    if (!code || !validCodes.has(code) || seen.has(code)) continue;
    seen.add(code);
    const meta = getListeningTrapMeta(code);
    out.push({
      code: meta.code,
      name: meta.name,
      group: meta.group,
      evidence: typeof item === 'object' && item.evidence ? String(item.evidence).trim() : undefined,
      mechanism: typeof item === 'object' && item.mechanism ? String(item.mechanism).trim() : undefined,
    });
  }
  return out;
}

function extractOptionLetter(ans?: string): string | null {
  const trimmed = (ans || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^([A-H])(?:\s*[.):,-]|\s*$)/i);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Detects if a Listening question's counter-arguments mistakenly defend a third option letter
 * that neither the student chose nor was the correct answer.
 */
export function hasCorruptedListeningCounterArgs(question: ListeningQuestion): boolean {
  const userLetter = extractOptionLetter(question.userAns);
  if (!userLetter) return false;
  const correctLetter = extractOptionLetter(question.correctAns);
  const counterArgs = getCleanListeningCounterArguments(question);
  if (counterArgs.length === 0) return false;

  const optionMentionRe = /(?:Phương án|Đáp án|Lựa chọn|Câu|Nút)\s+([A-H])\b/gi;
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

export function hasEnrichableListeningContext(
  question: ListeningQuestion,
  fallbackTranscript?: string
): boolean {
  const hasContext = Boolean(
    (question.qText || '').trim() ||
      (question.transcript || '').trim() ||
      (fallbackTranscript || '').trim() ||
      (question.images && question.images.length > 0)
  );
  const hasAnswerOrImage = Boolean(
    (question.userAns || '').trim() ||
      (question.correctAns || '').trim() ||
      (question.images && question.images.length > 0)
  );
  return hasContext && hasAnswerOrImage;
}

export function needsDeepListeningEnrichment(question: ListeningQuestion): boolean {
  const ai = question.aiDetailed;
  const s1 = (ai?.step1_correctExplanation || ai?.correctExplanation || question.aiAnalysis || '').trim();
  const s2 = (ai?.step2_distractorTrap || ai?.userMistakeExplanation || '').trim();
  const counterArgs = getCleanListeningCounterArguments(question);
  const traps = getCanonicalListeningDetectedTraps(question);

  if (counterArgs.length < 2) return true;
  if (traps.length === 0) return true;
  if (hasCorruptedListeningCounterArgs(question)) return true;
  if (isLegacyListeningFallbackText(s1)) return true;
  if (isLegacyListeningFallbackText(s2)) return true;
  return false;
}

export function getCanonicalListeningErrorCodes(question: ListeningQuestion): string[] {
  const raw = [
    ...Object.keys(question.errors || {}),
    ...(Array.isArray(question.errorCodes) ? question.errorCodes : []),
  ];
  const set = new Set<string>();
  for (const code of raw) {
    const normalized = normalizeListeningErrorCode(code);
    if (normalized) set.add(normalized);
  }
  return Array.from(set);
}

export interface ListeningTranscriptMap {
  s1?: string;
  s2?: string;
  s3?: string;
  s4?: string;
}

export function getListeningPartFromQuestion(question: Pick<ListeningQuestion, 'num' | 'sectionRef'>): 1 | 2 | 3 | 4 {
  if (question.sectionRef && question.sectionRef >= 1 && question.sectionRef <= 4) {
    return question.sectionRef;
  }
  const qNum = parseInt(String(question.num || ''), 10);
  if (!isNaN(qNum)) {
    if (qNum <= 10) return 1;
    if (qNum <= 20) return 2;
    if (qNum <= 30) return 3;
    return 4;
  }
  return 1;
}

export function combineListeningTranscripts(transcripts?: ListeningTranscriptMap): string {
  if (!transcripts) return '';
  return ([1, 2, 3, 4] as const)
    .map((partNum) => {
      const val = String(transcripts[`s${partNum}` as keyof ListeningTranscriptMap] || '').trim();
      if (!val) return '';
      const range = partNum === 1 ? 'Q1–10' : partNum === 2 ? 'Q11–20' : partNum === 3 ? 'Q21–30' : 'Q31–40';
      return `=== PART ${partNum} (${range}) ===\n${val}`;
    })
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Splits a combined transcript containing PART 1..4 / SECTION 1..4 markers into s1..s4.
 * Returns null if fewer than 2 distinct Part/Section headers are detected.
 */
export function splitCombinedListeningTranscript(
  rawText: string
): { s1: string; s2: string; s3: string; s4: string } | null {
  const input = String(rawText || '').trim();
  if (!input) return null;

  const headerRe = /(?:^|\n)\s*(?:={2,}\s*)?(?:PART|SECTION)\s*([1-4])\b[^\n]*\n?/gi;
  const matches: Array<{ part: 1 | 2 | 3 | 4; index: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = headerRe.exec(input)) !== null) {
    matches.push({
      part: Number(m[1]) as 1 | 2 | 3 | 4,
      index: m.index,
      end: m.index + m[0].length,
    });
  }

  const distinctParts = new Set(matches.map((item) => item.part));
  if (distinctParts.size < 2) return null;

  const result = { s1: '', s2: '', s3: '', s4: '' };
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextIdx = i + 1 < matches.length ? matches[i + 1].index : input.length;
    const chunk = input.slice(cur.end, nextIdx).trim();
    const key = `s${cur.part}` as keyof typeof result;
    result[key] = result[key] ? `${result[key]}\n\n${chunk}` : chunk;
  }

  return result;
}

export function resolveListeningSectionTranscript(
  question: ListeningQuestion,
  fallbackTranscript: string,
  testMode?: 'full_test' | 'section',
  transcripts?: ListeningTranscriptMap
): string {
  if ((question.transcript || '').trim()) {
    return question.transcript;
  }
  if (testMode === 'full_test' && transcripts) {
    const partRef = getListeningPartFromQuestion(question);
    const key = `s${partRef}` as keyof ListeningTranscriptMap;
    const matched = transcripts[key];
    if (matched && matched.trim()) {
      return matched;
    }
  }
  return fallbackTranscript || combineListeningTranscripts(transcripts) || '';
}

export function resolveListeningPartFullTranscript(
  question: Pick<ListeningQuestion, 'num' | 'sectionRef' | 'transcript'>,
  fallbackTranscript: string,
  testMode?: 'full_test' | 'section',
  transcripts?: ListeningTranscriptMap
): string {
  if (testMode === 'full_test' && transcripts) {
    const partRef = getListeningPartFromQuestion(question);
    const key = `s${partRef}` as keyof ListeningTranscriptMap;
    const matched = transcripts[key];
    if (matched && matched.trim()) {
      return matched;
    }
  }
  if ((fallbackTranscript || '').trim()) {
    return fallbackTranscript;
  }
  return combineListeningTranscripts(transcripts) || (question.transcript || '');
}

export function mergeEnrichedListeningAnalysis(
  latestQ: ListeningQuestion,
  d: Partial<ListeningAIAnalysis> & Record<string, any>,
  options?: { forceReplace?: boolean }
): ListeningQuestion {
  const forceReplace = Boolean(options?.forceReplace);
  const s1 = (d.step1_correctExplanation || d.correctExplanation || '').trim();
  const s2 = (d.step2_distractorTrap || d.userMistakeExplanation || '').trim();
  const s3 = (d.step3_cognitiveDiagnosis || d.cognitiveDiagnosis || '').trim();
  const rawSug =
    (Array.isArray(d.step3_suggestedErrors) && d.step3_suggestedErrors.length > 0
      ? d.step3_suggestedErrors
      : d.suggestedErrors) || [];
  const normalizedSug = rawSug.map((item: any) => ({
    ...item,
    code: normalizeListeningErrorCode(item.code || ''),
  }));
  const s4 = (d.step4_actionableRule || d.lesson || '').trim();
  const pCode = normalizeListeningErrorCode(
    d.primaryErrorCode || (normalizedSug[0] ? normalizedSug[0].code : 'B1')
  );

  // Merge AI-detected Examiner traps (Axis 1: T1..T4, D1..D3, C1)
  const validTrapCodes = new Set(LISTENING_TRAP_TYPES.map((t) => t.code));
  const rawIncomingTraps = Array.isArray(d.detectedTraps) ? d.detectedTraps : [];
  const cleanIncomingTraps: ListeningDetectedTrap[] = [];
  const trapSeen = new Set<string>();
  for (const item of rawIncomingTraps) {
    if (!item) continue;
    const tCode = normalizeListeningTrapCode(typeof item === 'string' ? item : item.code || '');
    if (!tCode || !validTrapCodes.has(tCode) || trapSeen.has(tCode)) continue;
    trapSeen.add(tCode);
    const meta = getListeningTrapMeta(tCode);
    cleanIncomingTraps.push({
      code: meta.code,
      name: meta.name,
      group: meta.group,
      evidence: typeof item === 'object' && item.evidence ? String(item.evidence).trim() : undefined,
      mechanism: typeof item === 'object' && item.mechanism ? String(item.mechanism).trim() : undefined,
    });
  }
  const existingTraps = getCanonicalListeningDetectedTraps(latestQ);
  const resolvedTraps = cleanIncomingTraps.length > 0 ? cleanIncomingTraps : existingTraps;
  const rawPrimaryTrap = normalizeListeningTrapCode(d.primaryTrapCode || '');
  const resolvedPrimaryTrap =
    validTrapCodes.has(rawPrimaryTrap)
      ? rawPrimaryTrap
      : resolvedTraps[0]?.code || latestQ.primaryTrapCode || latestQ.aiDetailed?.primaryTrapCode || '';

  // Preserve existing canonical error choices if present; migrate any legacy keys
  const existingKeys = getCanonicalListeningErrorCodes(latestQ);
  const errObj: Record<string, number> = {};
  if (existingKeys.length > 0) {
    existingKeys.forEach((k) => {
      errObj[k] = 1;
    });
  } else if (pCode) {
    errObj[pCode] = 1;
  }
  const codesList = Object.keys(errObj);

  const incomingCA = Array.isArray(d.counterArguments)
    ? d.counterArguments.filter((ca: any) => ca && (ca.objection || ca.rebuttal))
    : [];
  const existingCA = getCleanListeningCounterArguments(latestQ);
  const existingCorrupted = hasCorruptedListeningCounterArgs(latestQ);
  const cleanCounterArgs =
    forceReplace || existingCorrupted
      ? incomingCA.length > 0
        ? incomingCA
        : existingCA
      : incomingCA.length >= existingCA.length
      ? incomingCA
      : existingCA;

  const prevS1 = (latestQ.aiDetailed?.step1_correctExplanation || latestQ.aiDetailed?.correctExplanation || '').trim();
  const prevS2 = (latestQ.aiDetailed?.step2_distractorTrap || latestQ.aiDetailed?.userMistakeExplanation || '').trim();

  const pickRicherText = (incoming: string, existing: string): string => {
    const validExisting = existing && !isLegacyListeningFallbackText(existing) ? existing : '';
    if (!incoming || isLegacyListeningFallbackText(incoming)) return validExisting || incoming;
    if (forceReplace || !validExisting) return incoming;
    if (validExisting.length > 420 && incoming.length < validExisting.length * 0.55) {
      return validExisting;
    }
    return incoming;
  };

  const resolvedS1 = pickRicherText(s1, prevS1);
  const resolvedS2 = pickRicherText(s2, prevS2);
  const resolvedS3 = s3 || latestQ.aiDetailed?.step3_cognitiveDiagnosis || latestQ.aiDetailed?.cognitiveDiagnosis || '';
  const resolvedS4 =
    latestQ.lessonEditedManually && (latestQ.lesson || '').trim()
      ? latestQ.lesson!
      : s4 || latestQ.lesson || latestQ.aiDetailed?.step4_actionableRule || '';

  return {
    ...latestQ,
    qText: latestQ.qText || d.qText || '',
    transcript: latestQ.transcript || d.quote || '',
    kwQ: d.kwQ || latestQ.kwQ,
    kwP: d.kwP || latestQ.kwP,
    aiAnalysis: [resolvedS1, resolvedS2].filter(Boolean).join('\n\n') || latestQ.aiAnalysis,
    detectedTraps: resolvedTraps,
    primaryTrapCode: resolvedPrimaryTrap || undefined,
    counterArguments: cleanCounterArgs,
    lesson: latestQ.lessonEditedManually && (latestQ.lesson || '').trim() ? latestQ.lesson : resolvedS4 || latestQ.lesson,
    errors: errObj,
    errorCodes: codesList,
    aiDetailed: {
      ...(latestQ.aiDetailed || {}),
      ...d,
      quote: d.quote || latestQ.transcript || '',
      kwQ: d.kwQ || latestQ.kwQ || '',
      kwP: d.kwP || latestQ.kwP || '',
      correctExplanation: resolvedS1,
      userMistakeExplanation: resolvedS2,
      detectedTraps: resolvedTraps,
      primaryTrapCode: resolvedPrimaryTrap || undefined,
      counterArguments: cleanCounterArgs,
      cognitiveDiagnosis: resolvedS3,
      suggestedErrors: normalizedSug.length > 0 ? normalizedSug : latestQ.aiDetailed?.suggestedErrors || [],
      primaryErrorCode: pCode,
      lesson: resolvedS4,
      step1_correctExplanation: resolvedS1,
      step2_distractorTrap: resolvedS2,
      step3_cognitiveDiagnosis: resolvedS3,
      step3_suggestedErrors:
        normalizedSug.length > 0 ? normalizedSug : latestQ.aiDetailed?.step3_suggestedErrors || [],
      step4_actionableRule: resolvedS4,
    },
  };
}

export interface TTSScriptTurn {
  speaker: string;
  text: string;
}

export interface ParsedTTSScript {
  mode: 'single' | 'multi';
  turns: TTSScriptTurn[];
  cleanText: string;
}

/**
 * Parses an IELTS Listening transcript into structured speaker turns for natural Gemini TTS
 * (dual-speaker dialogues vs expressive single-speaker monologue), stripping decorative quotes
 * while preserving natural pauses and self-correction markers.
 */
export function parseListeningTranscriptForTTS(rawText: string): ParsedTTSScript {
  const input = String(rawText || '').trim();
  if (!input) {
    return { mode: 'single', turns: [], cleanText: '' };
  }

  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const turns: TTSScriptTurn[] = [];
  const speakerLineRe = /^([A-Z][A-Z0-9 _-]{0,20}):\s*(.+)$/;

  for (const line of lines) {
    const match = line.match(speakerLineRe);
    if (match) {
      const speaker = match[1].trim();
      const spoken = match[2].replace(/^["“]+|["”]+$/g, '').trim();
      if (spoken) {
        turns.push({ speaker, text: spoken });
      }
    } else if (turns.length > 0) {
      const cleanedContinuation = line.replace(/^["“]+|["”]+$/g, '').trim();
      turns[turns.length - 1].text += ` ${cleanedContinuation}`;
    } else {
      const cleaned = line.replace(/^["“]+|["”]+$/g, '').trim();
      if (cleaned) {
        turns.push({ speaker: 'NARRATOR', text: cleaned });
      }
    }
  }

  const uniqueSpeakers = Array.from(new Set(turns.map((t) => t.speaker)));
  if (uniqueSpeakers.length >= 2) {
    // Map more than 2 speakers onto 2 alternating personas cleanly for Gemini dual-speaker TTS
    const primary = uniqueSpeakers[0];
    const secondary = uniqueSpeakers[1];
    const normalizedTurns = turns.map((t) => ({
      speaker: t.speaker === primary ? primary : t.speaker === secondary ? secondary : secondary,
      text: addConversationalBreath(t.text),
    }));
    return {
      mode: 'multi',
      turns: normalizedTurns,
      cleanText: normalizedTurns.map((t) => `${t.speaker}: ${t.text}`).join('\n'),
    };
  }

  const singleText = addConversationalBreath(turns.map((t) => t.text).join(' ') || input);
  return {
    mode: 'single',
    turns: [{ speaker: uniqueSpeakers[0] || 'NARRATOR', text: singleText }],
    cleanText: singleText,
  };
}

function addConversationalBreath(text: string): string {
  // Subtle natural breath pauses before common IELTS self-corrections & ellipsis
  return text
    .replace(/\.\.\.\s*/g, '... <breath> ')
    .replace(/,\s+(actually|however|oh wait|sorry|I mean|wait a second)/gi, ', <breath> $1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface ListeningMistakeProfileSummary {
  topCuLua: Array<{ code: string; name: string; count: number }>;
  topErrors: Array<{ code: string; name: string; count: number }>;
  mistakesPayload: Array<{
    num: string;
    type: string;
    userAns: string;
    correctAns: string;
    transcript: string;
    errorCodes: string[];
    detectedTraps: ListeningDetectedTrap[];
  }>;
}

/**
 * Aggregates encountered Examiner "Cú Lừa" traps (T1-T4, D1-D3, C1) and
 * student error codes (A1-S3) across all Listening tests for Audio Lab drill generation.
 */
export function summarizeListeningMistakeProfile(tests: ListeningTest[]): ListeningMistakeProfileSummary {
  const cuLuaCounts: Record<string, number> = {};
  const errorCounts: Record<string, number> = {};
  const mistakesPayload: ListeningMistakeProfileSummary['mistakesPayload'] = [];

  (tests || []).forEach((t) => {
    (t.questions || []).forEach((q) => {
      const canonicalErrors = getCanonicalListeningErrorCodes(q);
      canonicalErrors.forEach((c) => {
        errorCounts[c] = (errorCounts[c] || 0) + 1;
      });

      const canonicalTraps = getCanonicalListeningDetectedTraps(q);
      canonicalTraps.forEach((tr) => {
        cuLuaCounts[tr.code] = (cuLuaCounts[tr.code] || 0) + 1;
      });

      mistakesPayload.push({
        num: q.num,
        type: q.type,
        userAns: q.userAns,
        correctAns: q.correctAns,
        transcript: q.transcript,
        errorCodes: canonicalErrors,
        detectedTraps: canonicalTraps,
      });
    });
  });

  const topCuLua = Object.entries(cuLuaCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => ({
      code,
      name: getListeningTrapMeta(code).name,
      count,
    }));

  const topErrors = Object.entries(errorCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => ({
      code,
      name: getListeningErrorMeta(code).name,
      count,
    }));

  return { topCuLua, topErrors, mistakesPayload };
}

/** Phân tích lại một câu Listening theo đúng cấu trúc 4 nhóm của phiên bản split review. */
export async function reAnalyzeSingleListeningQuestionApi(
  currentQ: ListeningQuestion,
  fullTranscript?: string,
  testName?: string,
  testImages?: string[]
): Promise<{ ok: true; updated: ListeningQuestion } | { ok: false; error: string }> {
  try {
    const fallbackImgs =
      currentQ.images && currentQ.images.length > 0
        ? currentQ.images
        : Array.isArray(testImages)
        ? testImages.slice(0, 2)
        : [];
    const res = await fetch('/api/gemini/analyze-listening-question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: currentQ.id,
        num: currentQ.num,
        sectionRef: currentQ.sectionRef || 1,
        questionType: currentQ.type,
        userAns: currentQ.userAns || 'Chưa chọn',
        correctAns: currentQ.correctAns || 'Chưa rõ',
        qText: currentQ.qText || '',
        transcript: currentQ.transcript || '',
        fullTranscript: fullTranscript || currentQ.transcript || '',
        errorCodes: getCanonicalListeningErrorCodes(currentQ),
        detectedTraps: getCanonicalListeningDetectedTraps(currentQ),
        debateSummary: currentQ.debateSummary,
        debateHistory: currentQ.debateHistory,
        images: fallbackImgs,
        testName: testName || 'IELTS Listening',
        customNote: currentQ.customErrorNote || '',
      }),
    });

    const data = await parseApiResponse(res);
    if (data.success && data.data) {
      return {
        ok: true,
        updated: mergeEnrichedListeningAnalysis(currentQ, data.data, { forceReplace: true }),
      };
    }
    return {
      ok: false,
      error: formatFriendlyGeminiError(
        data.error,
        'Không thể phân tích lại câu nghe này lúc này. Vui lòng thử lại.'
      ),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: formatFriendlyGeminiError(err, 'Lỗi kết nối khi phân tích lại câu nghe.'),
    };
  }
}

