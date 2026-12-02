import test from 'node:test';
import assert from 'node:assert/strict';
import { IELTSQuestion, normalizeQuestionType } from '../types';
import {
  parseQuestionRange,
  normalizeWordBankList,
  mergeWordBanks,
  resolveAnswerWithWordBank,
  findMatchingWordBankForQuestion,
  sanitizeExtractedQuestionNumber,
  stripHallucinatedMcqOptionsSuffix,
  applyWordBankToExtractedQuestion,
  formatWordBankPromptContext,
  areAnswersEquivalent,
  splitGroupedMultiQuestionItem,
  inferQuestionNumberFromTemplates,
  isMissingAnswer,
  normalizeAnswerPlaceholder,
  sanitizeBlankPlaceholder,
  extractSharedWordBanksFromQuestions,
  filterPollutedWordBanksAgainstQuestions,
  classifyQuestionTypeByAnatomy,
  areOptionsValidForQuestionType,
  extractStandaloneAnswerLetter,
} from './wordBankUtils';

const SAMPLE_BANK_OPTIONS = [
  { label: 'A', text: 'different individuals' },
  { label: 'B', text: 'social conflict' },
  { label: 'C', text: 'social isolation' },
  { label: 'D', text: 'opposing concept' },
  { label: 'E', text: 'large budget' },
  { label: 'F', text: 'new ideas' },
  { label: 'G', text: 'personal growth' },
  { label: 'H', text: 'natural resources' },
];

test('parseQuestionRange parses IELTS ranges cleanly', () => {
  assert.deepEqual(parseQuestionRange('Questions 36-40'), {
    questionRange: '36-40',
    startNum: 36,
    endNum: 40,
  });
  assert.deepEqual(parseQuestionRange('Q27–31'), {
    questionRange: '27-31',
    startNum: 27,
    endNum: 31,
  });
  assert.deepEqual(parseQuestionRange(''), {
    questionRange: '',
    startNum: null,
    endNum: null,
  });
});

test('normalizeWordBankList & mergeWordBanks deduplicate and infer Passage 3 for Q36-40', () => {
  const normalized = normalizeWordBankList(
    [
      {
        passageRef: 1, // noisy passage tag should be corrected to 3 by Q36-40
        questionRange: 'Questions 36-40',
        title: 'List of words and phrases A-H',
        questionTypeHint: 'Summary',
        sourceImageIndex: 1,
        hasIndividualQuestions: false,
        options: SAMPLE_BANK_OPTIONS,
      },
    ],
    1
  );
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].passageRef, 3);
  assert.equal(normalized[0].questionRange, '36-40');
  assert.equal(normalized[0].startNum, 36);
  assert.equal(normalized[0].endNum, 40);
  assert.equal(normalized[0].options.length, 8);

  const merged = mergeWordBanks(normalized, [
    {
      passageRef: 3,
      questionRange: '36-40',
      options: [
        { label: 'H', text: 'natural resources' },
        { label: 'C', text: 'social isolation' },
      ],
    },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].options.length, 8);
});

test('resolveAnswerWithWordBank formats letter or phrase into canonical "LETTER (phrase)"', () => {
  assert.equal(resolveAnswerWithWordBank('H', SAMPLE_BANK_OPTIONS), 'H (natural resources)');
  assert.equal(resolveAnswerWithWordBank('C.', SAMPLE_BANK_OPTIONS), 'C (social isolation)');
  assert.equal(
    resolveAnswerWithWordBank('H (natural resources)', SAMPLE_BANK_OPTIONS),
    'H (natural resources)'
  );
  assert.equal(
    resolveAnswerWithWordBank('H (social inequality)', SAMPLE_BANK_OPTIONS),
    'H (natural resources)'
  );
  assert.equal(
    resolveAnswerWithWordBank('social isolation', SAMPLE_BANK_OPTIONS),
    'C (social isolation)'
  );
  // Leave non-letter / TFNG / Not provided values intact
  assert.equal(resolveAnswerWithWordBank('Not provided', SAMPLE_BANK_OPTIONS), 'Not provided');
  assert.equal(resolveAnswerWithWordBank('YES', SAMPLE_BANK_OPTIONS), 'YES');
});

