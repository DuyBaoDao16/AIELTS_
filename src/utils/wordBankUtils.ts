import type { IELTSQuestion, QuestionOption } from '../types';

export interface WordBankQuestionTemplate {
  num: string;
  textSnippet: string;
}

export interface SharedWordBank {
  id?: string;
  passageRef: 1 | 2 | 3;
  questionRange?: string;
  startNum?: number | null;
  endNum?: number | null;
  title?: string;
  questionTypeHint?: string;
  sourceImageIndex?: number;
  hasIndividualQuestions?: boolean;
  questionTemplates?: WordBankQuestionTemplate[];
  options: QuestionOption[];
}

const MISSING_ANSWER_RE = /^(?:CHƯA\s*CHỌN|CHƯA\s*RÕ|NOT\s+PROVIDED|UNANSWERED|BLANK|EMPTY|N\/A|NONE|NULL|UNDEFINED|-|\?)$/i;
const NON_LETTER_ANSWER_RE = /^(?:YES|NO|TRUE|FALSE|NOT\s+GIVEN|NG|CHƯA\s*CHỌN|CHƯA\s*RÕ|NOT\s+PROVIDED|UNANSWERED|BLANK|EMPTY|N\/A|NONE|NULL|UNDEFINED|-|\?)$/i;

export function isMissingAnswer(ans?: string | null): boolean {
  const trimmed = String(ans || '').trim();
  if (!trimmed) return true;
  return MISSING_ANSWER_RE.test(trimmed);
}

export function normalizeAnswerPlaceholder(ans?: string | null, fallback: string = ''): string {
  const trimmed = String(ans || '').trim();
  if (isMissingAnswer(trimmed)) return fallback;
  return trimmed;
}

export function cleanLeadingQuestionPunctuation(qText?: string | null): string {
  const text = String(qText || '').trim();
  if (!text) return '';
  return text.replace(/^[.,;:\-–—\s]+/, '').trim();
}

export function normalizeQuestionTextForDedup(qText?: string | null): string {
  let text = cleanLeadingQuestionPunctuation(qText);
  if (!text) return '';
  // Remove trailing "(Options: ...)" or "(Lựa chọn: ...)"
  text = text.replace(/\s*\((?:Options|Lựa chọn)\s*:[^)]+\)\s*$/i, '').trim();
  // Strip common boilerplate prefix if followed by actual summary sentences
  text = text.replace(
    /^complete\s+the\s+summary\s+(?:using\s+the\s+list\s+of\s+words(?:\s+and\s+phrases)?[^.:]*[.:]\s*)?/i,
    ''
  );
  // Normalize blanks and whitespace
  text = text
    .toLowerCase()
    .replace(/\[?\s*_{2,}\s*\]?/g, ' ___ ')
    .replace(/[^a-z0-9_\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

export function parseQuestionRange(
  rangeStr?: string | null
): { questionRange: string; startNum: number | null; endNum: number | null } {
  const raw = String(rangeStr || '').trim();
  if (!raw) return { questionRange: '', startNum: null, endNum: null };

  const rangeMatch = raw.match(/(\d{1,2})\s*[-–—~to]+\s*(\d{1,2})/i);
  if (rangeMatch) {
    const a = parseInt(rangeMatch[1], 10);
    const b = parseInt(rangeMatch[2], 10);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b >= a && b <= 45) {
      return {
        questionRange: `${a}-${b}`,
        startNum: a,
        endNum: b,
      };
    }
  }

  const singleMatch = raw.match(/\b(\d{1,2})\b/);
  if (singleMatch) {
    const a = parseInt(singleMatch[1], 10);
    if (Number.isFinite(a) && a > 0 && a <= 45) {
      return {
        questionRange: String(a),
        startNum: a,
        endNum: a,
      };
    }
  }

  return { questionRange: '', startNum: null, endNum: null };
}

export function normalizeWordBankOptions(rawOptions: unknown): QuestionOption[] {
  if (!Array.isArray(rawOptions)) return [];
  const seen = new Map<string, QuestionOption>();

  for (const item of rawOptions) {
    if (!item) continue;
    let rawLabel = '';
    let rawText = '';

    if (typeof item === 'string') {
      const m = item.trim().match(/^([A-Za-z0-9ivxIVX]{1,5})\s*[.):\-–\s]\s*(.+)$/);
      if (m) {
        rawLabel = m[1];
        rawText = m[2];
      }
    } else if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      rawLabel = String(obj.label || obj.code || obj.letter || obj.key || '').trim();
      rawText = String(obj.text || obj.value || obj.phrase || obj.word || obj.meaning || '').trim();
    }

    const cleanLabel = rawLabel.replace(/[.):\s]+$/g, '').trim();
    const normalizedLabel =
      /^[a-z]$/i.test(cleanLabel) ? cleanLabel.toUpperCase() : cleanLabel;
    const cleanText = rawText.replace(/\s+/g, ' ').trim();

    if (!normalizedLabel || !cleanText) continue;
    const mapKey = normalizedLabel.toUpperCase();
    if (!seen.has(mapKey)) {
      seen.set(mapKey, { label: normalizedLabel, text: cleanText });
    }
  }

  const out = Array.from(seen.values());
  const hasMultiCharRoman = out.some((o) =>
    /^(?:ii|iii|iv|vi|vii|viii|ix|xi|xii)$/i.test(o.label)
  );
  if (hasMultiCharRoman) {
    return out.map((o) =>
      /^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i.test(o.label)
        ? { ...o, label: o.label.toLowerCase() }
        : o
    );
  }
  return out;
}

export function inferPassageRefForWordBank(
  rawPassageRef: unknown,
  startNum: number | null,
  endNum: number | null,
  fallbackRef: 1 | 2 | 3 = 1
): 1 | 2 | 3 {
  const refNum = startNum ?? endNum;
  if (refNum !== null && refNum > 0 && refNum <= 45) {
    if (refNum <= 13) return 1;
    if (refNum <= 26) return 2;
    return 3;
  }
  const parsed = Number(rawPassageRef);
  if (parsed === 1 || parsed === 2 || parsed === 3) return parsed;
  return fallbackRef;
}

