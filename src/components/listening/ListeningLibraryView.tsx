import React, { useState, useEffect } from 'react';
import {
  ListeningTest,
  ListeningQuestion,
  LISTENING_ERROR_GROUPS,
  LISTENING_ERROR_TYPES,
  LISTENING_TRAP_GROUPS,
  LISTENING_TRAP_TYPES,
  LISTENING_QUESTION_TYPES,
  matchesListeningQuestionType,
  normalizeListeningErrorCode,
  getListeningErrorMeta,
  getListeningTrapMeta,
} from '../../listeningTypes';
import {
  getCleanListeningCounterArguments,
  getCanonicalListeningErrorCodes,
  getCanonicalListeningDetectedTraps,
} from '../../utils/listeningAnalysisUtils';
import { playConversationalListeningAudio, stopAllListeningAudio } from '../../utils/ttsPlayer';
import { FormattedProse } from '../FormattedProse';
import {
  Search,
  Headphones,
  FileText,
  Lightbulb,
  Sparkles,
  Trash2,
  Calendar,
  ShieldAlert,
  MessageSquare,
  Volume2,
  Square,
  Loader2,
  Target,
} from 'lucide-react';

interface Props {
  tests: ListeningTest[];
  onDeleteQuestion?: (testId: string, qId: string) => void;
  onEditTest?: (testId: string) => void;
}

