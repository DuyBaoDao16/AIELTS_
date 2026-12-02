import test from 'node:test';
import assert from 'node:assert/strict';
import type { IELTSQuestion } from '../types';
import {
  parseMcqStemAndOptions,
  splitTextHighlightSegments,
  locateEvidenceInPassage,
  extractParaphraseComparisonPairs,
  parseSummaryBlankSegments,
  buildReviewNavigatorSummary,
  isQuestionAnalysisComplete,
} from './readingReviewUiUtils';

test('parseMcqStemAndOptions extracts stem and A-D options from inline MCQ text', () => {
  const qText =
    'What does the writer say about musicals in the second paragraph? A. Sequels receive less publicity than the original musicals. B. Musicals can be a risky investment in financial terms. C. Musicals tended to decline in popularity after the 1960s. D. Sociological research methods are rarely applied to musicals.';
  const res = parseMcqStemAndOptions(qText);
  assert.equal(res.stem, 'What does the writer say about musicals in the second paragraph?');
  assert.equal(res.choices.length, 4);
  assert.deepEqual(res.choices[0], {
    label: 'A',
    text: 'Sequels receive less publicity than the original musicals.',
  });
  assert.deepEqual(res.choices[1], {
    label: 'B',
    text: 'Musicals can be a risky investment in financial terms.',
  });
  assert.deepEqual(res.choices[3], {
    label: 'D',
    text: 'Sociological research methods are rarely applied to musicals.',
  });
});

test('parseMcqStemAndOptions ignores non-MCQ text without A/B/C markers', () => {
  const qText = 'Michael Faraday was the first person to recognise Perkin’s ability as a student of chemistry.';
  const res = parseMcqStemAndOptions(qText);
  assert.equal(res.stem, qText);
  assert.equal(res.choices.length, 0);
});

test('splitTextHighlightSegments highlights multi-word kwQ tokens accurately without overlap glitches', () => {
  const segments = splitTextHighlightSegments(
    "Michael Faraday was the first person to recognise Perkin's ability as a student of chemistry",
    "Michael Faraday, the first, recognise, Perkin's ability"
  );
  const highlighted = segments.filter((s) => s.highlightIndex !== null).map((s) => s.text);
  assert.ok(highlighted.includes('Michael Faraday'));
  assert.ok(highlighted.includes('the first'));
  assert.ok(highlighted.includes('recognise'));
  assert.ok(highlighted.includes("Perkin's ability"));
  // Reconstructing segments reproduces exact input string
  assert.equal(
    segments.map((s) => s.text).join(''),
    "Michael Faraday was the first person to recognise Perkin's ability as a student of chemistry"
  );
});

test('locateEvidenceInPassage detects title, splits paragraphs, and highlights exact quote + kwP', () => {
  const passage = `William Henry Perkin

The man who invented synthetic dyes

William Henry Perkin was born on March 12, 1838, in London, England.

[B] As a student at the City of London School, Perkin became immersed in the study of chemistry. His talent and devotion to the subject were perceived by his teacher, Thomas Hall, who encouraged him to attend a series of lectures given by the eminent scientist Michael Faraday at the Royal Institution.`;

  const doc = locateEvidenceInPassage(
    passage,
    'His talent and devotion to the subject were perceived by his teacher, Thomas Hall',
    'talent and devotion, perceived, Thomas Hall',
    true
  );

  assert.equal(doc.title, 'William Henry Perkin');
  assert.equal(doc.subtitle, 'The man who invented synthetic dyes');
  assert.equal(doc.paragraphs.length, 2);
  assert.equal(doc.paragraphs[1].label, 'B');
  assert.equal(doc.matchedParagraphId, 'passage-para-1');
  assert.equal(doc.paragraphs[1].isMatched, true);
  assert.ok(doc.paragraphs[1].segments.some((s) => s.isEvidence));
  assert.ok(doc.paragraphs[1].segments.some((s) => s.isKeyword));

  // With highlightEnabled = false, paragraphs remain cleanly formatted without highlight markers
  const unhighlighted = locateEvidenceInPassage(passage, 'talent and devotion', 'Thomas Hall', false);
  assert.equal(unhighlighted.matchedParagraphId, null);
  assert.ok(unhighlighted.paragraphs.every((p) => !p.isMatched));
});