export function normalizeWordBankList(
  rawBanks: unknown,
  fallbackPassageRef: 1 | 2 | 3 = 1,
  forceSinglePassageRef?: 1 | 2 | 3
): SharedWordBank[] {
  if (!Array.isArray(rawBanks)) return [];
  const normalized: SharedWordBank[] = [];

  for (let i = 0; i < rawBanks.length; i++) {
    const raw = rawBanks[i];
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const options = normalizeWordBankOptions(rec.options || rec.words || rec.items || rec.choices);
    if (options.length < 2) continue;

    const rangeInfo = parseQuestionRange(
      String(rec.questionRange || rec.range || rec.questions || '')
    );
    const explicitStart =
      typeof rec.startNum === 'number' && rec.startNum > 0 ? rec.startNum : rangeInfo.startNum;
    const explicitEnd =
      typeof rec.endNum === 'number' && rec.endNum >= (explicitStart || 1)
        ? rec.endNum
        : rangeInfo.endNum;
    const finalRange =
      rangeInfo.questionRange ||
      (explicitStart && explicitEnd
        ? explicitStart === explicitEnd
          ? String(explicitStart)
          : `${explicitStart}-${explicitEnd}`
        : '');

    const pRef = forceSinglePassageRef
      ? forceSinglePassageRef
      : inferPassageRefForWordBank(rec.passageRef, explicitStart, explicitEnd, fallbackPassageRef);

    const srcIdx =
      typeof rec.sourceImageIndex === 'number' && Number.isInteger(rec.sourceImageIndex)
        ? rec.sourceImageIndex
        : undefined;

    const rawTemplates = Array.isArray(rec.questionTemplates)
      ? rec.questionTemplates
      : Array.isArray(rec.templates)
      ? rec.templates
      : [];
    const questionTemplates: WordBankQuestionTemplate[] = [];
    for (const tpl of rawTemplates) {
      if (!tpl || typeof tpl !== 'object') continue;
      const tObj = tpl as Record<string, unknown>;
      const tNum = String(tObj.num || tObj.questionNum || '').trim().replace(/^(?:Câu|Question|Q)\s*/i, '');
      const tSnippet = String(tObj.textSnippet || tObj.snippet || tObj.text || '').trim();
      if (tNum && tSnippet) {
        questionTemplates.push({ num: tNum, textSnippet: tSnippet });
      }
    }

    const rawTypeHint =
      typeof rec.questionTypeHint === 'string' && rec.questionTypeHint.trim()
        ? rec.questionTypeHint.trim()
        : typeof rec.type === 'string' && rec.type.trim()
        ? rec.type.trim()
        : '';
    const titleStr = typeof rec.title === 'string' ? rec.title.trim() : '';

    // Strict guard: NEVER store single-question MCQ A-D choices, TFNG/YNNG, or Matching Information (which uses passage paragraphs A-H, not an option table) as a shared reference table
    const hintUpper = rawTypeHint.toUpperCase();
    if (
      hintUpper &&
      (hintUpper.includes('MCQ') ||
        hintUpper.includes('MULTIPLE') ||
        hintUpper.includes('TFNG') ||
        hintUpper.includes('YNNG') ||
        hintUpper.includes('TRUE') ||
        hintUpper.includes('YES') ||
        hintUpper.includes('INFO') ||
        hintUpper.includes('THÔNG TIN'))
    ) {
      continue;
    }

    if (/which\s+(?:paragraph|section)\s+contains|matching\s+info/i.test(titleStr)) {
      continue;
    }

    const isRomanTable = isRomanNumeralOptionSet(options);
    // Genuine IELTS Matching Headings ALWAYS use Roman numerals (i, ii, iii...) — reject A-F lists mislabeled as Headings!
    if ((hintUpper.includes('HEAD') || /\bheading/i.test(titleStr)) && !isRomanTable) {
      continue;
    }

    const hasTableKeywordInTitle =
      /summary|word|phrase|list\s+of|heading|researcher|scientist|people|author|historian|expert|feature|theory|organization|box/i.test(
        titleStr
      );
    const hasLongSentenceMcqOptions =
      options.length === 4 &&
      options.every((o) => /^[A-D]$/i.test(o.label)) &&
      options.filter((o) => o.text.trim().length >= 35 || /[.!?]$/.test(o.text.trim())).length >= 3;

    // Reject 4-option A-D MCQ choice blocks masquerading as a shared word/feature bank
    const looksLikeFourOptionMcq =
      options.length === 4 &&
      options.every((o) => /^[A-D]$/i.test(o.label)) &&
      (hasLongSentenceMcqOptions || (!hasTableKeywordInTitle && !hintUpper.includes('FEAT') && !hintUpper.includes('SUMMARY')));
    if (looksLikeFourOptionMcq) {
      continue;
    }

    let finalTypeHint: string = 'Summary';
    if (isRomanTable) {
      finalTypeHint = 'MatchingHeading';
    } else if (
      hintUpper.includes('FEAT') ||
      /researcher|scientist|people|author|historian|expert|theorist|study|feature|name|person|date|year/i.test(titleStr)
    ) {
      finalTypeHint = 'MatchingFeature';
    } else {
      finalTypeHint = 'Summary';
    }

    normalized.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `wb-${pRef}-${i + 1}`,
      passageRef: pRef,
      questionRange: finalRange || undefined,
      startNum: explicitStart,
      endNum: explicitEnd,
      title: titleStr || undefined,
      questionTypeHint: finalTypeHint,
      sourceImageIndex: srcIdx,
      hasIndividualQuestions:
        typeof rec.hasIndividualQuestions === 'boolean' ? rec.hasIndividualQuestions : undefined,
      questionTemplates: questionTemplates.length > 0 ? questionTemplates : undefined,
      options,
    });
  }

  return mergeWordBanks([], normalized);
}

export function isRomanNumeralLabel(val?: string | null, allowSingleUppercase = false): boolean {
  const s = String(val || '').trim();
  if (!s) return false;
  if (/^(?:ii|iii|iv|vi{1,3}|ix|x{1,2}i{0,3})$/i.test(s)) return true;
  if (/^(?:i|v|x)$/.test(s)) return true;
  if (allowSingleUppercase && /^(?:I|V|X)$/.test(s)) return true;
  return false;
}

export function isRomanNumeralOptionSet(options?: QuestionOption[] | null): boolean {
  if (!Array.isArray(options) || options.length < 2) return false;
  if (options.some((o) => /^[A-Ha-h]$/.test((o?.label || '').trim()))) {
    return false;
  }
  const hasMultiOrLowerRoman = options.some((o) => isRomanNumeralLabel(o?.label, false));
  const romanCount = options.filter((o) => isRomanNumeralLabel(o?.label, true)).length;
  return hasMultiOrLowerRoman && romanCount >= Math.max(2, Math.ceil(options.length * 0.6));
}

/**
 * Drops any candidate/cached word bank that actually copied question clue stems into its options
 * (e.g., Matching Information columns A-F filled with question statements 14-16) or violates format rules.
 */
