import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ListeningQuestion,
  LISTENING_ERROR_TYPES,
  LISTENING_TRAP_TYPES,
  normalizeListeningErrorCode,
  normalizeListeningTrapCode,
  getListeningErrorMeta,
  getListeningTrapMeta,
} from '../listeningTypes';
import {
  isLegacyListeningFallbackText,
  hasCorruptedListeningCounterArgs,
  needsDeepListeningEnrichment,
  getCanonicalListeningErrorCodes,
  getCanonicalListeningDetectedTraps,
  mergeEnrichedListeningAnalysis,
  parseListeningTranscriptForTTS,
  resolveListeningSectionTranscript,
  resolveListeningPartFullTranscript,
  splitCombinedListeningTranscript,
  combineListeningTranscripts,
} from './listeningAnalysisUtils';

function makeBaseListeningQuestion(overrides: Partial<ListeningQuestion> = {}): ListeningQuestion {
  return {
    id: 'lis-q-1',
    num: '14',
    sectionRef: 2,
    type: 'MapPlan',
    qText: 'Which building houses the blacksmith forge? Choose A-H.',
    userAns: 'B',
    correctAns: 'E',
    transcript:
      'GUIDE: You might think the ancient forge is the first building B, but that is actually the souvenir stall. Keep going past the fountain, and the blacksmith forge is building E.',
    kwQ: 'blacksmith forge',
    kwP: 'actually the souvenir stall ... building E',
    errorCodes: ['B2'],
    errors: { B2: 1 },
    lesson: '',
    ...overrides,
  };
}

test('LISTENING_ERROR_TYPES defines the exact 17-code A/B/P/S taxonomy and migrates legacy codes cleanly', () => {
  assert.equal(LISTENING_ERROR_TYPES.length, 17);
  assert.equal(normalizeListeningErrorCode('L1'), 'B1');
  assert.equal(normalizeListeningErrorCode('L2'), 'A2');
  assert.equal(normalizeListeningErrorCode('L3'), 'A1');
  assert.equal(normalizeListeningErrorCode('L4'), 'B2');
  assert.equal(normalizeListeningErrorCode('L5'), 'B7');
  assert.equal(normalizeListeningErrorCode('F1'), 'B2');
  assert.equal(normalizeListeningErrorCode('F2'), 'B5');
  assert.equal(normalizeListeningErrorCode('F3'), 'B6');
  assert.equal(normalizeListeningErrorCode('P5'), 'A3');
  assert.equal(normalizeListeningErrorCode('P6'), 'S2');
  assert.equal(normalizeListeningErrorCode('E01'), 'B1');
  assert.equal(normalizeListeningErrorCode('E05'), 'A1');
  assert.equal(normalizeListeningErrorCode('E07'), 'P3');
  assert.equal(normalizeListeningErrorCode('S04'), 'P4');
  assert.equal(normalizeListeningErrorCode('S05'), 'S1');
  assert.equal(normalizeListeningErrorCode('B3'), 'B3');
  assert.equal(normalizeListeningErrorCode('B4'), 'B4');
  assert.equal(getListeningErrorMeta('B3').name, 'Nhầm người nói (A vs B)');
  assert.equal(getListeningErrorMeta('B4').name, 'Nhầm chủ thể hành động');
});

test('hasCorruptedListeningCounterArgs flags third-option leakage in MCQ/Map counterArguments', () => {
  const corrupted = makeBaseListeningQuestion({
    userAns: 'B',
    correctAns: 'E',
    counterArguments: [
      {
        objection: 'Người nghe nghe thấy first building B nên chọn B.',
        rebuttal: 'Ngay sau đó có từ actually đính chính B là souvenir stall.',
      },
      {
        objection: 'Phương án D có nhắc đến đài phun nước fountain.',
        rebuttal: 'Fountain chỉ là điểm đi ngang qua, không phải đích.',
      },
    ],
    aiDetailed: {
      step1_correctExplanation: '• **Trích dẫn:** building E',
      step2_distractorTrap: '• **Mạch nghĩ:** Vội vàng chốt đáp án trước cụm đảo chiều.',
    },
  });
  assert.equal(hasCorruptedListeningCounterArgs(corrupted), true);
  assert.equal(needsDeepListeningEnrichment(corrupted), true);
});

