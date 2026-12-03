export type ListeningErrorGroupId = 'audio' | 'logic' | 'reflex' | 'tactical';

export interface ListeningErrorDefinition {
  code: string;
  name: string;
  group: ListeningErrorGroupId;
  groupLabel: string;
  color: string;
}

export const LISTENING_ERROR_GROUPS: Array<{
  id: ListeningErrorGroupId;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'audio',
    title: 'NHÓM A: LỖI NGHE & ÂM THANH',
    subtitle: 'Nghe nhầm âm, bị lừa bởi từ đồng nghĩa và ảo giác âm thanh (đoán bừa).',
  },
  {
    id: 'logic',
    title: 'NHÓM B: BẪY LOGIC & TƯ DUY',
    subtitle: 'Trùng từ khóa, vội vàng chốt đáp án, nhầm người nói, nhầm chủ thể, nhân quả, suy diễn quá xa và kẹt thông tin đầu.',
  },
  {
    id: 'reflex',
    title: 'NHÓM P: LỖI PHẢN XẠ TÂM LÝ',
    subtitle: 'Chỉ nghe 1 từ khóa, não quá tải, rối loạn phương hướng bản đồ và hoảng loạn vì lỡ câu trước.',
  },
  {
    id: 'tactical',
    title: 'NHÓM S: LỖI CHIẾN THUẬT & QUY TRÌNH',
    subtitle: 'Chủ quan không đọc kỹ yêu cầu, sai chính tả/số ít nhiều và lạc trôi vị trí băng nghe.',
  },
];

export const LISTENING_ERROR_TYPES: ListeningErrorDefinition[] = [
  // NHÓM A: LỖI NGHE & ÂM THANH
  {
    code: 'A1',
    name: 'Nghe nhầm âm',
    group: 'audio',
    groupLabel: 'Nhóm A: Lỗi Nghe & Âm Thanh',
    color: '#06b6d4',
  },
  {
    code: 'A2',
    name: 'Bị lừa bởi từ đồng nghĩa',
    group: 'audio',
    groupLabel: 'Nhóm A: Lỗi Nghe & Âm Thanh',
    color: '#f97316',
  },
  {
    code: 'A3',
    name: 'Ảo giác âm thanh (Đoán bừa)',
    group: 'audio',
    groupLabel: 'Nhóm A: Lỗi Nghe & Âm Thanh',
    color: '#0d9488',
  },

  // NHÓM B: BẪY LOGIC & TƯ DUY
  {
    code: 'B1',
    name: 'Cứ thấy trùng từ khóa là chọn',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#ef4444',
  },
  {
    code: 'B2',
    name: 'Vội vàng chốt đáp án',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#ea580c',
  },
  {
    code: 'B3',
    name: 'Nhầm người nói (A vs B)',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#e11d48',
  },
  {
    code: 'B4',
    name: 'Nhầm chủ thể hành động',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#ec4899',
  },
  {
    code: 'B5',
    name: 'Nhầm nguyên nhân - kết quả',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#8b5cf6',
  },
  {
    code: 'B6',
    name: 'Suy diễn quá xa',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#a855f7',
  },
  {
    code: 'B7',
    name: 'Bị kẹt ở thông tin đầu tiên',
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#ca8a04',
  },

  // NHÓM P: LỖI PHẢN XẠ TÂM LÝ
  {
    code: 'P1',
    name: 'Chỉ nghe 1 từ khóa (Bỏ qua cả câu)',
    group: 'reflex',
    groupLabel: 'Nhóm P: Lỗi Phản Xạ Tâm Lý',
    color: '#d97706',
  },
  {
    code: 'P2',
    name: 'Não bị quá tải',
    group: 'reflex',
    groupLabel: 'Nhóm P: Lỗi Phản Xạ Tâm Lý',
    color: '#0284c7',
  },
  {
    code: 'P3',
    name: 'Rối loạn phương hướng (Map)',
    group: 'reflex',
    groupLabel: 'Nhóm P: Lỗi Phản Xạ Tâm Lý',
    color: '#7c3aed',
  },
  {
    code: 'P4',
    name: 'Hoảng loạn vì lỡ câu trước',
    group: 'reflex',
    groupLabel: 'Nhóm P: Lỗi Phản Xạ Tâm Lý',
    color: '#6366f1',
  },

  // NHÓM S: LỖI CHIẾN THUẬT & QUY TRÌNH
  {
    code: 'S1',
    name: 'Chủ quan không đọc kỹ yêu cầu',
    group: 'tactical',
    groupLabel: 'Nhóm S: Lỗi Chiến Thuật & Quy Trình',
    color: '#dc2626',
  },
  {
    code: 'S2',
    name: 'Sai chính tả / Sai số ít - nhiều',
    group: 'tactical',
    groupLabel: 'Nhóm S: Lỗi Chiến Thuật & Quy Trình',
    color: '#10b981',
  },
  {
    code: 'S3',
    name: 'Lạc trôi, không biết đang ở đâu',
    group: 'tactical',
    groupLabel: 'Nhóm S: Lỗi Chiến Thuật & Quy Trình',
    color: '#475569',
  },
];

