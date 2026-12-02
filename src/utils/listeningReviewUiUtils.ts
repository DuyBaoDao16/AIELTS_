import type { ListeningQuestion } from '../listeningTypes';
import {
  getCanonicalListeningDetectedTraps,
  getCanonicalListeningErrorCodes,
  getCleanListeningCounterArguments,
  getListeningPartFromQuestion,
} from './listeningAnalysisUtils';
import { normalizeAnswerPlaceholder } from './wordBankUtils';
import {
  ParaphraseComparisonPair,
  PassageParagraphSegment,
  parseMcqStemAndOptions,
  parseSummaryBlankSegments,
  splitTextHighlightSegments,
} from './readingReviewUiUtils';

export {
  parseMcqStemAndOptions,
  parseSummaryBlankSegments,
  splitTextHighlightSegments,
};

export interface ListeningDialogueTurn {
  id: string;
  index: number;
  speaker: string;
  side: 'left' | 'right' | 'monologue';
  text: string;
  speakerInferred: boolean;
}

export interface ParsedListeningTranscript {
  turns: ListeningDialogueTurn[];
  isDialogue: boolean;
  hasInferredSpeakers: boolean;
}

export interface LocatedListeningTurn extends ListeningDialogueTurn {
  isMatched: boolean;
  segments: PassageParagraphSegment[];
}

export interface LocatedListeningTranscript {
  turns: LocatedListeningTurn[];
  isDialogue: boolean;
  hasInferredSpeakers: boolean;
  matchedTurnId: string | null;
  matchedTurnIndex: number;
  listenFromHereText: string;
}

export interface ListeningNavigatorItem {
  id: string;
  index: number;
  displayNum: string;
  sectionRef: 1 | 2 | 3 | 4;
  isResolved: boolean;
  isMarkedForReview: boolean;
  hasCounterArgs: boolean;
  errorCodes: string[];
  trapCodes: string[];
  userAnsLabel: string;
  correctAnsLabel: string;
}

export interface ListeningNavigatorSummary {
  items: ListeningNavigatorItem[];
  partsPresent: Array<1 | 2 | 3 | 4>;
  itemsByPart: Record<1 | 2 | 3 | 4, ListeningNavigatorItem[]>;
}

const EXPLICIT_SPEAKER_LINE_RE =
  /^([A-Z][A-Z0-9 _.-]{1,22}|Man|Woman|Male|Female|Caller|Customer|Agent|Receptionist|Staff|Tutor|Student(?:\s+[A-Z0-9]+)?|Lecturer|Speaker\s*[A-Z0-9]+|Host|Guest|Interviewer|Guide|Assistant|Manager|Dr\.?\s+[A-Z][a-zA-Z]+):\s*(.+)$/;

const NON_SPEAKER_LABEL_RE = /^(?:PART|SECTION|QUESTION|QUESTIONS|ANSWER|NOTE|NOTES|AUDIO|TRANSCRIPT|EXAMPLE)\b/i;

const CONVERSATIONAL_TURN_START_RE =
  /^(?:Good (?:morning|afternoon|evening)|Hello|Hi(?:\s|,|!)|Oh(?:\s|,|!)|Yes(?:\s|,|!|\.)|Yeah(?:\s|,|!|\.)|No(?:\s|,|!|\.)|Well(?:\s|,)|Actually(?:\s|,)|Okay|OK\b|Sure(?:\s|,|!)|Great(?:\s|,|!)|Right(?:\s|,|!)|Thanks|Thank you|Sorry|Excuse me|That's (?:fine|right|true|no problem)|I'd like|Can I|Could I|Could you|Would you|What (?:about|sort|kind|time|is)|How (?:about|much|many|long)|Where (?:is|are)|When (?:is|does)|Do you|Did you|Have you|Is it|Is there)\b/i;