test('sanitizeExtractedQuestionNumber rejects single-letter answer marks like "H" and recovers Q36-40', () => {
  const [bank] = normalizeWordBankList(
    [
      {
        passageRef: 3,
        questionRange: '36-40',
        questionTypeHint: 'Summary',
        options: SAMPLE_BANK_OPTIONS,
      },
    ],
    3
  );

  assert.equal(
    sanitizeExtractedQuestionNumber('H', {
      qText: 'It might also be possible to use such policies to reduce _____',
      userAns: 'H',
      correctAns: 'C',
      matchedBank: bank,
      fallbackIndex: 0,
    }),
    '36-40'
  );

  assert.equal(
    sanitizeExtractedQuestionNumber('Câu H', {
      qText: '38. It might also be possible to use such policies to reduce _____',
      userAns: 'H',
      correctAns: 'C',
      matchedBank: bank,
      fallbackIndex: 0,
    }),
    '38'
  );

  assert.equal(
    sanitizeExtractedQuestionNumber('28', {
      qText: 'Question about social policies',
      matchedBank: bank,
      fallbackIndex: 0,
    }),
    '28'
  );
});

test('stripHallucinatedMcqOptionsSuffix removes fabricated A/B/C/D options from Summary blanks', () => {
  const dirty =
    'It might also be possible to use such policies to reduce _____ (Options: A. social inequality, B. budget deficits, C. social isolation, D. political polarisation)';
  assert.equal(
    stripHallucinatedMcqOptionsSuffix(dirty, SAMPLE_BANK_OPTIONS),
    'It might also be possible to use such policies to reduce _____'
  );
});

test('applyWordBankToExtractedQuestion fixes real Summary Completion bug ("Câu H", wrong type, fake options, missing answer phrase)', () => {
  const [bank] = normalizeWordBankList(
    [
      {
        passageRef: 3,
        questionRange: '36-40',
        title: 'List of words and phrases, A-H',
        questionTypeHint: 'Summary',
        options: SAMPLE_BANK_OPTIONS,
      },
    ],
    3
  );

  const brokenExtracted: IELTSQuestion = {
    id: 'q-bug',
    num: 'H',
    passageRef: 3,
    type: 'Sentence',
    qText:
      'It might also be possible to use such policies to reduce _____ (Options: A. social inequality, B. budget deficits, C. social isolation, D. political polarisation)',
    pText: 'Perhaps the most exciting prospect is helping people who feel cut off from the rest of society.',
    images: [],
    userAns: 'H',
    correctAns: 'C',
    errors: { E1: 1 },
    kwQ: 'reduce',
    kwP: 'cut off from the rest of society',
    analysis: '',
    lesson: '',
    collapsed: false,
  };

  const fixed = applyWordBankToExtractedQuestion(brokenExtracted, [bank], 0);
  assert.equal(fixed.num, '36-40');
  assert.equal(fixed.type, 'Summary');
  assert.equal(fixed.qText, 'It might also be possible to use such policies to reduce _____');
  assert.equal(fixed.userAns, 'H (natural resources)');
  assert.equal(fixed.correctAns, 'C (social isolation)');
  assert.equal(fixed.options?.length, 8);

  // Should NOT match unrelated YNNG questions in the same passage
  const unrelatedYnng: IELTSQuestion = {
    ...brokenExtracted,
    id: 'q-31',
    num: '31',
    type: 'YNNG',
    qText: 'The author believes universal basic income is affordable everywhere.',
    userAns: 'YES',
    correctAns: 'NO',
  };
  assert.equal(findMatchingWordBankForQuestion(unrelatedYnng, [bank]), null);

  const promptBlock = formatWordBankPromptContext([bank]);
  assert.match(promptBlock, /H: natural resources/);
  assert.match(promptBlock, /C: social isolation/);
});