// Backward-compatible mapping from legacy L/F/P/S and E01..S05 codes to the canonical 17-code A/B/P/S taxonomy
const LEGACY_TO_CANONICAL_CODE: Record<string, string> = {
  L1: 'B1',
  L2: 'A2',
  L3: 'A1',
  L4: 'B2',
  L5: 'B7',
  F1: 'B2',
  F2: 'B5',
  F3: 'B6',
  F4: 'B6',
  P5: 'A3',
  P6: 'S2',
  E01: 'B1',
  E02: 'B2',
  E03: 'B6',
  E04: 'B5',
  E05: 'A1',
  E06: 'P2',
  E07: 'P3',
  E08: 'B7',
  E09: 'S2',
  E10: 'B6',
  T01: 'B2',
  T02: 'A2',
  T03: 'B1',
  T04: 'B2',
  T05: 'B7',
  T06: 'P3',
  T07: 'S2',
  T08: 'A2',
  T09: 'B6',
  T10: 'B2',
  S01: 'P2',
  S02: 'S3',
  S03: 'P1',
  S04: 'P4',
  S05: 'S1',
};

export function normalizeListeningErrorCode(code: string): string {
  const clean = String(code || '').trim().toUpperCase();
  if (LISTENING_ERROR_TYPES.some((item) => item.code === clean)) {
    return clean;
  }
  return LEGACY_TO_CANONICAL_CODE[clean] || clean;
}

export function getListeningErrorMeta(code: string): ListeningErrorDefinition {
  const canonical = normalizeListeningErrorCode(code);
  const found = LISTENING_ERROR_TYPES.find((e) => e.code === canonical);
  if (found) return found;
  return {
    code: canonical,
    name: canonical,
    group: 'logic',
    groupLabel: 'Nhóm B: Bẫy Logic & Tư Duy',
    color: '#6366f1',
  };
}

export type ListeningTrapGroupId = 'vocab' | 'data' | 'context';

export interface ListeningTrapDefinition {
  code: string;
  name: string;
  group: ListeningTrapGroupId;
  groupLabel: string;
  color: string;
}

export const LISTENING_TRAP_GROUPS: Array<{
  id: ListeningTrapGroupId;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'vocab',
    title: 'NHÓM T: BẪY TỪ VỰNG & NGỮ PHÁP',
    subtitle: 'Chuyển hướng, phủ định, rào đón không chắc chắn và đồng nghĩa (Paraphrase).',
  },
  {
    id: 'data',
    title: 'NHÓM D: BẪY DỮ LIỆU & THÔNG TIN',
    subtitle: 'Tráo đổi số liệu, tự sửa lỗi (Self-Correction) và đảo lộn trật tự thông tin.',
  },
  {
    id: 'context',
    title: 'NHÓM C: BẪY CẤU TRÚC & BỐI CẢNH',
    subtitle: 'Từ khóa gây nhiễu (Distractor) đặt gần đáp án rồi phủ nhận.',
  },
];

export const LISTENING_TRAP_TYPES: ListeningTrapDefinition[] = [
  // NHÓM T: BẪY TỪ VỰNG & NGỮ PHÁP
  {
    code: 'T1',
    name: 'Bẫy chuyển hướng (Contrast)',
    group: 'vocab',
    groupLabel: 'Nhóm T: Bẫy Từ Vựng & Ngữ Pháp',
    color: '#e11d48',
  },
  {
    code: 'T2',
    name: 'Bẫy phủ định (Negation)',
    group: 'vocab',
    groupLabel: 'Nhóm T: Bẫy Từ Vựng & Ngữ Pháp',
    color: '#9333ea',
  },
  {
    code: 'T3',
    name: 'Bẫy từ ngữ không chắc chắn (Hedging)',
    group: 'vocab',
    groupLabel: 'Nhóm T: Bẫy Từ Vựng & Ngữ Pháp',
    color: '#b45309',
  },
  {
    code: 'T4',
    name: 'Bẫy đồng nghĩa (Paraphrase)',
    group: 'vocab',
    groupLabel: 'Nhóm T: Bẫy Từ Vựng & Ngữ Pháp',
    color: '#0369a1',
  },

  // NHÓM D: BẪY DỮ LIỆU & THÔNG TIN
  {
    code: 'D1',
    name: 'Bẫy tráo đổi số liệu',
    group: 'data',
    groupLabel: 'Nhóm D: Bẫy Dữ Liệu & Thông Tin',
    color: '#dc2626',
  },
  {
    code: 'D2',
    name: 'Bẫy tự sửa lỗi (Self-Correction)',
    group: 'data',
    groupLabel: 'Nhóm D: Bẫy Dữ Liệu & Thông Tin',
    color: '#c2410c',
  },
  {
    code: 'D3',
    name: 'Bẫy đảo lộn trật tự thông tin',
    group: 'data',
    groupLabel: 'Nhóm D: Bẫy Dữ Liệu & Thông Tin',
    color: '#0f766e',
  },

  // NHÓM C: BẪY CẤU TRÚC & BỐI CẢNH
  {
    code: 'C1',
    name: 'Bẫy từ khóa gây nhiễu (Distractor)',
    group: 'context',
    groupLabel: 'Nhóm C: Bẫy Cấu Trúc & Bối Cảnh',
    color: '#4f46e5',
  },
];

