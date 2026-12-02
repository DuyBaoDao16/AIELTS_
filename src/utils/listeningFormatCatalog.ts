export type ListeningOfficialQuestionType =
  | 'FormNote'
  | 'SentenceCompletion'
  | 'ShortAnswer'
  | 'MCQ'
  | 'Matching'
  | 'MapPlan';

export interface ListeningQuestionOption {
  label?: string;
  text: string;
}

export interface ListeningFormatSpec {
  code: ListeningOfficialQuestionType;
  name: string;
  shortLabel: string;
  commonParts: Array<1 | 2 | 3 | 4>;
  description: string;
  examRule: string;
  keyTraps: string;
}

export const LISTENING_OFFICIAL_FORMAT_CATALOG: ListeningFormatSpec[] = [
  {
    code: 'FormNote',
    name: 'Form / Note / Table / Flow-chart Completion (Điền biểu mẫu / bảng / sơ đồ quy trình)',
    shortLabel: 'Form / Note / Table',
    commonParts: [1, 2, 3, 4],
    description:
      'Điền từ khóa hoặc con số còn thiếu vào biểu mẫu đặt chỗ (Part 1), ghi chú bài giảng/dự án (Part 2–4), bảng so sánh hoặc lưu đồ quy trình.',
    examRule:
      'BẮT BUỘC tuân thủ giới hạn từ/số (VD: ONE WORD AND/OR A NUMBER); kiểm tra chính tả, số ít/số nhiều và đơn vị tiền/đo lường.',
    keyTraps: 'Tự sửa lỗi số liệu, chuyển hướng với but/actually, nuốt âm cuối -s/-ed, nhầm phát âm số (13/30, 15/50).',
  },
  {
    code: 'SentenceCompletion',
    name: 'Sentence Completion (Hoàn thành câu giới hạn từ)',
    shortLabel: 'Sentence Completion',
    commonParts: [2, 3, 4],
    description:
      'Hoàn thành câu văn ngữ pháp trọn vẹn tóm tắt ý chính, nguyên nhân hoặc kết quả trong đoạn băng nghe.',
    examRule:
      'Từ điền vào phải khớp cả NGHĨA lẫn TỪ LOẠI/NGỮ PHÁP với chữ đứng ngay trước và sau chỗ trống.',
    keyTraps: 'Paraphrase cấu trúc câu giữa đề và băng, từ khóa bẫy xuất hiện ở vế giả định cũ trước khi bị lật ngược.',
  },
  {
    code: 'ShortAnswer',
    name: 'Short-Answer Questions (Trả lời câu hỏi ngắn WH-)',
    shortLabel: 'Short Answer',
    commonParts: [1, 2],
    description:
      'Trả lời trực tiếp câu hỏi mở (What / Where / When / Who / How much / List TWO things...) bằng thông tin thực tế nghe được.',
    examRule:
      'Đọc kỹ câu hỏi hỏi ĐỐI TƯỢNG NÀO hoặc SỐ LƯỢNG BAO NHIÊU; viết đúng từ trên băng trong giới hạn từ cho phép.',
    keyTraps: 'Đáp án nhiễu được nêu rồi bác bỏ, nhầm chủ thể hỏi (A vs B), viết thừa từ vượt giới hạn.',
  },
  {
    code: 'MCQ',
    name: 'Multiple Choice (Trắc nghiệm 1 hoặc nhiều đáp án)',
    shortLabel: 'Multiple Choice',
    commonParts: [2, 3, 4],
    description:
      'Chọn 1 đáp án đúng (A/B/C) hoặc chọn nhiều đáp án (VD: Choose TWO/THREE letters A–E) dựa trên chi tiết cụ thể hoặc thái độ/đồng thuận của người nói.',
    examRule:
      'Cả 3 phương án đều thường được nhắc thoáng qua trên băng; phải nghe hết câu chốt/đồng thuận mới loại trừ được phương án nhiễu.',
    keyTraps: 'Trùng từ khóa bề mặt nhưng bị phủ định, ý kiến cá nhân 1 người nói chưa được người kia đồng ý (Part 3), hedging (might/probably).',
  },
  {
    code: 'Matching',
    name: 'Matching (Nối thông tin / ý kiến / cụm đáp án)',
    shortLabel: 'Matching',
    commonParts: [2, 3],
    description:
      'Nối danh sách mục đánh số (VD: địa điểm, sự kiện, môn học, nhận xét của sinh viên) với danh sách lựa chọn — có thể dùng hộp chữ cái A–H HOẶC danh sách cụm chữ/dropdown KHÔNG có chữ cái.',
    examRule:
      'KHÔNG tự bịa chữ cái A–H nếu đề thi dùng cụm từ/câu hoàn chỉnh (dropdown/kéo thả). Các mục đánh số chạy theo thứ tự trên băng, nhưng cụm đáp án bên phải bị paraphrase mạnh.',
    keyTraps: 'Nhầm đánh giá của người nói này với người nói khác, từ khóa trùng lặp nhưng dùng để mô tả mục liền trước/liền sau.',
  },
  {
    code: 'MapPlan',
    name: 'Plan / Map / Diagram Labelling (Gắn nhãn bản đồ / sơ đồ)',
    shortLabel: 'Map / Plan / Diagram',
    commonParts: [2, 3],
    description:
      'Xác định vị trí trên bản đồ khu vực, mặt bằng tòa nhà (Part 2) hoặc bộ phận trên sơ đồ thiết bị (Part 3–4) bằng chữ cái A–I hoặc từ điền giới hạn.',
    examRule:
      'Xác định điểm xuất phát ("You are here") và 4 hướng (North/South/East/West hoặc Top/Bottom) trước khi băng chạy.',
    keyTraps: 'Vị trí cũ ("used to be", "visitors assume"), chuyển hướng đột ngột ("actually don\'t turn there"), quên xoay góc nhìn theo người đi.',
  },
];

