export type ErrorGroup = 'examiner' | 'logic' | 'user_tech';

/** Kỹ năng được cá nhân hóa. Writing được dự trữ để mở rộng sau này. */
export type SkillId = 'reading' | 'listening' | 'writing';

/**
 * Hồ sơ riêng của từng tài khoản (/users/{uid} trên Firebase).
 * Mục tiêu và ngày thi là dữ liệu dùng chung cho mọi kỹ năng.
 */
export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  targetBand: number;
  examDate: string; // YYYY-MM-DD
  currentBand?: number;
  /** @deprecated Chỉ còn trong hồ sơ cũ; mọi màn hình dùng chung `targetBand`. */
  targetBands?: Partial<Record<SkillId, number>>;
  createdAt: string;
  updatedAt: string;
}

/** Mã lỗi do chính người dùng định nghĩa (/users/{uid}/custom_error_codes). */
export interface CustomErrorDefinition {
  id: string;
  code: string;
  name: string;
  desc?: string;
  group?: ErrorGroup;
  isSubjective?: boolean;
  color?: string;
  skill?: SkillId;
  createdAt?: string;
}

/** Bài chia sẻ kinh nghiệm trên community_insights (dùng chung, có authorId để phân quyền). */
export interface CommunityInsightPost {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  content: string;
  tags?: string[];
  questionType?: string;
  targetErrorCode?: string;
  upvotes: number;
  upvotedBy?: string[];
  isVerified?: boolean;
  createdAt: string;
}

export interface ErrorTypeDefinition {
  code: string;
  name: string;
  desc: string; // Bản chất bẫy (User-facing definition)
  group: ErrorGroup;
  groupLabel: string;
  isSubjective?: boolean;
  color: string;
}

export const ERROR_GROUPS: Array<{ id: ErrorGroup; title: string; subtitle: string }> = [
  {
    id: 'examiner',
    title: 'NHÓM 1: BẪY NGÔN NGỮ & CẤU TRÚC (Examiner Traps)',
    subtitle: 'Những bẫy do chính người ra đề cố tình thiết kế trên văn bản.',
  },
  {
    id: 'logic',
    title: 'NHÓM 2: BẪY LOGIC (Logical Fallacies)',
    subtitle: 'Những lỗi do tư duy suy diễn chủ quan của người đọc.',
  },
  {
    id: 'user_tech',
    title: 'NHÓM 3 & 4: LỖI CHỦ QUAN & KỸ THUẬT (User & Technical Traps)',
    subtitle: 'Những lỗi do thói quen đọc, tâm lý phòng thi hoặc thao tác kỹ thuật.',
  },
];