export function filterPollutedWordBanksAgainstQuestions(
  banks: SharedWordBank[],
  questions: Array<{
    passageRef?: number;
    num?: string;
    type?: string;
    qText?: string;
    questionText?: string;
  }>
): SharedWordBank[] {
  if (!Array.isArray(banks) || banks.length === 0) return [];
  const validQs = Array.isArray(questions) ? questions : [];

  return banks.filter((bank) => {
    if (!bank || !Array.isArray(bank.options) || bank.options.length < 2) return false;
    const hintUpper = (bank.questionTypeHint || 'Summary').toUpperCase();
    if (hintUpper.includes('INFO') || hintUpper.includes('MCQ') || hintUpper.includes('TFNG') || hintUpper.includes('YNNG')) {
      return false;
    }
    if (hintUpper.includes('HEAD') && !isRomanNumeralOptionSet(bank.options)) {
      return false;
    }

    // Check if options duplicate question clue statements rather than short bank words/headings
    let overlapHits = 0;
    for (const opt of bank.options) {
      const normOpt = normalizeQuestionTextForDedup(opt.text);
      if (normOpt.length < 10) continue;
      const optTokens = Array.from(new Set(normOpt.split(/\s+/).filter((w) => w.length >= 2)));
      if (optTokens.length < 3) continue;

      const matchesAnyQ = validQs.some((q) => {
        if (q.passageRef && bank.passageRef && q.passageRef !== bank.passageRef) return false;
        const normQ = normalizeQuestionTextForDedup(q.qText || q.questionText)
          .replace(/___/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (normQ.length < 10) return false;
        if (normOpt === normQ) return true;
        if (normOpt.length >= 16 && normQ.length >= 16 && (normOpt.includes(normQ) || normQ.includes(normOpt))) {
          return true;
        }
        const qTokens = Array.from(new Set(normQ.split(/\s+/).filter((w) => w.length >= 2)));
        if (qTokens.length < 3) return false;
        const qSet = new Set(qTokens);
        let shared = 0;
        for (const tk of optTokens) {
          if (qSet.has(tk)) shared++;
        }
        return shared >= 4 && shared / Math.min(optTokens.length, qTokens.length) >= 0.78;
      });

      if (matchesAnyQ) {
        overlapHits++;
      }
    }

    if (overlapHits >= 1) {
      return false;
    }
    return true;
  });
}

export function buildWordBankSignature(bank: SharedWordBank): string {
  const optsSig = bank.options
    .map((o) => `${o.label.toUpperCase()}:${o.text.toLowerCase()}`)
    .join('|');
  return `${bank.passageRef}::${bank.questionRange || ''}::${optsSig}`;
}

export function mergeWordBanks(
  existing: SharedWordBank[],
  incoming: SharedWordBank[]
): SharedWordBank[] {
  const merged: SharedWordBank[] = [];

  const upsert = (candidate: SharedWordBank) => {
    if (!candidate || !Array.isArray(candidate.options) || candidate.options.length < 2) return;
    const candidateOptSet = new Set(
      candidate.options.map((o) => `${o.label.toUpperCase()}=${o.text.toLowerCase()}`)
    );

    const matchIdx = merged.findIndex((item) => {
      if (item.passageRef !== candidate.passageRef) return false;
      const itemHint = (item.questionTypeHint || 'Summary').toUpperCase();
      const candHint = (candidate.questionTypeHint || 'Summary').toUpperCase();
      if (itemHint !== candHint) return false;
      if (item.questionRange && candidate.questionRange && item.questionRange === candidate.questionRange) {
        return true;
      }
      let overlap = 0;
      for (const o of item.options) {
        if (candidateOptSet.has(`${o.label.toUpperCase()}=${o.text.toLowerCase()}`)) {
          overlap++;
        }
      }
      const minLen = Math.min(item.options.length, candidate.options.length);
      return minLen >= 2 && overlap >= Math.max(2, Math.ceil(minLen * 0.6));
    });

    if (matchIdx === -1) {
      merged.push({ ...candidate });
      return;
    }

    const prev = merged[matchIdx];
    const combinedOptions = normalizeWordBankOptions([...candidate.options, ...prev.options]);
    const tplMap = new Map<string, WordBankQuestionTemplate>();
    for (const t of [...(candidate.questionTemplates || []), ...(prev.questionTemplates || [])]) {
      if (t?.num && t?.textSnippet && !tplMap.has(t.num)) {
        tplMap.set(t.num, t);
      }
    }
    const mergedTemplates = Array.from(tplMap.values());
    merged[matchIdx] = {
      ...prev,
      ...candidate,
      id: prev.id || candidate.id,
      questionRange: candidate.questionRange || prev.questionRange,
      startNum: candidate.startNum ?? prev.startNum,
      endNum: candidate.endNum ?? prev.endNum,
      title: candidate.title || prev.title,
      questionTypeHint: candidate.questionTypeHint || prev.questionTypeHint,
      questionTemplates: mergedTemplates.length > 0 ? mergedTemplates : undefined,
      options: combinedOptions.length >= prev.options.length ? combinedOptions : candidate.options,
    };
  };

  existing.forEach(upsert);
  incoming.forEach(upsert);
  return merged;
}

export function extractStandaloneAnswerLetter(ans?: string | null): string | null {
  const trimmed = String(ans || '').trim();
  if (!trimmed || NON_LETTER_ANSWER_RE.test(trimmed)) return null;

  // Match "Paragraph E", "Section B"
  const paraMatch = trimmed.match(/^(?:Paragraph|Section)\s+([A-H])\b/i);
  if (paraMatch) return paraMatch[1].toUpperCase();

  // Match "H", "H.", "H)", "H (natural resources)", "H: natural resources"
  const letterMatch = trimmed.match(/^([A-Z])\s*(?:[.):,\-–·(]|$)/);
  if (letterMatch) return letterMatch[1].toUpperCase();

  const lowerSingleMatch = trimmed.match(/^([a-z])$/);
  if (lowerSingleMatch) return lowerSingleMatch[1].toUpperCase();

  const romanMatch = trimmed.match(/^(i{1,3}|iv|vi{0,3}|ix|x{1,2}i{0,3})\s*(?:[.):,\-–·(]|$)/i);
  if (romanMatch) return romanMatch[1].toLowerCase();

  return null;
}

export function resolveAnswerWithWordBank(
  rawAns?: string | null,
  options?: QuestionOption[] | null
): string {
  const trimmed = String(rawAns || '').trim();
  if (!trimmed || !Array.isArray(options) || options.length === 0) return trimmed;
  if (NON_LETTER_ANSWER_RE.test(trimmed)) return trimmed;

  const optByLabel = new Map<string, QuestionOption>();
  for (const opt of options) {
    if (opt?.label && opt?.text) {
      optByLabel.set(opt.label.trim().toUpperCase(), opt);
    }
  }

  // 1. Check if rawAns begins with a valid option label (e.g. "H", "H.", "H (natural resources)", "H: natural resources")
  const directLetter = extractStandaloneAnswerLetter(trimmed);
  if (directLetter) {
    const matched = optByLabel.get(directLetter.toUpperCase());
    if (matched) {
      const rest = trimmed
        .slice(directLetter.length)
        .replace(/^[\s.):,\-–·]+/, '')
        .trim();
      const unwrappedRest = rest.replace(/^\((.+)\)$/, '$1').trim();
      // Always replace bare label OR generic/matching label+text with canonical "LABEL (text)"
      if (
        !unwrappedRest ||
        unwrappedRest.toLowerCase() === matched.text.toLowerCase() ||
        unwrappedRest.toLowerCase().includes(matched.text.toLowerCase()) ||
        matched.text.toLowerCase().includes(unwrappedRest.toLowerCase())
      ) {
        return `${matched.label} (${matched.text})`;
      }
      // If Gemini wrote a bogus/hallucinated phrase next to the real letter, override with the real bank phrase!
      if (rest.startsWith('(') || /^[:.\-–]/.test(trimmed.slice(directLetter.length).trim())) {
        return `${matched.label} (${matched.text})`;
      }
    }
  }

  // 2. Check if rawAns equals option text directly (e.g. "natural resources" -> "H (natural resources)")
  const normalizedPlain = trimmed.toLowerCase().replace(/[.,;:!?]+$/g, '').trim();
  for (const opt of options) {
    const normOptText = opt.text.toLowerCase().replace(/[.,;:!?]+$/g, '').trim();
    if (normOptText && normalizedPlain === normOptText) {
      return `${opt.label} (${opt.text})`;
    }
  }

  return trimmed;
}

