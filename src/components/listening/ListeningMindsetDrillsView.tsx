import React, { useState, useEffect } from 'react';
import {
  ListeningTest,
  LISTENING_TRAP_TYPES,
  calculateListeningBand,
  getListeningTrapMeta,
} from '../../listeningTypes';
import { UserProfile, getRequiredCorrectForBand, formatExamDate, getTargetBand } from '../../types';
import { summarizeListeningMistakeProfile } from '../../utils/listeningAnalysisUtils';
import {
  playConversationalListeningAudio,
  setActiveAudioRate,
  stopAllListeningAudio,
  TTSAccent,
} from '../../utils/ttsPlayer';
import {
  Sparkles,
  Headphones,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Loader2,
  FileText,
  Lightbulb,
  Play,
  Pause,
  Volume2,
  Lock,
  Unlock,
  Award,
  Target,
} from 'lucide-react';

interface Props {
  tests: ListeningTest[];
  profile?: UserProfile | null;
}

interface ListeningDrill {
  id: string;
  detectedTrapCodes?: string[];
  targetCuLua?: string;
  targetTrap: string;
  skillFocus: string;
  transcriptSnippet: string;
  question: string;
  options: string[];
  correctIndex: number;
  trapExplanation: string;
  ruleTakeaway: string;
}

