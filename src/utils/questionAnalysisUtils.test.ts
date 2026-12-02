import test from 'node:test';
import assert from 'node:assert/strict';
import { IELTSQuestion } from '../types';
import {
  isLegacyFallbackStepText,
  hasCorruptedCounterArguments,
  needsDeepPreemptiveEnrichment,
  hasEnrichableContext,
  resolveQuestionPassageText,
  mergeEnrichedAnalysisIntoQuestion,
} from './questionAnalysisUtils';

function makeBaseQuestion(overrides: Partial<IELTSQuestion> = {}): IELTSQuestion {
  return {
    id: 'q-1',
    num: '14',
    type: 'MatchingHeading',
    qText: 'Paragraph A',
    pText: 'A. A pantomime performance is a unique blend of eccentricity and absurdity...',
    images: [],
    userAns: 'v. A way of dealing with a negative attitude toward pantomime',
    correctAns: 'iv. Discovering pantomime at a young age',
    errors: { E1: 1 },
    kwQ: '',
    kwP: '',
    analysis: '',
    lesson: '',
    collapsed: false,
    ...overrides,
  };
}

test('isLegacyFallbackStepText detects empty and old fallback templates', () => {
  assert.equal(isLegacyFallbackStepText(''), true);
  assert.equal(
    isLegacyFallbackStepText(
      'Đoạn văn gốc: "A. A pantomime performance...". Đối chiếu trực tiếp cấu trúc [Chủ thể – Động từ – Phạm vi] cho thấy đáp án chuẩn là iv.'
    ),
    true
  );
  assert.equal(
    isLegacyFallbackStepText(
      'Bạn chọn "v. A way of dealing...". Examiner đặt mồi bằng từ khóa giống bề mặt hoặc phương án hợp lý ngoài đời, khiến bạn bỏ qua sai khác ở chủ thể, lượng từ hoặc quan hệ cú pháp.'
    ),
    true
  );
  assert.equal(
    isLegacyFallbackStepText(
      'Bạn chọn "C" do bị nhiễu bởi từ khóa bề mặt hoặc suy đoán quá xa thông tin tác giả đưa ra.'
    ),
    true
  );
  assert.equal(
    isLegacyFallbackStepText('• **Trích dẫn gốc:** "She first saw it aged seven..."\n• **Đối chiếu:** Tác giả nhấn mạnh ký ức tuổi thơ.'),
    false
  );
});

test('hasCorruptedCounterArguments detects when counter-argument defends a third option letter not chosen by the student', () => {
  const corruptedMcq = makeBaseQuestion({
    type: 'MCQ1',
    userAns: 'B',
    correctAns: 'A',
    counterArguments: [
      {
        objection: 'Người đọc thấy cụm unusually vivid memories nên chọn B.',
        rebuttal: 'Đó chỉ là kết quả tiêm hóa chất.',
      },
      {
        objection: 'Phương án D có nhắc tới rearranged maze giống trong bài.',
        rebuttal: 'Bài đọc nói mất 40% lâu hơn chứ không quickly.',
      },
    ],
  });
  assert.equal(hasCorruptedCounterArguments(corruptedMcq), true);
  assert.equal(needsDeepPreemptiveEnrichment(corruptedMcq), true);

  const validMcq = makeBaseQuestion({
    type: 'MCQ1',
    userAns: 'B',
    correctAns: 'A',
    counterArguments: [
      {
        objection: 'Phương án B dùng đúng cụm unusually vivid memories trong đoạn.',
        rebuttal: 'Cụm này chỉ mô tả kết quả can thiệp hóa chất chứ không trả lời mục đích thí nghiệm Bruvik.',
      },
      {
        objection: 'Phương án A nói về thông tin familiar nhưng bài đọc chỉ nhắc đến mastered.',
        rebuttal: 'Những đường đã mastered (thành thạo) chính là những thứ quen thuộc (familiar) với chuột.',
      },
    ],
    aiAnalysis: {
      step1_correctExplanation: '• **Trích dẫn gốc:** "..."',
      step2_distractorTrap: '• **Phân tích:** "..."',
    },
  });
  assert.equal(hasCorruptedCounterArguments(validMcq), false);
  assert.equal(needsDeepPreemptiveEnrichment(validMcq), false);
});

test('needsDeepPreemptiveEnrichment returns true if counterArguments < 2 or legacy prose is present', () => {
  const emptyQ = makeBaseQuestion();
  assert.equal(needsDeepPreemptiveEnrichment(emptyQ), true);

  const singleCounterQ = makeBaseQuestion({
    counterArguments: [{ objection: 'Lý lẽ 1', rebuttal: 'Đáp trả 1' }],
    aiAnalysis: {
      step1_correctExplanation: '• **Trích dẫn gốc:** "..."',
      step2_distractorTrap: '• **Cơ chế bẫy:** "..."',
    },
  });
  assert.equal(needsDeepPreemptiveEnrichment(singleCounterQ), true);

  const legacyStep2Q = makeBaseQuestion({
    counterArguments: [
      { objection: 'Lý lẽ 1', rebuttal: 'Đáp trả 1' },
      { objection: 'Lý lẽ 2', rebuttal: 'Đáp trả 2' },
    ],
    aiAnalysis: {
      step1_correctExplanation: '• **Trích dẫn gốc:** "..."',
      step2_distractorTrap:
        'Bạn chọn "v". Examiner đặt mồi bằng từ khóa giống bề mặt hoặc phương án hợp lý ngoài đời.',
    },
  });
  assert.equal(needsDeepPreemptiveEnrichment(legacyStep2Q), true);
});