test('splitGroupedMultiQuestionItem drops correct answers and extracts only wrong blanks cleanly', () => {
  const [bank] = normalizeWordBankList(
    [
      {
        passageRef: 3,
        questionRange: '36-40',
        questionTypeHint: 'Summary',
        questionTemplates: [
          { num: '36', textSnippet: 'building social networks between different companies could result in _____' },
          { num: '37', textSnippet: 'similar policies in relation to the general public could lead to changes in the use of _____' },
          { num: '38', textSnippet: 'It might also be possible to use such policies to reduce _____' },
          { num: '39', textSnippet: 'social networks may bring political groups closer together, and could also provide more insight into the influence of groups on _____' },
        ],
        options: SAMPLE_BANK_OPTIONS,
      },
    ],
    3
  );

  // Mega-card exactly matching user screenshot image_c7f57ca2.png
  const megaCard = {
    num: '36-40',
    passageRef: 3,
    type: 'Summary',
    questionText:
      'Complete the summary using the list of words and phrases, A-H, below. In business, building social networks between different companies could result in [______] while similar policies in relation to the general public could lead to changes in the use of [______]. It might also be possible to use such policies to reduce [______], and the writer claims that social networks may bring political groups closer together, and could also provide more insight into the influence of groups on [______].',
    userAns: '36: F (new ideas); 37: A (different individuals); 38: H (natural resources); 39: B (social conflict)',
    correctAns: '36: F (new ideas); 37: A (different individuals); 38: C (social isolation); 39: B (social conflict)',
  };

  const split = splitGroupedMultiQuestionItem(megaCard, [bank]);
  assert.equal(split.length, 1);
  assert.equal(split[0].num, '38');
  assert.equal(split[0].userAns, 'H (natural resources)');
  assert.equal(split[0].correctAns, 'C (social isolation)');
  assert.match(split[0].questionText, /It might also be possible/i);

  assert.equal(areAnswersEquivalent('F', 'F (new ideas)', SAMPLE_BANK_OPTIONS), true);
  assert.equal(areAnswersEquivalent('H (natural resources)', 'C (social isolation)', SAMPLE_BANK_OPTIONS), false);
  assert.equal(isMissingAnswer('Not provided'), true);
  assert.equal(normalizeAnswerPlaceholder('Not provided', 'Chưa chọn'), 'Chưa chọn');

  // Cropped sentence ". It might also be possible to use such policies to reduce _____" resolves to exact #38!
  assert.equal(
    inferQuestionNumberFromTemplates('. It might also be possible to use such policies to reduce _____', bank),
    '38'
  );
  const croppedFixed = applyWordBankToExtractedQuestion(
    {
      id: 'crop-1',
      num: '36-40',
      passageRef: 3,
      type: 'Summary',
      qText: '. It might also be possible to use such policies to reduce _____',
      pText: '',
      images: [],
      userAns: 'H',
      correctAns: 'C',
      errors: {},
      kwQ: '',
      kwP: '',
      analysis: '',
      lesson: '',
      collapsed: false,
    },
    [bank],
    0
  );
  assert.equal(croppedFixed.num, '38');
  assert.equal(croppedFixed.qText, 'It might also be possible to use such policies to reduce _____');
  assert.equal(croppedFixed.userAns, 'H (natural resources)');
  assert.equal(croppedFixed.correctAns, 'C (social isolation)');
});

