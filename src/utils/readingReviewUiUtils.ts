import type { IELTSQuestion, QuestionOption } from '../types';
import { getCleanCounterArguments, getPassageRefFromQuestionNumber } from './questionAnalysisUtils';
import { normalizeAnswerPlaceholder, sanitizeBlankPlaceholder } from './wordBankUtils';

export interface ParsedMcqResult {
  stem: string;
  choices: QuestionOption[];
}

/**
 * Splits an inline Multiple Choice questionText such as:
 * "What does the writer say about musicals? A. Sequels receive... B. Musicals can be... C. ... D. ..."
 * into a clean question stem and structured A/B/C/D choices.
 */
export function parseMcqStemAndOptions(
  qText?: string | null,
  fallbackOptions?: QuestionOption[] | null
): ParsedMcqResult {
  const raw = String(qText || '').trim();
  if (!raw) {
    return {
      stem: '',
      choices: Array.isArray(fallbackOptions) ? fallbackOptions : [],
    };
  }

  // Match sequential choice markers A. / A) ... B. / B) ... C. / C) ... (and optional D, E, F)
  const markerRe = /(?:^|\s|\n)([A-F])\s*[.)]\s+(?=\S)/g;
  const matches: Array<{ label: string; markerStart: number; textStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(raw)) !== null) {
    const leadingOffset = m[0].search(/[A-F]/);
    matches.push({
      label: m[1].toUpperCase(),
      markerStart: (m.index ?? 0) + Math.max(0, leadingOffset),
      textStart: (m.index ?? 0) + m[0].length,
    });
  }

  // Locate a strictly ascending A -> B -> C sequence
  let seqStartIdx = -1;
  for (let i = 0; i < matches.length; i++) {
    if (matches[i].label !== 'A') continue;
    const expected = ['A', 'B', 'C', 'D', 'E', 'F'];
    const chain: typeof matches = [matches[i]];
    let nextCodeIdx = 1;
    for (let j = i + 1; j < matches.length && nextCodeIdx < expected.length; j++) {
      if (matches[j].label === expected[nextCodeIdx]) {
        chain.push(matches[j]);
        nextCodeIdx++;
      }
    }
    if (chain.length >= 3) {
      seqStartIdx = i;
      const stem = raw.slice(0, chain[0].markerStart).trim();
      const choices: QuestionOption[] = chain.map((entry, idx) => {
        const endPos = idx + 1 < chain.length ? chain[idx + 1].markerStart : raw.length;
        return {
          label: entry.label,
          text: raw.slice(entry.textStart, endPos).replace(/\s+/g, ' ').trim(),
        };
      });
      return { stem, choices };
    }
  }

  if (seqStartIdx === -1 && Array.isArray(fallbackOptions) && fallbackOptions.length >= 2) {
    return { stem: raw, choices: fallbackOptions };
  }

  return { stem: raw, choices: [] };
}

export interface TextHighlightSegment {
  text: string;
  highlightIndex: number | null;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractKeywordTokens(keywordStr?: string | null): string[] {
  const raw = String(keywordStr || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/[,;|↔→/\n]+|\s+vs\.?\s+|\s+=\s+/i)
    .map((p) => p.replace(/^["'“”`]+|["'“”`]+$/g, '').trim())
    .filter((p) => p.length >= 3);

  // Deduplicate case-insensitively and sort longest first so multi-word phrases win
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(p);
    }
  }
  return unique.sort((a, b) => b.length - a.length).slice(0, 8);
}

/**
 * Splits a question or short text into plain and highlighted segments based on kwQ/kwP phrases.
 * Produces safe React text chunks without HTML injection.
 */
export function splitTextHighlightSegments(
  text?: string | null,
  keywordString?: string | null
): TextHighlightSegment[] {
  const src = String(text || '');
  if (!src) return [];

  const tokens = extractKeywordTokens(keywordString);
  if (tokens.length === 0) return [{ text: src, highlightIndex: null }];

  const lowerSrc = src.toLowerCase();
  const spans: Array<{ start: number; end: number; kwIdx: number }> = [];

  tokens.forEach((tok, kwIdx) => {
    const escaped = escapeRegExp(tok);
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(src)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = spans.some((s) => Math.max(s.start, start) < Math.min(s.end, end));
      if (!overlaps) {
        spans.push({ start, end, kwIdx });
      }
      if (match[0].length === 0) break;
    }

    // Fallback substring match if punctuation/apostrophe broke \b boundary
    if (!spans.some((s) => s.kwIdx === kwIdx)) {
      const subIdx = lowerSrc.indexOf(tok.toLowerCase());
      if (subIdx !== -1) {
        const end = subIdx + tok.length;
        const overlaps = spans.some((s) => Math.max(s.start, subIdx) < Math.min(s.end, end));
        if (!overlaps) {
          spans.push({ start: subIdx, end, kwIdx });
        }
      }
    }
  });

  if (spans.length === 0) return [{ text: src, highlightIndex: null }];

  spans.sort((a, b) => a.start - b.start);
  const segments: TextHighlightSegment[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start > cursor) {
      segments.push({ text: src.slice(cursor, sp.start), highlightIndex: null });
    }
    segments.push({ text: src.slice(sp.start, sp.end), highlightIndex: sp.kwIdx });
    cursor = sp.end;
  }
  if (cursor < src.length) {
    segments.push({ text: src.slice(cursor), highlightIndex: null });
  }
  return segments;
}