export const ERROR_TYPES: ErrorTypeDefinition[] = [
  // NHÓM 1: BẪY NGÔN NGỮ & CẤU TRÚC (Examiner Traps)
  {
    code: 'E1',
    name: 'Bắt từ khóa',
    desc: 'Đáp án chứa từ khóa y hệt trong bài, nhưng bóp méo các từ còn lại.',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#ef4444',
  },
  {
    code: 'E2',
    name: 'Lệch Paraphrase',
    desc: 'Dùng từ đồng nghĩa hoặc cấu trúc câu khác để diễn đạt cùng một ý.',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#f97316',
  },
  {
    code: 'E3',
    name: 'Sai chủ thể / Phạm vi',
    desc: 'Hoán đổi người thực hiện (A thành B) hoặc thay đổi phạm vi (số ít thành số nhiều, Mỹ thành Châu Âu).',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#f59e0b',
  },
  {
    code: 'E4',
    name: 'Bỏ qua phủ định / Mức độ',
    desc: 'Thêm/bớt not, except, fail to hoặc đổi some, usually thành all, always.',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#eab308',
  },
  {
    code: 'E5',
    name: 'Bẫy so sánh',
    desc: 'Câu hỏi có từ so sánh (more, better), nhưng bài chỉ liệt kê 2 sự việc độc lập.',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#84cc16',
  },
  {
    code: 'E6',
    name: 'Bẫy thời gian / Thì',
    desc: 'Đánh lừa bằng mốc thời gian hoặc thì của động từ (quá khứ vs hiện tại).',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#10b981',
  },
  {
    code: 'E7',
    name: 'Bẫy ngữ pháp / Bổ nghĩa',
    desc: 'Dùng mệnh đề quan hệ (which, that) hoặc phân từ (V-ing, V-ed) để gán sai đối tượng.',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#06b6d4',
  },
  {
    code: 'E8',
    name: 'Bẫy trừu tượng hóa',
    desc: 'Bài đọc cho ví dụ cụ thể (xây lâu đài cát), đáp án dùng từ khái quát (tự tạo đồ chơi).',
    group: 'examiner',
    groupLabel: 'Nhóm 1: Bẫy Ngôn Ngữ & Cấu Trúc',
    color: '#3b82f6',
  },

  // NHÓM 2: BẪY LOGIC (Logical Fallacies)
  {
    code: 'L1',
    name: 'Nhầm nguyên nhân - kết quả',
    desc: 'Bài nói A và B cùng tồn tại, đáp án khẳng định A gây ra B.',
    group: 'logic',
    groupLabel: 'Nhóm 2: Bẫy Logic',
    color: '#8b5cf6',
  },
  {
    code: 'L2',
    name: 'Suy luận quá đà',
    desc: 'Đáp án nghe rất logic ngoài đời, nhưng hoàn toàn không có trong bài đọc.',
    group: 'logic',
    groupLabel: 'Nhóm 2: Bẫy Logic',
    color: '#a855f7',
  },

  // NHÓM 3 & 4: LỖI CHỦ QUAN & KỸ THUẬT (User & Technical Traps)
  {
    code: 'S1',
    name: 'Bất cẩn',
    desc: 'Bạn biết từ vựng, hiểu logic nhưng vẫn sai do đọc sót chữ hoặc nhìn nhầm phương án.',
    group: 'user_tech',
    groupLabel: 'Nhóm 3 & 4: Lỗi Chủ Quan & Kỹ Thuật',
    isSubjective: true,
    color: '#64748b',
  },
  {
    code: 'S2',
    name: 'Nghi ngờ',
    desc: 'Tìm đúng bản chất câu văn nhưng tự ti, nghi ngờ rồi đổi sang đáp án bẫy.',
    group: 'user_tech',
    groupLabel: 'Nhóm 3 & 4: Lỗi Chủ Quan & Kỹ Thuật',
    isSubjective: true,
    color: '#475569',
  },
  {
    code: 'S3',
    name: 'Cuống',
    desc: 'Áp lực thời gian khiến tâm lý cuống, đọc lướt vội vàng và khoanh trước khi đối chiếu.',
    group: 'user_tech',
    groupLabel: 'Nhóm 3 & 4: Lỗi Chủ Quan & Kỹ Thuật',
    isSubjective: true,
    color: '#f43f5e',
  },
  {
    code: 'S4',
    name: 'Mất tập trung',
    desc: 'Đứt mạch đọc hiểu giữa chừng do xao nhãng, đọc chữ nhưng không nạp nghĩa.',
    group: 'user_tech',
    groupLabel: 'Nhóm 3 & 4: Lỗi Chủ Quan & Kỹ Thuật',
    isSubjective: true,
    color: '#0f172a',
  },
  {
    code: 'T1',
    name: 'Sai format',
    desc: 'Đề yêu cầu 2 từ, bạn viết 3 từ (hoặc sai giới hạn từ, sai dạng viết đáp án).',
    group: 'user_tech',
    groupLabel: 'Nhóm 3 & 4: Lỗi Chủ Quan & Kỹ Thuật',
    isSubjective: true,
    color: '#ea580c',
  },
];

// Graceful lookup including legacy saved codes
const LEGACY_ERROR_NAMES: Record<string, { name: string; desc: string }> = {
  E10: { name: 'Nhầm giữa các đoạn / đối tượng', desc: 'Chọn thông tin của đoạn hoặc đối tượng khác.' },
  E11: { name: 'Bỏ sót từ nối / logic', desc: 'Bỏ qua từ chuyển hướng logic (however, but, although).' },
  E12: { name: 'Key lỗi / Đề gây tranh cãi', desc: 'Đáp án mẫu có sai sót hoặc gây tranh cãi.' },
  G1: { name: 'Lỗi cú pháp / Ngữ pháp', desc: 'Chưa phân tách được mệnh đề phức hoặc quan hệ bổ nghĩa.' },
  V1: { name: 'Điểm mù từ vựng', desc: 'Chưa nhận diện được nghĩa từ khóa hoặc paraphrase.' },
  R1: { name: 'Đọc ẩu / Sai yêu cầu đề', desc: 'Bỏ qua điều kiện hoặc giới hạn từ của đề.' },
};