test('locateEvidenceInPassage handles ellipsis quotes and fuzzy fallback', () => {
  const passage = `Paragraph one talks about weather patterns in coastal regions.

The solution is not to silence the inner voice, which Kross believes would be a mistake. Instead, the aim is to talk to ourselves in a way that creates some distance from our difficulties.`;

  const doc = locateEvidenceInPassage(
    passage,
    'silence the inner voice ... creates some distance from our difficulties',
    'creates some distance',
    true
  );
  assert.equal(doc.matchedParagraphId, 'passage-para-1');
  assert.ok(doc.paragraphs[1].segments.some((s) => s.isEvidence));
});

test('extractParaphraseComparisonPairs combines paraphraseDescription, kwQ/kwP, and vocabulary synonyms', () => {
  const q: IELTSQuestion = {
    id: 'q1',
    num: '1',
    type: 'TFNG',
    qText: 'Michael Faraday was the first person to recognise Perkin ability.',
    pText: 'His talent and devotion were perceived by his teacher, Thomas Hall.',
    images: [],
    userAns: 'NOT GIVEN',
    correctAns: 'FALSE',
    errors: { E3: 1 },
    kwQ: 'recognise; ability',
    kwP: 'perceived; talent and devotion',
    analysis: '',
    lesson: 'Check agent before concluding.',
    collapsed: false,
    aiAnalysis: {
      paraphraseDescription: 'Michael Faraday was the first person ≠ by his teacher Thomas Hall (Cấp 2)',
      vocabulary: [
        { word: 'perceive', meaning: 'nhận ra, cảm nhận', synonym: 'recognise' },
      ],
    },
  };

  const pairs = extractParaphraseComparisonPairs(q);
  assert.ok(pairs.some((p) => p.qPhrase.includes('Michael Faraday') && p.relation === '≠'));
  assert.ok(pairs.some((p) => p.qPhrase === 'recognise' && p.pPhrase === 'perceived'));
  assert.ok(pairs.some((p) => p.qPhrase === 'perceive' && p.pPhrase === 'recognise'));
});

test('parseSummaryBlankSegments splits around blank placeholder cleanly', () => {
  const segs = parseSummaryBlankSegments('It might also be possible to use such policies to reduce [Answer A/B/C/D] soon.');
  assert.deepEqual(segs, [
    { type: 'text', text: 'It might also be possible to use such policies to reduce ' },
    { type: 'blank', text: '_____' },
    { type: 'text', text: ' soon.' },
  ]);
});

test('buildReviewNavigatorSummary groups questions by Passage 1/2/3 and tracks completion', () => {
  const questions: IELTSQuestion[] = [
    {
      id: 'q1',
      num: '4',
      type: 'TFNG',
      qText: 'Q4',
      pText: 'P4',
      images: [],
      userAns: 'TRUE',
      correctAns: 'FALSE',
      errors: { E4: 1 },
      kwQ: '',
      kwP: '',
      analysis: 'Step 1 ok',
      lesson: 'Check qualifiers.',
      collapsed: false,
      markedForReview: true,
      counterArguments: [
        { objection: 'O1', rebuttal: 'R1' },
        { objection: 'O2', rebuttal: 'R2' },
      ],
    },
    {
      id: 'q2',
      num: '15',
      type: 'MatchingInfo',
      qText: 'Q15',
      pText: 'P15',
      images: [],
      userAns: 'E',
      correctAns: 'F',
      errors: {},
      kwQ: '',
      kwP: '',
      analysis: '',
      lesson: '',
      collapsed: false,
      passageRef: 2,
    },
    {
      id: 'q3',
      num: '38',
      type: 'Summary',
      qText: 'Q38',
      pText: 'P38',
      images: [],
      userAns: 'H (natural resources)',
      correctAns: 'C (social isolation)',
      errors: { E2: 1 },
      kwQ: '',
      kwP: '',
      analysis: 'Step 1 ok',
      lesson: 'Check sentence fit.',
      collapsed: false,
      passageRef: 3,
    },
  ];

  assert.equal(isQuestionAnalysisComplete(questions[0]), true);
  assert.equal(isQuestionAnalysisComplete(questions[1]), false);

  const summary = buildReviewNavigatorSummary(questions, 'full_test');
  assert.deepEqual(summary.passagesPresent, [1, 2, 3]);
  assert.equal(summary.itemsByPassage[1].length, 1);
  assert.equal(summary.itemsByPassage[2].length, 1);
  assert.equal(summary.itemsByPassage[3].length, 1);
  assert.equal(summary.items[0].isMarkedForReview, true);
  assert.equal(summary.items[0].hasCounterArgs, true);
  assert.equal(summary.items[1].isResolved, false);
});
