import React, { useState, useEffect } from 'react';
import {
  IELTSTest,
  IELTSQuestion,
  UserProfile,
  ERROR_TYPES,
  ERROR_GROUPS,
  QUESTION_TYPES,
  matchesQuestionType,
  getErrorTypeMeta,
  getTargetBand,
} from '../types';
import {
  RefreshCw,
  Eye,
  Lightbulb,
  ChevronRight,
  ChevronLeft,
  HelpCircle,
  Sparkles,
  Loader2,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';
import { FormattedProse } from './FormattedProse';

interface Props {
  tests: IELTSTest[];
  onUpdateQuestion?: (testId: string, updatedQ: IELTSQuestion) => void;
  profile?: UserProfile | null;
}

export const ReviewFlashcardsView: React.FC<Props> = ({ tests, onUpdateQuestion, profile }) => {
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedError, setSelectedError] = useState<string>('all');
  const [isRevealed, setIsRevealed] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loadingCoachId, setLoadingCoachId] = useState<string | null>(null);
  const [prioritizeWeaknesses, setPrioritizeWeaknesses] = useState(true);

  const targetBand = getTargetBand(profile);

  // Tần suất lỗi được tính RIÊNG từ toàn bộ bài làm của tài khoản này.
  const errorFrequency: Record<string, number> = {};
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      Object.keys(q.errors || {}).forEach((code) => {
        errorFrequency[code] = (errorFrequency[code] || 0) + 1;
      });
      const primary = q.aiAnalysis?.primaryErrorCode;
      if (primary && !Object.keys(q.errors || {}).length) {
        errorFrequency[primary] = (errorFrequency[primary] || 0) + 1;
      }
    });
  });

  const pool: Array<IELTSQuestion & { testId: string; testName: string; testDate: string; priority: number }> = [];
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      if (selectedType !== 'all' && !matchesQuestionType(q.type, selectedType)) return;
      if (selectedError !== 'all' && !((q.errors && q.errors[selectedError]) || q.aiAnalysis?.primaryErrorCode === selectedError)) return;
      const codes = Object.keys(q.errors || {});
      const priority = codes.reduce((sum, code) => sum + (errorFrequency[code] || 0), 0);
      pool.push({
        ...q,
        testId: t.id,
        testName: t.name,
        testDate: t.date,
        priority,
      });
    });
  });

  if (prioritizeWeaknesses) {
    pool.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return String(b.testDate).localeCompare(String(a.testDate));
    });
  }

  const currentCard = pool.length > 0 ? pool[currentIndex % pool.length] : null;

  const handleNext = () => {
    setIsRevealed(false);
    if (pool.length > 0) {
      setCurrentIndex((prev) => (prev + 1) % pool.length);
    }
  };

  const handlePrev = () => {
    setIsRevealed(false);
    if (pool.length > 0) {
      setCurrentIndex((prev) => (prev - 1 + pool.length) % pool.length);
    }
  };

  // Keyboard navigation: Left = Prev, Right = Next, Space = Flip
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setIsRevealed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pool.length]);

  // Request AI coach commentary on-demand if flashcard doesn't have it yet
  const handleRequestFlashcardCoach = async (card: typeof pool[0]) => {
    if (!card || loadingCoachId) return;
    setLoadingCoachId(card.id);

    try {
      const errorKeys = Object.keys(card.errors || {});
      const res = await fetch('/api/gemini/quick-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionNum: card.num,
          questionType: card.type,
          userAns: card.userAns,
          correctAns: card.correctAns,
          questionText: card.qText,
          passageQuote: card.pText,
          existingAnalysis: card.analysis || '',
          debateSummary: card.debateSummary,
          debateHistory: card.debateHistory,
          errorCode: errorKeys.join(', '),
          errorCodes: errorKeys,
          customNote: card.customErrorNote || '',
          questionContext: `Câu ${card.num} (${card.type}): Học viên chọn "${card.userAns}", đáp án đúng là "${card.correctAns}". Câu hỏi: ${card.qText}. Dẫn chứng: ${card.pText}`,
        }),
      });
      const data = await res.json();
      if (data.success && data.data?.coachEvaluation) {
        const feedbackText = `${data.data.coachEvaluation}\n💡 Phản xạ: ${data.data.mentalModel || ''}\n🎯 Bài học: ${data.data.actionableTakeaway || ''}`;
        const updatedQ: IELTSQuestion = {
          ...card,
          coachFeedback: feedbackText,
          lesson: card.lesson || data.data.actionableTakeaway || '',
        };
        if (onUpdateQuestion) {
          onUpdateQuestion(card.testId, updatedQ);
        }
      }
    } catch (err) {
      console.error('Failed to get coach feedback on flashcard:', err);
    } finally {
      setLoadingCoachId(null);
    }
  };

  return (
    <div className="w-full max-w-[1500px] mx-auto pb-12">
      <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Top filter & navigation bar — cột trái */}
      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs lg:flex-col lg:items-stretch lg:sticky lg:top-4">
        <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-start">
          <select
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value);
              setCurrentIndex(0);
              setIsRevealed(false);
            }}
            className="w-56 max-w-full bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-2.5 py-1.5 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
          >
            <option value="all">Tất cả dạng câu hỏi</option>
            {QUESTION_TYPES.map((qt) => (
              <option key={qt.code} value={qt.code}>
                {qt.name}
              </option>
            ))}
          </select>

          <select
            value={selectedError}
            onChange={(e) => {
              setSelectedError(e.target.value);
              setCurrentIndex(0);
              setIsRevealed(false);
            }}
            className="w-56 max-w-full bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-2.5 py-1.5 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
          >
            <option value="all">Tất cả mã lỗi (Taxonomy v8.0)</option>
            {ERROR_GROUPS.map((grp) => (
              <optgroup key={grp.id} label={grp.title}>
                {ERROR_TYPES.filter((e) => e.group === grp.id).map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.code} · {e.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setPrioritizeWeaknesses((v) => !v);
            setCurrentIndex(0);
            setIsRevealed(false);
          }}
          className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all ${
            prioritizeWeaknesses
              ? 'bg-rose-50 text-rose-700 border-rose-200'
              : 'bg-slate-50 text-slate-600 border-slate-200'
          }`}
          title="Sắp câu hay sai nhất của bạn lên đầu"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Ưu tiên lỗi của tôi</span>
        </button>

        {/* Prev / Next controls */}
        <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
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
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 shadow-sm transition-all disabled:opacity-40 cursor-pointer"
            title="Chuyển câu tiếp theo (Phím →)"
          >
            <span>Câu Tiếp</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Flashcard container — ô câu hỏi bên phải, mở rộng hết bề ngang còn lại */}
      <div className="min-w-0 w-full">
      {!currentCard ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-400 text-sm">
          Chưa có câu sai nào khớp bộ lọc ôn tập. Hãy chuyển bộ lọc hoặc quét thêm đề!
        </div>
      ) : (
        <div className="w-full bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 lg:p-10 shadow-sm relative transition-all">
          {/* Card Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                Câu {currentCard.num}
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {currentCard.type}
              </span>
            </div>
            <div className="text-xs text-slate-500">
              Đề: <strong className="text-slate-800">{currentCard.testName}</strong> ({currentCard.testDate})
            </div>
          </div>

          {/* Question Prompt */}
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-base text-slate-900 font-medium leading-relaxed">
              <span className="text-sm font-bold text-slate-500 block mb-1">Nội dung câu hỏi:</span>
              {currentCard.qText?.trim() ? (
                currentCard.qText
              ) : (
                <span className="text-slate-500 italic">Câu này chưa có nội dung câu hỏi được lưu — hãy đối chiếu đáp án bên dưới.</span>
              )}
            </div>

            {currentCard.pText && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[15px] sm:text-base text-slate-700 italic leading-relaxed">
                <span className="text-sm font-bold text-slate-500 block mb-1 not-italic">
                  Đoạn văn liên quan:
                </span>
                "{currentCard.pText}"
              </div>
            )}

            {/* Answer Display */}
            <div className="grid grid-cols-2 gap-3 font-mono text-sm">
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                <span className="text-xs text-rose-600 font-bold block">✕ Bạn từng chọn:</span>
                <span className="font-bold text-base sm:text-lg">{currentCard.userAns || 'Chưa rõ'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                <span className="text-xs text-emerald-600 font-bold block">✅ Đáp án đúng:</span>
                <span className="font-bold text-base sm:text-lg">{currentCard.correctAns || 'Chưa rõ'}</span>
              </div>
            </div>

            {/* Hidden / Revealed Section */}
            {!isRevealed ? (
              <div className="text-center py-6 border-t border-dashed border-slate-200 space-y-3">
                <div className="text-sm text-slate-600 flex items-center justify-center gap-1.5 font-medium">
                  <HelpCircle className="w-4 h-4 text-amber-500" />
                  <span>Hãy nhớ lại: <strong>Bẫy nhận thức nào đã khiến bạn chọn sai câu này?</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRevealed(true)}
                  className="px-6 py-3 rounded-xl text-sm font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 shadow-2xs inline-flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-blue-600" />
                  <span>Lật Thẻ Xem Nhận Xét HLV & Bài Học (Phím Space)</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4 pt-3 border-t border-slate-100 animate-in fade-in duration-200">
                {/* Error Tags */}
                <div>
                  <span className="text-xs text-slate-500 font-bold block mb-1">Mã lỗi xác định:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.keys(currentCard.errors || {}).map((code) => {
                      const def = getErrorTypeMeta(code);
                      return (
                        <span
                          key={code}
                          title={def.desc}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 text-white shadow-2xs"
                        >
                          {code} · {def.name}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* AI Coach Feedback (Integrated into Flashcard) */}
                {currentCard.coachFeedback ? (
                  <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-br from-emerald-50 via-teal-50/50 to-emerald-50 border border-emerald-300 text-emerald-950 shadow-2xs space-y-2">
                    <strong className="text-emerald-900 text-base flex items-center gap-1.5 font-bold">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      Nhận Xét Tinh Chỉnh Từ Huấn Luyện Viên AI:
                    </strong>
                    <FormattedProse text={currentCard.coachFeedback} className="text-[15px] sm:text-base text-slate-800 font-medium" />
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
                      <span>{loadingCoachId === currentCard.id ? 'Đang phân tích...' : '⚡ Nhờ HLV AI nhận xét ngay'}</span>
                    </button>
                  </div>
                )}

                {/* Analysis */}
                {currentCard.analysis && (
                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 space-y-2">
                    <strong className="text-blue-700 block text-sm">🔍 Phân tích đáp án & bẫy sai:</strong>
                    <FormattedProse text={currentCard.analysis} className="text-[15px] sm:text-base text-slate-800" />
                  </div>
                )}

                {/* Pre-emptive Counter-Arguments saved from Step 2 */}
                {(currentCard.counterArguments || currentCard.aiAnalysis?.counterArguments || []).length > 0 && (
                  <div className="p-4 sm:p-5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-3">
                    <strong className="text-rose-800 flex items-center gap-1.5 font-bold text-sm">
                      <ShieldAlert className="w-4 h-4 text-rose-600" />
                      Phản Biện Phủ Đầu (Vì Sao Lý Lẽ Bào Chữa Cho "{currentCard.userAns}" Bị Bác Bỏ):
                    </strong>
                    <div className="space-y-2.5">
                      {(currentCard.counterArguments || currentCard.aiAnalysis?.counterArguments || []).map((ca, idx) => (
                        <div key={idx} className="p-3.5 rounded-xl bg-white border border-rose-200/80 space-y-2">
                          <div className="text-[15px] sm:text-base text-rose-950 font-semibold leading-relaxed">
                            <span className="inline-block px-2 py-0.5 mr-1.5 rounded bg-rose-100 text-rose-800 text-xs font-extrabold">
                              Nếu định cãi #{idx + 1}
                            </span>
                            {ca.objection}
                          </div>
                          <div className="pl-3 border-l-[3px] border-emerald-500">
                            <strong className="text-emerald-700 text-xs block mb-0.5">↳ Đáp trả:</strong>
                            <FormattedProse text={ca.rebuttal} className="text-[15px] sm:text-base text-slate-800" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Saved Q&A Debate Summary from Interaction Box */}
                {currentCard.debateSummary && (
                  <div className="p-4 sm:p-5 rounded-xl bg-indigo-50/80 border border-indigo-300 text-indigo-950 space-y-2.5 shadow-2xs">
                    <strong className="text-indigo-900 flex items-center gap-1.5 font-bold text-sm">
                      <MessageSquare className="w-4 h-4 text-indigo-600" />
                      Tóm Tắt Cuộc Tranh Luận & Giải Đáp Riêng Của Bạn:
                    </strong>
                    <div className="space-y-2 text-[15px] sm:text-base leading-relaxed">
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
                {currentCard.lesson && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
                    <strong className="text-amber-800 flex items-center gap-1.5 font-bold text-sm">
                      <Lightbulb className="w-4 h-4 text-amber-600" />
                      Khẩu Quyết Vàng Band {targetBand.toFixed(1)}:
                    </strong>
                    <FormattedProse text={currentCard.lesson} className="text-[14px] text-amber-950 font-medium" />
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
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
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
      </div>
    </div>
  );
};