const ANSWER_PLACEHOLDER_SET = new Set([
  '',
  'chưa chọn',
  'chưa điền',
  'chưa rõ',
  'chưa có',
  'not provided',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  '?',
  '-',
  '—',
]);

function isPlaceholderValue(val?: string | null): boolean {
  const clean = String(val || '').trim().toLowerCase();
  return ANSWER_PLACEHOLDER_SET.has(clean);
}

/**
 * Extracts normalized numeric/range question number without prefixes like "Question", "Câu", "Q", or punctuation.
 */
export function normalizeListeningQuestionNum(num?: string | number | null): string {
  const raw = String(num ?? '').trim();
  if (!raw) return '';
  return raw
    .replace(/^(?:question|câu|q)\s*/i, '')
    .replace(/[.:)\-\s]+$/, '')
    .trim();
}

const MEASUREMENT_UNITS_AFTER_NUM_RE =
  /^(?:%|percent|per\s+cent|kg|g|mg|km|m|cm|mm|miles?|metres?|meters?|hours?|hrs?|mins?|minutes?|secs?|seconds?|days?|weeks?|months?|years?|pounds?|dollars?|euros?|cents?|am|pm|o['’]?clock|th|st|nd|rd)\b/i;

/**
 * Strips redundant leading question numbers from OCR `qText` so rendering `{q.num}. {cleanedQText}`
 * never produces "17. 17 The Seahorse Nursery" or "17. Question 17: ...".
 */
export function stripDuplicateListeningQuestionPrefix(
  qText?: string | null,
  num?: string | number | null
): string {
  let text = String(qText || '').trim();
  if (!text) return '';

  const cleanNum = normalizeListeningQuestionNum(num);
  if (!cleanNum) {
    return text.replace(/^(?:question|câu)\s+\d+\s*(?:[.:)\-–—]+\s*|\s+)/i, '').trim();
  }

  const escapedNum = cleanNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Loop up to 2 times to collapse double prefixes like "17. 17 The Seahorse Nursery"
  for (let pass = 0; pass < 2; pass++) {
    const labeledMatch = text.match(
      new RegExp(`^(?:question|câu|q)\\s*${escapedNum}\\b\\s*[.:)\\-–—]*\\s*(.+)$`, 'i')
    );
    if (labeledMatch && labeledMatch[1].trim()) {
      text = labeledMatch[1].trim();
      continue;
    }

    const punctNumMatch = text.match(
      new RegExp(`^${escapedNum}\\s*[.:)\\-–—]+\\s*(.+)$`)
    );
    if (punctNumMatch && punctNumMatch[1].trim()) {
      text = punctNumMatch[1].trim();
      continue;
    }

    const spaceNumMatch = text.match(new RegExp(`^${escapedNum}\\s+(.+)$`));
    if (spaceNumMatch && spaceNumMatch[1].trim()) {
      const rest = spaceNumMatch[1].trim();
      if (!MEASUREMENT_UNITS_AFTER_NUM_RE.test(rest) && !/^\d/.test(rest)) {
        text = rest;
        continue;
      }
    }

    break;
  }

  return text;
}

/**
 * Checks whether an answer string is primarily an option letter (e.g. "E", "A, C", "B & D", "E (label text)").
 * Multi-word phrases like "There is a video..." or "double kayak" MUST return false.
 */
export function isListeningLetterAnswer(ans?: string | null): boolean {
  const trimmed = String(ans || '').trim();
  if (!trimmed || isPlaceholderValue(trimmed)) return false;

  // Single letter or letter combo like "A", "E", "A, C", "A & C", "A/C", "B D"
  if (/^[A-I](?:\s*(?:,|\/|&|\+|and|và|\s)\s*[A-I])*$/i.test(trimmed)) {
    return true;
  }
  // Explicit letter followed by parenthetical/delimited label text: "A (Library)" or "B. Yes"
  if (/^[A-I]\s*(?:\([^)]*\)|[.):\-]\s+\S+)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Extracts uppercase option letters from an answer string like "E", "B, D", or "C (something)".
 * Returns empty array for full phrase answers like "There is a video...".
 */
export function extractListeningLetterList(ans?: string | null): string[] {
  const trimmed = String(ans || '').trim();
  if (!isListeningLetterAnswer(trimmed)) return [];

  const parenMatch = trimmed.match(/^([A-I])\s*(?:\(|[.):\-])/i);
  if (parenMatch) {
    return [parenMatch[1].toUpperCase()];
  }

  const letters = trimmed
    .toUpperCase()
    .split(/[^A-I]+/)
    .filter((ch) => ch.length === 1 && ch >= 'A' && ch <= 'I');

  return Array.from(new Set(letters));
}

export interface ParsedListeningOptionsResult {
  stem: string;
  choices: ListeningQuestionOption[];
  hasLetterLabels: boolean;
}

/**
 * Parses Listening choices either from structured `q.options` (preferred) or inline/newline `A. ... B. ... C. ...` in `qText`.
 * Safely supports unlabelled phrase options (no forced A-H letters!).
 */
export function parseListeningExplicitOptions(q: {
  qText?: string;
  options?: Array<{ label?: string; text: string }>;
}): ParsedListeningOptionsResult {
  const rawStem = String(q.qText || '').trim();

  if (Array.isArray(q.options) && q.options.length > 0) {
    const cleanOptions: ListeningQuestionOption[] = q.options
      .map((opt) => ({
        label: opt?.label ? String(opt.label).trim().toUpperCase() : undefined,
        text: String(opt?.text || '').trim(),
      }))
      .filter((opt) => opt.text.length > 0 || (opt.label && opt.label.length > 0));

    if (cleanOptions.length > 0) {
      const hasLetterLabels = cleanOptions.every(
        (opt) => Boolean(opt.label && /^[A-Z]$/i.test(opt.label))
      );
      return {
        stem: rawStem,
        choices: cleanOptions,
        hasLetterLabels,
      };
    }
  }

  if (!rawStem) {
    return { stem: '', choices: [], hasLetterLabels: false };
  }

  // Inline or multi-line "A. text B. text C. text" (or A) / B) / C))
  const markerRe = /(?:^|[\s\n])([A-H])[.)]\s+/g;
  const matches: Array<{ label: string; markerStart: number; textStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(rawStem)) !== null) {
    matches.push({
      label: m[1].toUpperCase(),
      markerStart: m.index,
      textStart: m.index + m[0].length,
    });
  }

  // Require at least A and B in sequence near options to avoid false positives on initials in prose
  const firstA = matches.findIndex((item) => item.label === 'A');
  if (firstA !== -1 && firstA + 1 < matches.length && matches[firstA + 1].label === 'B') {
    const seq = matches.slice(firstA);
    const stem = rawStem.slice(0, seq[0].markerStart).trim();
    const choices: ListeningQuestionOption[] = seq.map((cur, idx) => {
      const nextEnd = idx + 1 < seq.length ? seq[idx + 1].markerStart : rawStem.length;
      const choiceText = rawStem.slice(cur.textStart, nextEnd).replace(/\s+/g, ' ').trim();
      return {
        label: cur.label,
        text: choiceText,
      };
    }).filter((c) => c.text.length > 0);

    if (choices.length >= 2) {
      return {
        stem: stem || rawStem,
        choices,
        hasLetterLabels: true,
      };
    }
  }

  return {
    stem: rawStem,
    choices: [],
    hasLetterLabels: false,
  };
}