export const ListeningMindsetDrillsView: React.FC<Props> = ({ tests, profile }) => {
  const targetBand = getTargetBand(profile);
  const requiredCorrect = getRequiredCorrectForBand(targetBand);
  const examDateLabel = formatExamDate(profile?.examDate);
  const scoredTests = tests.filter((t) => !t.isDraft && t.total > 0);
  const scoredCorrect = scoredTests.reduce((sum, t) => sum + t.correct, 0);
  const scoredTotal = scoredTests.reduce((sum, t) => sum + t.total, 0);
  const measuredBand =
    scoredTotal > 0
      ? Number(calculateListeningBand(Math.round((scoredCorrect / scoredTotal) * 40), 40))
      : null;
  const currentBand =
    measuredBand ?? (profile?.currentBand && profile.currentBand > 0 ? profile.currentBand : 7);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [revealedExplanations, setRevealedExplanations] = useState<Record<string, boolean>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);
  const [aiDrills, setAiDrills] = useState<ListeningDrill[] | null>(null);
  const [focusCuLuaCodes, setFocusCuLuaCodes] = useState<string[]>([]);
  const [showAllCuLuaChoices, setShowAllCuLuaChoices] = useState(false);

  // Expressive Conversational Audio Playback State
  const [loadingDrillId, setLoadingDrillId] = useState<string | null>(null);
  const [playingDrillId, setPlayingDrillId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [accentVoice, setAccentVoice] = useState<TTSAccent>('gb');

  const [subView, setSubView] = useState<'audio_lab' | 'roadmap'>('audio_lab');

  const mistakeProfile = summarizeListeningMistakeProfile(tests);

  useEffect(() => {
    return () => {
      stopAllListeningAudio();
    };
  }, []);

  // Benchmark conversational audio drills combining Axis 1 (Cú Lừa T/D/C) & Axis 2 (17-code A/B/P/S)
  const defaultDrills: ListeningDrill[] = [
    {
      id: 'lis-drill-b2-self-correction',
      detectedTrapCodes: ['D2', 'T1'],
      targetCuLua: 'D2 · Bẫy tự sửa lỗi (Self-Correction) + T1 · Bẫy chuyển hướng (Contrast)',
      targetTrap: 'B2: Vội vàng chốt đáp án & B7: Bị kẹt ở thông tin đầu tiên',
      skillFocus: 'Giữ nhịp tỉnh táo qua lời ngập ngừng & tự đính chính trong hội thoại 2 người',
      transcriptSnippet:
        'STUDENT: Wait, the seminar room was written down as 204 in North Hall on Monday, right?\nOFFICER: Well, yes, that was the original plan... oh wait, sorry, let me check my updated tablet schedule. Actually, maintenance is painting 204 all morning, so we have permanently moved your group to Room 315 on the third floor.',
      question: 'Phòng hội thảo thực tế sẽ được tổ chức ở phòng nào?',
      options: [
        'A. Room 204 in the North Hall',
        'B. Maintenance painting wing',
        'C. Room 315 on the third floor',
        'D. Registration desk on Monday',
      ],
      correctIndex: 2,
      trapExplanation:
        'Người hỏi nhắc sớm phòng 204 kèm tiếng "yes" mở đầu lượt trả lời để tạo cảm giác chốt xong. Ngay sau khoảng ngập ngừng "oh wait, sorry, let me check...", nhân viên phủ định phòng cũ và chuyển sang Room 315.',
      ruleTakeaway:
        'Hành động: Đặt bút chì xuống giấy khi nghe nhịp ngập ngừng ("well, yes... oh wait / actually"), gạch chéo số cũ khi nghe số mới.',
    },
    {
      id: 'lis-drill-b7-past-vs-future',
      detectedTrapCodes: ['T1', 'T4'],
      targetCuLua: 'T1 · Bẫy chuyển hướng (Contrast) + T4 · Bẫy đồng nghĩa (Paraphrase)',
      targetTrap: 'B7: Bị kẹt ở thông tin đầu tiên & B2: Vội vàng chốt đáp án',
      skillFocus: 'Tách bạch việc ĐÃ XONG tuần trước vs việc BỊ HOÃN vs việc SẼ LÀM sáng mai',
      transcriptSnippet:
        'TUTOR: Let\'s confirm tomorrow\'s fieldwork tasks before the lab closes.\nSTUDENT: Sure. Last week we completed water quality testing at the estuary, and we planned to analyze the sediment samples today. However, after yesterday\'s storm, Dr. Evans decided we\'ll postpone the sediment tests and instead run bacterial culture counts tomorrow morning.',
      question: 'Các sinh viên sẽ thực hiện thí nghiệm gì vào sáng mai?',
      options: [
        'A. Water quality testing at the estuary',
        'B. Sediment sample analysis',
        'C. Bacterial culture counts',
        'D. Storm damage assessment',
      ],
      correctIndex: 2,
      trapExplanation:
        'Phương án A đã hoàn thành tuần trước (Last week). Phương án B là dự định hôm nay nhưng bị hoãn (postpone). Sau từ chuyển hướng "and instead", hành động thực hiện vào sáng mai (tomorrow morning) mới là C (Bacterial culture counts).',
      ruleTakeaway:
        'Hành động: Khoanh tròn mốc thời gian trong đề trước khi nghe — gạch chéo ngay các hoạt động gắn nhãn đã xong hoặc bị hoãn.',
    },
    {
      id: 'lis-drill-p3-map-directions',
      detectedTrapCodes: ['C1', 'T2'],
      targetCuLua: 'C1 · Bẫy từ khóa gây nhiễu (Distractor) + T2 · Bẫy phủ định (Negation)',
      targetTrap: 'P3: Rối loạn phương hướng (Map) & B2: Vội vàng chốt đáp án',
      skillFocus: 'Lần theo lộ trình từng bước trên bản đồ mà không nhảy cóc',
      transcriptSnippet:
        'GUIDE: Look closely at your map at the south entrance gate, facing north up the central avenue. If you turn right at the very first crossroads, you\'ll spot a red timber hut — people assume that\'s the herbal pharmacy, but it\'s actually just the bicycle shed! Do not turn there. Walk straight on past the circular pond, take the second path to your left, and the pharmacy is directly behind the old windmill.',
      question: 'Nhà thuốc thảo dược (herbal pharmacy) nằm ở vị trí nào?',
      options: [
        'A. At the first crossroads to the right, in the red timber hut',
        'B. Next to the circular pond on the central avenue',
        'C. Second path to the left, directly behind the old windmill',
        'D. Right beside the south entrance bicycle shed',
      ],
      correctIndex: 2,
      trapExplanation:
        'Hướng dẫn viên cố tình nhắc tên "herbal pharmacy" ngay ở ngã rẽ đầu tiên ("people assume that\'s the herbal pharmacy, but it\'s actually just the bicycle shed! Do not turn there"). Điểm đến thực tế chỉ xuất hiện sau hai bước chỉ đường kế tiếp.',
      ruleTakeaway:
        'Hành động: Xác định hướng Bắc và đặt đầu bút lên cổng vào, di chuyển sát từng bước rẽ và bỏ qua mọi địa danh sau cụm giả định "people assume".',
    },
  ];

  const drillsToDisplay = aiDrills || defaultDrills;

  const handlePlayAudio = async (drillId: string, text: string) => {
    setAudioError(null);

    if (playingDrillId === drillId || loadingDrillId === drillId) {
      stopAllListeningAudio();
      setPlayingDrillId(null);
      setLoadingDrillId(null);
      return;
    }

    setLoadingDrillId(drillId);
    await playConversationalListeningAudio({
      text,
      accent: accentVoice,
      playbackRate,
      onStart: () => {
        setLoadingDrillId(null);
        setPlayingDrillId(drillId);
      },
      onEnd: () => {
        setLoadingDrillId(null);
        setPlayingDrillId(null);
      },
      onError: (msg) => {
        setLoadingDrillId(null);
        setPlayingDrillId(null);
        setAudioError(msg);
      },
    });
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    setActiveAudioRate(rate);
  };

  const handleSelectOption = (drillId: string, optIndex: number) => {
    setSelectedAnswers((prev) => ({
      ...prev,
      [drillId]: optIndex,
    }));
    setRevealedExplanations((prev) => ({
      ...prev,
      [drillId]: true,
    }));
  };

  const handleToggleFocusCuLua = (code: string) => {
    setFocusCuLuaCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const handleGenerateAiDrills = async () => {
    setIsGenerating(true);
    setDrillError(null);
    stopAllListeningAudio();
    setPlayingDrillId(null);
    setLoadingDrillId(null);
    try {
      const sortedErrors = mistakeProfile.topErrors.map((e) => e.code).slice(0, 5);
      const activeCuLua =
        focusCuLuaCodes.length > 0
          ? focusCuLuaCodes
          : mistakeProfile.topCuLua.map((tr) => tr.code).slice(0, 6);

      const res = await fetch('/api/gemini/generate-listening-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: {
            targetBand,
            currentBand,
            examDate: profile?.examDate,
          },
          mistakesData: mistakeProfile.mistakesPayload.slice(0, 12),
          topTraps: sortedErrors.length > 0 ? sortedErrors : ['B2', 'B1', 'A1', 'B3', 'P3'],
          topCuLuaTraps: activeCuLua.length > 0 ? activeCuLua : ['T1', 'T2', 'D2', 'C1'],
        }),
      });

      const data = await res.json();
      if (data.success && data.data?.drills && Array.isArray(data.data.drills)) {
        setAiDrills(data.data.drills);
        setSelectedAnswers({});
        setRevealedExplanations({});
      } else {
        setDrillError(data.error || 'Không thể tạo bài tập hội thoại lúc này. Vui lòng thử lại.');
      }
    } catch (err: any) {
      console.error('Failed to generate listening drills:', err);
      setDrillError(err?.message || 'Lỗi kết nối khi tạo hội thoại Audio Lab.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Sub-View Switcher */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 rounded-3xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-96 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent)] pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-extrabold bg-white/10 backdrop-blur border border-white/20 text-indigo-200">
              <Headphones className="w-3.5 h-3.5 text-indigo-300" />
              <span>
                Phòng Luyện Hội Thoại Tự Nhiên IELTS Listening {targetBand.toFixed(1)} · Thi{' '}
                {examDateLabel}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Lộ Trình Nước Rút & Audio Lab Giọng Hội Thoại Thật
            </h2>
            <p className="text-sm sm:text-base text-indigo-100 leading-relaxed">
              Sử dụng <strong>giọng đọc đối thoại AI tự nhiên có ngữ điệu, ngập ngừng & nhấn nhá</strong> như phòng thi Cambridge. Transcript được ẩn mặc định để bạn luyện phản xạ nghe trước khi mở khóa đáp án.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSubView('audio_lab')}
              className={`px-4 py-2.5 rounded-xl text-sm font-extrabold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                subView === 'audio_lab'
                  ? 'bg-white text-indigo-950 shadow-md ring-2 ring-white/50'
                  : 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
              }`}
            >
              <Headphones className="w-4 h-4 text-indigo-500" />
              <span>🎧 Audio Lab (Giọng Hội Thoại)</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('roadmap')}
              className={`px-4 py-2.5 rounded-xl text-sm font-extrabold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                subView === 'roadmap'
                  ? 'bg-white text-indigo-950 shadow-md ring-2 ring-white/50'
                  : 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
              }`}
            >
              <Target className="w-4 h-4 text-emerald-500" />
              <span>🚀 Chiến Lược Band {targetBand.toFixed(1)}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ==================== SUB-VIEW 1: AUDIO LAB ==================== */}
      {subView === 'audio_lab' && (
        <div className="space-y-6">
          {/* Audio Lab Global Controls Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-sm font-bold text-slate-700 flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-indigo-600" />
                <span>Giọng đọc hội thoại:</span>
              </span>

              {/* Accent Picker */}
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    stopAllListeningAudio();
                    setPlayingDrillId(null);
                    setAccentVoice('gb');
                  }}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    accentVoice === 'gb' ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'text-slate-600'
                  }`}
                >
                  🇬🇧 Anh - Anh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopAllListeningAudio();
                    setPlayingDrillId(null);
                    setAccentVoice('us');
                  }}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    accentVoice === 'us' ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'text-slate-600'
                  }`}
                >
                  🇺🇸 Anh - Mỹ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopAllListeningAudio();
                    setPlayingDrillId(null);
                    setAccentVoice('au');
                  }}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    accentVoice === 'au' ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'text-slate-600'
                  }`}
                >
                  🇦🇺 Anh - Úc
                </button>
              </div>

              {/* Speed Rate Picker */}
              <div className="flex items-center gap-1 text-sm">
                <span className="text-slate-500 font-bold ml-1">Tốc độ:</span>
                {[0.85, 1.0, 1.15, 1.25].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => handleRateChange(rate)}
                    className={`px-2 py-1 rounded-lg font-mono font-bold transition-all cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateAiDrills}
              disabled={isGenerating}
              className="px-4 py-2 rounded-xl text-sm font-extrabold bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-sm flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
              <span>
                {isGenerating
                  ? 'Đang tạo hội thoại kết hợp Cú Lừa & Lỗi...'
                  : '⚡ AI Tạo Hội Thoại Từ Cú Lừa & Lỗi Sai'}
              </span>
            </button>
          </div>

          {/* Two-Axis Mistake Profile Strip: Encountered Examiner Cú Lừa (T/D/C) + Student Errors (A/B/P/S) */}
          <div className="bg-white border border-purple-200 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-sm font-extrabold text-purple-950 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-purple-600 shrink-0" />
                <span>HỒ SƠ KẾT HỢP TẠO HỘI THOẠI AUDIO LAB (CÚ LỪA ĐÃ MẮC × MÃ LỖI HỌC SINH):</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAllCuLuaChoices((v) => !v)}
                className="text-[13px] font-bold text-purple-700 hover:text-purple-900 underline cursor-pointer"
              >
                {showAllCuLuaChoices ? 'Thu gọn 8 mã Cú Lừa' : '+ Chọn thêm từ 8 mã Cú Lừa (T · D · C)'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[13px] font-bold text-purple-800 mr-1">Cú Lừa đã gặp (bấm để khóa trọng tâm):</span>
                {mistakeProfile.topCuLua.length > 0 ? (
                  mistakeProfile.topCuLua.map((tr) => {
                    const isFocused = focusCuLuaCodes.includes(tr.code);
                    const meta = getListeningTrapMeta(tr.code);
                    return (
                      <button
                        key={tr.code}
                        type="button"
                        onClick={() => handleToggleFocusCuLua(tr.code)}
                        className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                          isFocused
                            ? 'text-white border-transparent shadow-2xs'
                            : 'bg-purple-50 text-purple-900 border-purple-200 hover:bg-purple-100'
                        }`}
                        style={isFocused ? { backgroundColor: meta.color } : undefined}
                        title={`Đã gặp ${tr.count} lần — bấm để ${isFocused ? 'bỏ khóa' : 'ưu tiên cài vào hội thoại'}`}
                      >
                        <span className="font-mono font-extrabold">{tr.code}</span>
                        <span>{tr.name}</span>
                        <span className={`font-mono text-xs px-1 rounded ${isFocused ? 'bg-white/20' : 'bg-purple-200/70'}`}>
                          ×{tr.count}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <span className="text-[13px] text-slate-500 italic">
                    Chưa có Cú Lừa lưu trong đề — sẽ tự dùng bộ chuẩn (T1, T2, D2, C1) hoặc chọn bên dưới.
                  </span>
                )}
                {focusCuLuaCodes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFocusCuLuaCodes([])}
                    className="text-[13px] font-semibold text-slate-500 hover:text-rose-600 ml-1 cursor-pointer"
                  >
                    Bỏ khóa ({focusCuLuaCodes.length})
                  </button>
                )}
              </div>

              {showAllCuLuaChoices && (
                <div className="p-2.5 rounded-xl bg-purple-50/60 border border-purple-200/80 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[13px] font-bold text-purple-900 mr-1">Tất cả 8 Cú Lừa:</span>
                  {LISTENING_TRAP_TYPES.map((tr) => {
                    const isFocused = focusCuLuaCodes.includes(tr.code);
                    return (
                      <button
                        key={tr.code}
                        type="button"
                        onClick={() => handleToggleFocusCuLua(tr.code)}
                        className={`px-2 py-0.5 rounded-md text-[13px] font-bold border transition-all cursor-pointer ${
                          isFocused
                            ? 'text-white border-transparent'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-purple-300'
                        }`}
                        style={isFocused ? { backgroundColor: tr.color } : undefined}
                      >
                        <span className="font-mono mr-1">{tr.code}</span>
                        <span>{tr.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {mistakeProfile.topErrors.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[13px] font-bold text-rose-800 mr-1">Mã lỗi học sinh hay dính:</span>
                  {mistakeProfile.topErrors.slice(0, 5).map((err) => (
                    <span
                      key={err.code}
                      className="px-2 py-0.5 rounded-md text-[13px] font-bold bg-rose-50 text-rose-800 border border-rose-200 inline-flex items-center gap-1"
                    >
                      <span className="font-mono font-extrabold">{err.code}</span>
                      <span>{err.name}</span>
                      <span className="font-mono text-xs bg-rose-200/70 px-1 rounded">×{err.count}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {drillError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              ⚠️ {drillError}
            </div>
          )}

          {audioError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              ⚠️ {audioError}
            </div>
          )}

          {/* Drills List */}
          <div className="space-y-6">
            {drillsToDisplay.map((drill, dIdx) => {
              const userAns = selectedAnswers[drill.id];
              const isRevealed = revealedExplanations[drill.id];
              const isPlaying = playingDrillId === drill.id;
              const isLoadingAudio = loadingDrillId === drill.id;
              const isMultiSpeaker = (drill.transcriptSnippet.match(/\n/g) || []).length > 0 && /:/.test(drill.transcriptSnippet);

              return (
                <div
                  key={drill.id}
                  className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-xs space-y-5 transition-all hover:border-indigo-300"
                >
                  {/* Drill Header */}
                  <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-3 py-1 rounded-full text-sm font-black bg-indigo-100 text-indigo-800 border border-indigo-200 font-mono">
                        BÀI #{dIdx + 1}
                      </span>
                      {(drill.detectedTrapCodes && drill.detectedTrapCodes.length > 0) ? (
                        drill.detectedTrapCodes.map((code) => {
                          const meta = getListeningTrapMeta(code);
                          return (
                            <span
                              key={code}
                              className="px-2.5 py-1 rounded-lg text-sm font-bold text-white shadow-2xs inline-flex items-center gap-1"
                              style={{ backgroundColor: meta.color }}
                            >
                              <Target className="w-3 h-3" />
                              <span>{meta.code} · {meta.name}</span>
                            </span>
                          );
                        })
                      ) : drill.targetCuLua ? (
                        <span className="px-2.5 py-1 rounded-lg text-sm font-bold bg-purple-600 text-white">
                          🎯 {drill.targetCuLua}
                        </span>
                      ) : null}
                      <span className="px-3 py-1 rounded-lg text-sm font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        {drill.targetTrap}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg text-[13px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {isMultiSpeaker ? 'Hội thoại 2 giọng tự nhiên' : 'Độc thoại biểu cảm'}
                      </span>
                    </div>

                    <span className="text-sm font-bold text-slate-500">{drill.skillFocus}</span>
                  </div>

                  {/* Audio Player Card with Hidden Transcript */}
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handlePlayAudio(drill.id, drill.transcriptSnippet)}
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-md transition-all cursor-pointer ${
                            isPlaying
                              ? 'bg-rose-600 hover:bg-rose-700 text-white'
                              : isLoadingAudio
                              ? 'bg-indigo-400 text-white'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                          }`}
                          title={isPlaying ? 'Dừng phát' : 'Nghe audio hội thoại tự nhiên'}
                        >
                          {isLoadingAudio ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                          ) : isPlaying ? (
                            <Pause className="w-5 h-5" />
                          ) : (
                            <Play className="w-5 h-5 ml-0.5" />
                          )}
                        </button>

                        <div>
                          <div className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                            <span>
                              {isLoadingAudio
                                ? 'Đang khởi tạo giọng hội thoại tự nhiên...'
                                : isPlaying
                                ? 'Đang phát hội thoại thực tế...'
                                : 'Bấm Play để nghe giọng hội thoại tự nhiên'}
                            </span>
                            {isPlaying && (
                              <div className="flex items-center gap-0.5">
                                <span className="w-1 h-3 bg-indigo-600 rounded-full animate-bounce" />
                                <span className="w-1 h-5 bg-indigo-600 rounded-full animate-bounce [animation-delay:0.15s]" />
                                <span className="w-1 h-4 bg-indigo-600 rounded-full animate-bounce [animation-delay:0.3s]" />
                              </div>
                            )}
                          </div>
                          <p className="text-[13px] text-slate-500 mt-0.5">
                            Tốc độ: <strong className="font-mono text-indigo-700">{playbackRate}x</strong> · Ngữ điệu:{' '}
                            <strong className="text-slate-700 uppercase">{accentVoice}</strong> (Có ngắt nghỉ tự nhiên khi đính chính)
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setRevealedExplanations((prev) => ({
                            ...prev,
                            [drill.id]: !prev[drill.id],
                          }))
                        }
                        className="px-3.5 py-1.5 rounded-xl text-sm font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {isRevealed ? (
                          <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-amber-500" />
                        )}
                        <span>{isRevealed ? 'Ẩn Transcript' : 'Mở Khóa Transcript'}</span>
                      </button>
                    </div>

                    {isRevealed ? (
                      <div className="p-3.5 bg-white rounded-xl border border-indigo-200 text-sm sm:text-base text-slate-800 leading-relaxed font-sans animate-in fade-in duration-200">
                        <div className="text-[13px] font-bold text-indigo-700 uppercase tracking-wide mb-1 flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5" />
                          <span>Transcript Băng Ghi Âm:</span>
                        </div>
                        <p className="italic text-slate-700 whitespace-pre-line">{drill.transcriptSnippet}</p>
                      </div>
                    ) : (
                      <div
                        onClick={() => handlePlayAudio(drill.id, drill.transcriptSnippet)}
                        className="p-4 bg-slate-100/80 border border-dashed border-slate-300 rounded-xl text-center cursor-pointer hover:bg-slate-200/50 transition-all select-none"
                      >
                        <div className="flex items-center justify-center gap-2 text-sm font-bold text-slate-500">
                          <Lock className="w-4 h-4 text-amber-500" />
                          <span>
                            Transcript đang được ẩn để bạn luyện phản xạ tai nghe — Bấm nghe và chọn đáp án trước!
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Question Prompt */}
                  <div className="space-y-3">
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
                      {drill.question}
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {drill.options.map((opt, oIdx) => {
                        const isChosen = userAns === oIdx;
                        const isThisCorrect = oIdx === drill.correctIndex;

                        let btnStyle = 'bg-slate-50 hover:bg-indigo-50/60 border-slate-200 text-slate-800';
                        if (isRevealed) {
                          if (isThisCorrect) {
                            btnStyle =
                              'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold ring-2 ring-emerald-300';
                          } else if (isChosen && !isThisCorrect) {
                            btnStyle = 'bg-rose-50 border-rose-400 text-rose-950 font-bold ring-2 ring-rose-300';
                          } else {
                            btnStyle = 'bg-slate-50/50 border-slate-200 text-slate-400 opacity-60';
                          }
                        }

                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => handleSelectOption(drill.id, oIdx)}
                            className={`p-3.5 rounded-2xl border text-sm sm:text-base text-left transition-all flex items-start gap-2.5 cursor-pointer ${btnStyle}`}
                          >
                            <span className="font-mono font-bold shrink-0">{String.fromCharCode(65 + oIdx)}.</span>
                            <span className="flex-1">{opt.replace(/^[A-D]\.\s*/, '')}</span>
                            {isRevealed && isThisCorrect && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            {isRevealed && isChosen && !isThisCorrect && (
                              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Detailed Trap Explanation & Golden Rule */}
                  {isRevealed && (
                    <div className="space-y-3 pt-2 border-t border-slate-100 animate-in fade-in slide-in-from-top-2 duration-300">
                      <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-black text-amber-900 uppercase tracking-wide">
                          <ShieldAlert className="w-4 h-4 text-amber-600" />
                          <span>Vạch Trần Bẫy & Cơ Chế Đánh Lừa:</span>
                        </div>
                        <p className="text-[13.5px] sm:text-sm text-amber-950 leading-relaxed font-medium">
                          {drill.trapExplanation}
                        </p>
                      </div>

                      <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-black text-emerald-900 uppercase tracking-wide">
                          <Lightbulb className="w-4 h-4 text-emerald-600" />
                          <span>Khẩu Quyết Vàng 3 Giây Khi Nghe:</span>
                        </div>
                        <p className="text-[13.5px] sm:text-sm text-emerald-950 leading-relaxed font-bold">
                          {drill.ruleTakeaway}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== SUB-VIEW 2: SPRINT ROADMAP 8.0 ==================== */}
      {subView === 'roadmap' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Award className="w-5 h-5 text-indigo-600" />
                  <span>
                    Kế Hoạch Nước Rút {targetBand.toFixed(1)} Listening (4 Tuần Trọng Điểm)
                  </span>
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Mục tiêu đạt ≥ {requiredCorrect}/40 câu đúng trong phòng thi thật ({examDateLabel})
                </p>
              </div>

              <div className="px-4 py-2 rounded-2xl bg-indigo-50 border border-indigo-200 text-sm font-extrabold text-indigo-900">
                🎯 Target: {requiredCorrect}/40 (Band {targetBand.toFixed(1)})
              </div>
            </div>

            {/* 4-Week Roadmap Cards (clean L/F/P/S framing) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[13px] font-black bg-emerald-100 text-emerald-800 font-mono">
                    TUẦN 1
                  </span>
                  <span className="text-sm font-bold text-slate-500">Mục tiêu: 20/20 Part 1–2</span>
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Khóa Chặt Part 1 & 2: Diệt Bẫy Tự Đính Chính & Nhiễu Chính Tả
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Luyện phản xạ giữ tay khi nghe 'sorry / oh wait / let me check' để không đóng tư duy quá sớm. Kiểm soát chặt âm cuối, đuôi số nhiều -s/-es và chính tả ngày tháng.
                </p>
              </div>

              <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[13px] font-black bg-blue-100 text-blue-800 font-mono">
                    TUẦN 2
                  </span>
                  <span className="text-sm font-bold text-slate-500">Mục tiêu: 100% Map</span>
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Bẻ Gãy Bẫy Map / Plan Labelling & Xoay Chuyển Không Gian
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Đặt đầu bút lên điểm xuất phát ('You are here / Entrance'). Di chuyển từng bước theo chỉ dẫn rẽ trái/phải và loại bỏ mọi địa danh gắn cụm giả định ('You might think...').
                </p>
              </div>

              <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[13px] font-black bg-purple-100 text-purple-800 font-mono">
                    TUẦN 3
                  </span>
                  <span className="text-sm font-bold text-slate-500">Mục tiêu: Bắt đúng đồng thuận</span>
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Chinh Phục Part 3: Bắt Nhịp Đồng Thuận & Paraphrase Ý Kiến Đối Lập
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Tách bạch quan điểm ban đầu và kết luận chốt cuối cùng giữa hai người nói. Cảnh giác với bẫy lặp từ y hệt và cấu trúc nhượng bộ lịch sự ('Yes, but...').
                </p>
              </div>

              <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[13px] font-black bg-amber-100 text-amber-800 font-mono">
                    TUẦN 4
                  </span>
                  <span className="text-sm font-bold text-slate-500">Mục tiêu: Tốc độ 1.15x</span>
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Làm Chủ Part 4 Bài Giảng Học Thuật & Quản Lý Nhịp Chuyển Câu
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Bám theo từ khóa chuyển ý ('Now turning to...', 'A key factor is...'). Không dừng lại cố dịch câu đã qua để tránh hiệu ứng quá tải trí nhớ âm vị làm rớt dây chuyền câu kế.
                </p>
              </div>
            </div>

            {/* Practical Reflex Checklist */}
            <div className="border border-indigo-200 rounded-2xl p-5 bg-indigo-50/50 space-y-3">
              <h4 className="text-sm font-black text-indigo-950 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                <span>Quy Tắc 3 Giây Vàng Trong Phòng Thi Thực Tế</span>
              </h4>
              <ul className="text-sm text-indigo-950 space-y-2 list-disc list-inside font-medium leading-relaxed">
                <li>
                  <strong>Tận dụng 30-45 giây đọc trước:</strong> Khoanh tròn giới hạn số từ (NO MORE THAN ONE WORD AND/OR A NUMBER) và dự đoán sẵn từ loại cần điền.
                </li>
                <li>
                  <strong>Bẫy từ đính chính:</strong> Không chốt đáp án đầu tiên nếu giọng người nói có nhịp ngập ngừng ('well...', 'I thought...', 'sorry').
                </li>
                <li>
                  <strong>Kiểm tra thì động từ:</strong> Phân biệt rõ hành động đã xảy ra, bị trì hoãn hay sẽ thực hiện tiếp theo.
                </li>
                <li>
                  <strong>Kiểm tra ghép nghĩa ngược:</strong> Đọc nhẩm từ vừa điền đặt vào khung câu hỏi xem có hợp ngữ pháp và nghĩa thực tế hay không.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
