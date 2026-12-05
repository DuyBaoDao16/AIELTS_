/** Dữ liệu Writing dùng chung giữa workspace, danh sách đề, ước lượng điểm và lộ trình. */
export type WritingTaskId = 'task1' | 'task2';

export interface WritingTest {
  id: string;
  name: string;
  date: string;
  task1Prompt: string;
  task1Images: string[];
  task1Essay: string;
  task2Prompt: string;
  task2Essay: string;
  /** Band tổng do tính năng chấm bài ghi lại (để trống khi chưa chấm). */
  band?: number;
  feedback?: string;
  /** Kết quả chấm chi tiết của AI (4 tiêu chí + gợi ý từ vựng/ngữ pháp). */
  aiFeedback?: WritingAiFeedback | null;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WritingCriteriaScores {
  taskAchievement: number;
  coherence: number;
  lexical: number;
  grammar: number;
}

/** Nhận xét chi tiết của AI cho một tiêu chí chấm Writing. */
export interface WritingCriterionFeedback {
  band: number;
  summary: string;
  strengths: string[];
  improvements: string[];
  evidence: string;
}

/** Phân tích một trọng tâm riêng của Task 1 (overview, main features, data comparisons). */
export interface WritingFocusFeedback {
  band: number;
  verdict: string;
  suggestion: string;
}

export interface WritingLanguageUpgrade {
  original: string;
  upgrade: string;
  reason: string;
}

export interface WritingGrammarCorrection {
  original: string;
  corrected: string;
  explanation: string;
}

export interface WritingTaskFeedbackBase {
  band: number;
  wordCount: number;
  criteria: Record<keyof WritingCriteriaScores, WritingCriterionFeedback>;
  vocabularyUpgrades: WritingLanguageUpgrade[];
  grammarCorrections: WritingGrammarCorrection[];
  examinerSummary: string;
  actionPlan: string[];
}

export interface WritingTask1Feedback extends WritingTaskFeedbackBase {
  task: 'task1';
  overview: WritingFocusFeedback;
  mainFeatures: WritingFocusFeedback;
  dataComparisons: WritingFocusFeedback;
}

export interface WritingTask2Feedback extends WritingTaskFeedbackBase {
  task: 'task2';
  academicToneNotes: string[];
}

export interface WritingAiFeedback {
  overallBand: number;
  task1?: WritingTask1Feedback | null;
  task2?: WritingTask2Feedback | null;
  gradedAt: string;
}

export const WRITING_TASK1_MIN_WORDS = 150;
export const WRITING_TASK2_MIN_WORDS = 250;

export const WRITING_CRITERIA: Array<{
  key: keyof WritingCriteriaScores;
  label: string;
  task1Label: string;
  task2Label: string;
  hint: string;
}> = [
  {
    key: 'taskAchievement',
    label: 'Task Achievement / Response',
    task1Label: 'Task Achievement',
    task2Label: 'Task Response',
    hint: 'Mức độ trả lời đúng và đủ yêu cầu của đề, có overview/position rõ ràng.',
  },
  {
    key: 'coherence',
    label: 'Coherence & Cohesion',
    task1Label: 'Coherence & Cohesion',
    task2Label: 'Coherence & Cohesion',
    hint: 'Bố cục đoạn, mạch ý và cách dùng từ nối tự nhiên.',
  },
  {
    key: 'lexical',
    label: 'Lexical Resource',
    task1Label: 'Lexical Resource',
    task2Label: 'Lexical Resource',
    hint: 'Từ vựng đa dạng, chính xác và phù hợp chủ đề.',
  },
  {
    key: 'grammar',
    label: 'Grammatical Range & Accuracy',
    task1Label: 'Grammatical Range & Accuracy',
    task2Label: 'Grammatical Range & Accuracy',
    hint: 'Độ đa dạng cấu trúc và mức độ chính xác ngữ pháp.',
  },
];

export const WRITING_BAND_OPTIONS = Array.from({ length: 17 }, (_, index) => 1 + index * 0.5);

export function countWritingWords(text?: string | null): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function getWritingStats(
  test: Pick<WritingTest, 'task1Images' | 'task1Essay' | 'task2Essay'>
) {
  const task1Images = test.task1Images?.length || 0;
  const task1Words = countWritingWords(test.task1Essay);
  const task2Words = countWritingWords(test.task2Essay);
  return {
    task1Images,
    task1Words,
    task1MeetsMin: task1Words >= WRITING_TASK1_MIN_WORDS,
    task2Words,
    task2MeetsMin: task2Words >= WRITING_TASK2_MIN_WORDS,
  };
}

export function averageWritingCriteria(scores: WritingCriteriaScores): number {
  const values = Object.values(scores);
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Band tổng theo cách tính của IELTS Writing: Task 2 chiếm trọng số gấp đôi Task 1.
 * Kết quả được làm tròn tới 0.5 gần nhất.
 */
export function calculateWritingBand(task1: WritingCriteriaScores, task2: WritingCriteriaScores): number {
  const task1Band = averageWritingCriteria(task1);
  const task2Band = averageWritingCriteria(task2);
  const overall = (task1Band + task2Band * 2) / 3;
  return Math.round(overall * 2) / 2;
}

export function defaultWritingCriteriaScores(band = 6): WritingCriteriaScores {
  return {
    taskAchievement: band,
    coherence: band,
    lexical: band,
    grammar: band,
  };
}