test('needsDeepListeningEnrichment detects legacy prose or missing counter-arguments', () => {
  const legacyQ = makeBaseListeningQuestion({
    aiAnalysis: '1. Học viên sai do nhầm lẫn phát âm (E05: /striːm/ vs /strɪŋ/).',
  });
  assert.equal(isLegacyListeningFallbackText(legacyQ.aiAnalysis), true);
  assert.equal(needsDeepListeningEnrichment(legacyQ), true);

  const enrichedWithoutTraps = makeBaseListeningQuestion({
    counterArguments: [
      { objection: 'Biện hộ B 1', rebuttal: 'Đáp trả B 1' },
      { objection: 'Biện hộ E 2', rebuttal: 'Đáp trả E 2' },
    ],
    aiDetailed: {
      step1_correctExplanation: '• **Trích dẫn gốc:** "..."\n• **Bắc cầu:** ...',
      step2_distractorTrap: '• **Mạch nghĩ thật:** "..."\n• **Điểm gãy:** ...',
    },
  });
  assert.equal(needsDeepListeningEnrichment(enrichedWithoutTraps), true);

  const fullyEnrichedQ = makeBaseListeningQuestion({
    detectedTraps: [
      {
        code: 'T1',
        name: 'Bẫy chuyển hướng (Contrast)',
        group: 'vocab',
        evidence: 'but that is actually the souvenir stall',
      },
    ],
    primaryTrapCode: 'T1',
    counterArguments: [
      { objection: 'Biện hộ B 1', rebuttal: 'Đáp trả B 1' },
      { objection: 'Biện hộ E 2', rebuttal: 'Đáp trả E 2' },
    ],
    aiDetailed: {
      step1_correctExplanation: '• **Trích dẫn gốc:** "..."\n• **Bắc cầu:** ...',
      step2_distractorTrap: '• **Mạch nghĩ thật:** "..."\n• **Điểm gãy:** ...',
    },
  });
  assert.equal(needsDeepListeningEnrichment(fullyEnrichedQ), false);
});

test('mergeEnrichedListeningAnalysis preserves canonical A/B/P/S error selections and debate history', () => {
  const existing = makeBaseListeningQuestion({
    errorCodes: ['E07', 'L4'],
    errors: { E07: 1, L4: 1 },
    debateHistory: [{ role: 'user', text: 'Sao không phải B?', timestamp: '2026-11-14T00:00:00Z' }],
  });
  assert.deepEqual(getCanonicalListeningErrorCodes(existing), ['P3', 'B2']);

  const merged = mergeEnrichedListeningAnalysis(existing, {
    step1_correctExplanation: '• **Trích dẫn gốc:** "..."',
    step2_distractorTrap: '• **Mạch nghĩ thật:** "..."',
    counterArguments: [
      { objection: 'Biện hộ 1', rebuttal: 'Đáp trả 1' },
      { objection: 'Biện hộ 2', rebuttal: 'Đáp trả 2' },
    ],
    primaryErrorCode: 'B2',
    step3_suggestedErrors: [{ code: 'T01', name: 'Ignored old name', confidence: 90, reason: 'Chuyển hướng' }],
    step4_actionableRule: 'Hành động: Đặt bút chì xuống giấy cho đến khi hết câu đính chính.',
  });

  assert.deepEqual(merged.errorCodes, ['P3', 'B2']);
  assert.equal(merged.debateHistory?.length, 1);
  assert.equal(merged.aiDetailed?.step3_suggestedErrors?.[0].code, 'B2');
  assert.equal(merged.counterArguments?.length, 2);
});

