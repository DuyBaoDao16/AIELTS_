import React, { useState, useEffect } from 'react';
import {
  ListeningTest,
  ListeningQuestion,
  LISTENING_ERROR_GROUPS,
  LISTENING_ERROR_TYPES,
  LISTENING_QUESTION_TYPES,
  matchesListeningQuestionType,
  normalizeListeningErrorCode,
  getListeningErrorMeta,
  getListeningTrapMeta,
} from '../../listeningTypes';
import { UserProfile, getTargetBand } from '../../types';
import {
  getCleanListeningCounterArguments,
  getCanonicalListeningErrorCodes,
  getCanonicalListeningDetectedTraps,
  mergeEnrichedListeningAnalysis,
} from '../../utils/listeningAnalysisUtils';
import { playConversationalListeningAudio, stopAllListeningAudio } from '../../utils/ttsPlayer';
import { FormattedProse } from '../FormattedProse';
import {
  Eye,
  Lightbulb,
  ChevronRight,
  ChevronLeft,
  HelpCircle,
  Sparkles,
  Loader2,
  Headphones,
  MessageSquare,
  ShieldAlert,
  Shuffle,
  Volume2,
  Square,
  Target,
} from 'lucide-react';

interface Props {
  tests: ListeningTest[];
  onUpdateQuestion?: (testId: string, updatedQ: ListeningQuestion) => void;
  profile?: UserProfile | null;
}