export function getErrorTypeMeta(code: string): { code: string; name: string; desc: string; groupLabel?: string } {
  const found = ERROR_TYPES.find((e) => e.code === code);
  if (found) return found;
  const legacy = LEGACY_ERROR_NAMES[code];
  if (legacy) return { code, name: legacy.name, desc: legacy.desc };
  return { code, name: code, desc: '' };
}

export interface QuestionTypeOption {
  code: string;
  name: string;
  category: 'TFNG' | 'MCQ' | 'Completion' | 'Matching';
}

export const QUESTION_TYPES: QuestionTypeOption[] = [
  { code: 'YNNG', name: 'Yes / No / Not Given (YNNG)', category: 'TFNG' },
  { code: 'TFNG', name: 'True / False / Not Given (TFNG)', category: 'TFNG' },
  { code: 'MCQ1', name: 'Multiple Choice (Trắc nghiệm 1 hoặc nhiều đáp án)', category: 'MCQ' },
  { code: 'Summary', name: 'Summary Completion (Điền tóm tắt)', category: 'Completion' },
  { code: 'Sentence', name: 'Sentence Completion (Hoàn thành câu)', category: 'Completion' },
  { code: 'MatchingHeading', name: 'Matching Headings (Nối tiêu đề đoạn)', category: 'Matching' },
  { code: 'MatchingFeature', name: 'Matching Features (Nối đối tượng / quan điểm)', category: 'Matching' },
  { code: 'MatchingInfo', name: 'Matching Information (Đoạn chứa thông tin)', category: 'Matching' },
  { code: 'ShortAnswer', name: 'Short Answer (Trả lời ngắn)', category: 'Completion' },
];

export function normalizeQuestionType(type?: string): string {
  if (!type) return 'YNNG';
  const t = type.trim().toUpperCase();
  if (t.includes('YES') || t === 'YNG' || t === 'YNNG' || t.includes('Y/N/NG') || /\bNO\b/.test(t)) return 'YNNG';
  if (t.includes('TRUE') || t === 'TFNG' || t.includes('T/F/NG') || t.includes('FALSE')) return 'TFNG';
  if (t.includes('MCQ') || t.includes('MULTIPLE') || t.includes('CHOICE') || t.includes('TRẮC NGHIỆM')) return 'MCQ1';
  if (t.includes('SUMMARY') || t.includes('TÓM TẮT')) return 'Summary';
  if (t.includes('SENTENCE') || t.includes('HOÀN THÀNH CÂU')) return 'Sentence';
  if (t.includes('HEAD') || t.includes('TIÊU ĐỀ')) return 'MatchingHeading';
  if (t.includes('FEAT') || t.includes('NAME') || t.includes('ĐỐI TƯỢNG')) return 'MatchingFeature';
  if (t.includes('INFO') || t.includes('THÔNG TIN')) return 'MatchingInfo';
  if (t.includes('SHORT') || t.includes('NGẮN')) return 'ShortAnswer';
  return type;
}