export function areAnswersEquivalent(
  userAns?: string | null,
  correctAns?: string | null,
  options?: QuestionOption[] | null
): boolean {
  if (isMissingAnswer(userAns) || isMissingAnswer(correctAns)) return false;

  const resolvedUser = resolveAnswerWithWordBank(userAns, options) || String(userAns || '').trim();
  const resolvedCorrect = resolveAnswerWithWordBank(correctAns, options) || String(correctAns || '').trim();

  const uLetter = extractStandaloneAnswerLetter(resolvedUser);
  const cLetter = extractStandaloneAnswerLetter(resolvedCorrect);
  if (uLetter && cLetter) {
    return uLetter.toUpperCase() === cLetter.toUpperCase();
  }

  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[.,;:!?()[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const nu = norm(resolvedUser);
  const nc = norm(resolvedCorrect);
  return Boolean(nu && nc && nu === nc);
}

export function inferQuestionNumberFromTemplates(
  qText?: string | null,
  matchedBank?: SharedWordBank | null
): string | null {
  if (!matchedBank?.questionTemplates || matchedBank.questionTemplates.length === 0) return null;
  const normQ = normalizeQuestionTextForDedup(qText);
  if (!normQ) return null;

  const qTokens = normQ
    .replace(/___/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (qTokens.length < 3) return null;
  const qTokenSet = new Set(qTokens);

  let bestNum: string | null = null;
  let bestScore = 0;

  for (const tpl of matchedBank.questionTemplates) {
    const normTpl = normalizeQuestionTextForDedup(tpl.textSnippet);
    if (!normTpl) continue;

    // Direct substring match (after blank normalization)
    const strippedQ = normQ.replace(/___/g, '').trim();
    const strippedTpl = normTpl.replace(/___/g, '').trim();
    if (
      strippedQ.length >= 16 &&
      strippedTpl.length >= 16 &&
      (strippedQ.includes(strippedTpl) || strippedTpl.includes(strippedQ))
    ) {
      return tpl.num;
    }

    const tplTokens = strippedTpl.split(/\s+/).filter((w) => w.length >= 2);
    if (tplTokens.length === 0) continue;
    let overlap = 0;
    for (const tk of qTokens) {
      if (tplTokens.includes(tk)) overlap++;
    }
    const ratio = overlap / Math.min(qTokenSet.size, tplTokens.length);
    if (overlap >= 4 && ratio >= 0.72 && ratio > bestScore) {
      bestScore = ratio;
      bestNum = tpl.num;
    }
  }

  return bestNum;
}

export function isGroupedMultiQuestionTextOrAnswers(q: {
  num?: string | null;
  qText?: string | null;
  questionText?: string | null;
  userAns?: string | null;
  correctAns?: string | null;
}): boolean {
  const userStr = String(q.userAns || '');
  const correctStr = String(q.correctAns || '');
  const userPairs = userStr.match(/\b\d{1,2}\s*:/g) || [];
  const correctPairs = correctStr.match(/\b\d{1,2}\s*:/g) || [];
  if (userPairs.length >= 2 || correctPairs.length >= 2) return true;

  const text = String(q.qText || q.questionText || '');
  const blankMatches = text.match(/_{3,}|\[_{2,}\]/g) || [];
  const hasRangeNum = /\d+\s*[-–—]\s*\d+/.test(String(q.num || ''));
  if (
    hasRangeNum &&
    blankMatches.length >= 2 &&
    (/complete\s+the\s+summary/i.test(text) || text.length > 220)
  ) {
    return true;
  }

  return false;
}

function parseNumberedSubAnswers(ansStr?: string | null): Map<string, string> {
  const result = new Map<string, string>();
  const raw = String(ansStr || '').trim();
  if (!raw) return result;

  const matches = Array.from(raw.matchAll(/\b(\d{1,2})\s*:\s*/g));
  if (matches.length < 2) return result;

  for (let i = 0; i < matches.length; i++) {
    const num = matches[i][1];
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? raw.length) : raw.length;
    const val = raw.slice(start, end).replace(/[;,\s]+$/g, '').trim();
    if (num && val) {
      result.set(num, val);
    }
  }
  return result;
}

/**
 * Splits a grouped multi-answer mega-card (e.g. "36: F; 37: A; 38: H; 39: B" -> "36: F; 37: A; 38: C; 39: B")
 * into ONLY the individual WRONG sub-questions, discarding sub-questions where userAns === correctAns.
 */
export function splitGroupedMultiQuestionItem<T extends Record<string, any>>(
  rawItem: T,
  banks: SharedWordBank[]
): T[] {
  if (!rawItem || typeof rawItem !== 'object') return [];
  const uStr = rawItem.userAns || rawItem.userAnswer || rawItem.studentAnswer || rawItem.studentAns || '';
  const cStr = rawItem.correctAns || rawItem.correctAnswer || rawItem.key || rawItem.answer || '';
  const qText = rawItem.questionText || rawItem.question || rawItem.qText || '';

  const uMap = parseNumberedSubAnswers(uStr);
  const cMap = parseNumberedSubAnswers(cStr);

  if (uMap.size < 2 && cMap.size < 2) {
    // If it's a mega-card with >=2 blanks and no separate answer pairs, let caller/dedup decide
    return [rawItem];
  }

  const allNums = Array.from(new Set([...uMap.keys(), ...cMap.keys()]));
  const matchedBank = findMatchingWordBankForQuestion(
    {
      num: String(rawItem.num || allNums[0] || ''),
      passageRef: Number(rawItem.passageRef) || undefined,
      type: rawItem.type || rawItem.questionType,
      qText,
      userAns: uStr,
      correctAns: cStr,
    },
    banks
  );

  // Split summary paragraph into rough blank-bearing clauses as fallback snippets
  const summaryClauses = String(qText || '')
    .replace(/^complete\s+the\s+summary[^.]*\.\s*/i, '')
    .split(/(?<=[.!?])\s+|,\s+(?:while|and)\s+/i)
    .map((s) => s.trim())
    .filter((s) => /_{2,}|\[_{2,}\]/.test(s));

  const out: T[] = [];
  allNums.forEach((subNum, idx) => {
    const subUser = uMap.get(subNum) || '';
    const subCorrect = cMap.get(subNum) || '';
    if (areAnswersEquivalent(subUser, subCorrect, matchedBank?.options)) {
      // Skip sub-question answered correctly!
      return;
    }

    const templateMatch = matchedBank?.questionTemplates?.find((t) => t.num === subNum);
    const subSnippet =
      templateMatch?.textSnippet ||
      summaryClauses[idx] ||
      qText;

    out.push({
      ...rawItem,
      num: subNum,
      questionText: subSnippet,
      qText: subSnippet,
      userAns: subUser || 'Chưa chọn',
      correctAns: subCorrect || 'Chưa rõ',
      // Force self-heal when split so Step 1/Step 2 aren't copied from the mega-card
      step1_correctExplanation: '',
      correctExplanation: '',
      step2_distractorTrap: '',
      userMistakeExplanation: '',
      counterArguments: [],
    });
  });

  return out;
}

export function sanitizeBlankPlaceholder(qText?: string | null): string {
  const raw = cleanLeadingQuestionPunctuation(qText);
  if (!raw) return '';
  return raw
    .replace(/\[\s*Answer(?:\s+[A-Z0-9/\-–,\s]+)?\s*\]/gi, '_____')
    .replace(/\[\s*[A-Z]\s*(?:\/\s*[A-Z]){1,}\s*\]/gi, '_____')
    .replace(/\[\s*_{2,}\s*\]/g, '_____')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function hasInlineMcqChoices(qText?: string | null): boolean {
  const raw = String(qText || '').trim();
  if (!raw) return false;
  // Do not mistake a hallucinated "(Options: A..., B..., C..., D...)" suffix on a fill-in-the-blank question for a real MCQ
  const hasBlank = /_{2,}|\[_{2,}\]|\[\s*Answer/i.test(raw);
  const text = hasBlank
    ? raw.replace(/\s*\((?:Options|Lựa chọn)\s*:[^)]+\)\s*$/i, '').trim()
    : raw;
  return (
    /\bA[.)]\s+[\s\S]{3,}?\bB[.)]\s+[\s\S]{3,}?\bC[.)]\s+[\s\S]{3,}/i.test(text) ||
    /\bA[.)]\s+[\s\S]{3,}?\bB[.)]\s+[\s\S]{3,}?\bD[.)]\s+/i.test(text)
  );
}