test('Word bank extraction & attachment keep inline MCQ1 isolated while supporting multi-format shared IELTS tables', () => {
  // 1. 4-option MCQ and TFNG/YNNG must ALWAYS be rejected by normalizeWordBankList
  const rejected = normalizeWordBankList(
    [
      {
        passageRef: 3,
        questionRange: '28',
        questionTypeHint: 'MCQ1',
        options: [
          { label: 'A', text: 'Sequels receive less publicity than the original musicals.' },
          { label: 'B', text: 'Musicals can be a risky investment in financial terms.' },
          { label: 'C', text: 'Musicals tended to decline in popularity after the 1960s.' },
          { label: 'D', text: 'Sociological research methods are rarely applied to musicals.' },
        ],
      },
      {
        passageRef: 3,
        questionRange: '29',
        options: [
          { label: 'A', text: 'They prefer working alone on long-term creative projects.' },
          { label: 'B', text: 'They collaborate more often during early research phases.' },
          { label: 'C', text: 'They rely heavily on government funding for laboratory work.' },
          { label: 'D', text: 'They avoid publishing negative results in academic journals.' },
        ],
      },
      {
        passageRef: 1,
        questionRange: '1-5',
        questionTypeHint: 'TFNG',
        options: [
          { label: 'TRUE', text: 'Agrees with passage' },
          { label: 'FALSE', text: 'Contradicts passage' },
        ],
      },
    ],
    3
  );
  assert.equal(rejected.length, 0);

  // 2. Multi-format shared tables (Summary + MatchingHeading + MatchingFeature) are stored cleanly per format
  const multiBanks = normalizeWordBankList(
    [
      {
        passageRef: 3,
        questionRange: '36-40',
        title: 'List of words and phrases, A-H',
        questionTypeHint: 'Summary',
        options: SAMPLE_BANK_OPTIONS,
      },
      {
        passageRef: 2,
        questionRange: '14-18',
        title: 'List of Headings',
        questionTypeHint: 'MatchingHeading',
        options: [
          { label: 'i', text: 'A brief history of coastal trade' },
          { label: 'ii', text: 'Unexpected economic consequences' },
          { label: 'iii', text: 'Modern conservation initiatives' },
        ],
      },
      {
        passageRef: 2,
        questionRange: '19-22',
        title: 'List of Researchers',
        questionTypeHint: 'MatchingFeature',
        options: [
          { label: 'A', text: 'Dr. Elena Rostova' },
          { label: 'B', text: 'Prof. Marcus Vance' },
          { label: 'C', text: 'Dr. Liam Chen' },
          { label: 'D', text: 'Prof. Sarah Jenkins' },
        ],
      },
    ],
    3
  );
  assert.equal(multiBanks.length, 3);
  assert.equal(multiBanks[0].questionTypeHint, 'Summary');
  assert.equal(multiBanks[1].questionTypeHint, 'MatchingHeading');
  assert.equal(multiBanks[1].passageRef, 2);
  assert.equal(multiBanks[2].questionTypeHint, 'MatchingFeature');

  const summaryBank = multiBanks[0];

  const mcqQuestionText =
    'What does the writer say about musicals in the second paragraph? A. Sequels receive less publicity than the original musicals. B. Musicals can be a risky investment in financial terms. C. Musicals tended to decline in popularity after the 1960s. D. Sociological research methods are rarely applied to musicals.';

  assert.equal(
    findMatchingWordBankForQuestion(
      {
        num: '28',
        passageRef: 3,
        type: 'Summary', // even if polluted type!
        qText: mcqQuestionText,
        userAns: 'A',
        correctAns: 'B',
      },
      multiBanks
    ),
    null
  );

  // 3. Already-polluted Câu 28 card (exactly like screenshot image_66feca37.png) must auto-heal back to MCQ1!
  const pollutedMcq28: IELTSQuestion = {
    id: 'q-28-polluted',
    num: '28',
    passageRef: 3,
    type: 'Summary',
    qText: mcqQuestionText,
    pText: 'Musicals have been big business for decades, but investors have to guess which shows will be a hit.',
    images: [],
    options: SAMPLE_BANK_OPTIONS,
    userAns: 'A (different individuals)',
    correctAns: 'B (social conflict)',
    errors: { E1: 1 },
    kwQ: 'musicals',
    kwP: 'investors have to guess',
    analysis: '',
    lesson: '',
    collapsed: false,
  };

  const healedMcq28 = applyWordBankToExtractedQuestion(pollutedMcq28, multiBanks, 0);
  assert.equal(healedMcq28.num, '28');
  assert.equal(healedMcq28.type, 'MCQ1');
  assert.equal(healedMcq28.options, undefined);
  assert.equal(healedMcq28.userAns, 'A (Sequels receive less publicity than the original musicals.)');
  assert.equal(healedMcq28.correctAns, 'B (Musicals can be a risky investment in financial terms.)');

  // 4. Plain word-fill completion (no letters like A-H) must NOT attach lettered word bank
  assert.equal(
    findMatchingWordBankForQuestion(
      {
        num: '32-35',
        passageRef: 3,
        type: 'Summary',
        qText: 'The study measured the impact of _____ on urban air quality.',
        userAns: 'traffic',
        correctAns: 'emissions',
      },
      [summaryBank]
    ),
    null
  );

  // 5. Heading and Feature questions match only their own format's saved table
  const headingQ: IELTSQuestion = {
    id: 'q-15',
    num: '15',
    passageRef: 2,
    type: 'MatchingHeading',
    qText: 'Paragraph B',
    pText: '',
    images: [],
    userAns: 'i',
    correctAns: 'ii',
    errors: {},
    kwQ: '',
    kwP: '',
    analysis: '',
    lesson: '',
    collapsed: false,
  };
  const fixedHeading = applyWordBankToExtractedQuestion(headingQ, multiBanks, 0);
  assert.equal(fixedHeading.type, 'MatchingHeading');
  assert.equal(fixedHeading.userAns, 'i (A brief history of coastal trade)');
  assert.equal(fixedHeading.correctAns, 'ii (Unexpected economic consequences)');
  assert.equal(fixedHeading.options?.length, 3);

  const featureQ: IELTSQuestion = {
    id: 'q-20',
    num: '20',
    passageRef: 2,
    type: 'MatchingFeature',
    qText: 'Urban greening increases neighborhood cohesion.',
    pText: '',
    images: [],
    userAns: 'A',
    correctAns: 'C',
    errors: {},
    kwQ: '',
    kwP: '',
    analysis: '',
    lesson: '',
    collapsed: false,
  };
  const fixedFeature = applyWordBankToExtractedQuestion(featureQ, multiBanks, 0);
  assert.equal(fixedFeature.type, 'MatchingFeature');
  assert.equal(fixedFeature.userAns, 'A (Dr. Elena Rostova)');
  assert.equal(fixedFeature.correctAns, 'C (Dr. Liam Chen)');
  assert.equal(fixedFeature.options?.length, 4);

  // Rebuilding saved tables from questions preserves each format cleanly and ignores MCQ1
  const rebuilt = extractSharedWordBanksFromQuestions([healedMcq28, fixedHeading, fixedFeature]);
  assert.equal(rebuilt.length, 2);
  assert.equal(rebuilt[0].questionTypeHint, 'MatchingHeading');
  assert.equal(rebuilt[1].questionTypeHint, 'MatchingFeature');
});