function normalizeForMatch(s: string): string {
  return s
    .replace(/[“”"'‘’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripSpeakerPrefix(text: string): string {
  const m = text.trim().match(EXPLICIT_SPEAKER_LINE_RE);
  if (m && !NON_SPEAKER_LABEL_RE.test(m[1])) {
    return m[2].trim();
  }
  return text.trim();
}

function tokenizeContentWords(s: string): string[] {
  return normalizeForMatch(s)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

function extractKeywordTokens(keywordStr?: string | null): string[] {
  const raw = String(keywordStr || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/[,;|↔→/\n]+|\s+vs\.?\s+|\s+=\s+/i)
    .map((p) => p.replace(/^["'“”`]+|["'“”`]+$/g, '').trim())
    .filter((p) => p.length >= 2);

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
 * Splits raw unlabelled prose from Part 1 or Part 3 dialogues into logical conversational turns
 * without discarding or rewriting any original words.
 */
function splitUnlabelledDialogueSentences(rawText: string): string[] {
  const cleaned = rawText
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter((l) => l && !/^===\s*(?:PART|SECTION)\s*[1-4]/i.test(l));

  if (cleaned.length >= 3) {
    return cleaned;
  }

  const joined = cleaned.join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) return [];

  const sentences = joined.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [joined];
  const mergedTurns: string[] = [];

  for (const rawSent of sentences) {
    const sent = rawSent.trim();
    if (!sent) continue;

    if (mergedTurns.length === 0) {
      mergedTurns.push(sent);
      continue;
    }

    const prevTurn = mergedTurns[mergedTurns.length - 1];
    const prevWasQuestion = prevTurn.endsWith('?');
    const startsWithCue = CONVERSATIONAL_TURN_START_RE.test(sent);

    if (prevWasQuestion || startsWithCue) {
      mergedTurns.push(sent);
    } else if (cleaned.length === 2 && mergedTurns.length === 1) {
      mergedTurns.push(sent);
    } else {
      mergedTurns[mergedTurns.length - 1] = `${prevTurn} ${sent}`;
    }
  }

  return mergedTurns;
}

/**
 * Parses an IELTS Listening transcript into clean dialogue bubbles or monologue paragraphs.
 * Handles messy copy-pasted transcripts where speaker labels (`MAN:` / `WOMAN:`) are missing,
 * partial, or jumbled without crashing or corrupting sentences.
 */
export function parseListeningDialogueTurns(
  transcriptText?: string | null,
  sectionRef: 1 | 2 | 3 | 4 = 1
): ParsedListeningTranscript {
  const raw = String(transcriptText || '').replace(/\r\n/g, '\n').trim();
  if (!raw) {
    return { turns: [], isDialogue: false, hasInferredSpeakers: false };
  }

  const rawLines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^===\s*(?:PART|SECTION)\s*[1-4]/i.test(l));

  if (rawLines.length === 0) {
    return { turns: [], isDialogue: false, hasInferredSpeakers: false };
  }

  // 1. Detect explicit speaker markers (e.g., MAN:, WOMAN:, TUTOR:, SARAH:)
  const explicitEntries: Array<{ speaker: string; text: string }> = [];
  let explicitMarkerCount = 0;

  for (const line of rawLines) {
    const m = line.match(EXPLICIT_SPEAKER_LINE_RE);
    if (m && !NON_SPEAKER_LABEL_RE.test(m[1])) {
      explicitMarkerCount++;
      const speakerLabel = m[1].trim().toUpperCase();
      const spoken = m[2].replace(/^["“]+|["”]+$/g, '').trim();
      if (spoken) {
        explicitEntries.push({ speaker: speakerLabel, text: spoken });
      }
    } else if (explicitEntries.length > 0) {
      explicitEntries[explicitEntries.length - 1].text += ` ${line.replace(/^["“]+|["”]+$/g, '').trim()}`;
    } else {
      explicitEntries.push({ speaker: '', text: line });
    }
  }

  const uniqueExplicitSpeakers = Array.from(
    new Set(explicitEntries.map((e) => e.speaker).filter(Boolean))
  );

  if (explicitMarkerCount >= 2 && uniqueExplicitSpeakers.length >= 2) {
    const primary = uniqueExplicitSpeakers[0];
    const turns: ListeningDialogueTurn[] = explicitEntries.map((entry, idx) => {
      const label = entry.speaker || (idx % 2 === 0 ? primary : uniqueExplicitSpeakers[1]);
      const side: 'left' | 'right' = label === primary ? 'left' : 'right';
      return {
        id: `lis-turn-${idx}`,
        index: idx,
        speaker: label,
        side,
        text: entry.text,
        speakerInferred: !entry.speaker,
      };
    });
    return {
      turns,
      isDialogue: true,
      hasInferredSpeakers: turns.some((t) => t.speakerInferred),
    };
  }

  // 2. If unlabelled / missing speaker labels:
  // Part 2 & Part 4 are normally monologues unless clear Q&A interleaving appears
  const isTypicallyDialoguePart = sectionRef === 1 || sectionRef === 3;
  const questionMarkCount = (raw.match(/\?/g) || []).length;

  if (isTypicallyDialoguePart || questionMarkCount >= 2) {
    const splitTurns = splitUnlabelledDialogueSentences(raw);
    if (splitTurns.length >= 2) {
      const turns: ListeningDialogueTurn[] = splitTurns.map((chunk, idx) => {
        const isLeft = idx % 2 === 0;
        return {
          id: `lis-turn-${idx}`,
          index: idx,
          speaker: isLeft ? 'NGƯỜI NÓI A' : 'NGƯỜI NÓI B',
          side: isLeft ? 'left' : 'right',
          text: chunk,
          speakerInferred: true,
        };
      });
      return {
        turns,
        isDialogue: true,
        hasInferredSpeakers: true,
      };
    }
  }

  // 3. Monologue fallback (Part 2 / Part 4 or single-block speaker)
  const monoSpeaker = uniqueExplicitSpeakers[0] || (sectionRef === 2 ? 'DIỄN GIẢ' : 'GIẢNG VIÊN');
  let blocks = raw
    .split(/\n{2,}/)
    .map((b) => stripSpeakerPrefix(b))
    .filter((b) => b && !/^===\s*(?:PART|SECTION)\s*[1-4]/i.test(b));

  if (blocks.length === 1 && rawLines.length > 1) {
    blocks = rawLines.map(stripSpeakerPrefix).filter(Boolean);
  }

  const turns: ListeningDialogueTurn[] = blocks.map((block, idx) => ({
    id: `lis-turn-${idx}`,
    index: idx,
    speaker: monoSpeaker,
    side: 'monologue',
    text: block,
    speakerInferred: uniqueExplicitSpeakers.length === 0,
  }));

  return {
    turns,
    isDialogue: false,
    hasInferredSpeakers: false,
  };
}

/**
 * Locates the best matching turn(s) in a Listening transcript for `evidenceQuote` + `kwP`,
 * highlights matched spans safely, and extracts a contextual "Listen from here" TTS script.
 */
export function locateEvidenceInListeningTurns(
  transcriptText?: string | null,
  sectionRef: 1 | 2 | 3 | 4 = 1,
  evidenceQuote?: string | null,
  kwP?: string | null,
  highlightEnabled: boolean = true
): LocatedListeningTranscript {
  const parsed = parseListeningDialogueTurns(transcriptText, sectionRef);
  if (parsed.turns.length === 0) {
    return {
      turns: [],
      isDialogue: false,
      hasInferredSpeakers: false,
      matchedTurnId: null,
      matchedTurnIndex: -1,
      listenFromHereText: stripSpeakerPrefix(String(evidenceQuote || '')),
    };
  }

  const cleanQuote = stripSpeakerPrefix(
    String(evidenceQuote || '')
      .replace(/^["'“”\s]+|["'“”\s]+$/g, '')
      .trim()
  );
  const quoteParts = cleanQuote
    .split(/\s*(?:\.{3,}|…)\s*/)
    .map((p) => stripSpeakerPrefix(p.trim()))
    .filter((p) => p.length >= 6);
  const kwTokens = extractKeywordTokens(kwP);
  const quoteTokens = tokenizeContentWords(cleanQuote);
  const kwWordTokens = tokenizeContentWords(kwP || '');

  let bestIdx = -1;
  let bestScore = 0;

  parsed.turns.forEach((turn, idx) => {
    const normTurn = normalizeForMatch(turn.text);
    let score = 0;

    for (const qp of quoteParts.length > 0 ? quoteParts : cleanQuote ? [cleanQuote] : []) {
      const normQp = normalizeForMatch(qp);
      if (normQp.length >= 6 && normTurn.includes(normQp)) {
        score += 100 + normQp.length;
      }
    }

    if (score === 0 && quoteTokens.length >= 3) {
      const turnSet = new Set(tokenizeContentWords(turn.text));
      let hits = 0;
      for (const tk of quoteTokens) {
        if (turnSet.has(tk)) hits++;
      }
      const ratio = hits / quoteTokens.length;
      if (hits >= 2 && ratio >= 0.38) {
        score += Math.round(ratio * 80);
      }
    }

    if (kwTokens.length > 0) {
      for (const kw of kwTokens) {
        if (normTurn.includes(normalizeForMatch(kw))) {
          score += 14;
        }
      }
    } else if (kwWordTokens.length >= 2) {
      const turnSet = new Set(tokenizeContentWords(turn.text));
      let kwHits = 0;
      for (const tk of kwWordTokens) {
        if (turnSet.has(tk)) kwHits++;
      }
      score += kwHits * 3;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  if (bestScore < 12) {
    bestIdx = -1;
  }

  const matchedTurnIndex = bestIdx;
  const matchedTurnId = highlightEnabled && bestIdx >= 0 ? parsed.turns[bestIdx].id : null;

  const turns: LocatedListeningTurn[] = parsed.turns.map((turn, idx) => {
    const isMatched = highlightEnabled && idx === bestIdx;
    if (!isMatched) {
      return {
        ...turn,
        isMatched: false,
        segments: [{ text: turn.text, isEvidence: false, isKeyword: false }],
      };
    }

    const spans: Array<{ start: number; end: number; isEvidence: boolean; isKeyword: boolean }> = [];
    const lowerClean = turn.text.toLowerCase();

    const tryMarkPhrase = (phrase: string, isEvidence: boolean, isKeyword: boolean) => {
      const trimmed = phrase.trim();
      if (trimmed.length < 2) return;
      const words = trimmed
        .replace(/^[“"'‘]+|[”"'’]+$/g, '')
        .split(/\s+/)
        .filter(Boolean);
      if (words.length === 0) return;

      const pattern = words.map(escapeRegExp).join('[\\s\\n"“”\'’]+');
      try {
        const re = new RegExp(pattern, 'i');
        const m = re.exec(turn.text);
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

    const candidateQuotes = quoteParts.length > 0 ? quoteParts : cleanQuote ? [cleanQuote] : [];
    for (const qp of candidateQuotes) {
      tryMarkPhrase(qp, true, false);
    }

    for (const kw of kwTokens) {
      tryMarkPhrase(kw, false, true);
    }

    if (spans.length === 0) {
      return {
        ...turn,
        isMatched: true,
        segments: [{ text: turn.text, isEvidence: true, isKeyword: false }],
      };
    }

    const boundaries = Array.from(
      new Set([0, turn.text.length, ...spans.flatMap((s) => [s.start, s.end])])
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
      const chunk = turn.text.slice(a, b);
      const prev = segments[segments.length - 1];
      if (prev && prev.isEvidence === isEvidence && prev.isKeyword === isKeyword) {
        prev.text += chunk;
      } else {
        segments.push({ text: chunk, isEvidence, isKeyword });
      }
    }

    return {
      ...turn,
      isMatched: true,
      segments,
    };
  });

  // Build conversational "Listen from here" snippet around matched turn (1 turn before .. 1 turn after)
  let listenFromHereText = '';
  if (bestIdx >= 0) {
    const startIdx = Math.max(0, bestIdx - 1);
    const endIdx = Math.min(parsed.turns.length - 1, bestIdx + 1);
    const slice = parsed.turns.slice(startIdx, endIdx + 1);
    listenFromHereText = parsed.isDialogue
      ? slice
          .map((t) => `${t.side === 'left' ? 'SPEAKER_A' : 'SPEAKER_B'}: ${t.text}`)
          .join('\n')
      : slice.map((t) => t.text).join(' ');
  } else if (cleanQuote) {
    listenFromHereText = String(evidenceQuote || '').trim();
  } else {
    const slice = parsed.turns.slice(0, 3);
    listenFromHereText = parsed.isDialogue
      ? slice
          .map((t) => `${t.side === 'left' ? 'SPEAKER_A' : 'SPEAKER_B'}: ${t.text}`)
          .join('\n')
      : slice.map((t) => t.text).join(' ');
  }

  return {
    turns,
    isDialogue: parsed.isDialogue,
    hasInferredSpeakers: parsed.hasInferredSpeakers,
    matchedTurnId,
    matchedTurnIndex,
    listenFromHereText,
  };
}

/**
 * Extracts structured keyword/audio-signal comparison pairs for a Listening question.
 */
export function extractListeningSignalPairs(question: ListeningQuestion): ParaphraseComparisonPair[] {
  const pairs: ParaphraseComparisonPair[] = [];
  const seen = new Set<string>();

  const pushPair = (qPhrase: string, pPhrase: string, relation: '=' | '↔' | '≠' = '↔', note?: string) => {
    const q = qPhrase.replace(/^["'“”]+|["'“”]+$/g, '').trim();
    const p = pPhrase.replace(/^["'“”]+|["'“”]+$/g, '').trim();
    if (!q || !p) return;
    const sig = `${q.toLowerCase()}::${p.toLowerCase()}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    pairs.push({ qPhrase: q, pPhrase: p, relation, note });
  };

  const kwQStr = (question.kwQ || question.aiDetailed?.kwQ || '').trim();
  const kwPStr = (question.kwP || question.aiDetailed?.kwP || '').trim();
  if (kwQStr && kwPStr) {
    const qParts = kwQStr.split(/[;|]+/).map((s) => s.trim()).filter(Boolean);
    const pParts = kwPStr.split(/[;|]+/).map((s) => s.trim()).filter(Boolean);
    if (qParts.length > 1 && qParts.length === pParts.length) {
      qParts.forEach((qp, i) => pushPair(qp, pParts[i], '↔'));
    } else {
      pushPair(kwQStr, kwPStr, '↔');
    }
  }

  const vocab = question.aiDetailed?.vocabulary;
  if (Array.isArray(vocab)) {
    for (const item of vocab) {
      if (item?.word && item?.synonym) {
        pushPair(item.word, item.synonym, '=', item.meaning);
      }
    }
  }

  return pairs.slice(0, 6);
}

export function isListeningAnalysisComplete(q: ListeningQuestion): boolean {
  const hasErrors = getCanonicalListeningErrorCodes(q).length > 0;
  const hasLesson = Boolean((q.lesson || q.aiDetailed?.step4_actionableRule || '').trim());
  const hasSteps = Boolean(
    (q.aiDetailed?.step1_correctExplanation || q.aiDetailed?.correctExplanation || q.aiAnalysis || '').trim()
  );
  const hasCounterArgs = getCleanListeningCounterArguments(q).length >= 2;
  return hasErrors && hasLesson && hasSteps && hasCounterArgs;
}

export function buildListeningNavigatorSummary(
  questions: ListeningQuestion[],
  sectionMode: 'full_test' | 'section',
  forcedSectionNumber: 1 | 2 | 3 | 4 = 1
): ListeningNavigatorSummary {
  const itemsByPart: Record<1 | 2 | 3 | 4, ListeningNavigatorItem[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
  };

  const items: ListeningNavigatorItem[] = (questions || []).map((q, index) => {
    const sectionRef: 1 | 2 | 3 | 4 =
      sectionMode === 'section'
        ? forcedSectionNumber
        : getListeningPartFromQuestion(q);
    const displayNum =
      String(q.num || index + 1)
        .replace(/^(?:Câu|Question|Q)\s*/i, '')
        .trim() || String(index + 1);

    const item: ListeningNavigatorItem = {
      id: q.id,
      index,
      displayNum,
      sectionRef,
      isResolved: isListeningAnalysisComplete(q),
      isMarkedForReview: Boolean(q.markedForReview),
      hasCounterArgs: getCleanListeningCounterArguments(q).length >= 2,
      errorCodes: getCanonicalListeningErrorCodes(q),
      trapCodes: getCanonicalListeningDetectedTraps(q).map((t) => t.code),
      userAnsLabel: normalizeAnswerPlaceholder(q.userAns, 'Chưa chọn'),
      correctAnsLabel: normalizeAnswerPlaceholder(q.correctAns, 'Chưa rõ'),
    };
    itemsByPart[sectionRef].push(item);
    return item;
  });

  const partsPresent = ([1, 2, 3, 4] as const).filter((p) => itemsByPart[p].length > 0);
  if (partsPresent.length === 0) {
    partsPresent.push(sectionMode === 'section' ? forcedSectionNumber : 1);
  }

  return {
    items,
    partsPresent,
    itemsByPart,
  };
}