export const ListeningFlashcardsView: React.FC<Props> = ({ tests, onUpdateQuestion, profile }) => {
  const targetBand = getTargetBand(profile);
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedCode, setSelectedCode] = useState<string>('all');
  const [isRevealed, setIsRevealed] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loadingCoachId, setLoadingCoachId] = useState<string | null>(null);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'playing'>('idle');

  const pool: Array<ListeningQuestion & { testId: string; testName: string; testDate: string }> = [];
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      if (selectedType !== 'all' && !matchesListeningQuestionType(q.type, selectedType)) return;
      if (selectedCode !== 'all') {
        const canonicalCodes = getCanonicalListeningErrorCodes(q);
        const primaryCanonical = q.aiDetailed?.primaryErrorCode
          ? normalizeListeningErrorCode(q.aiDetailed.primaryErrorCode)
          : '';
        if (!canonicalCodes.includes(selectedCode) && primaryCanonical !== selectedCode) return;
      }
      pool.push({
        ...q,
        testId: t.id,
        testName: t.name,
        testDate: t.date,
      });
    });
  });

  const currentCard = pool.length > 0 ? pool[currentIndex % pool.length] : null;

  useEffect(() => {
    return () => {
      stopAllListeningAudio();
    };
  }, []);

  const handleNext = () => {
    stopAllListeningAudio();
    setAudioStatus('idle');
    setIsRevealed(false);
    if (pool.length > 0) {
      setCurrentIndex((prev) => (prev + 1) % pool.length);
    }
  };

  const handlePrev = () => {
    stopAllListeningAudio();
    setAudioStatus('idle');
    setIsRevealed(false);
    if (pool.length > 0) {
      setCurrentIndex((prev) => (prev - 1 + pool.length) % pool.length);
    }
  };

  const handleShuffle = () => {
    stopAllListeningAudio();
    setAudioStatus('idle');
    setIsRevealed(false);
    if (pool.length > 1) {
      setCurrentIndex(Math.floor(Math.random() * pool.length));
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsRevealed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pool.length]);

  const handlePlaySnippet = (text: string) => {
    if (!text.trim()) return;
    if (audioStatus === 'playing' || audioStatus === 'loading') {
      stopAllListeningAudio();
      setAudioStatus('idle');
      return;
    }
    setAudioStatus('loading');
    playConversationalListeningAudio({
      text,
      accent: 'gb',
      playbackRate: 1.0,
      onStart: () => setAudioStatus('playing'),
      onEnd: () => setAudioStatus('idle'),
      onError: () => setAudioStatus('idle'),
    });
  };

  // Request AI Coach commentary on-demand if flashcard doesn't have coachFeedback yet
  const handleRequestFlashcardCoach = async (card: typeof pool[0]) => {
    if (!card || loadingCoachId) return;
    setLoadingCoachId(card.id);

    try {
      const errorKeys = getCanonicalListeningErrorCodes(card);
      const [coachRes, analyzeRes] = await Promise.all([
        fetch('/api/gemini/quick-coach-listening', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionNum: card.num,
            sectionRef: card.sectionRef || 1,
            questionType: card.type,
            userAns: card.userAns,
            correctAns: card.correctAns,
            questionText: card.qText || '',
            transcript: card.transcript || '',
            existingAnalysis: card.aiAnalysis || '',
            debateSummary: card.debateSummary,
            debateHistory: card.debateHistory,
            errorCode: errorKeys.join(', '),
            errorCodes: errorKeys,
            detectedTraps: getCanonicalListeningDetectedTraps(card),
            customNote: card.customErrorNote || '',
            questionContext: `Part ${card.sectionRef || 1} - Câu ${card.num} (${card.type}): Học viên chọn "${card.userAns}", đáp án đúng là "${card.correctAns}".`,
          }),
        }),
        getCleanListeningCounterArguments(card).length < 2
          ? fetch('/api/gemini/analyze-listening-question', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: card.id,
                num: card.num,
                sectionRef: card.sectionRef || 1,
                questionType: card.type,
                userAns: card.userAns || 'Chưa chọn',
                correctAns: card.correctAns || 'Chưa rõ',
                qText: card.qText || '',
                transcript: card.transcript || '',
                errorCodes: errorKeys,
                customNote: card.customErrorNote || '',
                debateSummary: card.debateSummary,
                testName: card.testName,
              }),
            })
          : Promise.resolve(null),
      ]);

      const coachJson = await coachRes.json();
      let updatedQ: ListeningQuestion = { ...card };

      if (analyzeRes) {
        const analyzeJson = await analyzeRes.json();
        if (analyzeJson.success && analyzeJson.data) {
          updatedQ = mergeEnrichedListeningAnalysis(updatedQ, analyzeJson.data);
        }
      }

      if (coachJson.success && coachJson.data?.coachEvaluation) {
        const existingTraps = getCanonicalListeningDetectedTraps(updatedQ);
        const incomingTraps = Array.isArray(coachJson.data.detectedTraps) ? coachJson.data.detectedTraps : [];
        const resolvedTraps = existingTraps.length > 0 ? existingTraps : incomingTraps;
        const takeaway = (coachJson.data.actionableTakeaway || '').trim();
        const shouldUpdateLesson = Boolean(takeaway) && !updatedQ.lessonEditedManually;
        updatedQ = {
          ...updatedQ,
          detectedTraps: resolvedTraps.length > 0 ? resolvedTraps : updatedQ.detectedTraps,
          primaryTrapCode:
            updatedQ.primaryTrapCode ||
            coachJson.data.primaryTrapCode ||
            (resolvedTraps[0] ? resolvedTraps[0].code : undefined),
          coachFeedback: `${coachJson.data.coachEvaluation}\n💡 Phản xạ: ${coachJson.data.mentalModel || ''}\n🎯 Bài học kết hợp: ${coachJson.data.actionableTakeaway || ''}`,
          lesson: shouldUpdateLesson ? takeaway : updatedQ.lesson || takeaway,
        };
      }

      if (onUpdateQuestion) {
        onUpdateQuestion(card.testId, updatedQ);
      }
    } catch (err) {
      console.error('Failed to get Listening coach feedback on flashcard:', err);
    } finally {
      setLoadingCoachId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-12">
      {/* Top filter & navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value);
              setCurrentIndex(0);
              setIsRevealed(false);
            }}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-3 py-2 focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          >
            <option value="all">Tất cả dạng câu Listening</option>
            {LISTENING_QUESTION_TYPES.map((qt) => (
              <option key={qt.code} value={qt.code}>
                {qt.name}
              </option>
            ))}
          </select>

          <select
            value={selectedCode}
            onChange={(e) => {
              setSelectedCode(e.target.value);
              setCurrentIndex(0);
              setIsRevealed(false);
            }}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-3 py-2 focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          >
            <option value="all">Tất cả mã lỗi (Nhóm A · B · P · S)</option>
            {LISTENING_ERROR_GROUPS.map((grp) => (
              <optgroup key={grp.id} label={grp.title}>
                {LISTENING_ERROR_TYPES.filter((e) => e.group === grp.id).map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.code} · {e.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <button
            type="button"
            onClick={handleShuffle}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
            title="Trộn thẻ ngẫu nhiên"
          >
            <Shuffle className="w-4 h-4" />
          </button>
        </div>

        {/* Prev / Next controls */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 font-mono font-semibold px-2">
            Thẻ {pool.length > 0 ? (currentIndex % pool.length) + 1 : 0} / {pool.length}
          </span>

          <button
            type="button"
            onClick={handlePrev}
            disabled={pool.length === 0}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1 shadow-2xs transition-all disabled:opacity-40 cursor-pointer"
            title="Quay lại câu trước (Phím ←)"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Câu Trước</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={pool.length === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1 shadow-sm transition-all disabled:opacity-40 cursor-pointer"
            title="Chuyển câu tiếp theo (Phím →)"
          >
            <span>Câu Tiếp</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Flashcard Container */}
      {!currentCard ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-400 text-sm space-y-2">
          <Headphones className="w-10 h-10 text-slate-300 mx-auto" />
          <p>Chưa có câu nghe sai nào khớp bộ lọc ôn tập. Hãy chuyển bộ lọc hoặc quét thêm đề!</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm relative transition-all">
          {/* Card Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4 flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 inline-flex items-center gap-1">
                <Headphones className="w-3.5 h-3.5" />
                Câu {currentCard.num}
              </span>
              {currentCard.sectionRef && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  Part {currentCard.sectionRef}
                </span>
              )}
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {currentCard.type}
              </span>
            </div>
            <div className="text-xs text-slate-500">
              Đề: <strong className="text-slate-800">{currentCard.testName}</strong> ({currentCard.testDate})
            </div>
          </div>

          <div className="space-y-4">
            {currentCard.qText && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 font-medium leading-relaxed whitespace-pre-line">
                <span className="text-xs font-bold text-slate-500 block mb-1">Nội dung câu hỏi:</span>
                {currentCard.qText}
              </div>
            )}

            {currentCard.transcript && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[13px] text-slate-700 leading-relaxed space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                    Transcript đoạn nghe:
                  </span>
                  <button
                    type="button"
                    onClick={() => handlePlaySnippet(currentCard.transcript)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                      audioStatus === 'playing'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                    }`}
                  >
                    {audioStatus === 'loading' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : audioStatus === 'playing' ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {audioStatus === 'loading'
                        ? 'Đang tạo audio...'
                        : audioStatus === 'playing'
                        ? 'Dừng'
                        : 'Nghe đoạn băng'}
                    </span>
                  </button>
                </div>
                <p className="italic whitespace-pre-line">"{currentCard.transcript}"</p>
              </div>
            )}

            {/* Answer Display */}
            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                <span className="text-[10px] text-rose-600 font-bold block">❌ Bạn từng chọn:</span>
                <span className="font-bold text-sm">{currentCard.userAns || 'Chưa rõ'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                <span className="text-[10px] text-emerald-600 font-bold block">✅ Đáp án đúng:</span>
                <span className="font-bold text-sm">{currentCard.correctAns || 'Chưa rõ'}</span>
              </div>
            </div>

            {!isRevealed ? (
              <div className="text-center py-6 border-t border-dashed border-slate-200 space-y-3">
                <div className="text-xs text-slate-600 flex items-center justify-center gap-1.5 font-medium">
                  <HelpCircle className="w-4 h-4 text-amber-500" />
                  <span>
                    Hãy nhớ lại: <strong>Bẫy âm thanh hay lỗ hổng nhận thức nào đã khiến bạn chọn sai câu này?</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRevealed(true)}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 shadow-2xs inline-flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-indigo-600" />
                  <span>Lật Thẻ Xem Phản Biện & Bài Học (Phím Space)</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4 pt-3 border-t border-slate-100 animate-in fade-in duration-200">
                {/* Axis 1: AI-Detected Examiner "Cú Lừa" Traps + Axis 2: Student Error Badges */}
                <div className="space-y-2.5">
                  {getCanonicalListeningDetectedTraps(currentCard).length > 0 && (
                    <div>
                      <span className="text-[11px] text-purple-800 font-bold flex items-center gap-1 mb-1">
                        <Target className="w-3.5 h-3.5 text-purple-600" />
                        Cú lừa Examiner cài trên băng (AI tự bóc tách):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {getCanonicalListeningDetectedTraps(currentCard).map((trap) => {
                          const meta = getListeningTrapMeta(trap.code);
                          return (
                            <span
                              key={trap.code}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-white shadow-2xs"
                              style={{ backgroundColor: meta.color }}
                              title={trap.evidence || trap.mechanism || meta.name}
                            >
                              {meta.code} · {meta.name}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="text-[11px] text-slate-500 font-bold block mb-1">Mã lỗi học sinh chọn:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {getCanonicalListeningErrorCodes(currentCard).map((code) => {
                        const def = getListeningErrorMeta(code);
                        return (
                          <span
                            key={code}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 text-white shadow-2xs"
                          >
                            {def.code} · {def.name}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Coach Feedback */}
                {currentCard.coachFeedback ? (
                  <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-br from-emerald-50 via-teal-50/50 to-emerald-50 border border-emerald-300 text-emerald-950 shadow-2xs space-y-2">
                    <strong className="text-emerald-900 text-sm flex items-center gap-1.5 font-bold">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      Nhận Xét Tinh Chỉnh Từ Huấn Luyện Viên AI:
                    </strong>
                    <FormattedProse text={currentCard.coachFeedback} className="text-[14px] text-slate-800 font-medium" />
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-between gap-3 flex-wrap">
                    <span className="text-xs sm:text-[13px] text-slate-500">
                      Chưa có nhận xét riêng từ HLV AI cho câu này
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRequestFlashcardCoach(currentCard)}
                      disabled={loadingCoachId === currentCard.id}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {loadingCoachId === currentCard.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {loadingCoachId === currentCard.id ? 'Đang phân tích...' : '⚡ Nhờ HLV AI nhận xét ngay'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Analysis */}
                {(currentCard.aiDetailed?.step1_correctExplanation || currentCard.aiAnalysis) && (
                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 space-y-2.5">
                    <strong className="text-indigo-700 block text-sm">🔍 Phân tích đáp án & bẫy nghe:</strong>
                    {currentCard.aiDetailed?.step1_correctExplanation && currentCard.aiDetailed?.step2_distractorTrap ? (
                      <div className="space-y-3">
                        <FormattedProse
                          text={currentCard.aiDetailed.step1_correctExplanation}
                          className="text-[14px] text-slate-800"
                        />
                        <div className="border-t border-slate-200 pt-2.5">
                          <FormattedProse
                            text={currentCard.aiDetailed.step2_distractorTrap}
                            className="text-[14px] text-slate-800"
                          />
                        </div>
                      </div>
                    ) : (
                      <FormattedProse text={currentCard.aiAnalysis || ''} className="text-[14px] text-slate-800" />
                    )}
                  </div>
                )}

                {/* Pre-emptive Counter-Arguments */}
                {getCleanListeningCounterArguments(currentCard).length > 0 && (
                  <div className="p-4 sm:p-5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-3">
                    <strong className="text-rose-800 flex items-center gap-1.5 font-bold text-sm">
                      <ShieldAlert className="w-4 h-4 text-rose-600" />
                      Phản Biện Phủ Đầu (Vì Sao Lý Lẽ Bào Chữa Cho "{currentCard.userAns}" Bị Bác Bỏ):
                    </strong>
                    <div className="space-y-2.5">
                      {getCleanListeningCounterArguments(currentCard).map((ca, idx) => (
                        <div key={idx} className="p-3.5 rounded-xl bg-white border border-rose-200/80 space-y-2">
                          <div className="text-[14px] text-rose-950 font-semibold leading-relaxed">
                            <span className="inline-block px-2 py-0.5 mr-1.5 rounded bg-rose-100 text-rose-800 text-xs font-extrabold">
                              Nếu định cãi #{idx + 1}
                            </span>
                            {ca.objection}
                          </div>
                          <div className="pl-3 border-l-[3px] border-emerald-500">
                            <strong className="text-emerald-700 text-xs block mb-0.5">↳ Đáp trả:</strong>
                            <FormattedProse text={ca.rebuttal} className="text-[14px] text-slate-800" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Saved Debate Summary from Interaction Box */}
                {currentCard.debateSummary && (
                  <div className="p-4 sm:p-5 rounded-xl bg-indigo-50/80 border border-indigo-300 text-indigo-950 space-y-2.5 shadow-2xs">
                    <strong className="text-indigo-900 flex items-center gap-1.5 font-bold text-sm">
                      <MessageSquare className="w-4 h-4 text-indigo-600" />
                      Tóm Tắt Cuộc Tranh Luận & Giải Đáp Riêng Của Bạn:
                    </strong>
                    <div className="space-y-2 text-[14px] leading-relaxed">
                      <div className="p-3 rounded-lg bg-white border border-indigo-200/80">
                        <strong className="text-indigo-800">🗣️ Bạn từng thắc mắc / phản biện:</strong>{' '}
                        <span className="text-slate-800">{currentCard.debateSummary.userArguments}</span>
                      </div>
                      <div className="p-3 rounded-lg bg-white border border-emerald-200">
                        <strong className="text-emerald-800">⚖️ Chốt hạ cặn kẽ:</strong>{' '}
                        <span className="text-slate-800">{currentCard.debateSummary.finalClarification}</span>
                      </div>
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 font-medium text-amber-950">
                        <strong className="text-amber-800">🎯 Bài học đúc kết:</strong>{' '}
                        {currentCard.debateSummary.coreTakeaway}
                      </div>
                    </div>
                  </div>
                )}

                {/* Actionable Golden Rule */}
                {(currentCard.lesson || currentCard.aiDetailed?.step4_actionableRule) && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
                    <strong className="text-amber-800 flex items-center gap-1.5 font-bold text-sm">
                      <Lightbulb className="w-4 h-4 text-amber-600" />
                      Bài Học Vàng Thực Chiến Band {targetBand.toFixed(1)}:
                    </strong>
                    <FormattedProse
                      text={currentCard.lesson || currentCard.aiDetailed?.step4_actionableRule || ''}
                      className="text-[14px] text-amber-950 font-medium"
                    />
                  </div>
                )}

                {/* Bottom Navigation Controls */}
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Câu Trước</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <span>Đã Nắm Rõ, Sang Thẻ Kế</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
