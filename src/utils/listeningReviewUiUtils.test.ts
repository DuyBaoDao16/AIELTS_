import test from 'node:test';
import assert from 'node:assert/strict';
import type { ListeningQuestion } from '../listeningTypes';
import {
  buildListeningNavigatorSummary,
  extractListeningSignalPairs,
  isListeningAnalysisComplete,
  locateEvidenceInListeningTurns,
  parseListeningDialogueTurns,
} from './listeningReviewUiUtils';

function makeListeningQuestion(overrides: Partial<ListeningQuestion> = {}): ListeningQuestion {
  return {
    id: 'lq-1',
    num: '1',
    sectionRef: 1,
    type: 'FormNote',
    qText: 'Main duty: _______',
    userAns: 'washing dishes',
    correctAns: 'answering the phone',
    transcript:
      'Well, um, what sort of work is it - washing up? No, the main duty is answering the phone rather than serving tables.',
    kwQ: 'main duty',
    kwP: 'answering the phone rather than',
    errorCodes: ['B2'],
    errors: { B2: 1 },
    lesson: 'Hành động: Nghe hết vế phủ định rather than trước khi điền.',
    detectedTraps: [
      { code: 'T1', name: 'Bẫy chuyển hướng (Contrast)', evidence: 'rather than' },
    ],
    counterArguments: [
      { objection: 'Cãi 1', rebuttal: 'Đáp 1' },
      { objection: 'Cãi 2', rebuttal: 'Đáp 2' },
    ],
    aiDetailed: {
      step1_correctExplanation: '• **Dẫn chứng gốc:** answering the phone',
      step2_distractorTrap: '• **Mạch nghĩ thật:** washing up bị phủ định',
      vocabulary: [
        { word: 'main duty', meaning: 'nhiệm vụ chính', synonym: 'primary responsibility' },
      ],
    },
    ...overrides,
  };
}

test('parseListeningDialogueTurns preserves explicit dual speakers cleanly', () => {
  const transcript = `WOMAN: Good evening. Harbour Bistro.
MAN: Good evening. I am calling about the weekend waiter position.
WOMAN: Oh yes, can I take your name?
MAN: It is David Lin.`;

  const parsed = parseListeningDialogueTurns(transcript, 1);
  assert.equal(parsed.isDialogue, true);
  assert.equal(parsed.hasInferredSpeakers, false);
  assert.equal(parsed.turns.length, 4);
  assert.equal(parsed.turns[0].speaker, 'WOMAN');
  assert.equal(parsed.turns[0].side, 'left');
  assert.equal(parsed.turns[1].speaker, 'MAN');
  assert.equal(parsed.turns[1].side, 'right');
});

test('parseListeningDialogueTurns infers clean conversational turns when pasted Part 1/3 transcript lacks speaker labels', () => {
  const messyTranscript =
    'Good evening, Harbour Bistro. Hello, I am calling about the vacant reception role. Oh yes, can I take your name? Yes, it is Clara Reed. Great, thanks. What sort of work is it - washing up? No, the main duty is answering the phone rather than washing dishes.';

  const parsed = parseListeningDialogueTurns(messyTranscript, 1);
  assert.equal(parsed.isDialogue, true);
  assert.equal(parsed.hasInferredSpeakers, true);
  assert.ok(parsed.turns.length >= 4);
  assert.equal(parsed.turns[0].side, 'left');
  assert.equal(parsed.turns[1].side, 'right');
  // Every word preserved
  const joined = parsed.turns.map((t) => t.text).join(' ');
  assert.match(joined, /Harbour Bistro/);
  assert.match(joined, /answering the phone rather than washing dishes/);
});

test('parseListeningDialogueTurns treats Part 2/4 single-speaker text as monologue blocks without fake alternating speakers', () => {
  const lecture = `=== PART 4 (Q31–40) ===
Deep-sea sponges filter huge volumes of ocean water every hour.

Contrary to early assumptions, their silicate skeletons flex gracefully under strong tidal currents.`;

  const parsed = parseListeningDialogueTurns(lecture, 4);
  assert.equal(parsed.isDialogue, false);
  assert.equal(parsed.turns.length, 2);
  assert.equal(parsed.turns[0].side, 'monologue');
  assert.equal(parsed.turns[1].side, 'monologue');
});

test('locateEvidenceInListeningTurns finds matched bubble, highlights evidence + kwP, and builds Listen-from-here snippet', () => {
  const fullPart = `WOMAN: Can I take your name?
MAN: It is Peter Lin. What sort of work is it - washing up?
WOMAN: No, the main duty is answering the phone rather than serving at the tables.
MAN: Oh right, I can handle phone calls easily.`;

  const located = locateEvidenceInListeningTurns(
    fullPart,
    1,
    'No, the main duty is answering the phone rather than serving at the tables.',
    'answering the phone',
    true
  );

  assert.equal(located.matchedTurnIndex, 2);
  assert.equal(located.matchedTurnId, 'lis-turn-2');
  assert.ok(located.turns[2].segments.some((s) => s.isEvidence || s.isKeyword));
  assert.match(located.listenFromHereText, /SPEAKER_B: It is Peter Lin/);
  assert.match(located.listenFromHereText, /SPEAKER_A: No, the main duty is answering the phone/);
});

test('extractListeningSignalPairs combines kwQ/kwP and vocabulary synonyms without duplicates', () => {
  const q = makeListeningQuestion();
  const pairs = extractListeningSignalPairs(q);
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].qPhrase, 'main duty');
  assert.equal(pairs[0].pPhrase, 'answering the phone rather than');
  assert.equal(pairs[1].qPhrase, 'main duty');
  assert.equal(pairs[1].pPhrase, 'primary responsibility');
});

test('buildListeningNavigatorSummary groups across Part 1-4 and flags completeness accurately', () => {
  const q1 = makeListeningQuestion({ id: 'q1', num: '2', sectionRef: 1, markedForReview: true });
  const q2 = makeListeningQuestion({
    id: 'q2',
    num: '14',
    sectionRef: 2,
    counterArguments: [],
    lesson: '',
  });
  const q3 = makeListeningQuestion({ id: 'q3', num: '25', sectionRef: 3 });

  assert.equal(isListeningAnalysisComplete(q1), true);
  assert.equal(isListeningAnalysisComplete(q2), false);

  const summary = buildListeningNavigatorSummary([q1, q2, q3], 'full_test', 1);
  assert.deepEqual(summary.partsPresent, [1, 2, 3]);
  assert.equal(summary.itemsByPart[1].length, 1);
  assert.equal(summary.itemsByPart[1][0].isMarkedForReview, true);
  assert.equal(summary.itemsByPart[2][0].isResolved, false);
  assert.equal(summary.itemsByPart[3][0].displayNum, '25');
});