test('Regression: Câu 40 [Answer A/B/C/D] misclassified as MCQ1 & Câu 37 hallucinated options heal completely with Q36-40 table', () => {
  const [summaryBank] = normalizeWordBankList(
    [
      {
        passageRef: 3,
        questionRange: 'Questions 36-40',
        title: 'List of words and phrases, A-H',
        questionTypeHint: 'Summary',
        options: SAMPLE_BANK_OPTIONS,
      },
    ],
    3
  );

  assert.equal(
    sanitizeBlankPlaceholder('could also provide more insight into the influence of groups on [Answer A/B/C/D]'),
    'could also provide more insight into the influence of groups on _____'
  );

  // Reproduce screenshot image_ae9dd8f3.png (Câu 40)
  const brokenQ40: IELTSQuestion = {
    id: 'q-40',
    num: '40',
    passageRef: 3,
    type: 'MCQ1',
    qText:
      'and the writer claims that social networks may bring political groups closer together, and could also provide more insight into the influence of groups on [Answer A/B/C/D]',
    pText:
      "Network science shows such a distinction to be overly simplistic. Shine a light on how people assemble into groups and you'll also see how group membership affects each person in that group.",
    images: [],
    userAns: 'B',
    correctAns: 'A',
    errors: { E1: 1 },
    kwQ: '',
    kwP: '',
    analysis: '',
    lesson: '',
    collapsed: false,
  };

  const healedQ40 = applyWordBankToExtractedQuestion(brokenQ40, [summaryBank], 0);
  assert.equal(healedQ40.num, '40');
  assert.equal(healedQ40.type, 'Summary');
  assert.equal(
    healedQ40.qText,
    'and the writer claims that social networks may bring political groups closer together, and could also provide more insight into the influence of groups on _____'
  );
  assert.equal(healedQ40.userAns, 'B (social conflict)');
  assert.equal(healedQ40.correctAns, 'A (different individuals)');
  assert.equal(healedQ40.options?.length, 8);

  // Reproduce screenshot image_62e41be9.png (Câu 37 with hallucinated A=natural resources, H=energy)
  const brokenQ37: IELTSQuestion = {
    id: 'q-37',
    num: '37',
    passageRef: 3,
    type: 'Summary',
    qText: 'while similar policies in relation to the general public could lead to changes in the use of _____',
    pText: 'Policies could tap into this, just as they could try to set up new social norms in, for example, domestic energy conservation.',
    images: [],
    userAns: 'A (natural resources)',
    correctAns: 'H (energy)',
    errors: { E1: 1 },
    kwQ: 'changes in the use of',
    kwP: 'domestic energy conservation',
    analysis: '',
    lesson: '',
    collapsed: false,
  };

  const healedQ37 = applyWordBankToExtractedQuestion(brokenQ37, [summaryBank], 1);
  assert.equal(healedQ37.num, '37');
  assert.equal(healedQ37.type, 'Summary');
  assert.equal(healedQ37.userAns, 'A (different individuals)');
  assert.equal(healedQ37.correctAns, 'H (natural resources)');
  assert.equal(healedQ37.options?.length, 8);
});