export function looksLikeCompletionOrMatchingClause(qText?: string | null): boolean {
  const raw = String(qText || '').trim();
  if (!raw || hasInlineMcqChoices(raw)) return false;
  const stripped = raw.replace(/\s*\((?:Options|Lựa chọn)\s*:[^)]+\)\s*$/i, '').trim();
  if (/_{2,}|\[?\.\.\.\]/.test(stripped)) return true;
  if (/\[\s*(?:Answer(?:\s+[A-Z0-9/\-–,\s]+)?|[A-Z]\s*\/\s*[A-Z](?:\s*\/\s*[A-Z])+)\s*\]/i.test(raw)) {
    return true;
  }
  if (/complete\s+the\s+summary/i.test(stripped)) return true;
  if (/\b(?:on|of|in|to|for|with|by|from|into|as|at|about|than|the|a|an)\s*[.,;:]?\s*$/i.test(stripped)) {
    return true;
  }
  return false;
}

export function isNonTableQuestionType(rawType?: string | null, qText?: string | null): boolean {
  if (hasInlineMcqChoices(qText)) return true;
  const t = String(rawType || '').trim().toUpperCase();
  if (!t) return false;
  if (t.includes('TFNG') || t.includes('YNNG') || t.includes('TRUE') || t.includes('YES')) {
    return true;
  }
  // Matching Information asks which paragraph A-H contains an info statement — NEVER has a shared option table
  if (t.includes('INFO') || t.includes('THÔNG TIN')) {
    return true;
  }
  if (t.includes('MCQ') || t.includes('MULTIPLE')) {
    // Allow Summary/Completion clauses misclassified as MCQ1 to heal when they have NO inline A/B/C/D options
    if (qText && looksLikeCompletionOrMatchingClause(qText)) {
      return false;
    }
    return true;
  }
  return false;
}

export function isNonSummaryQuestionType(rawType?: string | null, qText?: string | null): boolean {
  if (isNonTableQuestionType(rawType, qText)) return true;
  const t = String(rawType || '').trim().toUpperCase();
  return t.includes('MATCH');
}

export function areOptionsValidForQuestionType(
  rawType?: string | null,
  options?: QuestionOption[] | null,
  qText?: string | null
): boolean {
  if (!Array.isArray(options) || options.length < 2) return false;
  if (isNonTableQuestionType(rawType, qText)) return false;
  const t = String(rawType || '').trim().toUpperCase();
  if (t.includes('HEAD')) {
    return isRomanNumeralOptionSet(options);
  }
  return true;
}

function isBankCompatibleWithQuestion(
  bank: SharedWordBank,
  qTypeUpper: string,
  qText: string,
  userAns?: string,
  correctAns?: string
): boolean {
  const bankHint = (bank.questionTypeHint || 'Summary').toUpperCase();
  const isBankRoman = bankHint.includes('HEAD');
  const isBankFeature = bankHint.includes('FEAT');
  const isBankInfo = bankHint.includes('INFO');
  const isBankSummary = !isBankRoman && !isBankFeature && !isBankInfo;

  if (isBankInfo || qTypeUpper.includes('INFO') || qTypeUpper.includes('THÔNG TIN')) {
    return false;
  }

  if (isBankRoman) {
    if (!isRomanNumeralOptionSet(bank.options)) return false;
    return (
      isRomanNumeralLabel(extractStandaloneAnswerLetter(userAns), true) ||
      isRomanNumeralLabel(extractStandaloneAnswerLetter(correctAns), true) ||
      /^(?:Paragraph|Section)\s+[A-Z]\b/i.test(qText)
    );
  }

  if (isBankFeature) {
    if (
      qTypeUpper.includes('SUMMARY') ||
      qTypeUpper.includes('HEAD') ||
      qTypeUpper.includes('TFNG') ||
      qTypeUpper.includes('YNNG') ||
      qTypeUpper.includes('INFO')
    ) {
      return false;
    }
    return true;
  }

  if (isBankSummary) {
    if (qTypeUpper.includes('HEAD') || qTypeUpper.includes('FEAT') || qTypeUpper.includes('INFO')) {
      return false;
    }
    // Misclassified MCQ1 without inline choices MUST look like a completion blank/clause
    if (qTypeUpper.includes('MCQ') && !looksLikeCompletionOrMatchingClause(qText)) {
      const labelSet = new Set(bank.options.map((o) => o.label.toUpperCase()));
      const uL = extractStandaloneAnswerLetter(userAns);
      const cL = extractStandaloneAnswerLetter(correctAns);
      if (!(uL && labelSet.has(uL.toUpperCase())) && !(cL && labelSet.has(cL.toUpperCase()))) {
        return false;
      }
    }
    return true;
  }

  return true;
}

function extractInlineMcqOptionText(qText: string, letter: string): string | null {
  if (!qText || !letter) return null;
  const upperLetter = letter.toUpperCase();
  const re = new RegExp(
    `(?:^|\\s)${upperLetter}[.)]\\s+([\\s\\S]+?)(?=\\s+[B-D][.)]\\s+|$)`,
    'i'
  );
  const m = qText.match(re);
  if (!m || !m[1]) return null;
  const cleaned = m[1].replace(/\s+/g, ' ').trim();
  return cleaned.length >= 3 ? cleaned : null;
}

export function findMatchingWordBankForQuestion(
  q: {
    num?: string;
    passageRef?: number;
    type?: string;
    qText?: string;
    questionText?: string;
    userAns?: string;
    correctAns?: string;
    options?: QuestionOption[];
  },
  banks: SharedWordBank[]
): SharedWordBank | null {
  if (!Array.isArray(banks) || banks.length === 0) return null;

  const rawText = String(q.qText || q.questionText || '').trim();
  const text = sanitizeBlankPlaceholder(rawText);
  const typeUpper = String(q.type || '').toUpperCase();

  // Strictly block TFNG, YNNG, questions with inline A/B/C/D options, and real non-blank MCQs
  if (hasInlineMcqChoices(rawText) || isNonTableQuestionType(typeUpper, rawText)) {
    return null;
  }

  const qNumInt = (() => {
    const raw = String(q.num || '').trim();
    if (/^\d{1,2}$/.test(raw)) return parseInt(raw, 10);
    const m = raw.match(/\b(\d{1,2})\b/);
    return m ? parseInt(m[1], 10) : null;
  })();

  const qRange = parseQuestionRange(q.num);

  // 1. Exact numeric range match (strongest signal across Summary, MatchingHeading, MatchingFeature, MatchingInfo)
  if (qNumInt !== null && qRange.startNum === qRange.endNum) {
    const exactNumMatches = banks.filter(
      (b) =>
        typeof b.startNum === 'number' &&
        typeof b.endNum === 'number' &&
        qNumInt >= b.startNum &&
        qNumInt <= b.endNum &&
        isBankCompatibleWithQuestion(b, typeUpper, rawText, q.userAns, q.correctAns)
    );
    if (exactNumMatches.length === 1) return exactNumMatches[0];
    if (exactNumMatches.length > 1) {
      const samePassage = exactNumMatches.find((b) => b.passageRef === q.passageRef);
      return samePassage || exactNumMatches[0];
    }
    // If question has a concrete single number (e.g. 28) and banks have explicit ranges (36-40) that DO NOT contain 28, never attach!
    const allBanksHaveRanges = banks.every(
      (b) => typeof b.startNum === 'number' && typeof b.endNum === 'number'
    );
    if (allBanksHaveRanges) {
      return null;
    }
  }

  if (qRange.startNum !== null && qRange.endNum !== null && qRange.endNum > qRange.startNum) {
    const rangeMatch = banks.find(
      (b) =>
        typeof b.startNum === 'number' &&
        typeof b.endNum === 'number' &&
        Math.max(qRange.startNum!, b.startNum) <= Math.min(qRange.endNum!, b.endNum) &&
        isBankCompatibleWithQuestion(b, typeUpper, rawText, q.userAns, q.correctAns)
    );
    if (rangeMatch) return rangeMatch;
  }

  // 2. Fallback match for unnumbered / cropped questions matching shared table anatomy
  const looksLikeTableFormatQuestion =
    typeUpper.includes('SUMMARY') ||
    typeUpper.includes('MATCH') ||
    typeUpper === 'SENTENCE' ||
    typeUpper === 'SENTENCE COMPLETION' ||
    looksLikeCompletionOrMatchingClause(rawText);

  if (!looksLikeTableFormatQuestion) {
    return null;
  }

  const candidatePool = q.passageRef
    ? banks.filter((b) => b.passageRef === q.passageRef)
    : banks;

  const userLetter = extractStandaloneAnswerLetter(q.userAns);
  const correctLetter = extractStandaloneAnswerLetter(q.correctAns);

  let bestBank: SharedWordBank | null = null;
  let bestScore = 0;

  for (const bank of candidatePool.length > 0 ? candidatePool : banks) {
    // Reject if concrete single question number falls strictly outside this bank's explicit range
    if (
      qNumInt !== null &&
      qRange.startNum === qRange.endNum &&
      typeof bank.startNum === 'number' &&
      typeof bank.endNum === 'number' &&
      (qNumInt < bank.startNum || qNumInt > bank.endNum)
    ) {
      continue;
    }

    if (!isBankCompatibleWithQuestion(bank, typeUpper, rawText, q.userAns, q.correctAns)) {
      continue;
    }

    const labelSet = new Set(bank.options.map((o) => o.label.toUpperCase()));
    let score = 0;

    if (q.passageRef && bank.passageRef === q.passageRef) score += 2;
    if (looksLikeCompletionOrMatchingClause(rawText)) score += 2;
    if (typeUpper.includes('SUMMARY') || typeUpper.includes('MATCH')) score += 2;

    if (userLetter && labelSet.has(userLetter.toUpperCase())) score += 2;
    if (correctLetter && labelSet.has(correctLetter.toUpperCase())) score += 2;
    const hasLetterFormatMatch = Boolean(
      (userLetter && labelSet.has(userLetter.toUpperCase())) ||
        (correctLetter && labelSet.has(correctLetter.toUpperCase()))
    );

    const combinedQAndAns = `${text} ${q.userAns || ''} ${q.correctAns || ''}`.toLowerCase();
    let phraseMatchCount = 0;
    for (const opt of bank.options) {
      if (opt.text.length >= 4 && combinedQAndAns.includes(opt.text.toLowerCase())) {
        phraseMatchCount++;
        score += 3;
      }
    }

    // Require either a matching bank letter/numeral or phrase match
    if (!hasLetterFormatMatch && phraseMatchCount === 0) {
      continue;
    }

    if (score >= 4 && score > bestScore) {
      bestScore = score;
      bestBank = bank;
    }
  }

  return bestBank;
}