export function normalizeListeningTrapCode(code: string): string {
  const clean = String(code || '').trim().toUpperCase();
  return LISTENING_TRAP_TYPES.some((item) => item.code === clean) ? clean : clean;
}

export function getListeningTrapMeta(code: string): ListeningTrapDefinition {
  const clean = normalizeListeningTrapCode(code);
  const found = LISTENING_TRAP_TYPES.find((t) => t.code === clean);
  if (found) return found;
  return {
    code: clean,
    name: clean,
    group: 'vocab',
    groupLabel: 'Nhóm T: Bẫy Từ Vựng & Ngữ Pháp',
    color: '#7c3aed',
  };
}

export interface ListeningDetectedTrap {
  code: string; // T1..T4, D1..D3, C1
  name: string;
  group?: ListeningTrapGroupId;
  evidence?: string; // Exact transcript phrase where Examiner planted the trick
  mechanism?: string; // Short diagnostic of how the trick operates here
}

export interface ListeningQuestionTypeOption {
  code: string;
  name: string;
}

export const LISTENING_QUESTION_TYPES: ListeningQuestionTypeOption[] = [
  { code: 'FormNote', name: 'Form / Note / Table / Flow-chart Completion (Điền biểu mẫu / bảng / lưu đồ)' },
  { code: 'SentenceCompletion', name: 'Sentence Completion (Hoàn thành câu giới hạn từ)' },
  { code: 'ShortAnswer', name: 'Short-Answer Questions (Trả lời câu hỏi ngắn WH-)' },
  { code: 'MCQ', name: 'Multiple Choice (Trắc nghiệm 1 hoặc nhiều đáp án)' },
  { code: 'Matching', name: 'Matching (Nối thông tin / ý kiến / cụm đáp án)' },
  { code: 'MapPlan', name: 'Plan / Map / Diagram Labelling (Gắn nhãn bản đồ / sơ đồ)' },
];

export interface ListeningCounterArgument {
  objection: string;
  rebuttal: string;
}

export interface ListeningDebateMessage {
  role: 'user' | 'ai';
  text: string;
  timestamp: string;
}

export interface ListeningDebateSummary {
  userArguments: string;
  finalClarification: string;
  coreTakeaway: string;
  updatedAt?: string;
}

export interface ListeningAIAnalysis {
  quote?: string;
  kwQ?: string;
  kwP?: string;
  step1_correctExplanation?: string;
  step2_distractorTrap?: string;
  detectedTraps?: ListeningDetectedTrap[];
  primaryTrapCode?: string;
  counterArguments?: ListeningCounterArgument[];
  step3_cognitiveDiagnosis?: string;
  step3_suggestedErrors?: Array<{
    code: string;
    name: string;
    confidence: number;
    reason: string;
  }>;
  primaryErrorCode?: string;
  step4_actionableRule?: string;
  correctExplanation?: string;
  userMistakeExplanation?: string;
  cognitiveDiagnosis?: string;
  suggestedErrors?: Array<{
    code: string;
    name: string;
    confidence: number;
    reason: string;
  }>;
  lesson?: string;
  coachEvaluation?: string;
  mentalModel?: string;
  actionableTakeaway?: string;
  vocabulary?: Array<{ word: string; meaning: string; synonym?: string }>;
}

