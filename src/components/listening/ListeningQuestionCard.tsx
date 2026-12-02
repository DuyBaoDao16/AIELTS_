import React, { useState, useEffect, useRef } from 'react';
import {
  ListeningQuestion,
  LISTENING_ERROR_TYPES,
  LISTENING_ERROR_GROUPS,
  LISTENING_QUESTION_TYPES,
  normalizeListeningQuestionType,
  normalizeListeningErrorCode,
  getListeningTrapMeta,
} from '../../listeningTypes';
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
  MessageSquare,
  ShieldAlert,
  BookmarkCheck,
  RotateCcw,
  Volume2,
  Square,
  Headphones,
  Target,
} from 'lucide-react';
import { FormattedProse } from '../FormattedProse';
import {
  getCleanListeningCounterArguments,
  getCanonicalListeningErrorCodes,
  getCanonicalListeningDetectedTraps,
  isLegacyListeningFallbackText,
  mergeEnrichedListeningAnalysis,
} from '../../utils/listeningAnalysisUtils';
import { playConversationalListeningAudio, stopAllListeningAudio } from '../../utils/ttsPlayer';

interface Props {
  question: ListeningQuestion;
  index: number;
  totalQuestions: number;
  onUpdate: (updated: ListeningQuestion) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onCopy: (question: ListeningQuestion) => void;
  fullTranscript?: string;
  testImages?: string[];
  testName?: string;
  isAutoEnriching?: boolean;
  /** `embedded` dùng trong split-review workspace: bỏ header thẻ, giữ nội dung. */
  variant?: 'standalone' | 'embedded';
  externalAnalyzing?: boolean;
  externalAnalyzeError?: string | null;
}