export const ListeningLibraryView: React.FC<Props> = ({ tests, onDeleteQuestion, onEditTest }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCode, setFilterCode] = useState('');
  const [filterTrap, setFilterTrap] = useState('');
  const [filterTime, setFilterTime] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      stopAllListeningAudio();
    };
  }, []);

  const allWrongQuestions: Array<ListeningQuestion & { parentTest: ListeningTest }> = [];
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      allWrongQuestions.push({
        ...q,
        parentTest: t,
      });
    });
  });

  const filtered = allWrongQuestions.filter((item) => {
    const traps = getCanonicalListeningDetectedTraps(item);
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const trapStr = traps.map((tr) => `${tr.code} ${tr.name} ${tr.evidence || ''}`).join(' ');
      const combined = `${item.num} ${item.type} ${item.qText || ''} ${item.userAns} ${item.correctAns} ${item.transcript} ${item.lesson || ''} ${item.aiAnalysis || ''} ${item.debateSummary?.coreTakeaway || ''} ${trapStr} ${item.parentTest.name}`.toLowerCase();
      if (!combined.includes(q)) return false;
    }
    if (filterType && !matchesListeningQuestionType(item.type, filterType)) return false;
    if (filterCode) {
      const canonical = getCanonicalListeningErrorCodes(item);
      const primary = item.aiDetailed?.primaryErrorCode
        ? normalizeListeningErrorCode(item.aiDetailed.primaryErrorCode)
        : '';
      if (!canonical.includes(filterCode) && primary !== filterCode) return false;
    }
    if (filterTrap) {
      if (!traps.some((tr) => tr.code === filterTrap)) return false;
    }
    if (filterTime) {
      const days = parseInt(filterTime, 10);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      if (new Date(item.parentTest.date) < cutoff) return false;
    }
    return true;
  });

  const handleToggleAudio = (id: string, transcript: string) => {
    if (!transcript.trim()) return;
    if (playingId === id || loadingAudioId === id) {
      stopAllListeningAudio();
      setPlayingId(null);
      setLoadingAudioId(null);
      return;
    }
    setLoadingAudioId(id);
    playConversationalListeningAudio({
      text: transcript,
      accent: 'gb',
      playbackRate: 1.0,
      onStart: () => {
        setLoadingAudioId(null);
        setPlayingId(id);
      },
      onEnd: () => {
        setLoadingAudioId(null);
        setPlayingId(null);
      },
      onError: () => {
        setLoadingAudioId(null);
        setPlayingId(null);
      },
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-12">
      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="🔍 Tìm theo câu hỏi, transcript đoạn nghe, từ khóa bẫy, tranh luận, bài học..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          >
            <option value="">-- Tất cả dạng câu Listening --</option>
            {LISTENING_QUESTION_TYPES.map((qt) => (
              <option key={qt.code} value={qt.code}>
                {qt.name}
              </option>
            ))}
          </select>

          <select
            value={filterTrap}
            onChange={(e) => setFilterTrap(e.target.value)}
            className="bg-slate-50 border border-purple-200 text-purple-900 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-purple-500 font-medium"
          >
            <option value="">-- Tất cả Cú Lừa Nhóm T · D · C --</option>
            {LISTENING_TRAP_GROUPS.map((grp) => (
              <optgroup key={grp.id} label={grp.title}>
                {LISTENING_TRAP_TYPES.filter((tr) => tr.group === grp.id).map((tr) => (
                  <option key={tr.code} value={tr.code}>
                    {tr.code} · {tr.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <select
            value={filterCode}
            onChange={(e) => setFilterCode(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          >
            <option value="">-- Tất cả mã lỗi Nhóm A · B · P · S --</option>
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

          <select
            value={filterTime}
            onChange={(e) => setFilterTime(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          >
            <option value="">-- Mọi thời gian --</option>
            <option value="7">7 ngày qua</option>
            <option value="14">14 ngày qua</option>
            <option value="30">30 ngày qua</option>
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
          <span>
            Tìm thấy <strong className="text-indigo-700">{filtered.length}</strong> / {allWrongQuestions.length} câu Listening sai
          </span>
          {(searchTerm || filterType || filterCode || filterTrap || filterTime) && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFilterType('');
                setFilterCode('');
                setFilterTrap('');
                setFilterTime('');
              }}
              className="text-indigo-600 hover:underline font-semibold cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Questions List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500">
          <Headphones className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold">Không tìm thấy câu hỏi Listening nào phù hợp bộ lọc.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const canonicalCodes = getCanonicalListeningErrorCodes(item);
            const counterArgs = getCleanListeningCounterArguments(item);
            const isPlaying = playingId === item.id;
            const isLoadingAudio = loadingAudioId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl shadow-2xs hover:shadow-md transition-all p-5 space-y-3.5"
              >
                {/* Top row */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-indigo-600 text-white font-mono flex items-center gap-1">
                      <Headphones className="w-3 h-3" />
                      Câu {item.num}
                    </span>
                    {item.sectionRef && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        Part {item.sectionRef}
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {item.type}
                    </span>
                    <span className="text-xs text-slate-500 flex items-center gap-1 font-medium">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {item.parentTest.name} ({item.parentTest.date})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {onEditTest && (
                      <button
                        type="button"
                        onClick={() => onEditTest(item.parentTest.id)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        Mở & Phân tích đề
                      </button>
                    )}
                    {onDeleteQuestion && (
                      <button
                        type="button"
                        onClick={() => onDeleteQuestion(item.parentTest.id, item.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        title="Xóa câu hỏi khỏi đề"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Question Prompt */}
                {item.qText && (
                  <div className="text-[14px] font-semibold text-slate-900 whitespace-pre-line">
                    <span className="text-slate-500 mr-1.5">Câu hỏi:</span>
                    {item.qText}
                  </div>
                )}

                {/* Answers Comparison */}
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold">
                  <span className="text-rose-600">❌ Bạn chọn: {item.userAns || 'Chưa chọn'}</span>
                  <span className="text-slate-400">|</span>
                  <span className="text-emerald-600">✅ Đáp án đúng: {item.correctAns || 'Chưa rõ'}</span>
                </div>

                {/* Transcript with quick audio replay */}
                {item.transcript && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                        <FileText className="w-3 h-3 text-indigo-600" />
                        <span>Transcript Đoạn Nghe:</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleAudio(item.id, item.transcript)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border cursor-pointer ${
                          isPlaying
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        {isLoadingAudio ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isPlaying ? (
                          <Square className="w-2.5 h-2.5 fill-current" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        <span>{isLoadingAudio ? 'Đang tải...' : isPlaying ? 'Dừng' : 'Nghe lại'}</span>
                      </button>
                    </div>
                    <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-200 text-[13px] text-slate-800 whitespace-pre-line leading-relaxed font-sans italic">
                      "{item.transcript}"
                    </div>
                  </div>
                )}

                {/* Two-Axis Badges: Examiner "Cú Lừa" + Canonical Student Error Codes */}
                {(getCanonicalListeningDetectedTraps(item).length > 0 || canonicalCodes.length > 0) && (
                  <div className="space-y-1.5">
                    {getCanonicalListeningDetectedTraps(item).length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-purple-700 flex items-center gap-1">
                          <Target className="w-3 h-3 text-purple-600" />
                          Cú lừa Examiner:
                        </span>
                        {getCanonicalListeningDetectedTraps(item).map((tr) => {
                          const meta = getListeningTrapMeta(tr.code);
                          return (
                            <span
                              key={tr.code}
                              className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-purple-100 text-purple-900 border border-purple-200"
                              title={tr.evidence || meta.name}
                            >
                              <span className="font-mono font-extrabold mr-1">{meta.code}</span>
                              <span>{meta.name}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {canonicalCodes.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3 text-amber-500" />
                          Mã lỗi học sinh:
                        </span>
                        {canonicalCodes.map((c) => {
                          const def = getListeningErrorMeta(c);
                          return (
                            <span
                              key={c}
                              className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200"
                            >
                              <span className="font-mono font-extrabold mr-1">{def.code}</span>
                              <span>{def.name}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* AI Diagnostic Result */}
                {(item.aiDetailed?.step1_correctExplanation || item.aiAnalysis) && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-2">
                    <div className="font-bold text-emerald-800 flex items-center gap-1 text-xs">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Phân Tích Đáp Án & Bẫy Nghe:</span>
                    </div>
                    {item.aiDetailed?.step1_correctExplanation && item.aiDetailed?.step2_distractorTrap ? (
                      <div className="space-y-2.5">
                        <FormattedProse
                          text={item.aiDetailed.step1_correctExplanation}
                          className="text-[13.5px] text-slate-800"
                        />
                        <div className="border-t border-emerald-200/80 pt-2">
                          <FormattedProse
                            text={item.aiDetailed.step2_distractorTrap}
                            className="text-[13.5px] text-slate-800"
                          />
                        </div>
                      </div>
                    ) : (
                      <FormattedProse text={item.aiAnalysis || ''} className="text-[13.5px] text-slate-800" />
                    )}
                  </div>
                )}

                {/* Pre-emptive Counter-Arguments summary */}
                {counterArgs.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
                    <div className="font-bold text-rose-900 text-xs flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                      <span>Phản biện phủ đầu ({counterArgs.length} góc):</span>
                    </div>
                    <div className="space-y-1.5">
                      {counterArgs.map((ca, idx) => (
                        <div key={idx} className="text-[13px] bg-white rounded-lg p-2.5 border border-rose-100 space-y-1">
                          <div className="font-semibold text-rose-950">
                            <span className="text-rose-700 font-bold mr-1">Cãi #{idx + 1}:</span>
                            {ca.objection}
                          </div>
                          <div className="text-slate-700 pl-2.5 border-l-2 border-emerald-500">
                            <FormattedProse text={ca.rebuttal} className="text-[13px] text-slate-700" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Debate Summary */}
                {item.debateSummary && (
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5 text-[13px]">
                    <div className="font-bold text-indigo-900 text-xs flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Tóm Tắt Tranh Luận Cá Nhân:</span>
                    </div>
                    <p className="text-slate-800">
                      <strong className="text-indigo-800">Hỏi / Cãi:</strong> {item.debateSummary.userArguments}
                    </p>
                    <p className="text-slate-800">
                      <strong className="text-emerald-800">Chốt hạ:</strong> {item.debateSummary.finalClarification}
                    </p>
                  </div>
                )}

                {/* Personal Lesson */}
                {(item.lesson || item.aiDetailed?.step4_actionableRule) && (
                  <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-950 flex items-start gap-2">
                    <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <span className="font-bold text-amber-900 block text-xs">Bài học vàng thực chiến:</span>
                      <FormattedProse
                        text={item.lesson || item.aiDetailed?.step4_actionableRule || ''}
                        className="text-[13.5px] text-slate-800"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
