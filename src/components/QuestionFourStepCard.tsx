import React, { useState, useEffect, useRef } from 'react';
import { IELTSQuestion, ERROR_TYPES, ERROR_GROUPS, QUESTION_TYPES, normalizeQuestionType } from '../types';
import {
  CheckCircle,
  AlertTriangle,
  Lightbulb,
  Sparkles,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Check,
  Send,
  Loader2,
  KeyRound,
  Maximize2,
  X,
  Edit2,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  ShieldAlert,
  BookmarkCheck,
  RotateCcw,
} from 'lucide-react';
import { FormattedProse } from './FormattedProse';
import {
  getCleanCounterArguments,
  isLegacyFallbackStepText,
  mergeEnrichedAnalysisIntoQuestion,
} from '../utils/questionAnalysisUtils';
import { formatFriendlyGeminiError, parseApiResponse } from '../utils/geminiResilience';
import {
  areOptionsValidForQuestionType,
  extractStandaloneAnswerLetter,
  normalizeAnswerPlaceholder,
  resolveAnswerWithWordBank,
  sanitizeBlankPlaceholder,
} from '../utils/wordBankUtils';

interface Props {
  question: IELTSQuestion;
  index: number;
  totalQuestions: number;
  onUpdate: (updated: IELTSQuestion) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onCopy: (question: IELTSQuestion) => void;
  passageText?: string;
  testName?: string;
  isAutoEnriching?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  /** `embedded` dùng trong split-review workspace: bỏ header thẻ, giữ nội dung 4 bước. */
  variant?: 'standalone' | 'embedded';
  externalAnalyzing?: boolean;
  externalAnalyzeError?: string | null;
}