test('parseListeningTranscriptForTTS distinguishes multi-speaker dialogues vs single-speaker monologues', () => {
  const dialogue =
    'MARTIN: "I thought funding was the issue."\nSARAH: "Actually, oh wait, I mean it was the uneven sample size."';
  const parsedMulti = parseListeningTranscriptForTTS(dialogue);
  assert.equal(parsedMulti.mode, 'multi');
  assert.equal(parsedMulti.turns.length, 2);
  assert.equal(parsedMulti.turns[0].speaker, 'MARTIN');
  assert.equal(parsedMulti.turns[1].speaker, 'SARAH');
  assert.match(parsedMulti.turns[1].text, /<breath>/);

  const monologue =
    'LECTURER: "Coral reefs absorb solar radiation... many assume it happens only at the surface."';
  const parsedSingle = parseListeningTranscriptForTTS(monologue);
  assert.equal(parsedSingle.mode, 'single');
  assert.equal(parsedSingle.turns.length, 1);
  assert.match(parsedSingle.cleanText, /<breath>/);
});

test('resolveListeningSectionTranscript & resolveListeningPartFullTranscript match s1..s4 parts cleanly', () => {
  const transcripts = {
    s1: 'Part 1 Receptionist booking dialogue',
    s2: 'Part 2 Town heritage map monologue',
    s3: 'Part 3 Research tutorial discussion',
    s4: 'Part 4 Marine biology lecture',
  };

  assert.equal(
    resolveListeningSectionTranscript(
      makeBaseListeningQuestion({ num: '24', sectionRef: undefined, transcript: '' }),
      'Fallback',
      'full_test',
      transcripts
    ),
    'Part 3 Research tutorial discussion'
  );
  assert.equal(
    resolveListeningPartFullTranscript(
      makeBaseListeningQuestion({ num: '24', sectionRef: undefined, transcript: 'Short 1-sentence snippet' }),
      'Fallback',
      'full_test',
      transcripts
    ),
    'Part 3 Research tutorial discussion'
  );
  assert.equal(
    resolveListeningSectionTranscript(
      makeBaseListeningQuestion({ num: '12', sectionRef: 2, transcript: '' }),
      'Single Part Transcript',
      'section',
      transcripts
    ),
    'Single Part Transcript'
  );

  const combined = combineListeningTranscripts(transcripts);
  const split = splitCombinedListeningTranscript(combined);
  assert.ok(split);
  assert.equal(split?.s1, transcripts.s1);
  assert.equal(split?.s2, transcripts.s2);
  assert.equal(split?.s3, transcripts.s3);
  assert.equal(split?.s4, transcripts.s4);
});

test('LISTENING_TRAP_TYPES defines the exact 8-code T/D/C taxonomy and getCanonicalListeningDetectedTraps normalizes cleanly', () => {
  assert.equal(LISTENING_TRAP_TYPES.length, 8);
  assert.deepEqual(
    LISTENING_TRAP_TYPES.map((t) => t.code),
    ['T1', 'T2', 'T3', 'T4', 'D1', 'D2', 'D3', 'C1']
  );
  assert.equal(normalizeListeningTrapCode('t1'), 'T1');
  assert.equal(getListeningTrapMeta('D2').name, 'Bẫy tự sửa lỗi (Self-Correction)');
  assert.equal(getListeningTrapMeta('C1').group, 'context');

  const q = makeBaseListeningQuestion({
    detectedTraps: [
      { code: 't1', name: 'Old name', evidence: 'but that is actually the souvenir stall' },
      { code: 'T1', name: 'Duplicate' },
      { code: 'C1', name: 'Bẫy từ khóa gây nhiễu (Distractor)', mechanism: 'Gài tên sát B' },
      { code: 'UNKNOWN', name: 'Invalid' },
    ],
  });
  const canonical = getCanonicalListeningDetectedTraps(q);
  assert.equal(canonical.length, 2);
  assert.equal(canonical[0].code, 'T1');
  assert.equal(canonical[0].name, 'Bẫy chuyển hướng (Contrast)');
  assert.equal(canonical[0].evidence, 'but that is actually the souvenir stall');
  assert.equal(canonical[1].code, 'C1');
});