export function isBogusLetterOnlyQuestionNumber(rawNum?: string | number | null): boolean {
  const s = String(rawNum ?? '').trim();
  if (!s) return true;
  if (/^[A-Za-z]$/.test(s)) return true;
  if (/^(?:Câu|Q(?:uestion)?)\s*[A-Za-z]$/i.test(s)) return true;
  if (/^(?:N\/A|null|undefined|\?|-)$/i.test(s)) return true;
  return false;
}

export function sanitizeExtractedQuestionNumber(
  rawNum: unknown,
  opts: {
    qText?: string;
    userAns?: string;
    correctAns?: string;
    matchedBank?: SharedWordBank | null;
    fallbackIndex?: number;
  }
): string {
  const rawStr = String(rawNum ?? '').trim();
  const isRange = /\d+\s*[-–—]\s*\d+/.test(rawStr);
  const templateNum = inferQuestionNumberFromTemplates(opts.qText, opts.matchedBank);
  if (templateNum && (isBogusLetterOnlyQuestionNumber(rawStr) || isRange || !/\d/.test(rawStr))) {
    return templateNum;
  }

  const hasDigit = /\d/.test(rawStr);

  if (rawStr && !isBogusLetterOnlyQuestionNumber(rawStr) && hasDigit) {
    // Strip prefixes like "Câu " or "Question " while preserving ranges like "36-40"
    const cleaned = rawStr.replace(/^(?:Câu|Questions?|Q)\s*/i, '').trim();
    if (cleaned) return cleaned;
  }

  const text = String(opts.qText || '').trim();
  if (text) {
    const leadingNum = text.match(/^(?:Questions?|Câu|Q)?\s*(\d{1,2})\s*[.):\-–\s]/i);
    if (leadingNum) {
      const n = parseInt(leadingNum[1], 10);
      if (n > 0 && n <= 45) return String(n);
    }
    const inlineQNum = text.match(/\b(?:Question|Câu)\s*(\d{1,2})\b/i);
    if (inlineQNum) {
      const n = parseInt(inlineQNum[1], 10);
      if (n > 0 && n <= 45) return String(n);
    }
  }

  if (templateNum) return templateNum;

  if (opts.matchedBank) {
    if (opts.matchedBank.questionRange) return opts.matchedBank.questionRange;
    if (opts.matchedBank.startNum && opts.matchedBank.endNum) {
      return `${opts.matchedBank.startNum}-${opts.matchedBank.endNum}`;
    }
  }

  if (!isBogusLetterOnlyQuestionNumber(rawStr)) {
    return rawStr;
  }

  return String((opts.fallbackIndex ?? 0) + 1);
}

/**
 * Strips bogus "(Options: A. ..., B. ..., C. ..., D. ...)" hallucinated by extraction models
 * when a cropped blank question actually uses a shared Word Bank table.
 */
export function stripHallucinatedMcqOptionsSuffix(
  qText: string,
  validOptions?: QuestionOption[] | null
): string {
  const text = String(qText || '').trim();
  if (!text || !Array.isArray(validOptions) || validOptions.length === 0) return text;

  const optSuffixMatch = text.match(/\s*\((?:Options|Lựa chọn)\s*:\s*([^)]+)\)\s*$/i);
  if (!optSuffixMatch) return text;

  const suffixBody = optSuffixMatch[1].toLowerCase();
  const validMatchesCount = validOptions.filter(
    (o) => o.text.length >= 3 && suffixBody.includes(o.text.toLowerCase())
  ).length;

  // Strip the trailing "(Options: ...)" block whenever a shared word bank is attached
  // (it was either hallucinated or redundant once rendered in the word bank box)
  if (validMatchesCount === 0 || validOptions.length >= 4) {
    return text.slice(0, optSuffixMatch.index).trim();
  }

  return text;
}

/**
 * Deterministic anatomy-based IELTS Reading question classifier.
 * Infers the true IELTS format from question structure, answer format, and matched bank
 * regardless of screenshot layout (matrix grid, input boxes, dropdowns, cropped stems).
 */