export interface ListeningQuestion {
  id: string;
  num: string;
  sectionRef?: 1 | 2 | 3 | 4;
  skillMode?: 'listening';
  type: string; // FormNote | SentenceCompletion | ShortAnswer | MCQ | Matching | MapPlan
  qText?: string;
  wordLimit?: string;
  options?: Array<{ label?: string; text: string }>;
  userAns: string;
  correctAns: string;
  transcript: string;
  kwQ?: string;
  kwP?: string;
  lesson?: string;
  lessonEditedManually?: boolean;
  detectedTraps?: ListeningDetectedTrap[]; // Axis 1: T1-T4, D1-D3, C1 auto-attached by AI from transcript
  primaryTrapCode?: string;
  errorCodes?: string[]; // Axis 2: Student-selected 17 error codes (A1-A3, B1-B7, P1-P4, S1-S3)
  errors?: Record<string, number>;
  customErrorNote?: string;
  coachFeedback?: string;
  aiAnalysis?: string;
  counterArguments?: ListeningCounterArgument[];
  debateHistory?: ListeningDebateMessage[];
  debateSummary?: ListeningDebateSummary;
  aiDetailed?: ListeningAIAnalysis;
  images?: string[];
  collapsed?: boolean;
  markedForReview?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type ListeningDifficulty =
  | 'cambridge_easy'
  | 'cambridge_standard'
  | 'actual_test_hard'
  | 'fast_accent_distractor';

export interface ListeningTest {
  id: string;
  name: string;
  date: string;
  sectionMode: 'full_test' | 'section';
  sectionNumber?: 1 | 2 | 3 | 4;
  difficulty: ListeningDifficulty;
  correct: number;
  total: number;
  bandScore: string;
  topic?: string;
  transcript?: string;
  transcripts?: {
    s1?: string;
    s2?: string;
    s3?: string;
    s4?: string;
  };
  audioNote?: string;
  lesson?: string;
  isDraft?: boolean;
  images?: string[];
  questions: ListeningQuestion[];
  createdAt: string;
  updatedAt: string;
}

// Standard IELTS Listening Band Conversion Table
export function calculateListeningBand(correct: number, total: number = 40): string {
  if (total <= 0 || correct < 0) return '0.0';
  const scaled = Math.round((correct / total) * 40);

  if (scaled >= 39) return '9.0';
  if (scaled >= 37) return '8.5';
  if (scaled >= 35) return '8.0';
  if (scaled >= 32) return '7.5';
  if (scaled >= 30) return '7.0';
  if (scaled >= 26) return '6.5';
  if (scaled >= 23) return '6.0';
  if (scaled >= 18) return '5.5';
  if (scaled >= 16) return '5.0';
  if (scaled >= 13) return '4.5';
  if (scaled >= 10) return '4.0';
  if (scaled >= 6) return '3.5';
  if (scaled >= 4) return '3.0';
  return '2.5';
}

export function normalizeListeningQuestionType(type?: string): string {
  if (!type) return 'FormNote';
  const t = type.trim().toUpperCase();
  if (t.includes('SENTENCE') || t === 'SENTENCECOMPLETION') return 'SentenceCompletion';
  if (t.includes('SHORT') || t.includes('WH_')) return 'ShortAnswer';
  if (
    t.includes('FORM') ||
    t.includes('NOTE') ||
    t.includes('TABLE') ||
    t.includes('FLOW') ||
    t.includes('SUMMARY') ||
    t.includes('COMPLETION')
  ) {
    return 'FormNote';
  }
  if (t.includes('MCQ') || t.includes('CHOICE') || t.includes('TRẮC NGHIỆM')) return 'MCQ';
  if (t.includes('MAP') || t.includes('PLAN') || t.includes('DIAGRAM') || t.includes('BẢN ĐỒ')) return 'MapPlan';
  if (t.includes('MATCH') || t.includes('NỐI')) return 'Matching';
  return type;
}

export function matchesListeningQuestionType(qType?: string, filterCode?: string): boolean {
  if (!filterCode || filterCode === 'all') return true;
  if (!qType) return false;

  const qNorm = normalizeListeningQuestionType(qType).toUpperCase();
  const fNorm = normalizeListeningQuestionType(filterCode).toUpperCase();
  if (qNorm === fNorm) return true;

  const q = qType.toUpperCase();
  const f = filterCode.toUpperCase();
  if (f === 'FORMNOTE' && (q.includes('FORM') || q.includes('NOTE') || q.includes('TABLE') || q.includes('FLOW'))) return true;
  if (f === 'SENTENCECOMPLETION' && q.includes('SENTENCE')) return true;
  if (f === 'SHORTANSWER' && q.includes('SHORT')) return true;
  if (f === 'MCQ' && (q.includes('MCQ') || q.includes('CHOICE'))) return true;
  if (f === 'MAPPLAN' && (q.includes('MAP') || q.includes('PLAN') || q.includes('DIAGRAM'))) return true;
  if (f === 'MATCHING' && q.includes('MATCH')) return true;

  return false;
}