test('mergeEnrichedListeningAnalysis populates detectedTraps/primaryTrapCode and respects lessonEditedManually', () => {
  const autoQ = makeBaseListeningQuestion({ lesson: 'Old automatic rule' });
  const mergedAuto = mergeEnrichedListeningAnalysis(autoQ, {
    step1_correctExplanation: '• **Trích dẫn:** building E',
    step2_distractorTrap: '• **Mạch nghĩ:** Vội vàng chốt',
    detectedTraps: [
      {
        code: 'T1',
        name: 'Bẫy chuyển hướng (Contrast)',
        evidence: 'but that is actually the souvenir stall',
      },
    ],
    primaryTrapCode: 'T1',
    counterArguments: [
      { objection: 'Cãi 1', rebuttal: 'Đáp 1' },
      { objection: 'Cãi 2', rebuttal: 'Đáp 2' },
    ],
    step4_actionableRule: 'Hành động: Giữ bút qua cụm chuyển hướng.',
  });
  assert.equal(mergedAuto.detectedTraps?.length, 1);
  assert.equal(mergedAuto.primaryTrapCode, 'T1');
  assert.equal(mergedAuto.lesson, 'Hành động: Giữ bút qua cụm chuyển hướng.');

  const manualQ = makeBaseListeningQuestion({
    lesson: 'Custom user handwritten rule',
    lessonEditedManually: true,
  });
  const mergedManual = mergeEnrichedListeningAnalysis(manualQ, {
    step4_actionableRule: 'Hành động: Rule mới từ AI.',
  });
  assert.equal(mergedManual.lesson, 'Custom user handwritten rule');
  assert.equal(mergedManual.aiDetailed?.step4_actionableRule, 'Custom user handwritten rule');
});

test('summarizeListeningMistakeProfile aggregates both encountered Cú Lừa traps and student error codes for Audio Lab', async () => {
  const { summarizeListeningMistakeProfile } = await import('./listeningAnalysisUtils');
  const summary = summarizeListeningMistakeProfile([
    {
      id: 't1',
      name: 'Cam 18 Test 2',
      date: '2026-11-16',
      sectionMode: 'full_test',
      difficulty: 'cambridge_standard',
      correct: 32,
      total: 40,
      bandScore: '7.5',
      createdAt: '2026-11-16T00:00:00Z',
      updatedAt: '2026-11-16T00:00:00Z',
      questions: [
        makeBaseListeningQuestion({
          id: 'q-a',
          errorCodes: ['B2'],
          errors: { B2: 1 },
          detectedTraps: [
            { code: 'T1', name: 'Bẫy chuyển hướng (Contrast)', evidence: 'but actually' },
            { code: 'D2', name: 'Bẫy tự sửa lỗi (Self-Correction)', evidence: 'oh wait' },
          ],
        }),
        makeBaseListeningQuestion({
          id: 'q-b',
          errorCodes: ['B2', 'B7'],
          errors: { B2: 1, B7: 1 },
          detectedTraps: [
            { code: 'T1', name: 'Bẫy chuyển hướng (Contrast)', evidence: 'however' },
            { code: 'D1', name: 'Bẫy tráo đổi số liệu', evidence: '50 -> 40' },
          ],
        }),
      ],
    },
  ]);

  assert.equal(summary.mistakesPayload.length, 2);
  assert.equal(summary.topCuLua[0].code, 'T1');
  assert.equal(summary.topCuLua[0].count, 2);
  assert.equal(summary.topErrors[0].code, 'B2');
  assert.equal(summary.topErrors[0].count, 2);
  assert.equal(summary.mistakesPayload[0].detectedTraps.length, 2);
});