export function classifyQuestionTypeByAnatomy(
  q: {
    type?: string | null;
    qText?: string | null;
    questionText?: string | null;
    userAns?: string | null;
    correctAns?: string | null;
  },
  matchedBank?: SharedWordBank | null
): string {
  const rawLead = cleanLeadingQuestionPunctuation(q.qText || q.questionText || '');
  const cleanedText = sanitizeBlankPlaceholder(rawLead);
  const rawType = String(q.type || '').trim();
  const upperRaw = rawType.toUpperCase();

  const uNorm = normalizeAnswerPlaceholder(q.userAns, '').trim();
  const cNorm = normalizeAnswerPlaceholder(q.correctAns, '').trim();
  const uUpper = uNorm.toUpperCase();
  const cUpper = cNorm.toUpperCase();

  // 1. Inline Multiple Choice A/B/C/D printed inside question text -> ALWAYS MCQ1
  if (hasInlineMcqChoices(rawLead)) {
    return 'MCQ1';
  }

  // 2. Answer-driven TFNG / YNNG detection
  const isTrueFalseAns = /^(?:TRUE|FALSE)$/i.test(uNorm) || /^(?:TRUE|FALSE)$/i.test(cNorm);
  if (isTrueFalseAns) return 'TFNG';
  const isYesNoAns = /^(?:YES|NO)$/i.test(uNorm) || /^(?:YES|NO)$/i.test(cNorm);
  if (isYesNoAns) return 'YNNG';
  if (
    upperRaw === 'YNNG' ||
    upperRaw === 'YNG' ||
    upperRaw.includes('YES') ||
    upperRaw.includes('Y/N/NG') ||
    /\bNO\b/.test(upperRaw)
  ) {
    return 'YNNG';
  }
  if (
    upperRaw === 'TFNG' ||
    upperRaw.includes('TRUE') ||
    upperRaw.includes('FALSE') ||
    upperRaw.includes('T/F/NG')
  ) {
    return 'TFNG';
  }

  // 3. Valid matched SharedWordBank dictates Summary / MatchingHeading / MatchingFeature
  if (matchedBank?.questionTypeHint === 'MatchingHeading' && isRomanNumeralOptionSet(matchedBank.options)) {
    return 'MatchingHeading';
  }
  if (matchedBank?.questionTypeHint === 'MatchingFeature') {
    return 'MatchingFeature';
  }
  if (matchedBank?.questionTypeHint === 'Summary') {
    return 'Summary';
  }

  const uLetter = extractStandaloneAnswerLetter(uNorm);
  const cLetter = extractStandaloneAnswerLetter(cNorm);
  const isSingleLetterAns = (l: string | null) => Boolean(l && /^[A-K]$/i.test(l));

  // 4. Completion blank / unfinished clause -> Summary / Sentence / ShortAnswer
  if (looksLikeCompletionOrMatchingClause(rawLead)) {
    if (upperRaw.includes('SHORT')) return 'ShortAnswer';
    if (upperRaw.includes('SENTENCE') && !isSingleLetterAns(uLetter) && !isSingleLetterAns(cLetter)) {
      return 'Sentence';
    }
    if (
      upperRaw.includes('SUMMARY') ||
      upperRaw.includes('MCQ') ||
      isSingleLetterAns(uLetter) ||
      isSingleLetterAns(cLetter)
    ) {
      return 'Summary';
    }
    return rawType || 'Summary';
  }

  // 5. Genuine Matching Headings MUST have Roman numerals (i..xii) OR a "Paragraph X / Section X" prompt
  const isRomanAns = (ans: string, letter: string | null) =>
    isRomanNumeralLabel(ans.replace(/\s*\([^)]*\)\s*$/, '').trim(), false) ||
    Boolean(letter && /^(?:i|ii|iii|iv|v|vi{1,3}|ix|x{1,2}i{0,3})$/.test(letter));
  const looksLikeParagraphHeadingPrompt =
    /^(?:Paragraph|Section)\s+[A-Z]\b/i.test(cleanedText) ||
    /\b(?:choose\s+the\s+(?:correct\s+)?heading|list\s+of\s+headings)\b/i.test(cleanedText);
  if (isRomanAns(uNorm, uLetter) || isRomanAns(cNorm, cLetter) || looksLikeParagraphHeadingPrompt) {
    return 'MatchingHeading';
  }

  // 6. Explicit Matching Information
  if (upperRaw.includes('INFO') || upperRaw.includes('THÔNG TIN')) {
    return 'MatchingInfo';
  }

  // 7. Paragraph reference in answers ("Paragraph E") -> MatchingInfo
  if (/\bParagraph\s+[A-H]\b/i.test(uNorm) || /\bParagraph\s+[A-H]\b/i.test(cNorm)) {
    return 'MatchingInfo';
  }

  // 8. Matching Features (explicitly feature/researcher/date when not paragraph letters)
  if (upperRaw.includes('FEAT') || upperRaw.includes('NAME') || upperRaw.includes('ĐỐI TƯỢNG')) {
    return 'MatchingFeature';
  }

  // 9. Misclassified MatchingHeading whose answers are uppercase A-H (e.g. Q15 "a recognition that...", E -> F) -> MatchingInfo!
  if (upperRaw.includes('HEAD') || upperRaw.includes('TIÊU ĐỀ')) {
    return 'MatchingInfo';
  }

  // 10. MCQ1 vs MatchingInfo without inline A/B/C/D options:
  //     IELTS single-choice MCQ1 only uses A-D; E-H letters on non-blank statements indicate MatchingInfo!
  if (upperRaw.includes('MCQ') || upperRaw.includes('MULTIPLE') || upperRaw.includes('CHOICE')) {
    if ((uLetter && /^[E-H]$/i.test(uLetter)) || (cLetter && /^[E-H]$/i.test(cLetter))) {
      return 'MatchingInfo';
    }
    return 'MCQ1';
  }

  if (upperRaw.includes('SUMMARY') || upperRaw.includes('TÓM TẮT')) return 'Summary';
  if (upperRaw.includes('SENTENCE') || upperRaw.includes('HOÀN THÀNH CÂU')) return 'Sentence';
  if (upperRaw.includes('SHORT') || upperRaw.includes('NGẮN')) return 'ShortAnswer';

  // Non-blank statement with paragraph-letter answers (A-H) and no bank -> MatchingInfo
  if (
    (uLetter && /^[A-H]$/i.test(uLetter)) ||
    (cLetter && /^[A-H]$/i.test(cLetter))
  ) {
    return 'MatchingInfo';
  }

  if (uUpper === 'NOT GIVEN' || cUpper === 'NOT GIVEN') {
    return 'TFNG';
  }

  return rawType || 'TFNG';
}

export function inferQuestionTypeWithWordBank(
  rawType: string | undefined,
  qText: string,
  matchedBank?: SharedWordBank | null
): string {
  return classifyQuestionTypeByAnatomy({ type: rawType, qText }, matchedBank);
}