export type ListeningInteractiveLayout =
  | 'mcq_choices'
  | 'mcq_text_diff'
  | 'matching_options'
  | 'matching_letter_grid'
  | 'matching_phrase_diff'
  | 'map_letter_grid'
  | 'diagram_gap_fill'
  | 'completion_fill';

/**
 * Decides the exact IELTS Listening UI representation for a question.
 * Crucially prevents Reading-style A-H letter boxes from appearing on phrase-based Listening Matching questions.
 */
export function classifyListeningInteractiveLayout(q: {
  type?: string;
  qText?: string;
  userAns?: string;
  correctAns?: string;
  options?: Array<{ label?: string; text: string }>;
}): ListeningInteractiveLayout {
  const normType = normalizeListeningTypeKey(q.type);
  const parsed = parseListeningExplicitOptions(q);
  const userTrimmed = String(q.userAns || '').trim();
  const correctTrimmed = String(q.correctAns || '').trim();

  const presentAnswers = [userTrimmed, correctTrimmed].filter((a) => !isPlaceholderValue(a));
  const hasNonLetterPhraseAns = presentAnswers.some((a) => !isListeningLetterAnswer(a));
  const hasLetterAns = presentAnswers.some((a) => isListeningLetterAnswer(a));

  if (normType === 'MCQ') {
    return parsed.choices.length > 0 ? 'mcq_choices' : 'mcq_text_diff';
  }

  if (normType === 'Matching') {
    if (parsed.choices.length > 0) {
      return 'matching_options';
    }
    // Only show A-H letter buttons if BOTH/ALL non-empty answers are actual letters (e.g. A vs C)
    if (hasLetterAns && !hasNonLetterPhraseAns) {
      return 'matching_letter_grid';
    }
    // Digital/online IELTS Listening Matching often uses full phrases ("There is a video...") without A-H letters
    return 'matching_phrase_diff';
  }

  if (normType === 'MapPlan') {
    if (hasNonLetterPhraseAns && !hasLetterAns) {
      return 'diagram_gap_fill';
    }
    return 'map_letter_grid';
  }

  return 'completion_fill';
}