export function matchesQuestionType(questionType?: string, filterCode?: string): boolean {
  if (!filterCode || filterCode === 'all') return true;
  if (!questionType) return false;

  const qNorm = normalizeQuestionType(questionType).toUpperCase();
  const fNorm = normalizeQuestionType(filterCode).toUpperCase();
  if (qNorm === fNorm) return true;

  const q = questionType.trim().toUpperCase();
  const f = filterCode.trim().toUpperCase();
  if (q === f) return true;

  // Fuzzy category matches
  if ((f === 'YNNG' || f === 'YNG') && (q.includes('YES') || q.includes('YNG') || q.includes('YNNG'))) return true;
  if (f === 'TFNG' && (q.includes('TRUE') || q.includes('TFNG') || q.includes('FALSE'))) return true;
  if ((f === 'MCQ1' || f === 'MCQN' || f === 'MCQ') && (q.includes('MCQ') || q.includes('CHOICE') || q.includes('MULTIPLE'))) return true;
  if (f === 'SUMMARY' && (q.includes('SUMMARY') || q.includes('TÓM TẮT'))) return true;
  if (f === 'SENTENCE' && (q.includes('SENTENCE') || q.includes('HOÀN THÀNH CÂU'))) return true;
  if (f.includes('HEAD') && (q.includes('HEAD') || q.includes('TIÊU ĐỀ'))) return true;
  if (f.includes('FEAT') && (q.includes('FEAT') || q.includes('NAME') || q.includes('ĐỐI TƯỢNG'))) return true;
  if (f.includes('INFO') && (q.includes('INFO') || q.includes('THÔNG TIN'))) return true;
  if (f.includes('SHORT') && (q.includes('SHORT') || q.includes('NGẮN'))) return true;

  return false;
}


export interface QuestionOption {
  label: string;
  text: string;
}

export interface CounterArgumentItem {
  objection: string;
  rebuttal: string;
}

export interface DebateMessage {
  role: 'user' | 'ai';
  text: string;
  timestamp: string;
}

export interface DebateSummary {
  userArguments: string;
  finalClarification: string;
  coreTakeaway: string;
  updatedAt?: string;
}

export interface AIAnalysisResult {
  correctExplanation?: string;
  quote?: string;
  userMistakeExplanation?: string;
  counterArguments?: CounterArgumentItem[];
  cognitiveDiagnosis?: string;
  suggestedErrors?: Array<{
    code: string;
    name: string;
    confidence: number;
    reason: string;
  }>;
  primaryErrorCode?: string;
  paraphraseLevel?: number;
  paraphraseDescription?: string;
  kwQ?: string;
  kwP?: string;
  lesson?: string;
  step1_correctExplanation?: string;
  step2_distractorTrap?: string;
  step3_cognitiveDiagnosis?: string;
  step3_suggestedErrors?: Array<{
    code: string;
    name: string;
    confidence: number;
    reason: string;
  }>;
  step4_actionableRule?: string;
  vocabulary?: Array<{
    word: string;
    meaning: string;
    synonym?: string;
  }>;
  coachFeedback?: string;
}

export interface IELTSQuestion {
  id: string;
  num: string;
  type: string;
  qText: string;
  pText: string;
  images: string[];
  options?: QuestionOption[];
  userAns: string;
  correctAns: string;
  errors: Record<string, number>;
  customErrorNote?: string;
  kwQ: string;
  kwP: string;
  analysis: string;
  lesson: string;
  aiAnalysis?: AIAnalysisResult;
  counterArguments?: CounterArgumentItem[];
  debateHistory?: DebateMessage[];
  debateSummary?: DebateSummary;
  coachFeedback?: string;
  collapsed: boolean;
  markedForReview?: boolean;
  passageRef?: 1 | 2 | 3;
}

export type TestDifficulty = 'easy' | 'medium' | 'cambridge_standard' | 'actual_test_hard' | 'brutal';

export interface IELTSTest {
  id: string;
  name: string;
  date: string;
  mode: 'full_test' | 'passage';
  passageNumber?: 1 | 2 | 3;
  parentTestId?: string; // used when linking passage 1,2,3 into full test
  correct: number;
  total: number;
  band: string;
  difficulty: TestDifficulty;
  topic: string;
  lesson: string;
  passageText: string;
  passages?: {
    p1?: string;
    p2?: string;
    p3?: string;
  };
  /** Ảnh câu sai được tách riêng theo từng Passage trong chế độ Full Test. */
  passageImages?: {
    p1?: string[];
    p2?: string[];
    p3?: string[];
  };
  /** Ảnh bài làm dùng chung trong chế độ luyện 1 Passage. */
  uploadedImages?: string[];
  isDraft: boolean;
  questions: IELTSQuestion[];
  createdAt: string;
  updatedAt: string;
}