export function formatWordBankPromptContext(
  input?: QuestionOption[] | SharedWordBank[] | null
): string {
  if (!Array.isArray(input) || input.length === 0) return '';

  // Detect whether input is QuestionOption[] or SharedWordBank[]
  const first = input[0] as any;
  if (first && typeof first.label === 'string' && typeof first.text === 'string') {
    const opts = input as QuestionOption[];
    const rows = opts.map((o) => `  - ${o.label}: ${o.text}`).join('\n');
    return `\nBẢNG TỪ / LỰA CHỌN ĐI KÈM CHÍNH THỨC (DÙNG ĐỂ ĐỐI CHIẾU CHÍNH XÁC):\n${rows}\n⚠️ QUY TẮC BẮT BUỘC: Đối chiếu chữ cái đáp án (A, B, C, H...) trực tiếp với từ/cụm từ thật trong bảng trên; TUYỆT ĐỐI KHÔNG tự bịa lựa chọn khác ngoài bảng này.\n`;
  }

  const banks = input as SharedWordBank[];
  const sections = banks
    .filter(
      (b) =>
        Array.isArray(b.options) &&
        b.options.length > 0 &&
        !(b.questionTypeHint || '').toUpperCase().includes('INFO')
    )
    .map((b, idx) => {
      const header = [
        `Bảng #${idx + 1}`,
        `Passage ${b.passageRef}`,
        b.questionRange ? `Questions ${b.questionRange}` : '',
        b.title || '',
        b.questionTypeHint ? `Dạng bài bắt buộc: ${b.questionTypeHint}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const rows = b.options.map((o) => `  - ${o.label}: ${o.text}`).join('\n');
      return `[${header}]\n${rows}`;
    });

  if (sections.length === 0) return '';

  return `\nNGỮ LIỆU BẢNG ĐÁP ÁN CHUNG ĐÃ LƯU THEO DẠNG BÀI (WORD BANK / LIST OF OPTIONS):\n${sections.join('\n\n')}\n⚠️ QUY TẮC ĐỐI CHIẾU BẮT BUỘC KHI GẶP CÂU HỎI CHỤP LẺ / KHUYẾT BẢNG:\n- Nếu ảnh câu hỏi thuộc đúng dạng bài và khoảng câu của một bảng ở trên (VD Summary A–H, List of Headings i–x, Matching Features A–F), PHẢI tra ĐÚNG bảng tương ứng ở trên (CẤM tự nhớ nhầm nghĩa chữ cái khác!).\n- KHÔNG BAO GIỜ áp dụng bảng này cho câu Trắc nghiệm MCQ1 (có 4 lựa chọn A/B/C/D in ngay dưới câu hỏi), câu TFNG / YNNG, hoặc câu Matching Information (cột đoạn văn A–H).\n- Chữ cái nằm trong ô trả lời đỏ/xanh (VD: [H], [B]) LÀ ĐÁP ÁN HỌC VIÊN CHỌN (VD: userAns = "B (social conflict)"), KHÔNG PHẢI số thứ tự câu hỏi ("num") và KHÔNG ĐƯỢC ghi "[Answer A/B/C/D]" vào câu hỏi — hãy ghi chỗ trống là "_____"!\n- Gán ĐÚNG "type" theo dạng của bảng (VD: "Summary", "MatchingHeading", "MatchingFeature"). CẤM gán "MCQ1" cho câu điền chỗ trống Summary!\n`;
}

function stripBogusBankParentheticalFromLetter(
  norm: string,
  banks: SharedWordBank[],
  stripAnyNonParagraphParen: boolean
): string {
  const paraOnlyMatch = norm.match(/^(?:Paragraph|Section)\s+([A-H])$/i);
  if (paraOnlyMatch) {
    return paraOnlyMatch[1].toUpperCase();
  }
  const parenMatch = norm.match(/^([A-Z])\s*\(([^)]+)\)$/i);
  if (parenMatch) {
    const phr = parenMatch[2].trim();
    const phrLower = phr.toLowerCase();
    if (stripAnyNonParagraphParen && !/^paragraph\s+[a-h]$/i.test(phrLower)) {
      return parenMatch[1].toUpperCase();
    }
    if (banks.length > 0) {
      const cameFromBank = banks.some((b) =>
        b.options.some((o) => o.text.toLowerCase() === phrLower)
      );
      if (cameFromBank) {
        return parenMatch[1].toUpperCase();
      }
    }
  }
  return norm;
}

export function applyWordBankToExtractedQuestion(
  q: IELTSQuestion,
  banks: SharedWordBank[],
  fallbackIndex = 0
): IELTSQuestion {
  const rawLead = cleanLeadingQuestionPunctuation(q.qText || '');
  const sanitizedLead = sanitizeBlankPlaceholder(rawLead);
  const isInlineMcq = hasInlineMcqChoices(rawLead);
  const preliminaryAnatomyType = classifyQuestionTypeByAnatomy({
    ...q,
    qText: rawLead,
  });

  // If this question is genuine inline MCQ, TFNG/YNNG, non-blank MCQ1, or MatchingInfo:
  // NEVER attach a shared table — and heal any polluted options/type/answer phrases!
  if (
    isInlineMcq ||
    preliminaryAnatomyType === 'MatchingInfo' ||
    isNonTableQuestionType(preliminaryAnatomyType, rawLead)
  ) {
    const cleanType = isInlineMcq ? 'MCQ1' : preliminaryAnatomyType;

    const healNonBankAnswer = (rawAns: string | undefined, fallback: string): string => {
      const norm = normalizeAnswerPlaceholder(rawAns, '');
      if (!norm) return fallback;
      const letter = extractStandaloneAnswerLetter(norm);
      if (isInlineMcq && letter && /^[A-D]$/i.test(letter)) {
        const inlineText = extractInlineMcqOptionText(sanitizedLead, letter);
        if (inlineText) {
          return `${letter.toUpperCase()} (${inlineText})`;
        }
        return letter.toUpperCase();
      }
      return stripBogusBankParentheticalFromLetter(
        norm,
        banks,
        cleanType === 'MatchingInfo'
      );
    };

    return {
      ...q,
      type: cleanType,
      qText: sanitizedLead,
      options: undefined,
      userAns: healNonBankAnswer(q.userAns, 'Chưa chọn'),
      correctAns: healNonBankAnswer(q.correctAns, 'Chưa rõ'),
    };
  }

  const matchedBank = findMatchingWordBankForQuestion(
    { ...q, type: preliminaryAnatomyType, qText: rawLead },
    banks
  );
  const resolvedType = classifyQuestionTypeByAnatomy(
    { ...q, type: preliminaryAnatomyType, qText: sanitizedLead },
    matchedBank
  );

  const options = matchedBank
    ? matchedBank.options
    : areOptionsValidForQuestionType(resolvedType, q.options, rawLead)
    ? q.options
    : undefined;

  const cleanedQText = stripHallucinatedMcqOptionsSuffix(sanitizedLead, options);

  const fixedNum = sanitizeExtractedQuestionNumber(q.num, {
    qText: cleanedQText,
    userAns: q.userAns,
    correctAns: q.correctAns,
    matchedBank,
    fallbackIndex,
  });

  const normUserRaw = normalizeAnswerPlaceholder(q.userAns, '');
  const normCorrectRaw = normalizeAnswerPlaceholder(q.correctAns, '');
  const resolvedUserAns = normUserRaw
    ? options
      ? resolveAnswerWithWordBank(normUserRaw, options)
      : stripBogusBankParentheticalFromLetter(normUserRaw, banks, resolvedType === 'MatchingInfo')
    : 'Chưa chọn';
  const resolvedCorrectAns = normCorrectRaw
    ? options
      ? resolveAnswerWithWordBank(normCorrectRaw, options)
      : stripBogusBankParentheticalFromLetter(normCorrectRaw, banks, resolvedType === 'MatchingInfo')
    : 'Chưa rõ';

  return {
    ...q,
    num: fixedNum,
    type: resolvedType,
    qText: cleanedQText,
    options: options && options.length > 0 ? options : undefined,
    userAns: resolvedUserAns || 'Chưa chọn',
    correctAns: resolvedCorrectAns || 'Chưa rõ',
  };
}

/**
 * Reconstructs SharedWordBank entries from saved questions (e.g. when reopening a saved test)
 * without requiring extra Firestore top-level fields.
 */
export function extractSharedWordBanksFromQuestions(
  questions: IELTSQuestion[]
): SharedWordBank[] {
  if (!Array.isArray(questions) || questions.length === 0) return [];
  const rawBanks: SharedWordBank[] = [];

  for (const q of questions) {
    if (
      !q ||
      !areOptionsValidForQuestionType(q.type, q.options, q.qText)
    ) {
      continue;
    }
    const qRange = parseQuestionRange(q.num);
    const pRef = inferPassageRefForWordBank(q.passageRef, qRange.startNum, qRange.endNum, 1);
    rawBanks.push({
      passageRef: pRef,
      questionRange: qRange.questionRange || undefined,
      startNum: qRange.startNum,
      endNum: qRange.endNum,
      questionTypeHint: q.type || 'Summary',
      options: q.options!,
    });
  }

  const normalized = normalizeWordBankList(rawBanks, 1);
  return filterPollutedWordBanksAgainstQuestions(normalized, questions);
}