test('hasEnrichableContext checks question/quote/passage + answers/images', () => {
  assert.equal(hasEnrichableContext(makeBaseQuestion()), true);
  assert.equal(
    hasEnrichableContext(
      makeBaseQuestion({ qText: '', pText: '', userAns: '', correctAns: '', images: [] }),
      ''
    ),
    false
  );
  assert.equal(
    hasEnrichableContext(
      makeBaseQuestion({ qText: '', pText: '', images: [] }),
      'Full passage context available'
    ),
    true
  );
});

test('resolveQuestionPassageText selects p1/p2/p3 in full_test mode', () => {
  const passages = { p1: 'Passage One', p2: 'Passage Two', p3: 'Passage Three' };
  assert.equal(
    resolveQuestionPassageText(makeBaseQuestion({ num: '28', passageRef: undefined }), 'full_test', 'Fallback', passages),
    'Passage Three'
  );
  assert.equal(
    resolveQuestionPassageText(makeBaseQuestion({ num: '14', passageRef: 2 }), 'passage', 'Single Passage', passages),
    'Single Passage'
  );
});

test('mergeEnrichedAnalysisIntoQuestion preserves richer non-legacy prose on auto-enrich, and overwrites cleanly on forceReplace', () => {
  const richExistingStep2 =
    '• **Chuỗi lập luận:** Khi đọc thấy cụm "unusually vivid memories" xuất hiện ngay trong đoạn mô tả thí nghiệm chuột bị tiêm hóa chất, bạn dễ hiểu nhầm đây là phát hiện chính mà thí nghiệm Bruvik muốn chứng minh. Thực chất phần này chỉ mô tả kết quả tác động hóa học trung gian, còn mục đích thí nghiệm là lý giải việc trí nhớ cũ cản trở thích nghi khi mê cung bị thay đổi.\n• **Đối chiếu ranh giới:** Mất thêm 40% thời gian chứng tỏ ký ức cũ quá mạnh gây hại cho việc học mới.';
  const existing = makeBaseQuestion({
    type: 'MCQ1',
    userAns: 'B',
    correctAns: 'A',
    errors: { E8: 1 },
    aiAnalysis: {
      step1_correctExplanation: '• **Trích dẫn:** Chi tiết đầy đủ đã có từ trước.',
      step2_distractorTrap: richExistingStep2,
    },
    debateHistory: [{ role: 'user', text: 'Tại sao không chọn B?', timestamp: '2026-01-01T00:00:00Z' }],
    debateSummary: {
      userArguments: 'Hỏi về phương án B',
      finalClarification: 'Hóa chất chỉ là tác động nhân tạo',
      coreTakeaway: 'Phân biệt điều kiện thí nghiệm và mục đích nghiên cứu',
    },
  });

  const autoMerged = mergeEnrichedAnalysisIntoQuestion(existing, {
    step1_correctExplanation: '• **Trích dẫn:** Đoạn văn giải thích.',
    step2_distractorTrap: '• **Cơ chế bẫy:** Ngắn gọn quá mức.',
    counterArguments: [
      { objection: 'Lý lẽ 1', rebuttal: 'Đáp trả 1' },
      { objection: 'Lý lẽ 2', rebuttal: 'Đáp trả 2' },
    ],
    primaryErrorCode: 'E1',
    step3_suggestedErrors: [{ code: 'E1', name: 'Bắt từ khóa', confidence: 90, reason: 'Khớp từ' }],
    step4_actionableRule: 'Phân biệt tác động thí nghiệm và luận điểm tác giả.',
  });

  assert.deepEqual(autoMerged.errors, { E8: 1 });
  assert.equal(autoMerged.debateHistory?.length, 1);
  assert.equal(autoMerged.counterArguments?.length, 2);
  assert.equal(autoMerged.aiAnalysis?.step2_distractorTrap, richExistingStep2);

  const forcedStep2 = '• **Phân tích nâng cấp:** Phân tích mới đầy đủ hơn với chuỗi mastered -> familiar.';
  const forcedMerged = mergeEnrichedAnalysisIntoQuestion(
    existing,
    {
      step1_correctExplanation: '• **Trích dẫn mới:** Giải thích đầy đủ.',
      step2_distractorTrap: forcedStep2,
      counterArguments: [
        { objection: 'Phản biện B1', rebuttal: 'Đáp trả B1' },
        { objection: 'Phản biện B2', rebuttal: 'Đáp trả B2' },
      ],
    },
    { forceReplace: true }
  );
  assert.equal(forcedMerged.aiAnalysis?.step2_distractorTrap, forcedStep2);
});
