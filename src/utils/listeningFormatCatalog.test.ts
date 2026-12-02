import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LISTENING_OFFICIAL_FORMAT_CATALOG,
  classifyListeningInteractiveLayout,
  extractListeningLetterList,
  isListeningLetterAnswer,
  normalizeListeningQuestionNum,
  parseListeningExplicitOptions,
  stripDuplicateListeningQuestionPrefix,
} from './listeningFormatCatalog';
import { LISTENING_QUESTION_TYPES, normalizeListeningQuestionType } from '../listeningTypes';

test('Official Listening format catalog includes all 6 official types distinctly from Reading', () => {
  const codes = LISTENING_OFFICIAL_FORMAT_CATALOG.map((item) => item.code);
  assert.deepEqual(codes, [
    'FormNote',
    'SentenceCompletion',
    'ShortAnswer',
    'MCQ',
    'Matching',
    'MapPlan',
  ]);
  assert.deepEqual(
    LISTENING_QUESTION_TYPES.map((t) => t.code),
    codes
  );
  assert.equal(normalizeListeningQuestionType('Sentence Completion'), 'SentenceCompletion');
  assert.equal(normalizeListeningQuestionType('Short Answer'), 'ShortAnswer');
  assert.equal(normalizeListeningQuestionType('Table Completion'), 'FormNote');
  assert.equal(normalizeListeningQuestionType('Diagram Labelling'), 'MapPlan');
});

test('stripDuplicateListeningQuestionPrefix prevents "17. 17 The Seahorse Nursery" duplication while preserving measurement units', () => {
  assert.equal(normalizeListeningQuestionNum('Question 17.'), '17');
  assert.equal(
    stripDuplicateListeningQuestionPrefix('17. 17 The Seahorse Nursery', '17'),
    'The Seahorse Nursery'
  );
  assert.equal(
    stripDuplicateListeningQuestionPrefix('17 The Coral Nursery Pavilion', '17'),
    'The Coral Nursery Pavilion'
  );
  assert.equal(
    stripDuplicateListeningQuestionPrefix('Question 17: The Seahorse Nursery', '17'),
    'The Seahorse Nursery'
  );
  assert.equal(
    stripDuplicateListeningQuestionPrefix('Câu 14 - Digital Print Room', '14'),
    'Digital Print Room'
  );
  // Protect measurements starting with same digits
  assert.equal(
    stripDuplicateListeningQuestionPrefix('17 percent of visitors chose the east gate', '17'),
    '17 percent of visitors chose the east gate'
  );
});

test('isListeningLetterAnswer & extractListeningLetterList distinguish letters from full phrases', () => {
  assert.equal(isListeningLetterAnswer('E'), true);
  assert.equal(isListeningLetterAnswer('B, D'), true);
  assert.equal(isListeningLetterAnswer('A (Kiln storage)'), true);
  assert.equal(isListeningLetterAnswer('There is a video showing feeding times'), false);
  assert.equal(isListeningLetterAnswer('double kayak'), false);
  assert.equal(isListeningLetterAnswer('Chưa chọn'), false);

  assert.deepEqual(extractListeningLetterList('B, D'), ['B', 'D']);
  assert.deepEqual(extractListeningLetterList('E'), ['E']);
  assert.deepEqual(extractListeningLetterList('There is a video showing feeding times'), []);
});

test('classifyListeningInteractiveLayout never forces A-H grid onto phrase-based Listening Matching', () => {
  // Exact reproduction of screenshot bug: Q17 Matching where correctAns is a full phrase ("There is a v...")
  assert.equal(
    classifyListeningInteractiveLayout({
      type: 'Matching',
      qText: '17 The Seahorse Nursery',
      userAns: 'E',
      correctAns: 'There is a video showing live feeding times',
    }),
    'matching_phrase_diff'
  );

  // True lettered Matching (both answers are standalone letters A-H)
  assert.equal(
    classifyListeningInteractiveLayout({
      type: 'Matching',
      qText: 'The Coral Reef Talk',
      userAns: 'E',
      correctAns: 'B',
    }),
    'matching_letter_grid'
  );

  // Explicit unlabelled phrase options extracted from digital Listening test
  const explicitPhraseMatching = {
    type: 'Matching',
    qText: 'The Seahorse Nursery',
    options: [
      { text: 'There is a video showing live feeding times' },
      { text: 'Offers free diving gear hire' },
    ],
    userAns: 'Offers free diving gear hire',
    correctAns: 'There is a video showing live feeding times',
  };
  assert.equal(classifyListeningInteractiveLayout(explicitPhraseMatching), 'matching_options');
  const parsed = parseListeningExplicitOptions(explicitPhraseMatching);
  assert.equal(parsed.hasLetterLabels, false);
  assert.equal(parsed.choices.length, 2);
});

test('classifyListeningInteractiveLayout handles MapPlan lettered vs diagram gap-fill & completion types', () => {
  assert.equal(
    classifyListeningInteractiveLayout({
      type: 'MapPlan',
      qText: 'Digital Print Room (A-H)',
      userAns: 'A',
      correctAns: 'B',
    }),
    'map_letter_grid'
  );

  assert.equal(
    classifyListeningInteractiveLayout({
      type: 'MapPlan',
      qText: 'Inner rotor filter: [32] ______',
      userAns: 'plastic ring',
      correctAns: 'copper mesh',
    }),
    'diagram_gap_fill'
  );

  assert.equal(
    classifyListeningInteractiveLayout({
      type: 'SentenceCompletion',
      qText: 'Kelp recovery slowed because of grazing by ______',
      userAns: 'warm currents',
      correctAns: 'sea urchins',
    }),
    'completion_fill'
  );
});