export const ListeningQuestionCard: React.FC<Props> = ({
  question,
  index,
  totalQuestions,
  onUpdate,
  onDelete,
  onMove,
  onCopy,
  fullTranscript,
  testImages,
  testName,
  isAutoEnriching = false,
  variant = 'standalone',
  externalAnalyzing = false,
  externalAnalyzeError = null,
}) => {
  const [showFullErrorList, setShowFullErrorList] = useState(false);
  const [isCoaching, setIsCoaching] = useState(false);
  const [isAnalyzingSingle, setIsAnalyzingSingle] = useState(false);
  const [singleAnalyzeError, setSingleAnalyzeError] = useState<string | null>(null);
  const [isEditingAnswers, setIsEditingAnswers] = useState(false);
  const [isEditingContext, setIsEditingContext] = useState(false);
  const [isEditingLesson, setIsEditingLesson] = useState(false);
  const [activeImgModal, setActiveImgModal] = useState<string | null>(null);
  const [debateInput, setDebateInput] = useState('');
  const [isDebating, setIsDebating] = useState(false);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [debateError, setDebateError] = useState<string | null>(null);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  // Keep latest question prop ref to prevent stale closure overwrites
  const questionRef = useRef(question);
  questionRef.current = question;

  const coachTimerRef = useRef<any>(null);
  const coachAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (coachTimerRef.current) clearTimeout(coachTimerRef.current);
      if (coachAbortRef.current) coachAbortRef.current.abort();
    };
  }, []);

  const ai = question.aiDetailed;
  const canonicalSelectedCodes = getCanonicalListeningErrorCodes(question);
  const detectedTraps = getCanonicalListeningDetectedTraps(question);

  // Sync canonical selected codes check helper
  const isErrorSelected = (code: string) => {
    const norm = normalizeListeningErrorCode(code);
    return canonicalSelectedCodes.includes(norm);
  };

  // Toggle error code without losing concurrent selections + debounced AI coach refinement
  const handleToggleErrorCode = (code: string) => {
    const norm = normalizeListeningErrorCode(code);
    const currentQ = questionRef.current;
    const currentSet = new Set(getCanonicalListeningErrorCodes(currentQ));

    if (currentSet.has(norm)) {
      currentSet.delete(norm);
    } else {
      currentSet.add(norm);
    }

    const nextCodes = Array.from(currentSet);
    const nextErrObj: Record<string, number> = {};
    nextCodes.forEach((c) => {
      nextErrObj[c] = 1;
    });

    const updated: ListeningQuestion = {
      ...currentQ,
      errors: nextErrObj,
      errorCodes: nextCodes,
    };
    questionRef.current = updated;
    onUpdate(updated);

    if (coachTimerRef.current) clearTimeout(coachTimerRef.current);
    coachTimerRef.current = setTimeout(() => {
      const activeCodes = getCanonicalListeningErrorCodes(questionRef.current);
      if (activeCodes.length > 0 || questionRef.current.customErrorNote) {
        triggerCoachFeedback(activeCodes, questionRef.current.customErrorNote || '');
      }
    }, 850);
  };

  const triggerCoachFeedback = async (codes: string[] | string, note: string) => {
    const rawList = Array.isArray(codes) ? codes : [codes].filter(Boolean);
    const codeList = Array.from(new Set(rawList.map((c) => normalizeListeningErrorCode(c)).filter(Boolean)));
    const codeString = codeList.join(', ');

    if (coachAbortRef.current) coachAbortRef.current.abort();
    const abortController = new AbortController();
    coachAbortRef.current = abortController;

    setIsCoaching(true);
    try {
      const currentQ = questionRef.current;
      const res = await fetch('/api/gemini/quick-coach-listening', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController.signal,
        body: JSON.stringify({
          questionNum: currentQ.num,
          sectionRef: currentQ.sectionRef || 1,
          questionType: currentQ.type,
          userAns: currentQ.userAns,
          correctAns: currentQ.correctAns,
          questionText: currentQ.qText || '',
          transcript: currentQ.transcript || fullTranscript?.slice(0, 3000) || '',
          fullTranscript: fullTranscript || '',
          existingAnalysis: currentQ.aiAnalysis || '',
          debateSummary: currentQ.debateSummary,
          debateHistory: currentQ.debateHistory,
          errorCode: codeString,
          errorCodes: codeList,
          detectedTraps: getCanonicalListeningDetectedTraps(currentQ),
          customNote: note,
          questionContext: `Part ${currentQ.sectionRef || 1} - Câu ${currentQ.num} (${currentQ.type}): Học viên chọn "${currentQ.userAns}", đáp án đúng là "${currentQ.correctAns}". Câu hỏi: ${currentQ.qText || ''}. Transcript: ${currentQ.transcript}`,
        }),
      });
      const data = await res.json();
      if (data.success && data.data?.coachEvaluation) {
        const latestQ = questionRef.current;
        const incomingTraps = Array.isArray(data.data.detectedTraps) ? data.data.detectedTraps : [];
        const existingTraps = getCanonicalListeningDetectedTraps(latestQ);
        const resolvedTraps = existingTraps.length > 0 ? existingTraps : incomingTraps;
        const resolvedPrimaryTrap =
          latestQ.primaryTrapCode ||
          data.data.primaryTrapCode ||
          (resolvedTraps[0] ? resolvedTraps[0].code : undefined);

        const nextTakeaway = (data.data.actionableTakeaway || '').trim();
        const shouldUpdateLesson = Boolean(nextTakeaway) && !latestQ.lessonEditedManually;
        const nextLesson = shouldUpdateLesson ? nextTakeaway : latestQ.lesson || nextTakeaway;

        const updatedQ: ListeningQuestion = {
          ...latestQ,
          detectedTraps: resolvedTraps.length > 0 ? resolvedTraps : latestQ.detectedTraps,
          primaryTrapCode: resolvedPrimaryTrap || latestQ.primaryTrapCode,
          coachFeedback: `${data.data.coachEvaluation}\n💡 Phản xạ: ${data.data.mentalModel || ''}\n🎯 Bài học kết hợp: ${data.data.actionableTakeaway || ''}`,
          lesson: nextLesson,
          aiDetailed: latestQ.aiDetailed
            ? {
                ...latestQ.aiDetailed,
                detectedTraps: resolvedTraps.length > 0 ? resolvedTraps : latestQ.aiDetailed.detectedTraps,
                primaryTrapCode: resolvedPrimaryTrap || latestQ.aiDetailed.primaryTrapCode,
                step4_actionableRule: shouldUpdateLesson
                  ? nextTakeaway
                  : latestQ.aiDetailed.step4_actionableRule || nextTakeaway,
                lesson: nextLesson,
              }
            : latestQ.aiDetailed,
        };
        questionRef.current = updatedQ;
        onUpdate(updatedQ);
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.error('Listening quick coach failed:', err);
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
      const fallbackImgs =
        currentQ.images && currentQ.images.length > 0
          ? currentQ.images
          : Array.isArray(testImages)
          ? testImages.slice(0, 2)
          : [];
      const res = await fetch('/api/gemini/analyze-listening-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: currentQ.id,
          num: currentQ.num,
          sectionRef: currentQ.sectionRef || 1,
          questionType: currentQ.type,
          userAns: currentQ.userAns || 'Chưa chọn',
          correctAns: currentQ.correctAns || 'Chưa rõ',
          qText: currentQ.qText || '',
          transcript: currentQ.transcript || '',
          fullTranscript: fullTranscript || currentQ.transcript || '',
          errorCodes: getCanonicalListeningErrorCodes(currentQ),
          debateSummary: currentQ.debateSummary,
          debateHistory: currentQ.debateHistory,
          images: fallbackImgs,
          testName: testName || 'IELTS Listening',
          customNote: currentQ.customErrorNote || '',
        }),
      });

      const data = await res.json();
      if (data.success && data.data) {
        const merged = mergeEnrichedListeningAnalysis(questionRef.current, data.data, { forceReplace: true });
        questionRef.current = merged;
        onUpdate(merged);
      } else {
        setSingleAnalyzeError(data.error || 'Không thể phân tích lại câu nghe này lúc này. Vui lòng thử lại.');
      }
    } catch (err: any) {
      console.error('Failed single analyze listening:', err);
      setSingleAnalyzeError(err?.message || 'Lỗi kết nối khi phân tích lại câu nghe.');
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
    const counterArgsList = getCleanListeningCounterArguments(currentQ);

    const userEntry = {
      role: 'user' as const,
      text: msg,
      timestamp: new Date().toISOString(),
    };

    const optimisticQ: ListeningQuestion = {
      ...currentQ,
      debateHistory: [...prevHistory, userEntry],
    };
    questionRef.current = optimisticQ;
    onUpdate(optimisticQ);

    try {
      const res = await fetch('/api/gemini/listening-question-debate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionNum: currentQ.num,
          sectionRef: currentQ.sectionRef || 1,
          questionType: currentQ.type,
          qText: currentQ.qText || '',
          transcript: currentQ.transcript || '',
          fullTranscript: fullTranscript ? fullTranscript.slice(0, 6000) : '',
          userAns: currentQ.userAns,
          correctAns: currentQ.correctAns,
          step1Explanation: displayStep1,
          step2Explanation: displayStep2,
          counterArguments: counterArgsList,
          errorCodes: getCanonicalListeningErrorCodes(currentQ),
          detectedTraps: getCanonicalListeningDetectedTraps(currentQ),
          customNote: currentQ.customErrorNote || '',
          chatHistory: prevHistory,
          userMessage: msg,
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
              // ignore malformed SSE chunk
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
          const nextUpdated: ListeningQuestion = {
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
        const json = await res.json();
        if (json.success && json.data?.reply) {
          const latestQ = questionRef.current;
          const aiEntry = {
            role: 'ai' as const,
            text: json.data.reply,
            timestamp: new Date().toISOString(),
          };
          const nextUpdated: ListeningQuestion = {
            ...latestQ,
            debateHistory: [...(latestQ.debateHistory || []), aiEntry],
            debateSummary: json.data.debateSummary || latestQ.debateSummary,
          };
          questionRef.current = nextUpdated;
          onUpdate(nextUpdated);
        } else {
          setDebateError(json.error || 'Không nhận được phản hồi từ AI, thử gửi lại nhé.');
        }
      }
    } catch (err: any) {
      setDebateError(err?.message || 'Lỗi kết nối khi trao đổi với AI.');
    } finally {
      setStreamingReply(null);
      setIsDebating(false);
    }
  };

  const handleResetDebate = () => {
    const latestQ = questionRef.current;
    const cleared: ListeningQuestion = {
      ...latestQ,
      debateHistory: [],
      debateSummary: undefined,
    };
    questionRef.current = cleared;
    onUpdate(cleared);
    setDebateError(null);
  };

  // Quick conversational TTS replay for transcript snippet
  const handleToggleTranscriptAudio = () => {
    const textToSpeak = (question.transcript || ai?.quote || '').trim();
    if (!textToSpeak) return;

    if (audioStatus === 'playing' || audioStatus === 'loading') {
      stopAllListeningAudio();
      setAudioStatus('idle');
      return;
    }

    setAudioError(null);
    setAudioStatus('loading');
    playConversationalListeningAudio({
      text: textToSpeak,
      accent: 'gb',
      playbackRate: 1.0,
      onStart: () => setAudioStatus('playing'),
      onEnd: () => setAudioStatus('idle'),
      onError: (msg) => {
        setAudioError(msg);
        setAudioStatus('idle');
      },
    });
  };

  // Fallbacks & normalization
  const displayQText = question.qText || '';
  const displayQuote = question.transcript || ai?.quote || '';
  const displayKwQ = question.kwQ || ai?.kwQ || '';
  const displayKwP = question.kwP || ai?.kwP || '';

  const defaultSuggestionsForType = () => {
    const t = normalizeListeningQuestionType(question.type).toUpperCase();
    if (t === 'MAPPLAN') {
      return [
        {
          code: 'P3',
          name: 'Rối loạn phương hướng (Map)',
          confidence: 92,
          reason: 'Mất dấu hướng di chuyển hoặc nhầm trái/phải khi người nói đổi góc nhìn trên bản đồ.',
        },
        {
          code: 'B2',
          name: 'Vội vàng chốt đáp án',
          confidence: 86,
          reason: 'Chốt nhãn chữ cái đầu tiên trước khi nghe vế phủ định hoặc tự đính chính.',
        },
      ];
    }
    if (t === 'MCQ' || t === 'MATCHING') {
      return [
        {
          code: 'B2',
          name: 'Vội vàng chốt đáp án',
          confidence: 92,
          reason: 'Chốt ngay phương án xuất hiện ở vế đầu tiên mà bỏ sót vế sửa lại hoặc xác nhận cuối câu.',
        },
        {
          code: 'B3',
          name: 'Nhầm người nói (A vs B)',
          confidence: 86,
          reason: 'Nghe thấy từ khóa nên lấy nhầm ý kiến của người nói không được câu hỏi hỏi tới.',
        },
        {
          code: 'B1',
          name: 'Cứ thấy trùng từ khóa là chọn',
          confidence: 82,
          reason: 'Nghe thấy từ khóa giống bề mặt trong phương án nên chọn vội dù ngữ cảnh câu bị phủ định.',
        },
      ];
    }
    return [
      {
        code: 'A1',
        name: 'Nghe nhầm âm',
        confidence: 88,
        reason: 'Nghe nhầm cặp từ phát âm gần giống nhau hoặc bị nuốt âm cuối khi nói nhanh.',
      },
      {
        code: 'B2',
        name: 'Vội vàng chốt đáp án',
        confidence: 84,
        reason: 'Bỏ sót tín hiệu tự đính chính hoặc từ nối đảo chiều (but, however, actually).',
      },
    ];
  };

  const rawSug = ai?.step3_suggestedErrors || ai?.suggestedErrors || [];
  const effectiveSuggestions =
    Array.isArray(rawSug) && rawSug.length > 0
      ? rawSug.map((s) => ({ ...s, code: normalizeListeningErrorCode(s.code) }))
      : defaultSuggestionsForType();

  // Auto-check top suggested error ONLY on initial mount if none checked
  const initializedQuestionsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!initializedQuestionsRef.current.has(question.id)) {
      initializedQuestionsRef.current.add(question.id);
      if (canonicalSelectedCodes.length === 0 && effectiveSuggestions.length > 0) {
        const topCode = normalizeListeningErrorCode(effectiveSuggestions[0].code);
        onUpdate({
          ...question,
          errors: { [topCode]: 1 },
          errorCodes: [topCode],
        });
      }
    }
  }, [question.id]);

  const isEmbedded = variant === 'embedded';
  const isEnrichingNow = isAnalyzingSingle || isAutoEnriching || externalAnalyzing;
  const effectiveAnalyzeError = externalAnalyzeError || singleAnalyzeError;

  const s1Raw = (ai?.step1_correctExplanation || ai?.correctExplanation || question.aiAnalysis || '').trim();
  const s1Usable = s1Raw && !isLegacyListeningFallbackText(s1Raw) ? s1Raw : '';
  const displayStep1 =
    s1Usable ||
    (isEnrichingNow
      ? '• **Đang phân tích sâu dẫn chứng transcript & cặp paraphrase âm thanh** cho đáp án đúng...'
      : s1Raw ||
        (displayQuote
          ? `• **Trích dẫn transcript:** "${displayQuote}"\n• **Đối chiếu âm – nghĩa:** Chứng minh đáp án chuẩn là **${question.correctAns || 'chính xác'}**. Bấm "⚡ Phân tích lại" để bổ sung phân tích từng mắt xích ngữ âm & ngữ cảnh.`
          : `• **Đáp án chuẩn:** **${question.correctAns || 'chính xác'}**. Hãy bổ sung transcript/ảnh bài nghe và bấm "⚡ Phân tích lại" để AI bóc tách từng mắt xích âm thanh.`));

  const s2Raw = (ai?.step2_distractorTrap || ai?.userMistakeExplanation || '').trim();
  const s2Usable = s2Raw && !isLegacyListeningFallbackText(s2Raw) ? s2Raw : '';
  const displayStep2 =
    s2Usable ||
    (isEnrichingNow
      ? '• **Đang vạch trần bẫy âm thanh & thiết lập 2–3 phản biện phủ đầu...**'
      : s2Raw ||
        (question.userAns && question.userAns !== 'Chưa chọn'
          ? `• **Phương án dễ sập bẫy:** Bạn chọn **"${question.userAns}"**. Bấm **"⚡ Phân tích lại"** ở góc trên để AI vạch trần cơ chế bẫy âm thanh và lập ngay các góc phản biện phủ đầu.`
          : `• **Chưa có phân tích bẫy chi tiết:** Bấm **"⚡ Phân tích lại"** để AI tạo ngay phân tích đa chiều và phản biện phủ đầu.`));

  const s3Raw = (ai?.step3_cognitiveDiagnosis || ai?.cognitiveDiagnosis || '').trim();
  const displayStep3 =
    s3Raw ||
    'Cơ chế sập bẫy khi nghe: Não bộ chốt vội phương án ngay tại âm tiết hoặc từ khóa xuất hiện đầu tiên thay vì giữ nhịp kiểm chứng qua hết cụm đính chính và đối chiếu ngữ nghĩa.';

  const s4Raw = (ai?.step4_actionableRule || question.lesson || ai?.lesson || '').trim();
  const displayStep4 =
    s4Raw ||
    (normalizeListeningQuestionType(question.type) === 'MAPPLAN'
      ? 'Phép thử Người Ra Đề: Đặt đầu bút lên điểm xuất phát trước khi băng chạy, di chuyển theo từng động từ chỉ hướng và tuyệt đối bỏ qua mọi địa danh đứng sau cấu trúc giả định.'
      : 'Phép thử Người Ra Đề: Chỉ chốt đáp án sau khi băng đi qua cụm từ nối đối lập/tự đính chính và ghép thử đáp án ngược lại vào khung ngữ pháp câu hỏi để kiểm tra nghĩa.');

  const counterArgs = getCleanListeningCounterArguments(question);
  const debateHistory = question.debateHistory || [];
  const debateSummary = question.debateSummary;

  const sRef =
    question.sectionRef ||
    (() => {
      const n = parseInt(question.num, 10);
      if (!isNaN(n)) {
        if (n <= 10) return 1;
        if (n <= 20) return 2;
        if (n <= 30) return 3;
        return 4;
      }
      return 1;
    })();

  return (
    <div className={isEmbedded
      ? 'space-y-4'
      : 'bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md transition-all overflow-hidden mb-5'}>
      {/* Card Header */}
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3 bg-slate-50/70">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-indigo-600 text-white shadow-sm font-mono inline-flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5" />
            <span>Câu {question.num}</span>
          </span>

          {/* Part 1-4 Selector */}
          <div className="relative inline-flex items-center">
            <select
              value={sRef}
              onChange={(e) => {
                const updated = { ...question, sectionRef: Number(e.target.value) as 1 | 2 | 3 | 4 };
                questionRef.current = updated;
                onUpdate(updated);
              }}
              className="appearance-none pl-2.5 pr-6 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer focus:outline-none"
              title="Chọn Part của câu nghe"
            >
              <option value={1}>Part 1</option>
              <option value={2}>Part 2</option>
              <option value={3}>Part 3</option>
              <option value={4}>Part 4</option>
            </select>
            <ChevronDown className="w-3 h-3 text-amber-700 absolute right-2 pointer-events-none" />
          </div>

          {/* Listening Question Type Selector */}
          <div className="relative inline-flex items-center">
            <select
              value={normalizeListeningQuestionType(question.type)}
              onChange={(e) => {
                const updated = { ...question, type: e.target.value };
                questionRef.current = updated;
                onUpdate(updated);
              }}
              className="appearance-none pl-3 pr-7 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 hover:border-indigo-400 cursor-pointer focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
              title="Bấm để đổi dạng câu hỏi Listening"
            >
              {LISTENING_QUESTION_TYPES.map((qt) => (
                <option key={qt.code} value={qt.code}>
                  {qt.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-indigo-600 absolute right-2 pointer-events-none" />
          </div>

          <button
            type="button"
            onClick={() => setIsEditingContext((v) => !v)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
              isEditingContext
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
            }`}
            title="Chỉnh sửa số câu, nội dung câu hỏi hoặc dán transcript đoạn nghe"
          >
            <Edit2 className="w-3 h-3" />
            <span>{isEditingContext ? 'Xong' : 'Sửa đề / Transcript'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Quick Editable Answer Comparison */}
          {isEditingAnswers ? (
            <div className="flex items-center gap-1.5 bg-white border border-indigo-400 px-2 py-1 rounded-lg shadow-2xs">
              <span className="text-[11px] font-bold text-rose-600">Sai:</span>
              <input
                type="text"
                value={question.userAns || ''}
                onChange={(e) => onUpdate({ ...question, userAns: e.target.value })}
                placeholder="Bạn chọn"
                className="w-20 px-1.5 py-0.5 text-xs font-mono font-bold border border-slate-300 rounded focus:border-rose-500 focus:outline-none"
              />
              <span className="text-[11px] font-bold text-emerald-600">Đúng:</span>
              <input
                type="text"
                value={question.correctAns || ''}
                onChange={(e) => onUpdate({ ...question, correctAns: e.target.value })}
                placeholder="Đáp án đúng"
                className="w-20 px-1.5 py-0.5 text-xs font-mono font-bold border border-slate-300 rounded focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setIsEditingAnswers(false)}
                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                title="Lưu đáp án"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div
              onClick={() => setIsEditingAnswers(true)}
              className="text-xs font-bold font-mono px-3 py-1 rounded-lg bg-white border border-slate-200 shadow-2xs cursor-pointer hover:border-indigo-400 transition-colors flex items-center gap-1.5"
              title="Bấm để chỉnh sửa nhanh đáp án học sinh và đáp án đúng"
            >
              <span>Đối chiếu:</span>
              <span className="text-rose-600">❌ {question.userAns || 'Chưa chọn'}</span>
              <span className="text-slate-400">→</span>
              <span className="text-emerald-600">✅ {question.correctAns || 'Chưa rõ'}</span>
              <Edit2 className="w-3 h-3 text-slate-400 ml-0.5" />
            </div>
          )}

          {/* Quick 1-click Re-analyze button */}
          <button
            type="button"
            onClick={handleSingleReAnalyze}
            disabled={isEnrichingNow}
            className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg flex items-center gap-1 shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
            title="AI phân tích lại câu nghe này theo 4 bước & phản biện phủ đầu"
          >
            {isEnrichingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-indigo-600" />}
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

      {!isExpanded ? (
        <div className="px-5 py-4 flex items-center justify-between gap-3 flex-wrap bg-white">
          <div className="flex items-center gap-3 flex-wrap min-w-0 flex-1">
            {testName && <span className="text-xs font-bold text-slate-500 truncate max-w-[220px]" title={testName}>{testName}</span>}
            <span className="text-sm font-semibold text-slate-800 truncate">Câu {question.num} · {normalizeListeningQuestionType(question.type)}</span>
            {displayQuote && (
              <button
                type="button"
                onClick={handleToggleTranscriptAudio}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${audioStatus === 'playing' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'}`}
              >
                {audioStatus === 'loading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : audioStatus === 'playing' ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{audioStatus === 'playing' ? 'Dừng nghe' : 'Nghe'}</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs cursor-pointer"
          >
            Hiện câu trả lời
          </button>
        </div>
      ) : (
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex justify-end">
          <button type="button" onClick={() => setIsExpanded(false)} className="px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">Thu gọn</button>
        </div>
        {/* Inline Editable Question & Transcript Drawer */}
        {isEditingContext && (
          <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Số câu</label>
                <input
                  type="text"
                  value={question.num}
                  onChange={(e) => onUpdate({ ...question, num: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-rose-700 block mb-1">❌ Bạn chọn</label>
                <input
                  type="text"
                  value={question.userAns}
                  onChange={(e) => onUpdate({ ...question, userAns: e.target.value })}
                  className="w-full bg-white border border-rose-200 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-rose-900 focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-emerald-700 block mb-1">✅ Đáp án đúng</label>
                <input
                  type="text"
                  value={question.correctAns}
                  onChange={(e) => onUpdate({ ...question, correctAns: e.target.value })}
                  className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-emerald-900 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Đề bài câu hỏi (Question Prompt)</label>
              <textarea
                rows={2}
                value={question.qText || ''}
                onChange={(e) => onUpdate({ ...question, qText: e.target.value })}
                placeholder="VD: Coral reefs in _______ absorb excessive solar radiation..."
                className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-[13.5px] text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Đoạn Transcript Audio (ghi rõ SPEAKER: ... nếu có 2 người)</label>
              <textarea
                rows={3}
                value={question.transcript || ''}
                onChange={(e) => onUpdate({ ...question, transcript: e.target.value })}
                placeholder="VD: WOMAN: Can you remind me...\nMAN: Oh yes, actually..."
                className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-[13.5px] text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Question Text */}
        <div className="text-[17px] sm:text-lg text-slate-900 font-semibold leading-relaxed whitespace-pre-line">
          <span className="text-slate-500 font-bold mr-1.5">Câu hỏi:</span>
          {displayQText || '(Chưa nhập đề câu hỏi — bấm "Sửa đề / Transcript" hoặc dán ảnh)'}
        </div>

        {/* Transcript Quote Box + Natural Conversational Audio Player */}
        {displayQuote && (
          <div className="border-l-4 border-l-indigo-500 bg-slate-50 p-4 rounded-r-xl text-[14px] text-slate-700 font-sans leading-[1.7] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-bold text-slate-900 text-[13px] uppercase tracking-wide">
                Trích dẫn Transcript Audio:
              </div>
              <button
                type="button"
                onClick={handleToggleTranscriptAudio}
                className={`px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  audioStatus === 'playing'
                    ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                }`}
                title="Nghe lại đoạn băng bằng giọng hội thoại tự nhiên có ngữ điệu & nhấn nhá"
              >
                {audioStatus === 'loading' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang tạo giọng nói...</span>
                  </>
                ) : audioStatus === 'playing' ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>Dừng nghe</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>🔊 Nghe lại đoạn băng</span>
                  </>
                )}
              </button>
            </div>
            <p className="italic text-slate-700 whitespace-pre-line">"{displayQuote}"</p>
            {audioError && <p className="text-xs text-rose-600 font-medium">{audioError}</p>}
          </div>
        )}

        {/* Keywords */}
        {(displayKwQ || displayKwP) && (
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
                  Tín hiệu Audio / Transcript:
                </span>
                <span className="font-medium text-slate-800">{displayKwP}</span>
              </div>
            )}
          </div>
        )}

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

        {/* BƯỚC 1: GIẢI THÍCH ĐÁP ÁN ĐÚNG */}
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/60 p-5 text-emerald-950 space-y-2.5">
          <div className="text-[14px] font-extrabold text-emerald-800 flex items-center gap-2 uppercase tracking-wide">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>BƯỚC 1: GIẢI THÍCH ĐÁP ÁN ĐÚNG</span>
          </div>
          <FormattedProse text={displayStep1} className="text-[14.5px] text-slate-800" />
        </div>

        {/* BƯỚC 2: VẠCH TRẦN BẪY SAI & PHỦ ĐẦU PHẢN BIỆN */}
        <div className="rounded-2xl border border-rose-300 bg-rose-50/60 p-5 text-rose-950 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-[14px] font-extrabold text-rose-800 flex items-center gap-2 uppercase tracking-wide">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>BƯỚC 2: VẠCH TRẦN BẪY SAI & PHỦ ĐẦU PHẢN BIỆN</span>
            </div>
            {isEnrichingNow && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 bg-white/90 border border-rose-200 px-3 py-1 rounded-full">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang tăng tốc phân tích phủ đầu...</span>
              </span>
            )}
          </div>

          <FormattedProse text={displayStep2} className="text-[14.5px] text-slate-800" />

          {/* Axis 1: AI-Detected Examiner "Cú Lừa" Traps (Auto-diagnosed from transcript, read-only) */}
          {detectedTraps.length > 0 ? (
            <div className="pt-3 border-t border-rose-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[13px] font-extrabold text-purple-950 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>CÚ LỪA EXAMINER CÀI TRÊN BĂNG (AI TỰ BÓC TÁCH TỪ TRANSCRIPT):</span>
                </div>
                <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-2.5 py-0.5 rounded-md">
                  Tự động gắn · Kết hợp Bước 3 ra bài học
                </span>
              </div>
              <div className="space-y-2">
                {detectedTraps.map((trap) => {
                  const meta = getListeningTrapMeta(trap.code);
                  return (
                    <div
                      key={trap.code}
                      className="rounded-xl bg-white border border-purple-200 p-3.5 space-y-1.5 shadow-2xs"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="text-xs font-extrabold font-mono px-2 py-0.5 rounded text-white"
                          style={{ backgroundColor: meta.color }}
                        >
                          {meta.code}
                        </span>
                        <span className="text-[13.5px] font-bold text-slate-900">{meta.name}</span>
                        <span className="text-[11px] font-medium text-slate-500">({meta.groupLabel})</span>
                      </div>
                      {trap.evidence && (
                        <div className="text-[13px] text-slate-700 bg-purple-50/60 border-l-[3px] border-purple-400 pl-3 py-1 rounded-r-md">
                          <span className="font-bold text-purple-900">Dẫn chứng trên băng: </span>
                          <span className="italic">"{trap.evidence}"</span>
                        </div>
                      )}
                      {trap.mechanism && (
                        <p className="text-[13px] text-slate-600 leading-relaxed">{trap.mechanism}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : isEnrichingNow ? (
            <div className="pt-3 border-t border-rose-200/80">
              <div className="rounded-xl bg-white/85 border border-purple-200 p-3 flex items-center gap-2 text-[13px] font-semibold text-purple-800">
                <Loader2 className="w-4 h-4 animate-spin text-purple-600 shrink-0" />
                <span>AI đang tự động nhận diện mã Cú Lừa (T1–T4, D1–D3, C1) từ transcript...</span>
              </div>
            </div>
          ) : null}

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
                  <div key={idx} className="rounded-xl bg-white border border-rose-200 p-4 space-y-2.5 shadow-2xs">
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
            Vẫn thấy tai nghe hợp lý hoặc chưa rõ vì sao bị bẫy? Nhắn ngay lập luận của bạn hoặc hỏi kỹ chỗ nối âm / tự đính chính — AI trả lời tức thì và <strong>tự động tóm tắt lưu thẳng vào Flashcard</strong>.
          </p>

          {/* Quick starter question pills */}
          {debateHistory.length === 0 && !isDebating && (
            <div className="flex flex-wrap gap-2">
              {[
                `Tại sao lúc nghe mình vẫn thấy hợp lý với "${question.userAns || 'đáp án mình chọn'}"?`,
                'Mổ xẻ kỹ giúp mình dấu hiệu tự đính chính & bẫy phát âm trong đoạn này',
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
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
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
                      <span>{streamingReply ? 'Chuyên gia AI đang trả lời...' : 'Đang khởi tạo câu trả lời...'}</span>
                    </div>
                    {streamingReply ? (
                      <FormattedProse text={streamingReply} className="text-[14px] text-slate-800" />
                    ) : (
                      <div className="text-[13.5px] text-slate-500">Đang bóc tách transcript & phản xạ nghe...</div>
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
              placeholder="VD: Sao người nói vừa nói A xong lại quay xe? / Nghe nối âm chỗ này tách sao cho chuẩn?"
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
                        lessonEditedManually: true,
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
                  <strong className="text-indigo-900">🗣️ Bạn đã phản biện / hỏi:</strong> {debateSummary.userArguments}
                </div>
                <div>
                  <strong className="text-emerald-800">⚖️ Chốt hạ cặn kẽ:</strong> {debateSummary.finalClarification}
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50/90 border border-amber-200 text-amber-950 font-medium">
                  <strong className="text-amber-800">🎯 Bài học rút ra:</strong> {debateSummary.coreTakeaway}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BƯỚC 3: PHÂN TÍCH TƯ DUY SAI LỆCH & GỢI Ý MÃ LỖI */}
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
              const isChecked = isErrorSelected(sug.code);
              return (
                <div
                  key={sug.code}
                  onClick={() => handleToggleErrorCode(sug.code)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isChecked
                      ? 'bg-indigo-600 border-indigo-700 text-white shadow-sm'
                      : 'bg-white border-indigo-200 text-slate-800 hover:bg-indigo-50/70'
                  }`}
                >
                  <div className="flex items-start gap-2.5 flex-1">
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                        isChecked ? 'bg-white border-white text-indigo-600' : 'border-slate-300 bg-slate-50'
                      }`}
                    >
                      {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs font-extrabold font-mono px-2 py-0.5 rounded ${
                            isChecked ? 'bg-indigo-700 text-white' : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {sug.code}
                        </span>
                        <span className="font-bold text-[14px]">{sug.name}</span>
                      </div>
                      <p className={`text-[13.5px] mt-1 leading-relaxed ${isChecked ? 'text-indigo-50' : 'text-slate-600'}`}>
                        {sug.reason}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-extrabold font-mono px-2.5 py-1 rounded-full ${
                        isChecked
                          ? 'bg-emerald-500 text-white'
                          : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      }`}
                    >
                      {sug.confidence}% khớp
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Expandable Full 4-Group Listening Taxonomy — CODE + NAME ONLY (no theoretical descriptions leaked) */}
          <div>
            <button
              type="button"
              onClick={() => setShowFullErrorList(!showFullErrorList)}
              className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer"
            >
              <span>
                {showFullErrorList
                  ? '▾ Thu gọn bảng mã lỗi Listening (Nhóm A · B · P · S)'
                  : '▶ + Hoặc chọn thêm từ toàn bộ bảng mã lỗi Listening (A1–A3, B1–B7, P1–P4, S1–S3)'}
              </span>
            </button>

            {showFullErrorList && (
              <div className="mt-2.5 p-4 rounded-xl bg-white border border-slate-200 space-y-3 animate-in fade-in duration-150">
                {LISTENING_ERROR_GROUPS.map((grp) => {
                  const groupItems = LISTENING_ERROR_TYPES.filter((e) => e.group === grp.id);
                  return (
                    <div key={grp.id} className="space-y-1.5">
                      <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                        {grp.title}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {groupItems.map((e) => {
                          const isChecked = isErrorSelected(e.code);
                          return (
                            <button
                              key={e.code}
                              type="button"
                              onClick={() => handleToggleErrorCode(e.code)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all flex items-center gap-1.5 cursor-pointer ${
                                isChecked
                                  ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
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

          {/* Custom Reflection Input + AI Coach Trigger */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
              <label className="text-xs font-semibold text-slate-700">
                Ghi chú tư duy riêng của bạn (nếu có):
              </label>
              <button
                type="button"
                onClick={() => {
                  if (coachTimerRef.current) clearTimeout(coachTimerRef.current);
                  const allSelected = getCanonicalListeningErrorCodes(questionRef.current);
                  triggerCoachFeedback(allSelected, questionRef.current.customErrorNote || '');
                }}
                disabled={isCoaching}
                className="text-xs font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                {isCoaching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>
                  {canonicalSelectedCodes.length > 0
                    ? `AI tinh chỉnh bài học theo ${
                        canonicalSelectedCodes.length > 1 ? `${canonicalSelectedCodes.length} mã lỗi` : 'mã lỗi đã chọn'
                      }`
                    : question.customErrorNote
                    ? 'AI tinh chỉnh theo ghi chú'
                    : 'AI tinh chỉnh bài học'}
                </span>
              </button>
            </div>
            <input
              type="text"
              value={question.customErrorNote || ''}
              onChange={(e) => onUpdate({ ...question, customErrorNote: e.target.value })}
              placeholder="VD: Mình nghe thấy vế đầu đã ghi vội nên bỏ lỡ chữ actually ở vế sau..."
              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-[13.5px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Coach Feedback box */}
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

        {/* BƯỚC 4: BÀI HỌC VÀNG THỰC CHIẾN */}
        <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-5 text-amber-950 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-[14px] font-extrabold text-amber-900 flex items-center gap-2 flex-wrap uppercase tracking-wide">
              <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
              <span>BƯỚC 4: BÀI HỌC VÀNG THỰC CHIẾN (ACTIONABLE RULE OF THUMB)</span>
              {detectedTraps.length > 0 && canonicalSelectedCodes.length > 0 && (
                <span className="text-[11px] font-bold normal-case tracking-normal px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
                  ✨ Kết hợp Cú Lừa ({detectedTraps.map((t) => t.code).join('+')}) × Mã Lỗi ({canonicalSelectedCodes.join('+')})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsEditingLesson((v) => !v)}
              className="text-xs font-semibold text-amber-800 hover:text-amber-950 flex items-center gap-1 cursor-pointer"
            >
              <Edit2 className="w-3 h-3" />
              <span>{isEditingLesson ? 'Lưu' : 'Sửa bài học'}</span>
            </button>
          </div>
          {isEditingLesson ? (
            <textarea
              rows={2}
              value={question.lesson || displayStep4}
              onChange={(e) => onUpdate({ ...question, lesson: e.target.value, lessonEditedManually: true })}
              className="w-full bg-white border border-amber-300 rounded-xl p-3 text-[14px] text-slate-900 font-medium focus:outline-none focus:border-amber-500"
            />
          ) : (
            <div className="p-4 bg-white rounded-xl border border-amber-200/90 shadow-2xs">
              <FormattedProse text={displayStep4} className="text-[14.5px] text-slate-900 font-medium" />
            </div>
          )}
        </div>
      </div>
      )}

      {/* Image Modal Preview */}
      {activeImgModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setActiveImgModal(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={activeImgModal} alt="Enlarged" className="max-w-full max-h-[85vh] object-contain rounded-lg" />
            <button
              type="button"
              onClick={() => setActiveImgModal(null)}
              className="absolute -top-3 -right-3 p-1.5 rounded-full bg-slate-800 text-white hover:bg-slate-700 shadow-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