export interface EstimatedBandData {
  estimatedBand: {
    currentBand: number;
    minBand: number;
    maxBand: number;
    stabilityPercentage: number;
    gapToTarget: string;
  };
  difficultySimulations: Array<{
    level: string;
    expectedBand: string;
    note: string;
  }>;
  weaknessBreakdown: Array<{
    code: string;
    name: string;
    count: number;
    severity: string;
    cure: string;
  }>;
  questionTypeStats: Array<{
    type: string;
    accuracy: string;
    status: string;
  }>;
  pacingStrategy: {
    p1Minutes: number;
    p2Minutes: number;
    p3Minutes: number;
    reviewMinutes: number;
    goldenRule: string;
  };
  weeklySprintRoadmap: Array<{
    week: number;
    dateRange: string;
    goal: string;
    drills: string[];
  }>;
  coachVerdict: string;
}

/**
 * Ngưỡng số câu đúng / 40 tương ứng từng band (Academic Reading).
 * Dùng để tính mục tiêu cá nhân hóa thay vì ghi cứng "35/40".
 */
export const BAND_CORRECT_THRESHOLDS: Array<{ band: number; correct: number }> = [
  { band: 9.0, correct: 39 },
  { band: 8.5, correct: 37 },
  { band: 8.0, correct: 35 },
  { band: 7.5, correct: 33 },
  { band: 7.0, correct: 30 },
  { band: 6.5, correct: 27 },
  { band: 6.0, correct: 23 },
  { band: 5.5, correct: 19 },
  { band: 5.0, correct: 15 },
  { band: 4.5, correct: 13 },
  { band: 4.0, correct: 10 },
  { band: 3.5, correct: 8 },
  { band: 3.0, correct: 0 },
];

/**
 * Điểm mục tiêu dùng chung cho mọi kỹ năng.
 * `targetBands` trong hồ sơ cũ được bỏ qua để tránh lệch giữa cài đặt và hiển thị.
 */
export function getTargetBand(profile?: Pick<UserProfile, 'targetBand'> | null): number {
  const band = Number(profile?.targetBand);
  return Number.isFinite(band) && band > 0 ? band : 8;
}

/** Số câu đúng tối thiểu /40 để khóa một band mục tiêu bất kỳ. */
export function getRequiredCorrectForBand(targetBand: number, total: number = 40): number {
  const stepped = Math.min(9, Math.max(3, Math.ceil(Number(targetBand || 8) * 2) / 2));
  const hit = BAND_CORRECT_THRESHOLDS.find((item) => item.band >= stepped);
  const correct40 = hit?.correct ?? 39;
  return total === 40 ? correct40 : Math.round((correct40 / 40) * total);
}

/** Định dạng ngày thi theo tiếng Việt, an toàn với dữ liệu rỗng. */
export function formatExamDate(dateISO?: string): string {
  if (!dateISO) return 'chưa đặt';
  const d = new Date(`${dateISO.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateISO;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Số ngày còn lại tới ngày thi (0 nếu đã qua). */
export function daysUntilExam(dateISO?: string): number {
  if (!dateISO) return 0;
  const target = new Date(`${dateISO.slice(0, 10)}T08:00:00`);
  if (Number.isNaN(target.getTime())) return 0;
  return Math.max(0, Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
}

// Academic IELTS Reading Band Score Conversion Table
export function calculateAcademicReadingBand(correct: number, total: number = 40): string {
  if (total <= 0) return '0.0';
  // If single passage (e.g. 13 or 14 questions), scale up to 40 for band estimation
  const scaledCorrect = total === 40 ? correct : Math.round((correct / total) * 40);

  if (scaledCorrect >= 39) return '9.0';
  if (scaledCorrect >= 37) return '8.5';
  if (scaledCorrect >= 35) return '8.0';
  if (scaledCorrect >= 33) return '7.5';
  if (scaledCorrect >= 30) return '7.0';
  if (scaledCorrect >= 27) return '6.5';
  if (scaledCorrect >= 23) return '6.0';
  if (scaledCorrect >= 19) return '5.5';
  if (scaledCorrect >= 15) return '5.0';
  if (scaledCorrect >= 13) return '4.5';
  if (scaledCorrect >= 10) return '4.0';
  if (scaledCorrect >= 8) return '3.5';
  return '3.0';
}