export const QuestionFourStepCard: React.FC<Props> = ({
  question,
  index,
  totalQuestions,
  onUpdate,
  onDelete,
  onMove,
  onCopy,
  passageText,
  testName,
  isAutoEnriching = false,
  isCollapsed = false,
  onToggleCollapse,
  variant = 'standalone',
  externalAnalyzing = false,
  externalAnalyzeError = null,
}) => {
  const [showFullErrorList, setShowFullErrorList] = useState(false);
  const [isCoaching, setIsCoaching] = useState(false);
  const [isAnalyzingSingle, setIsAnalyzingSingle] = useState(false);
  const [singleAnalyzeError, setSingleAnalyzeError] = useState<string | null>(null);
  const [isEditingAnswers, setIsEditingAnswers] = useState(false);
  const [activeImgModal, setActiveImgModal] = useState<string | null>(null);
  const [debateInput, setDebateInput] = useState('');
  const [isDebating, setIsDebating] = useState(false);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [debateError, setDebateError] = useState<string | null>(null);

  // Keep a ref to the latest question prop to prevent stale closure data loss
  const questionRef = useRef(question);
  questionRef.current = question;

  const coachTimerRef = useRef<any>(null);
  const coachAbortRef = useRef<AbortController | null>(null);

  // Clean up coach timers and abort controllers
  useEffect(() => {
    return () => {
      if (coachTimerRef.current) {
        clearTimeout(coachTimerRef.current);
      }
      if (coachAbortRef.current) {
        coachAbortRef.current.abort();
      }
    };
  }, []);

  const ai = question.aiAnalysis;

  // Selected error codes
  const selectedErrors = Object.keys(question.errors || {});

  // Toggle suggested or custom error without ever dropping concurrent selections
  const handleToggleErrorCode = (code: string) => {
    const currentQ = questionRef.current;
    const currentErrors = { ...(currentQ.errors || {}) };
    if (currentErrors[code]) {
      delete currentErrors[code];
    } else {
      currentErrors[code] = 1;
    }
    const updated: IELTSQuestion = { ...currentQ, errors: currentErrors };
    questionRef.current = updated;
    onUpdate(updated);

    // Cancel any pending timer and debounce the AI coach call
    // This allows the user to click multiple error codes (e.g. 2 codes at once) without racing requests dropping any code
    if (coachTimerRef.current) {
      clearTimeout(coachTimerRef.current);
    }
    coachTimerRef.current = setTimeout(() => {
      const activeErrors = Object.keys(questionRef.current.errors || {});
      if (activeErrors.length > 0 || questionRef.current.customErrorNote) {
        triggerCoachFeedback(activeErrors, questionRef.current.customErrorNote || '');
      }
    }, 850);
  };

  const triggerCoachFeedback = async (codes: string[] | string, note: string) => {
    const codeList = Array.isArray(codes) ? codes : [codes].filter(Boolean);
    const codeString = codeList.join(', ');

    if (coachAbortRef.current) {
      coachAbortRef.current.abort();
    }
    const abortController = new AbortController();
    coachAbortRef.current = abortController;

    setIsCoaching(true);
    try {
      const currentQ = questionRef.current;
      const res = await fetch('/api/gemini/quick-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController.signal,
        body: JSON.stringify({
          questionNum: currentQ.num,
          questionType: currentQ.type,
          userAns: currentQ.userAns,
          correctAns: currentQ.correctAns,
          questionText: currentQ.qText,
          passageQuote: currentQ.pText,
          passageText: passageText ? passageText.slice(0, 3500) : '',
          existingAnalysis: currentQ.analysis || '',
          debateSummary: currentQ.debateSummary,
          debateHistory: currentQ.debateHistory,
          errorCode: codeString,
          errorCodes: codeList,
          customNote: note,
          options: areOptionsValidForQuestionType(currentQ.type, currentQ.options, currentQ.qText)
            ? currentQ.options
            : undefined,
          questionContext: `Câu ${currentQ.num} (${currentQ.type}): Học viên chọn "${currentQ.userAns}", đáp án đúng là "${currentQ.correctAns}". Câu hỏi: ${currentQ.qText}. Dẫn chứng: ${currentQ.pText}`,
        }),
      });
      const data = await parseApiResponse(res);
      if (data.success && data.data?.coachEvaluation) {
        // ALWAYS use questionRef.current to preserve ALL selected error codes and user edits
        const latestQ = questionRef.current;
        onUpdate({
          ...latestQ,
          coachFeedback: `${data.data.coachEvaluation}\n💡 Phản xạ: ${data.data.mentalModel || ''}\n🎯 Bài học: ${data.data.actionableTakeaway || ''}`,
          lesson: latestQ.lesson || data.data.actionableTakeaway || '',
        });
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        // non-blocking
      }
    } finally {
      setIsCoaching(false);
    }
  };

  // Re-analyze single question via Gemini
  const handleSingleReAnalyze = async () => {
    setIsAnalyzingSingle(true);
    setSingleAnalyzeError(null);
    try {
      const currentQ = questionRef.current;
      const res = await fetch('/api/gemini/analyze-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionNum: currentQ.num,
          questionType: currentQ.type,
          userAns: currentQ.userAns,
          correctAns: currentQ.correctAns,
          questionText: currentQ.qText,
          images: currentQ.images || [],
          testName: testName || 'IELTS Reading',
          passageText: passageText || '',
          customNote: currentQ.customErrorNote || '',
          options: areOptionsValidForQuestionType(currentQ.type, currentQ.options, currentQ.qText)
            ? currentQ.options
            : undefined,
        }),
      });
      const data = await parseApiResponse(res);
      if (data.success && data.data) {
        const merged = mergeEnrichedAnalysisIntoQuestion(questionRef.current, data.data, { forceReplace: true });
        questionRef.current = merged;
        onUpdate(merged);
      } else {
        setSingleAnalyzeError(
          formatFriendlyGeminiError(data.error, 'Không thể phân tích lại câu này lúc này. Vui lòng thử lại.')
        );
      }
    } catch (err: any) {
      console.error('Failed single analyze', err);
      setSingleAnalyzeError(formatFriendlyGeminiError(err, 'Lỗi kết nối khi phân tích lại câu hỏi.'));
    } finally {
      setIsAnalyzingSingle(false);
    }
  };

  // Interactive Debate / Q&A between Step 2 and Step 3 (Fast SSE Streaming)
  const handleSendDebate = async (customText?: string) => {
    const msg = (customText ?? debateInput).trim();
    if (!msg || isDebating) return;

    setDebateError(null);
    setStreamingReply('');
    setIsDebating(true);
    if (!customText) setDebateInput('');

    const currentQ = questionRef.current;
    const prevHistory = Array.isArray(currentQ.debateHistory) ? currentQ.debateHistory : [];
    const counterArgsList = currentQ.counterArguments || currentQ.aiAnalysis?.counterArguments || [];

    const userEntry = {
      role: 'user' as const,
      text: msg,
      timestamp: new Date().toISOString(),
    };

    // Optimistically show user's message immediately
    const optimisticQ: IELTSQuestion = {
      ...currentQ,
      debateHistory: [...prevHistory, userEntry],
    };
    questionRef.current = optimisticQ;
    onUpdate(optimisticQ);

    try {
      const res = await fetch('/api/gemini/question-debate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionNum: currentQ.num,
          questionType: currentQ.type,
          qText: currentQ.qText,
          pText: currentQ.pText,
          passageText: passageText ? passageText.slice(0, 1200) : '',
          userAns: currentQ.userAns,
          correctAns: currentQ.correctAns,
          step1Explanation: displayStep1,
          step2Explanation: displayStep2,
          counterArguments: counterArgsList,
          chatHistory: prevHistory,
          userMessage: msg,
          options: areOptionsValidForQuestionType(currentQ.type, currentQ.options, currentQ.qText)
            ? currentQ.options
            : undefined,
          stream: true,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalDone: any = null;
        let lastPartial = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const evtBlock of events) {
            const line = evtBlock.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            try {
              const payload = JSON.parse(line.slice(6));
              if (payload.type === 'partial' && typeof payload.reply === 'string') {
                lastPartial = payload.reply;
                setStreamingReply(payload.reply);
              } else if (payload.type === 'done') {
                finalDone = payload;
              } else if (payload.type === 'error') {
                setDebateError(payload.error || 'Lỗi khi trao đổi với AI.');
              }
            } catch {
              // ignore malformed SSE fragment
            }
          }
        }

        const resolvedReply = finalDone?.reply || lastPartial;
        if (resolvedReply) {
          const latestQ = questionRef.current;
          const aiEntry = {
            role: 'ai' as const,
            text: resolvedReply,
            timestamp: new Date().toISOString(),
          };
          const nextUpdated: IELTSQuestion = {
            ...latestQ,
            debateHistory: [...(latestQ.debateHistory || []), aiEntry],
            debateSummary: finalDone?.debateSummary || latestQ.debateSummary,
          };
          questionRef.current = nextUpdated;
          onUpdate(nextUpdated);
        } else if (!debateError) {
          setDebateError('Không nhận được phản hồi từ AI, thử gửi lại nhé.');
        }
      } else {
        const json = await parseApiResponse(res);
        if (json.success && json.data?.reply) {
          const latestQ = questionRef.current;
          const aiEntry = {
            role: 'ai' as const,
            text: json.data.reply,
            timestamp: new Date().toISOString(),
          };
          const nextUpdated: IELTSQuestion = {
            ...latestQ,
            debateHistory: [...(latestQ.debateHistory || []), aiEntry],
            debateSummary: json.data.debateSummary || latestQ.debateSummary,
          };
          questionRef.current = nextUpdated;
          onUpdate(nextUpdated);
        } else {
          setDebateError(
            formatFriendlyGeminiError(json.error, 'Không nhận được phản hồi từ AI, thử gửi lại nhé.')
          );
        }
      }
    } catch (err: any) {
      setDebateError(formatFriendlyGeminiError(err, 'Lỗi kết nối khi trao đổi với AI.'));
    } finally {
      setStreamingReply(null);
      setIsDebating(false);
    }
  };

  const handleResetDebate = () => {
    const latestQ = questionRef.current;
    const cleared: IELTSQuestion = {
      ...latestQ,
      debateHistory: [],
      debateSummary: undefined,
    };
    questionRef.current = cleared;
    onUpdate(cleared);
    setDebateError(null);
  };

  // Fallbacks if not set by AI
  const displayQText =
    sanitizeBlankPlaceholder(question.qText || ai?.quote || '') || '(Xem nội dung trong ảnh)';
  const displayQuote = question.pText || ai?.quote || '';
  const displayKwQ = question.kwQ || ai?.kwQ || '';
  const displayKwP = question.kwP || ai?.kwP || '';

  // Default suggestions for type if AI didn't return any
  const defaultSuggestionsForType = () => {
    const t = (question.type || '').toUpperCase();
    if (t.includes('TFNG') || t.includes('YES') || t.includes('TRUE')) {
      return [
        { code: 'L2', name: 'Suy luận quá đà', confidence: 92, reason: 'Dùng kiến thức nền hoặc suy đoán hợp lý ngoài đời thay vì chứng cứ văn bản' },
        { code: 'E4', name: 'Bỏ qua phủ định / Mức độ', confidence: 88, reason: 'Bỏ sót trạng từ/lượng từ hạn định (only, all, some, rarely, not) làm đảo ngược chân trị' },
      ];
    }
    if (t.includes('MATCH')) {
      return [
        { code: 'E3', name: 'Sai chủ thể / Phạm vi', confidence: 94, reason: 'Bắt đúng hành động nhưng gán nhầm chủ thể phát ngôn hoặc thu hẹp/mở rộng phạm vi' },
        { code: 'E1', name: 'Bắt từ khóa', confidence: 82, reason: 'Thấy tên riêng/từ khóa giống câu hỏi đứng gần nên chốt vội mà không đối chiếu mệnh đề' },
      ];
    }
    if (t.includes('HEAD')) {
      return [
        { code: 'E8', name: 'Bẫy trừu tượng hóa', confidence: 90, reason: 'Kẹt ở ví dụ cụ thể trong đoạn, không nhận ra heading là khái niệm khái quát tương ứng' },
        { code: 'E1', name: 'Bắt từ khóa', confidence: 84, reason: 'Chọn heading chứa từ khóa lặp lại ở 1 chi tiết phụ thay vì luận điểm chính toàn đoạn' },
      ];
    }
    return [
      { code: 'E1', name: 'Bắt từ khóa', confidence: 88, reason: 'Thấy từ khóa y hệt trong bài nhưng các thành phần còn lại của câu đã bị bóp méo nghĩa' },
      { code: 'E2', name: 'Lệch Paraphrase', confidence: 82, reason: 'Không nhận ra cấu trúc đồng nghĩa tương đương hoặc bị nhiễu bởi phương án có từ vựng giống bài' },
    ];
  };

  const rawSug = ai?.step3_suggestedErrors || ai?.suggestedErrors || [];
  const effectiveSuggestions = Array.isArray(rawSug) && rawSug.length > 0 ? rawSug : defaultSuggestionsForType();

  // Ensure at least one error code is checked by default ONLY on initial mount
  const initializedQuestionsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!initializedQuestionsRef.current.has(question.id)) {
      initializedQuestionsRef.current.add(question.id);
      if ((!question.errors || Object.keys(question.errors).length === 0) && effectiveSuggestions.length > 0) {
        const topCode = effectiveSuggestions[0].code;
        onUpdate({
          ...question,
          errors: { [topCode]: 1 },
        });
      }
    }
  }, [question.id]);

  const isEmbedded = variant === 'embedded';
  const isEnrichingNow = isAnalyzingSingle || isAutoEnriching || externalAnalyzing;
  const effectiveAnalyzeError = externalAnalyzeError || singleAnalyzeError;

  // Robust Steps Texts - NEVER BLANK & avoid displaying stale legacy template during active enrichment
  const s1Raw = (ai?.step1_correctExplanation || ai?.correctExplanation || question.analysis || '').trim();
  const s1Usable = s1Raw && !isLegacyFallbackStepText(s1Raw) ? s1Raw : '';
  const displayStep1 =
    s1Usable ||
    (isEnrichingNow
      ? '• **Đang phân tích sâu dẫn chứng & cặp paraphrase** cho đáp án đúng...'
      : s1Raw ||
        (displayQuote
          ? `• **Trích dẫn gốc:** "${displayQuote}"\n• **Đối chiếu logic:** Chứng minh đáp án chuẩn là **${question.correctAns || 'chính xác'}**. Bấm "⚡ Phân tích lại" để bổ sung cặp paraphrase chi tiết.`
          : `• **Đáp án chuẩn:** **${question.correctAns || 'chính xác'}**. Hãy bổ sung đoạn văn/câu hỏi và bấm "⚡ Phân tích lại" để AI bóc tách từng mắt xích ngữ nghĩa.`));

  const s2Raw = (ai?.step2_distractorTrap || ai?.userMistakeExplanation || '').trim();
  const s2Usable = s2Raw && !isLegacyFallbackStepText(s2Raw) ? s2Raw : '';
  const displayStep2 =
    s2Usable ||
    (isEnrichingNow
      ? '• **Đang vạch trần bẫy sai & tạo các góc phản biện phủ đầu...**'
      : s2Raw ||
        (question.userAns && question.userAns !== 'Chưa chọn'
          ? `• **Phương án dễ sập bẫy:** Bạn chọn **"${question.userAns}"**. Chưa có dữ liệu phản biện phủ đầu chi tiết — bấm **"⚡ Phân tích lại"** ở góc trên để AI bóc tách đa chiều ngay.`
          : `• **Chưa có phân tích bẫy chi tiết:** Bấm **"⚡ Phân tích lại"** để AI tạo ngay phân tích đa chiều và phản biện phủ đầu.`));

  const s3Raw = (ai?.step3_cognitiveDiagnosis || ai?.cognitiveDiagnosis || '').trim();
  const displayStep3 = s3Raw || `Cơ chế mắc bẫy: Dừng kiểm tra ngay sau khi khớp từ khóa thay vì phân tách đủ 3 trục [Chủ thể – Quan hệ động từ – Giới hạn phạm vi/mức độ].`;

  const s4Raw = (ai?.step4_actionableRule || question.lesson || ai?.lesson || '').trim();
  const displayStep4 = s4Raw || (
    question.type?.includes('TFNG') || question.type?.includes('YES')
      ? 'Kiểm chứng 3 trục [Chủ thể – Động từ – Lượng từ]: Chỉ cần 1 trục không được xác nhận hoặc bị đảo ngược -> loại ngay khả năng khớp, không tự suy luận thêm.'
      : question.type?.includes('MATCH')
      ? 'Tách riêng tên chủ thể và động từ tường thuật/hành động trong câu trước khi đối chiếu, tuyệt đối không gán theo khoảng cách gần từ khóa.'
      : 'Khớp từ khóa chỉ xác định vùng đọc; chỉ chốt đáp án khi kiểm tra xong chủ thể thực hiện, thì/phủ định và quan hệ mệnh đề bổ nghĩa.'
  );

  const counterArgs = getCleanCounterArguments(question);
  const debateHistory = question.debateHistory || [];
  const debateSummary = question.debateSummary;
  const errorCount = Object.keys(question.errors || {}).length;
  const shortUser = (question.userAns || '—').trim() || '—';
  const shortCorrect = (question.correctAns || '—').trim() || '—';

  const paraLevel = ai?.paraphraseLevel || 2;
  const pRef = question.passageRef || (() => {
    const n = parseInt(question.num);
    if (!isNaN(n)) {
      if (n >= 1 && n <= 13) return 1;
      if (n >= 14 && n <= 26) return 2;
      if (n >= 27 && n <= 40) return 3;
    }
    return null;
  })();

  return (
    <div
      data-testid={`question-card-${question.num}`}
      className={isEmbedded
        ? 'space-y-4'
        : 'bg-white border-2 border-slate-300 border-l-[6px] border-l-blue-600 rounded-2xl shadow-md hover:shadow-xl transition-all overflow-hidden mb-8 ring-1 ring-slate-900/5'}
    >
      {/* Card Header */}
      <div className="px-5 py-4 border-b-2 border-slate-200 flex items-center justify-between flex-wrap gap-3 bg-slate-100/95">
        <div className="flex items-center gap-2 flex-wrap">
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600"
              title={isCollapsed ? 'Mở rộng câu này' : 'Thu gọn câu này'}
              aria-label={isCollapsed ? 'Mở rộng câu này' : 'Thu gọn câu này'}
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <span className="px-3.5 py-1 rounded-lg text-xs font-extrabold bg-slate-900 text-white shadow-sm font-mono tracking-tight">
            #{index + 1} · Câu {question.num}
          </span>
          {pRef && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
              Passage {pRef}
            </span>
          )}
          {/* Quick Editable Question Type Selector */}
          <div className="relative inline-flex items-center">
            <select
              value={normalizeQuestionType(question.type)}
              onChange={(e) => {
                const newType = e.target.value;
                const updated = { ...question, type: newType };
                questionRef.current = updated;
                onUpdate(updated);
              }}
              className="appearance-none pl-3 pr-7 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 hover:border-blue-400 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
              title="Bấm để đổi dạng câu hỏi nếu AI nhận diện nhầm (VD: Đổi sang Yes/No/Not Given, MCQ, Điền từ...)"
            >
              {QUESTION_TYPES.map((qt) => (
                <option key={qt.code} value={qt.code}>
                  {qt.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-blue-600 absolute right-2 pointer-events-none" />
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            Paraphrase Cấp {paraLevel}
          </span>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isCollapsed && (
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mr-1">
              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">Bạn: {shortUser}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Đúng: {shortCorrect}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">{errorCount} mã lỗi</span>
            </div>
          )}
          {/* Quick Editable Answer Comparison */}
          {isEditingAnswers ? (
            <div className="flex items-center gap-1.5 bg-white border border-blue-400 px-2 py-1 rounded-lg shadow-xs">
              <span className="text-[11px] font-bold text-rose-600">Sai:</span>
              <input
                type="text"
                value={question.userAns || ''}
                onChange={(e) => onUpdate({ ...question, userAns: e.target.value })}
                placeholder="Bạn chọn"
                className="w-16 px-1.5 py-0.5 text-xs font-mono font-bold border border-slate-300 rounded focus:border-rose-500 focus:outline-none"
              />
              <span className="text-[11px] font-bold text-emerald-600">Đúng:</span>
              <input
                type="text"
                value={question.correctAns || ''}
                onChange={(e) => onUpdate({ ...question, correctAns: e.target.value })}
                placeholder="Đáp án đúng"
                className="w-16 px-1.5 py-0.5 text-xs font-mono font-bold border border-slate-300 rounded focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const currentQ = questionRef.current;
                  if (
                    areOptionsValidForQuestionType(currentQ.type, currentQ.options, currentQ.qText)
                  ) {
                    const resolvedUser = resolveAnswerWithWordBank(currentQ.userAns, currentQ.options);
                    const resolvedCorrect = resolveAnswerWithWordBank(currentQ.correctAns, currentQ.options);
                    if (resolvedUser !== currentQ.userAns || resolvedCorrect !== currentQ.correctAns) {
                      const updated = {
                        ...currentQ,
                        userAns: resolvedUser,
                        correctAns: resolvedCorrect,
                      };
                      questionRef.current = updated;
                      onUpdate(updated);
                    }
                  }
                  setIsEditingAnswers(false);
                }}
                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                title="Lưu đáp án"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div
              onClick={() => setIsEditingAnswers(true)}
              className="text-xs font-bold font-mono px-3 py-1 rounded-lg bg-white border border-slate-200 shadow-2xs cursor-pointer hover:border-blue-400 transition-colors flex items-center gap-1.5"
              title="Bấm để chỉnh sửa nhanh đáp án học sinh và đáp án đúng"
            >
              <span>Đối chiếu:</span>
              <span className="text-rose-600">❌ {normalizeAnswerPlaceholder(question.userAns, 'Chưa chọn')}</span>
              <span className="text-slate-400">→</span>
              <span className="text-emerald-600">✅ {normalizeAnswerPlaceholder(question.correctAns, 'Chưa rõ')}</span>
              <Edit2 className="w-3 h-3 text-slate-400 ml-0.5" />
            </div>
          )}

          {/* Quick 1-click Re-analyze button */}
          <button
            type="button"
            onClick={handleSingleReAnalyze}
            disabled={isEnrichingNow}
            className="px-2.5 py-1 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1 shadow-2xs transition-all disabled:opacity-50"
            title="AI phân tích lại câu này theo 4 bước hoàn chỉnh"
          >
            {isEnrichingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-blue-600" />}
            <span>{isEnrichingNow ? 'Đang phân tích...' : '⚡ Phân tích lại'}</span>
          </button>

          {/* Quick controls */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMove(question.id, -1);
              }}
              disabled={index === 0}
              className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
              title="Di chuyển lên"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMove(question.id, 1);
              }}
              disabled={index === totalQuestions - 1}
              className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
              title="Di chuyển xuống"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopy(question);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 cursor-pointer"
              title="Sao chép câu này"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(question.id);
              }}
              className="p-1 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50 cursor-pointer transition-colors"
              title="Xóa câu này"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {!isCollapsed && (<>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Question Text */}
        <div className="text-[15px] text-slate-900 font-semibold leading-relaxed">
          <span className="text-slate-500 font-bold mr-1.5">Câu hỏi:</span>
          {displayQText}
        </div>

        {/* Attached Shared Word Bank / Options Reference Table (All table-based IELTS formats) */}
        {areOptionsValidForQuestionType(question.type, question.options, question.qText) && (() => {
          const validOptions = question.options!;
          const userLabel = extractStandaloneAnswerLetter(question.userAns);
          const correctLabel = extractStandaloneAnswerLetter(question.correctAns);
          return (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
              <div className="text-[11.5px] font-bold uppercase tracking-wide text-slate-500">
                Bảng từ / lựa chọn đi kèm
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {validOptions.map((opt, optIdx) => {
                  const normLabel = (opt.label || '').trim().toUpperCase();
                  const isUserPick = !!userLabel && normLabel === userLabel;
                  const isCorrectPick = !!correctLabel && normLabel === correctLabel;
                  return (
                    <div
                      key={`${normLabel}-${optIdx}`}
                      className={`px-2.5 py-1.5 rounded-lg border text-[13px] flex items-baseline gap-2 ${
                        isCorrectPick
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                          : isUserPick
                          ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold'
                          : 'bg-white border-slate-200/90 text-slate-700'
                      }`}
                    >
                      <span
                        className={`font-mono font-extrabold text-xs shrink-0 px-1.5 py-0.5 rounded ${
                          isCorrectPick
                            ? 'bg-emerald-600 text-white'
                            : isUserPick
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="leading-snug">{opt.text}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Trích dẫn bài đọc (Quote box) */}
        {displayQuote && (
          <div className="border-l-4 border-l-blue-500 bg-slate-50 p-4 rounded-r-xl text-[14px] text-slate-700 font-sans leading-[1.7]">
            <div className="font-bold text-slate-900 mb-1 text-[13px] uppercase tracking-wide">
              Trích dẫn bài đọc:
            </div>
            <p className="italic text-slate-700">"{displayQuote}"</p>
          </div>
        )}

        {/* Keywords */}
        <div className="space-y-2 text-[13px]">
          {displayKwQ && (
            <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/80 text-amber-900 flex items-center gap-2 flex-wrap">
              <span className="font-bold flex items-center gap-1.5 shrink-0">
                <KeyRound className="w-4 h-4 text-amber-600" />
                Từ khóa câu hỏi:
              </span>
              <span className="font-medium text-slate-800">{displayKwQ}</span>
            </div>
          )}

          {displayKwP && (
            <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80 text-emerald-900 flex items-center gap-2 flex-wrap">
              <span className="font-bold flex items-center gap-1.5 shrink-0">
                <KeyRound className="w-4 h-4 text-emerald-600" />
                Từ khóa bài đọc:
              </span>
              <span className="font-medium text-slate-800">{displayKwP}</span>
            </div>
          )}
        </div>

        {/* Attached Evidence Images */}
        {question.images && question.images.length > 0 && (
          <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-thin">
            {question.images.map((img, i) => (
              <div
                key={i}
                className="relative group w-28 h-20 rounded-lg border border-slate-200 overflow-hidden shrink-0 bg-slate-100 flex items-center justify-center cursor-pointer"
                onClick={() => setActiveImgModal(img)}
              >
                <img src={img} alt={`Evidence ${i + 1}`} className="max-w-full max-h-full object-contain" />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Maximize2 className="w-4 h-4 text-white" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Single Analyze Error Notice */}
        {effectiveAnalyzeError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between gap-2">
            <span>⚠️ {effectiveAnalyzeError}</span>
            <button
              type="button"
              onClick={handleSingleReAnalyze}
              className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-bold hover:bg-rose-100 shrink-0 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* BƯỚC 1: GIẢI THÍCH ĐÁP ÁN ĐÚNG (Light Green Card) */}
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/60 p-5 text-emerald-950 space-y-2.5">
          <div className="text-[14px] font-extrabold text-emerald-800 flex items-center gap-2 uppercase tracking-wide">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>BƯỚC 1: GIẢI THÍCH ĐÁP ÁN ĐÚNG</span>
          </div>
          <FormattedProse text={displayStep1} className="text-[14.5px] text-slate-800" />
        </div>

        {/* BƯỚC 2: VẠCH TRẦN BẪY SAI CỦA BẠN & PHỦ ĐẦU PHẢN BIỆN (Light Red Card) */}
        <div className="rounded-2xl border border-rose-300 bg-rose-50/60 p-5 text-rose-950 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-[14px] font-extrabold text-rose-800 flex items-center gap-2 uppercase tracking-wide">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>BƯỚC 2: VẠCH TRẦN BẪY SAI & PHỦ ĐẦU PHẢN BIỆN</span>
            </div>
            {isEnrichingNow && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 bg-white/90 border border-rose-200 px-3 py-1 rounded-full">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang phân tích sâu...</span>
              </span>
            )}
          </div>

          <FormattedProse text={displayStep2} className="text-[14.5px] text-slate-800" />

          {/* Pre-emptive Counter-Arguments */}
          {counterArgs.length > 0 ? (
            <div className="space-y-3 pt-3 border-t border-rose-200/80">
              <div className="text-[13px] font-extrabold text-rose-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  AI PHỦ ĐẦU TRƯỚC {counterArgs.length} GÓC BẠN DỄ BÀO CHỮA CHO "{question.userAns || 'ĐÁP ÁN SAI'}":
                </span>
              </div>
              <div className="space-y-3">
                {counterArgs.map((ca, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-white border border-rose-200 p-4 space-y-2.5 shadow-2xs"
                  >
                    <div className="text-[14px] text-rose-950 font-semibold leading-[1.65]">
                      <span className="inline-block px-2 py-0.5 mr-2 rounded-md bg-rose-100 text-rose-800 text-xs font-extrabold align-middle">
                        Nếu bạn định cãi #{idx + 1}
                      </span>
                      <span className="align-middle">{ca.objection}</span>
                    </div>
                    <div className="text-[14px] text-slate-800 leading-[1.7] pl-3.5 border-l-[3px] border-emerald-500 bg-emerald-50/40 py-2 pr-3 rounded-r-lg">
                      <span className="font-bold text-emerald-700 block mb-0.5 text-[13px]">
                        ↳ Đáp trả dứt điểm:
                      </span>
                      <FormattedProse text={ca.rebuttal} className="text-[14px] text-slate-800" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : isEnrichingNow ? (
            <div className="pt-3 border-t border-rose-200/80">
              <div className="rounded-xl bg-white/85 border border-rose-200 p-4 flex items-center gap-2.5 text-[13.5px] font-semibold text-rose-800">
                <Loader2 className="w-4 h-4 animate-spin text-rose-600 shrink-0" />
                <span>Đang thiết lập 2–3 phản biện phủ đầu đa chiều cho "{question.userAns || 'đáp án sai'}"...</span>
              </div>
            </div>
          ) : (
            <div className="pt-3 border-t border-rose-200/80">
              <div className="rounded-xl bg-white/85 border border-rose-200 p-3.5 flex items-center justify-between gap-3 flex-wrap">
                <span className="text-[13.5px] font-semibold text-rose-900 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Chưa có góc phản biện phủ đầu cho phương án này.</span>
                </span>
                <button
                  type="button"
                  onClick={handleSingleReAnalyze}
                  disabled={isAnalyzingSingle}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Tạo ngay 2–3 phản biện phủ đầu & phân tích sâu</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* KHUNG TƯƠNG TÁC HỎI THÊM & PHẢN BIỆN TRỰC TIẾP (NẰM GIỮA BƯỚC 2 VÀ BƯỚC 3) */}
        <div className="rounded-2xl border border-indigo-300 bg-indigo-50/45 p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-[14px] font-extrabold text-indigo-900 uppercase tracking-wide flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>HỎI THÊM & PHẢN BIỆN TRỰC TIẾP VỚI AI (TRƯỚC KHI CHỌN LỖI)</span>
            </div>
            {debateHistory.length > 0 && (
              <button
                type="button"
                onClick={handleResetDebate}
                className="text-xs font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer"
                title="Xóa đoạn hội thoại và bắt đầu hỏi lại"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Làm mới hội thoại</span>
              </button>
            )}
          </div>

          <p className="text-[13.5px] text-indigo-950/85 leading-relaxed">
            Vẫn thấy lấn cấn hoặc muốn cãi lại đáp án? Nhắn ngay lập luận của bạn hoặc hỏi kỹ cấu trúc ngữ pháp/từ vựng — AI trả lời ngay tức thì và <strong>tự động tóm tắt lưu thẳng vào Flashcard</strong>.
          </p>

          {/* Quick starter question pills */}
          {debateHistory.length === 0 && !isDebating && (
            <div className="flex flex-wrap gap-2">
              {[
                `Tại sao không suy luận được sang "${question.userAns || 'đáp án mình chọn'}"?`,
                'Mổ xẻ kỹ giúp mình cụm từ & ngữ pháp gây bẫy trong câu này',
                `Giải thích rõ hơn ranh giới để chốt "${question.correctAns || 'đáp án đúng'}"`,
              ].map((preset, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={isDebating}
                  onClick={() => handleSendDebate(preset)}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-100/70 text-indigo-800 border border-indigo-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          {/* Chat Thread */}
          {(debateHistory.length > 0 || streamingReply !== null) && (
            <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
              {debateHistory.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 shadow-2xs ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white font-medium text-[14px] leading-relaxed'
                        : 'bg-white border border-indigo-200 text-slate-800'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-extrabold mb-1.5 uppercase tracking-wide ${
                        msg.role === 'user' ? 'text-indigo-100' : 'text-indigo-700'
                      }`}
                    >
                      {msg.role === 'user' ? 'Bạn phản biện / hỏi:' : 'Chuyên gia AI giải đáp:'}
                    </div>
                    {msg.role === 'user' ? (
                      <div className="whitespace-pre-wrap">{msg.text}</div>
                    ) : (
                      <FormattedProse text={msg.text} className="text-[14px] text-slate-800" />
                    )}
                  </div>
                </div>
              ))}

              {/* Live streaming AI bubble */}
              {isDebating && (
                <div className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl px-4 py-3 bg-white border border-indigo-300 text-slate-800 shadow-2xs space-y-1.5">
                    <div className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-700 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                      <span>
                        {streamingReply ? 'Chuyên gia AI đang trả lời...' : 'Đang khởi tạo câu trả lời...'}
                      </span>
                    </div>
                    {streamingReply ? (
                      <FormattedProse text={streamingReply} className="text-[14px] text-slate-800" />
                    ) : (
                      <div className="text-[13.5px] text-slate-500">Đang phân tích ngữ pháp & đối chiếu văn bản...</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {debateError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {debateError}
            </div>
          )}

          {/* Input Box */}
          <div className="flex gap-2">
            <input
              type="text"
              value={debateInput}
              onChange={(e) => setDebateInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendDebate();
                }
              }}
              disabled={isDebating}
              placeholder="VD: Câu cuối không suy luận 'since...' là 'the first' được à? / Tại sao cụm 'do not simply...' lại phủ định ý này?"
              className="flex-1 bg-white border border-indigo-200 rounded-xl px-3.5 py-2.5 text-[14px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={() => handleSendDebate()}
              disabled={isDebating || !debateInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-[13px] flex items-center gap-1.5 shadow-2xs transition-all disabled:opacity-40 cursor-pointer shrink-0"
            >
              {isDebating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Hỏi / Cãi</span>
            </button>
          </div>

          {/* Saved Debate Summary for Flashcard */}
          {debateSummary && (
            <div className="p-4 rounded-xl bg-white border border-indigo-300 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-extrabold text-indigo-800 flex items-center gap-1.5 text-xs uppercase tracking-wide">
                  <BookmarkCheck className="w-4 h-4 text-emerald-600" />
                  <span>Tóm Tắt Tranh Luận Đã Tự Động Lưu Vào Flashcard</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const latestQ = questionRef.current;
                    if (debateSummary.coreTakeaway) {
                      onUpdate({
                        ...latestQ,
                        lesson: debateSummary.coreTakeaway,
                      });
                    }
                  }}
                  className="text-xs font-bold text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1 rounded-lg cursor-pointer transition-colors"
                >
                  Đưa bài học này xuống Bước 4
                </button>
              </div>
              <div className="space-y-2 text-[14px] text-slate-800 leading-[1.65]">
                <div>
                  <strong className="text-indigo-900">🗣️ Bạn đã phản biện / hỏi:</strong>{' '}
                  {debateSummary.userArguments}
                </div>
                <div>
                  <strong className="text-emerald-800">⚖️ Chốt hạ cặn kẽ:</strong>{' '}
                  {debateSummary.finalClarification}
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50/90 border border-amber-200 text-amber-950 font-medium">
                  <strong className="text-amber-800">🎯 Bài học rút ra:</strong>{' '}
                  {debateSummary.coreTakeaway}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BƯỚC 3: PHÂN TÍCH TƯ DUY SAI LỆCH & GỢI Ý MÃ LỖI (Light Blue Card) */}
        <div className="rounded-2xl border border-blue-300 bg-blue-50/50 p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-[14px] font-extrabold text-blue-900 uppercase tracking-wide flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
              <span>BƯỚC 3: PHÂN TÍCH TƯ DUY SAI LỆCH & GỢI Ý MÃ LỖI</span>
            </div>
            <span className="text-xs font-semibold text-blue-700">1-Click để chọn mã lỗi</span>
          </div>

          <div className="bg-white/85 p-3.5 rounded-xl border border-blue-100">
            <FormattedProse text={displayStep3} className="text-[14px] text-slate-700" />
          </div>

          {/* AI Suggested Error Cards (Checkable) */}
          <div className="space-y-2.5">
            {effectiveSuggestions.map((sug) => {
              const isChecked = !!(question.errors && question.errors[sug.code]);
              return (
                <div
                  key={sug.code}
                  onClick={() => handleToggleErrorCode(sug.code)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    isChecked
                      ? 'bg-blue-600/10 border-blue-600 shadow-sm ring-1 ring-blue-500'
                      : 'bg-white border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-extrabold text-blue-700 bg-blue-100 px-2.5 py-0.5 rounded text-xs">
                        {sug.code}
                      </span>
                      <span className="font-bold text-slate-900 text-[14px]">{sug.name}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-200">
                        {sug.confidence}% phù hợp
                      </span>
                    </div>
                    <p className="text-[13px] text-slate-700 leading-relaxed mt-1">{sug.reason}</p>
                  </div>

                  <div className="pt-0.5 shrink-0">
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                        isChecked ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Toggle to expand full error taxonomy */}
          <div>
            <button
              type="button"
              onClick={() => setShowFullErrorList(!showFullErrorList)}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer"
            >
              <span>
                {showFullErrorList
                  ? '▾ Thu gọn bảng mã lỗi Taxonomy v8.0'
                  : '▶ + Hoặc chọn thêm từ toàn bộ bảng mã lỗi Taxonomy v8.0 (E1–E8, L1–L2, S1–S4, T1)'}
              </span>
            </button>

            {showFullErrorList && (
              <div className="mt-2.5 p-4 rounded-xl bg-white border border-slate-200 space-y-3 animate-in fade-in duration-150">
                {ERROR_GROUPS.map((grp) => {
                  const groupItems = ERROR_TYPES.filter((e) => e.group === grp.id);
                  return (
                    <div key={grp.id} className="space-y-1.5">
                      <div>
                        <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                          {grp.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{grp.subtitle}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {groupItems.map((e) => {
                          const isChecked = !!(question.errors && question.errors[e.code]);
                          return (
                            <button
                              key={e.code}
                              type="button"
                              onClick={() => handleToggleErrorCode(e.code)}
                              title={e.desc}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all flex items-center gap-1.5 cursor-pointer ${
                                isChecked
                                  ? 'bg-blue-600 text-white border-blue-600 font-bold'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <span className="font-mono font-bold text-[11px]">{e.code}</span>
                              <span>{e.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Custom Reflection Input */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
              <label className="text-xs font-semibold text-slate-700">
                Ghi chú tư duy riêng của bạn (nếu có):
              </label>
              <button
                type="button"
                onClick={() => {
                  if (coachTimerRef.current) clearTimeout(coachTimerRef.current);
                  const currentQ = questionRef.current;
                  const allSelected = Object.keys(currentQ.errors || {});
                  triggerCoachFeedback(allSelected, currentQ.customErrorNote || '');
                }}
                disabled={isCoaching}
                className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                {isCoaching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>
                  {selectedErrors.length > 0
                    ? `AI tinh chỉnh bài học theo ${selectedErrors.length > 1 ? `${selectedErrors.length} mã lỗi` : 'mã lỗi đã chọn'}`
                    : (question.customErrorNote ? 'AI tinh chỉnh theo ghi chú' : 'AI tinh chỉnh bài học')}
                </span>
              </button>
            </div>
            <input
              type="text"
              value={question.customErrorNote || ''}
              onChange={(e) => onUpdate({ ...question, customErrorNote: e.target.value })}
              placeholder="VD: Mình bị nhầm giữa Alan Beckley và Bill Rammel vì đọc lướt..."
              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-[13.5px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Coach Feedback box if generated */}
          {question.coachFeedback && (
            <div className="p-4 rounded-xl bg-white border border-emerald-300 text-emerald-950 shadow-2xs space-y-1.5">
              <div className="text-[13px] font-bold flex items-center gap-1.5 text-emerald-700">
                <Lightbulb className="w-4 h-4 shrink-0" />
                <span>Nhận xét tinh chỉnh từ Huấn Luyện Viên AI:</span>
              </div>
              <FormattedProse text={question.coachFeedback} className="text-[14.5px] text-slate-800" />
            </div>
          )}
        </div>

        {/* BƯỚC 4: BÀI HỌC VÀNG THỰC CHIẾN (ACTIONABLE RULE OF THUMB) (Light Amber Card) */}
        <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-5 text-amber-950 space-y-2.5">
          <div className="text-[14px] font-extrabold text-amber-900 flex items-center gap-2 uppercase tracking-wide">
            <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
            <span>BƯỚC 4: BÀI HỌC VÀNG THỰC CHIẾN (ACTIONABLE RULE OF THUMB)</span>
          </div>
          <div className="p-4 bg-white rounded-xl border border-amber-200/90 shadow-2xs">
            <FormattedProse text={displayStep4} className="text-[14.5px] text-slate-900 font-medium" />
          </div>
        </div>
      </div>

      {/* Explicit bottom card cap so users clearly see the boundary before the next question card */}
      <div className="px-5 py-2.5 bg-slate-100/90 border-t-2 border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-500">
        <span className="font-mono">
          Hết Câu {question.num} · {index + 1}/{totalQuestions}
        </span>
        <span>{normalizeQuestionType(question.type)}</span>
      </div>

      {/* Image Modal Preview */}
      {activeImgModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setActiveImgModal(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={activeImgModal} alt="Enlarged" className="max-w-full max-h-[85vh] object-contain rounded-lg" />
            <button
              onClick={() => setActiveImgModal(null)}
              className="absolute -top-3 -right-3 p-1.5 rounded-full bg-slate-800 text-white hover:bg-slate-700 shadow-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
      </>)}
    </div>
  );
};