export interface PassageParagraphSegment {
  text: string;
  isEvidence: boolean;
  isKeyword: boolean;
}

export interface LocatedPassageParagraph {
  id: string;
  index: number;
  label?: string;
  text: string;
  isMatched: boolean;
  segments: PassageParagraphSegment[];
}

export interface LocatedPassageDocument {
  title?: string;
  subtitle?: string;
  paragraphs: LocatedPassageParagraph[];
  matchedParagraphId: string | null;
}

function normalizeForMatch(s: string): string {
  return s
    .replace(/[“”"'‘’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenizeContentWords(s: string): string[] {
  return normalizeForMatch(s)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/**
 * Formats raw passage text into readable paragraphs and locates the best matching evidence
 * span for `evidenceQuote` and `kwP`, enabling smooth auto-scroll & in-passage highlighting.
 */
export function locateEvidenceInPassage(
  passageText?: string | null,
  evidenceQuote?: string | null,
  kwP?: string | null,
  highlightEnabled: boolean = true
): LocatedPassageDocument {
  const raw = String(passageText || '').replace(/\r\n/g, '\n').trim();
  if (!raw) {
    return { paragraphs: [], matchedParagraphId: null };
  }

  // Split into non-empty blocks (prefer double newlines; fall back to single newlines if single-spaced paste)
  let rawBlocks = raw
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (rawBlocks.length === 1 && raw.includes('\n')) {
    const lineBlocks = raw
      .split(/\n+/)
      .map((b) => b.trim())
      .filter(Boolean);
    if (lineBlocks.length > 1) {
      rawBlocks = lineBlocks;
    }
  }

  let title: string | undefined;
  let subtitle: string | undefined;
  let bodyStartIdx = 0;

  if (rawBlocks.length >= 2 && rawBlocks[0].length <= 90 && !/[.!?]$/.test(rawBlocks[0]) && !/^\[?[A-H]\]?\s+/.test(rawBlocks[0])) {
    title = rawBlocks[0];
    bodyStartIdx = 1;
    if (
      rawBlocks.length >= 3 &&
      rawBlocks[1].length <= 120 &&
      !/[.!?]$/.test(rawBlocks[1]) &&
      !/^\[?[A-H]\]?\s+/.test(rawBlocks[1])
    ) {
      subtitle = rawBlocks[1];
      bodyStartIdx = 2;
    }
  }

  const bodyBlocks = rawBlocks.slice(bodyStartIdx);
  const cleanQuote = String(evidenceQuote || '').replace(/^["'“”\s]+|["'“”\s]+$/g, '').trim();
  const quoteParts = cleanQuote
    .split(/\s*(?:\.{3,}|…)\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 8);
  const kwTokens = extractKeywordTokens(kwP);

  // Score each paragraph to identify the single best evidence paragraph
  let bestParaIdx = -1;
  let bestParaScore = 0;

  const quoteTokens = tokenizeContentWords(cleanQuote);
  const kwWordTokens = tokenizeContentWords(kwP || '');

  bodyBlocks.forEach((block, idx) => {
    const normBlock = normalizeForMatch(block);
    let score = 0;

    for (const qp of quoteParts.length > 0 ? quoteParts : cleanQuote ? [cleanQuote] : []) {
      const normQp = normalizeForMatch(qp);
      if (normQp.length >= 8 && normBlock.includes(normQp)) {
        score += 100 + normQp.length;
      }
    }

    if (score === 0 && quoteTokens.length >= 3) {
      const blockTokenSet = new Set(tokenizeContentWords(block));
      let hits = 0;
      for (const tk of quoteTokens) {
        if (blockTokenSet.has(tk)) hits++;
      }
      const ratio = hits / quoteTokens.length;
      if (hits >= 3 && ratio >= 0.45) {
        score += Math.round(ratio * 80);
      }
    }

    if (kwTokens.length > 0) {
      for (const kw of kwTokens) {
        if (normBlock.includes(normalizeForMatch(kw))) {
          score += 12;
        }
      }
    } else if (kwWordTokens.length >= 2) {
      const blockTokenSet = new Set(tokenizeContentWords(block));
      let kwHits = 0;
      for (const tk of kwWordTokens) {
        if (blockTokenSet.has(tk)) kwHits++;
      }
      score += kwHits * 3;
    }

    if (score > bestParaScore) {
      bestParaScore = score;
      bestParaIdx = idx;
    }
  });

  if (bestParaScore < 12) {
    bestParaIdx = -1;
  }

  let matchedParagraphId: string | null = null;

  const paragraphs: LocatedPassageParagraph[] = bodyBlocks.map((block, idx) => {
    const labelMatch = block.match(/^\[([A-H])\]\s+([\s\S]+)$/) || block.match(/^([A-H])\s{2,}([\s\S]+)$/);
    const label = labelMatch ? labelMatch[1] : undefined;
    const cleanText = labelMatch ? labelMatch[2].trim() : block;
    const isMatched = highlightEnabled && idx === bestParaIdx;
    const id = `passage-para-${idx}`;
    if (isMatched) matchedParagraphId = id;

    if (!isMatched) {
      return {
        id,
        index: idx,
        label,
        text: cleanText,
        isMatched: false,
        segments: [{ text: cleanText, isEvidence: false, isKeyword: false }],
      };
    }

    // Build exact spans inside the matched paragraph
    const spans: Array<{ start: number; end: number; isEvidence: boolean; isKeyword: boolean }> = [];
    const lowerClean = cleanText.toLowerCase();

    const tryMarkPhrase = (phrase: string, isEvidence: boolean, isKeyword: boolean) => {
      const trimmed = phrase.trim();
      if (trimmed.length < 3) return;
      // Match allowing flexible whitespace/quotes between words
      const words = trimmed
        .replace(/^[“"'‘]+|[”"'’]+$/g, '')
        .split(/\s+/)
        .filter(Boolean);
      if (words.length === 0) return;

      const pattern = words.map(escapeRegExp).join('[\\s\\n"“”\'’]+');
      try {
        const re = new RegExp(pattern, 'i');
        const m = re.exec(cleanText);
        if (m && m[0]) {
          spans.push({
            start: m.index,
            end: m.index + m[0].length,
            isEvidence,
            isKeyword,
          });
          return;
        }
      } catch {
        // fallback below
      }

      const plainIdx = lowerClean.indexOf(trimmed.toLowerCase());
      if (plainIdx !== -1) {
        spans.push({
          start: plainIdx,
          end: plainIdx + trimmed.length,
          isEvidence,
          isKeyword,
        });
      }
    };

    // 1. Highlight quote snippets first
    const candidateQuotes = quoteParts.length > 0 ? quoteParts : cleanQuote ? [cleanQuote] : [];
    for (const qPart of candidateQuotes) {
      tryMarkPhrase(qPart, true, false);
    }

    // 2. If quote had minor mismatch, find the single sentence in cleanText with highest token overlap
    if (spans.length === 0 && quoteTokens.length >= 3) {
      const sentences = cleanText.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [cleanText];
      const qSet = new Set(quoteTokens);
      let bestSent = '';
      let bestRatio = 0;
      for (const s of sentences) {
        const sTokens = tokenizeContentWords(s);
        if (sTokens.length === 0) continue;
        let overlap = 0;
        for (const tk of qSet) {
          if (sTokens.includes(tk)) overlap++;
        }
        const ratio = overlap / Math.max(1, Math.min(qSet.size, sTokens.length));
        if (overlap >= 3 && ratio > bestRatio) {
          bestRatio = ratio;
          bestSent = s.trim();
        }
      }
      if (bestSent && bestRatio >= 0.45) {
        tryMarkPhrase(bestSent, true, false);
      }
    }

    // 3. Highlight kwP spans on top
    for (const kw of kwTokens) {
      tryMarkPhrase(kw, false, true);
    }

    if (spans.length === 0) {
      return {
        id,
        index: idx,
        label,
        text: cleanText,
        isMatched: true,
        segments: [{ text: cleanText, isEvidence: true, isKeyword: false }],
      };
    }

    // Merge overlapping intervals cleanly
    const boundaries = Array.from(
      new Set([0, cleanText.length, ...spans.flatMap((s) => [s.start, s.end])])
    ).sort((a, b) => a - b);

    const segments: PassageParagraphSegment[] = [];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const a = boundaries[i];
      const b = boundaries[i + 1];
      if (b <= a) continue;
      let isEvidence = false;
      let isKeyword = false;
      for (const sp of spans) {
        if (sp.start <= a && sp.end >= b) {
          if (sp.isEvidence) isEvidence = true;
          if (sp.isKeyword) isKeyword = true;
        }
      }
      const chunk = cleanText.slice(a, b);
      const prev = segments[segments.length - 1];
      if (prev && prev.isEvidence === isEvidence && prev.isKeyword === isKeyword) {
        prev.text += chunk;
      } else {
        segments.push({ text: chunk, isEvidence, isKeyword });
      }
    }

    return {
      id,
      index: idx,
      label,
      text: cleanText,
      isMatched: true,
      segments,
    };
  });

  return {
    title,
    subtitle,
    paragraphs,
    matchedParagraphId,
  };
}

export interface ParaphraseComparisonPair {
  qPhrase: string;
  pPhrase: string;
  relation: '=' | '↔' | '≠';
  note?: string;
}

/**
 * Extracts structured side-by-side paraphrase comparison chips from aiAnalysis.paraphraseDescription,
 * kwQ / kwP pairs, and vocabulary synonyms.
 */
export function extractParaphraseComparisonPairs(question: IELTSQuestion): ParaphraseComparisonPair[] {
  const pairs: ParaphraseComparisonPair[] = [];
  const seen = new Set<string>();

  const pushPair = (qPhrase: string, pPhrase: string, relation: '=' | '↔' | '≠' = '=', note?: string) => {
    const q = qPhrase.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s*\(Cấp\s*\d+\)\s*$/i, '').trim();
    const p = pPhrase.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s*\(Cấp\s*\d+\)\s*$/i, '').trim();
    if (!q || !p) return;
    const sig = `${q.toLowerCase()}::${p.toLowerCase()}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    pairs.push({ qPhrase: q, pPhrase: p, relation, note });
  };

  // 1. From aiAnalysis.paraphraseDescription (e.g. "recognize = perceive; ability = talent and devotion")
  const paraDesc = (question.aiAnalysis?.paraphraseDescription || '').trim();
  if (paraDesc) {
    const clauses = paraDesc.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
    for (const c of clauses) {
      const m = c.match(/^(.+?)\s*(=|↔|→|≠|!=|vs\.?)\s*(.+)$/i);
      if (m) {
        const rel: '=' | '↔' | '≠' =
          m[2] === '≠' || m[2] === '!=' || /^vs/i.test(m[2]) ? '≠' : m[2] === '=' ? '=' : '↔';
        pushPair(m[1], m[3], rel);
      }
    }
  }

  // 2. From kwQ and kwP
  const kwQStr = (question.kwQ || question.aiAnalysis?.kwQ || '').trim();
  const kwPStr = (question.kwP || question.aiAnalysis?.kwP || '').trim();
  if (kwQStr && kwPStr) {
    const qParts = kwQStr.split(/[;|]+/).map((s) => s.trim()).filter(Boolean);
    const pParts = kwPStr.split(/[;|]+/).map((s) => s.trim()).filter(Boolean);
    if (qParts.length > 1 && qParts.length === pParts.length) {
      qParts.forEach((qp, i) => pushPair(qp, pParts[i], '↔'));
    } else {
      pushPair(kwQStr, kwPStr, '↔');
    }
  }

  // 3. From extracted vocabulary items that include synonyms
  const vocab = question.aiAnalysis?.vocabulary;
  if (Array.isArray(vocab)) {
    for (const item of vocab) {
      if (item?.word && item?.synonym) {
        pushPair(item.word, item.synonym, '=', item.meaning);
      }
    }
  }

  return pairs.slice(0, 6);
}

export interface SummaryBlankSegment {
  type: 'text' | 'blank';
  text: string;
}

/**
 * Splits a Summary / Sentence Completion question around its _____ blank placeholder.
 */
export function parseSummaryBlankSegments(qText?: string | null): SummaryBlankSegment[] {
  const sanitized = sanitizeBlankPlaceholder(qText);
  if (!sanitized) return [];
  const parts = sanitized.split(/(_{3,})/);
  return parts
    .filter((p) => p.length > 0)
    .map((p) => ({
      type: /^_{3,}$/.test(p) ? 'blank' : 'text',
      text: p,
    }));
}

export interface ReviewNavigatorItem {
  id: string;
  index: number;
  displayNum: string;
  passageRef: 1 | 2 | 3;
  isResolved: boolean;
  isMarkedForReview: boolean;
  hasCounterArgs: boolean;
  errorCodes: string[];
  userAnsLabel: string;
  correctAnsLabel: string;
}

export function isQuestionAnalysisComplete(q: IELTSQuestion): boolean {
  const hasErrors = Object.keys(q.errors || {}).length > 0;
  const hasLesson = Boolean((q.lesson || q.aiAnalysis?.step4_actionableRule || '').trim());
  const hasSteps = Boolean(
    (q.aiAnalysis?.step1_correctExplanation || q.aiAnalysis?.correctExplanation || q.analysis || '').trim()
  );
  return hasErrors && hasLesson && hasSteps;
}

export interface ReviewNavigatorSummary {
  items: ReviewNavigatorItem[];
  passagesPresent: Array<1 | 2 | 3>;
  itemsByPassage: Record<1 | 2 | 3, ReviewNavigatorItem[]>;
}

export function buildReviewNavigatorSummary(
  questions: IELTSQuestion[],
  testMode: 'full_test' | 'passage',
  forcedPassageNumber: 1 | 2 | 3 = 1
): ReviewNavigatorSummary {
  const itemsByPassage: Record<1 | 2 | 3, ReviewNavigatorItem[]> = {
    1: [],
    2: [],
    3: [],
  };

  const items: ReviewNavigatorItem[] = (questions || []).map((q, index) => {
    const passageRef: 1 | 2 | 3 =
      testMode === 'passage'
        ? forcedPassageNumber
        : getPassageRefFromQuestionNumber(q.num, q.passageRef || 1);
    const displayNum = String(q.num || index + 1).replace(/^(?:Câu|Question|Q)\s*/i, '').trim() || String(index + 1);
    const counterArgs = getCleanCounterArguments(q);

    const item: ReviewNavigatorItem = {
      id: q.id,
      index,
      displayNum,
      passageRef,
      isResolved: isQuestionAnalysisComplete(q),
      isMarkedForReview: Boolean(q.markedForReview),
      hasCounterArgs: counterArgs.length >= 2,
      errorCodes: Object.keys(q.errors || {}),
      userAnsLabel: normalizeAnswerPlaceholder(q.userAns, 'Chưa chọn'),
      correctAnsLabel: normalizeAnswerPlaceholder(q.correctAns, 'Chưa rõ'),
    };
    itemsByPassage[passageRef].push(item);
    return item;
  });

  const passagesPresent = ([1, 2, 3] as const).filter((p) => itemsByPassage[p].length > 0);
  if (passagesPresent.length === 0) {
    passagesPresent.push(testMode === 'passage' ? forcedPassageNumber : 1);
  }

  return {
    items,
    passagesPresent,
    itemsByPassage,
  };
}