function normalizeListeningTypeKey(type?: string): ListeningOfficialQuestionType {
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
  return 'FormNote';
}

/**
 * Pure IELTS Listening Format Blueprint Knowledge Base injected ONLY into Listening AI prompts.
 * Strictly isolated from IELTS Reading formats (never mentions TFNG, YNNG, Matching Headings, or Reading Word Banks).
 */
export const LISTENING_FORMAT_BLUEPRINTS_PROMPT = `
CẨM NANG ĐỊNH DẠNG ĐỀ THI IELTS LISTENING CHÍNH THỨC (TÁCH BIỆT HOÀN TOÀN VỚI READING):
Bạn đang xử lý ĐỀ THI IELTS LISTENING (KHÔNG PHẢI Reading — tuyệt đối KHÔNG suy diễn theo TFNG/YNNG hay bảng từ vựng Summary A–H của Reading).
6 dạng câu hỏi chuẩn chính thức của IELTS Listening (Cambridge / British Council / IDP):
1. "FormNote" (Form / Note / Table / Flow-chart / Summary Completion):
   - Gồm điền biểu mẫu Part 1, ghi chú/bảng/lưu đồ Part 2–3, tóm tắt bài giảng Part 4.
   - Đáp án là từ khóa/con số điền trực tiếp theo giới hạn từ (wordLimit VD: "ONE WORD AND/OR A NUMBER").
2. "SentenceCompletion" (Sentence Completion):
   - Hoàn thành câu văn ngữ pháp tóm tắt ý trong bài nghe (có chỗ trống "______" giữa hoặc cuối câu).
3. "ShortAnswer" (Short-Answer Questions):
   - Trả lời trực tiếp câu hỏi WH- (What / Where / When / Who / How much / Name TWO...) theo giới hạn từ.
4. "MCQ" (Multiple Choice — 1 đáp án A–C hoặc nhiều đáp án A–E):
   - Part 2–3 thường gặp câu chọn 1 đáp án (A/B/C) hoặc chọn nhiều đáp án (Choose TWO/THREE letters, A–E -> userAns/correctAns dạng "B, D").
   - Luôn tách rõ danh sách phương án lựa chọn vào trường options[] (nếu thấy trên ảnh/đề) VÀ giữ sạch đề bài ở qText.
5. "Matching" (Nối thông tin / ý kiến / phân loại — Part 2 & Part 3):
   - QUAN TRỌNG: Trong đề IELTS Listening trên máy tính/web luyện thi hiện đại, dạng Matching RẤT THƯỜNG dùng **cụm từ / mệnh đề đầy đủ ở menu chọn hoặc đáp án kéo thả KHÔNG CÓ CHỮ CÁI A–H** (VD: câu 17 "The Seahorse Nursery" nối thẳng với cụm đáp án "There is a video...", chứ không phải chữ cái A–H!).
   - CHỈ dùng chữ cái A–H khi ảnh thực sự hiển thị bảng/lựa chọn gắn nhãn chữ cái A, B, C... Nếu ảnh hiển thị đáp án dạng cụm từ đầy đủ (VD: "There is a video...") -> giữ NGUYÊN VĂN cụm đáp án đó ở correctAns/userAns và options[] (nếu thấy list lựa chọn), TUYỆT ĐỐI KHÔNG tự bịa chữ cái A–H!
6. "MapPlan" (Plan / Map / Diagram Labelling — Part 2, 3, 4):
   - Gắn nhãn chữ cái (A–I) lên bản đồ khu vực/mặt bằng tòa nhà HOẶC điền từ lên sơ đồ quy trình/thiết bị.

QUY TẮC LÀM SẠCH TRƯỜNG qText & ĐỐI CHIẾU:
- KHÔNG lặp lại số câu ở đầu qText nếu đã lưu ở trường "num" (VD: num="17", qText="The Seahorse Nursery", KHÔNG viết qText="17 The Seahorse Nursery").
- Nếu ảnh đề có yêu cầu giới hạn từ ("ONE WORD ONLY", "NO MORE THAN TWO WORDS AND/OR A NUMBER"), điền vào trường "wordLimit".
`;