test('Regression: Matching Information matrix grid (Q14-16) rejects fake word bank & heals misclassified MatchingHeading Câu 15 -> MatchingInfo', () => {
  const bogusBankOptions = [
    { label: 'A', text: 'a myth that people talking to themselves are mentally ill' },
    { label: 'B', text: 'neuroscientific support for a connection between self-talk and emotions' },
    { label: 'C', text: 'a recognition that others share our reactions' },
    { label: 'D', text: 'examples of self-talk in children' },
    { label: 'E', text: 'the negative impact of chatter' },
    { label: 'F', text: 'techniques to create distance from our difficulties' },
  ];

  // 1. normalizeWordBankList rejects both explicit MatchingInfo and non-Roman A-F banks claiming MatchingHeading
  const rejectedBanks = normalizeWordBankList(
    [
      {
        passageRef: 2,
        questionRange: '14-16',
        title: 'List of Headings',
        questionTypeHint: 'MatchingHeading',
        options: bogusBankOptions,
      },
      {
        passageRef: 2,
        questionRange: '14-16',
        title: 'Which paragraph contains the following information',
        questionTypeHint: 'MatchingInfo',
        options: bogusBankOptions,
      },
    ],
    2
  );
  assert.equal(rejectedBanks.length, 0);

  // 2. Even if Gemini mislabels a bogus bank as Summary, filterPollutedWordBanksAgainstQuestions purges it via question clue overlap!
  const sneakyBanks = normalizeWordBankList(
    [
      {
        passageRef: 2,
        questionRange: '14-16',
        questionTypeHint: 'Summary',
        options: bogusBankOptions,
      },
    ],
    2
  );
  const q15Polluted: IELTSQuestion = {
    id: 'q-15-bug',
    num: '15',
    passageRef: 2,
    type: 'MatchingHeading',
    qText: 'a recognition that others share our reactions',
    pText: 'The solution is not to silence the inner voice...',
    images: [],
    options: bogusBankOptions,
    userAns: 'E (the negative impact of chatter)',
    correctAns: 'F (techniques to create distance from our difficulties)',
    errors: { E1: 1 },
    kwQ: 'negative impact of chatter',
    kwP: 'techniques to create distance from our difficulties',
    analysis: '',
    lesson: '',
    collapsed: false,
  };

  const survivingBanks = filterPollutedWordBanksAgainstQuestions(sneakyBanks, [q15Polluted]);
  assert.equal(survivingBanks.length, 0);

  // 3. Question Card self-heals to MatchingInfo, strips bogus table & strips hallucinated parentheticals!
  const healedQ15 = applyWordBankToExtractedQuestion(q15Polluted, survivingBanks, 0);
  assert.equal(healedQ15.num, '15');
  assert.equal(healedQ15.type, 'MatchingInfo');
  assert.equal(healedQ15.options, undefined);
  assert.equal(healedQ15.userAns, 'E');
  assert.equal(healedQ15.correctAns, 'F');
  assert.equal(extractStandaloneAnswerLetter('Paragraph E'), 'E');
  assert.equal(areOptionsValidForQuestionType('MatchingInfo', bogusBankOptions), false);
  assert.equal(areOptionsValidForQuestionType('MatchingHeading', bogusBankOptions), false);

  // 4. Anatomy classifier accurately separates all formats regardless of layout or noisy initial type
  assert.equal(
    classifyQuestionTypeByAnatomy({
      type: 'MCQ1',
      qText: 'The study confirms all participants slept earlier.',
      userAns: 'YES',
      correctAns: 'NO',
    }),
    'YNNG'
  );
  assert.equal(
    classifyQuestionTypeByAnatomy({
      type: 'MatchingHeading',
      qText: 'examples of self-talk in children',
      userAns: 'D',
      correctAns: 'F',
    }),
    'MatchingInfo'
  );
  assert.equal(
    classifyQuestionTypeByAnatomy({
      type: 'MatchingInfo',
      qText: 'Paragraph B',
      userAns: 'iv',
      correctAns: 'ii',
    }),
    'MatchingHeading'
  );
  assert.equal(normalizeQuestionType('Note Completion'), 'Note Completion');
  assert.equal(normalizeQuestionType('Matching Information'), 'MatchingInfo');
});


