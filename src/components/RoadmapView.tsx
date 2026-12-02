import React, { useState } from 'react';
import {
  IELTSTest,
  UserProfile,
  calculateAcademicReadingBand,
  getErrorTypeMeta,
  formatExamDate,
  daysUntilExam,
  getRequiredCorrectForBand,
  getTargetBand,
} from '../types';
import {
  Clock,
  Zap,
  Calendar,
  Flame,
  Sparkles,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
  RotateCcw,
  Lightbulb,
  ShieldAlert,
  Loader2,
  Compass,
} from 'lucide-react';

interface Props {
  tests?: IELTSTest[];
  profile?: UserProfile | null;
}

interface MindsetDrill {
  id: string;
  targetTrap: string;
  skillFocus: string;
  passageExcerpt: string;
  question: string;
  options: string[];
  correctIndex: number;
  trapExplanation: string;
  ruleTakeaway: string;
}

export const RoadmapView: React.FC<Props> = ({ tests = [], profile }) => {
  const [activeSubTab, setActiveSubTab] = useState<'mindset' | 'roadmap'>('mindset');

  // AI-generated drill state
  const [aiDrills, setAiDrills] = useState<MindsetDrill[] | null>(null);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiDrillTitle, setAiDrillTitle] = useState<string>('');

  // Built-in Benchmark Drills targeting Examiner mindset & self-audit verification
  const defaultDrills: MindsetDrill[] = [
    {
      id: 'drill-e3-subject',
      targetTrap: 'Bẫy Hoán Đổi Chủ Thể & Mồi Từ Khóa',
      skillFocus: 'Kiểm chứng Chủ ngữ thực hiện động từ cốt lõi trước khi chọn danh từ gần từ khóa',
      passageExcerpt:
        'During the 1630s frenzy known as Tulipmania, florists prominently displayed exotic bulb varieties in municipal taverns to entice wealthy visitors. However, it was speculative investors from Amsterdam who rapidly drove up bulb contracts to unprecedented valuations before the sudden market collapse.',
      question:
        'Theo văn bản, chủ thể nào trực tiếp đẩy giá hợp đồng hoa tulip lên mức đỉnh điểm?',
      options: [
        'A. Municipal tavern owners',
        'B. Florists',
        'C. Speculative investors from Amsterdam',
        'D. Wealthy visitors',
      ],
      correctIndex: 2,
      trapExplanation:
        'Người ra đề cố tình đặt "florists" ngay cạnh từ khóa "Tulipmania" để tạo cảm giác an tâm giả tạo khi bạn đọc lướt. Tuy nhiên, hành động gắn với "florists" chỉ là "displayed" (trưng bày), còn chủ thể trực tiếp thực hiện hành động đẩy giá ("drove up bulb contracts") trong mệnh đề nhấn mạnh là "speculative investors from Amsterdam".',
      ruleTakeaway:
        'Phép thử Người Ra Đề: Khớp được từ khóa vùng thông tin xong, tự đặt câu hỏi kiểm chứng "Ai là chủ ngữ đứng trước động từ cốt lõi của câu hỏi?" — tuyệt đối không điền danh từ đứng gần từ khóa nhất.',
    },
    {
      id: 'drill-l2-tfng',
      targetTrap: 'Bẫy Suy Luận Ngoài Văn Bản & Hư Từ Tuyệt Đối',
      skillFocus: 'Tách bạch phạm vi chứng cứ văn bản khỏi suy diễn logic đời thường',
      passageExcerpt:
        "Dr. Thorne's archaeological team uncovered fragmented bronze navigational instruments dating back to the late Iron Age, which strongly indicates that this coastal trading post maintained active maritime exchanges with Mediterranean communities.",
      question:
        'Xác định tính đúng đắn của phát biểu: "Dr. Thorne proved that all early settlements along the entire coastline engaged in maritime trade throughout the Iron Age."',
      options: [
        'A. TRUE',
        'B. FALSE',
        'C. NOT GIVEN',
        'D. Không đủ dữ kiện câu hỏi',
      ],
      correctIndex: 2,
      trapExplanation:
        'Để bẫy người đọc dùng kiến thức nền suy diễn, người ra đề đã nâng phạm vi câu hỏi lên mức tuyệt đối ("all early settlements", "entire coastline", "throughout the Iron Age"), trong khi bài đọc chỉ xác nhận cho một điểm duy nhất ("this coastal trading post") vào giai đoạn cuối ("late Iron Age"). Văn bản không phủ nhận các khu vực khác nhưng cũng giữ im lặng hoàn toàn.',
      ruleTakeaway:
        'Phép thử Người Ra Đề: Tự đặt câu hỏi phản chứng — "Nếu có những ngôi làng khác dọc bờ biển không giao thương, đoạn văn có câu nào mâu thuẫn với giả thuyết đó không?" Khi bài không bác bỏ cũng không xác nhận phạm vi mở rộng -> buộc chọn NOT GIVEN.',
    },
    {
      id: 'drill-e8-heading',
      targetTrap: 'Bẫy Khái Quát Hóa Từ Ví Dụ & Mệnh Đề Nhượng Bộ',
      skillFocus: 'Tổng hợp khái niệm khái quát từ các hành động cụ thể và tách mệnh đề nhượng bộ',
      passageExcerpt:
        "While the installation of automated sorting conveyors trimmed initial labor expenditure by 12%, it was the comprehensive overhaul of procurement software and the re-engineering of vendor contracts that fundamentally rescued the enterprise from imminent bankruptcy and restored long-term operating margins.",
      question:
        'Heading nào khái quát chuẩn xác nhất nội dung cốt lõi của đoạn văn trên?',
      options: [
        'A. The immediate financial savings from robotic sorting systems',
        'B. The challenges of implementing modern inventory software',
        'C. Comprehensive systemic reforms driving corporate financial turnaround',
        'D. Why traditional labor expenditure remains problematic',
      ],
      correctIndex: 2,
      trapExplanation:
        'Người ra đề gài hai lớp bẫy: Phương án A trích nguyên từ khóa quen thuộc ("labor expenditure 12%") nằm trong mệnh đề nhượng bộ "While..." để đánh lạc hướng, còn phương án đúng C biến chuỗi hành động cụ thể ("overhaul of procurement software + re-engineering of vendor contracts") thành khái niệm khái quát ("systemic reforms") khiến người chỉ tìm từ giống hệt bị điểm mù từ vựng.',
      ruleTakeaway:
        'Phép thử Người Ra Đề: Gạch bỏ phần nằm sau "While/Although", gom các hành động cụ thể ở mệnh đề chính thành một danh từ khái quát (ví dụ: cải cách hệ thống) rồi mới đối chiếu sang danh sách Headings.',
    },
  ];

  // Current active drills list
  const activeDrills = aiDrills || defaultDrills;

  // User answers tracking: { [drillId]: selectedIndex }
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [completedDrillCount, setCompletedDrillCount] = useState<number>(0);

  // Collect mistake statistics from user's tests
  const allUserQuestions = tests.flatMap((t) => t.questions || []);
  const errorFrequency: Record<string, number> = {};
  const userCollectedLessons: string[] = [];

  allUserQuestions.forEach((q) => {
    Object.keys(q.errors || {}).forEach((code) => {
      errorFrequency[code] = (errorFrequency[code] || 0) + 1;
    });
    if (q.lesson && !userCollectedLessons.includes(q.lesson)) {
      userCollectedLessons.push(q.lesson);
    }
    if (q.coachFeedback && !userCollectedLessons.includes(q.coachFeedback)) {
      userCollectedLessons.push(q.coachFeedback);
    }
  });

  const sortedWeaknesses = Object.entries(errorFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([code, count]) => {
      const def = getErrorTypeMeta(code);
      return { code, count, name: def.name, desc: def.desc };
    });

  // Cá nhân hóa theo hồ sơ tài khoản.
  const targetBand = getTargetBand(profile);
  const scoredTests = tests.filter((t) => !t.isDraft && t.total > 0);
  const scoredCorrect = scoredTests.reduce((sum, t) => sum + t.correct, 0);
  const scoredTotal = scoredTests.reduce((sum, t) => sum + t.total, 0);
  const measuredBand =
    scoredTotal > 0
      ? Number(calculateAcademicReadingBand(Math.round((scoredCorrect / scoredTotal) * 40), 40))
      : null;
  const currentBand =
    measuredBand ?? (profile?.currentBand && profile.currentBand > 0 ? profile.currentBand : 7);
  const examDateLabel = formatExamDate(profile?.examDate);
  const requiredCorrect = getRequiredCorrectForBand(targetBand);
  const remainingDays = daysUntilExam(profile?.examDate);
  const totalWeeks = Math.max(1, Math.min(12, Math.ceil(remainingDays / 7) || 7));

  // Dạng câu hỏi gây mất điểm nhiều nhất của riêng user này.
  const typeFrequency: Record<string, number> = {};
  allUserQuestions.forEach((q) => {
    if (q.type) typeFrequency[q.type] = (typeFrequency[q.type] || 0) + 1;
  });
  const topTypes = Object.entries(typeFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([type]) => type);

  // Handle drill answer selection
  const handleSelectAnswer = (drillId: string, optionIndex: number) => {
    if (selectedAnswers[drillId] !== undefined) return; // already answered
    const nextAnswers = { ...selectedAnswers, [drillId]: optionIndex };
    setSelectedAnswers(nextAnswers);
    setCompletedDrillCount(Object.keys(nextAnswers).length);
  };

  const handleResetDrills = () => {
    setSelectedAnswers({});
    setCompletedDrillCount(0);
  };

  // Generate dynamic AI Mindset Drill from user's actual mistakes
  const handleGenerateAiDrill = async () => {
    setIsGeneratingAi(true);
    try {
      const topCodes = sortedWeaknesses.map((w) => w.code);
      const sampleMistakes = allUserQuestions.slice(0, 6).map((q) => ({
        num: q.num,
        type: q.type,
        qText: q.qText,
        pText: q.pText,
        userAns: q.userAns,
        correctAns: q.correctAns,
        errors: q.errors,
        analysis: q.analysis,
        lesson: q.lesson,
        coachFeedback: q.coachFeedback,
      }));

      const res = await fetch('/api/gemini/generate-mindset-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: {
            targetBand,
            currentBand,
            examDate: profile?.examDate,
            displayName: profile?.displayName,
          },
          mistakesData: sampleMistakes,
          topErrors: topCodes.length > 0 ? topCodes : ['E1', 'E3', 'L2'],
        }),
      });

      const data = await res.json();
      if (data.success && data.data?.drills && data.data.drills.length > 0) {
        setAiDrills(data.data.drills);
        setAiDrillTitle(data.data.title || 'Thử Thách Khắc Chế Bẫy Tư Duy Cá Nhân Hóa');
        handleResetDrills();
      }
    } catch (err) {
      console.error('Failed to generate AI drill:', err);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const fmtDay = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const today = new Date();

  const sprintWeeks = Array.from({ length: totalWeeks }, (_, i) => {
    const week = i + 1;
    const start = new Date(today);
    start.setDate(today.getDate() + i * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const isFinal = week === totalWeeks;
    const weakness = sortedWeaknesses.length > 0 ? sortedWeaknesses[i % sortedWeaknesses.length] : null;
    const focus = isFinal
      ? ['Full Test Simulation', 'Ôn lại Thư viện câu sai & Flashcard cá nhân']
      : topTypes.length > 0
      ? topTypes
      : ['True/False/Not Given', 'Matching Headings'];
    const minCorrect = Math.max(
      1,
      Math.round(requiredCorrect * (0.8 + (0.2 * week) / totalWeeks))
    );
    const projected = Math.min(
      40,
      Math.round(requiredCorrect - Math.max(0, targetBand - currentBand) * ((totalWeeks - week) / totalWeeks))
    );

    return {
      week,
      range: `${fmtDay(start)} – ${fmtDay(end)}`,
      title: weakness
        ? `Tuần ${week}: Khắc chế ${weakness.name}`
        : `Tuần ${week}: Củng cố nền tảng phản xạ`,
      goal: weakness
        ? `Giảm tần suất lỗi "${weakness.name}" — đang xuất hiện ${weakness.count} câu trong thư viện lỗi của riêng bạn.`
        : `Xây dựng thói quen kiểm chứng ngược để tiến tới band ${targetBand.toFixed(1)}.`,
      focus,
      rules: [
        weakness
          ? `Đối chiếu trực tiếp ${weakness.count} câu từng mắc bẫy "${weakness.name}": ${weakness.desc}`
          : 'Đọc câu hỏi, xác định trục Chủ thể – Hành động – Phạm vi trước khi đối chiếu bài đọc.',
        `Mỗi bài luyện đặt mục tiêu tối thiểu ${minCorrect}/40 câu đúng.`,
        isFinal
          ? 'Giữ nhịp làm bài, không đổi đáp án khi đã có dẫn chứng văn bản rõ ràng.'
          : 'Quá 90 giây chưa định vị vùng thông tin thì đánh dấu và chuyển câu ngay.',
      ],
      targetScore: `≈ ${projected}/40 (hướng tới Band ${targetBand.toFixed(1)})`,
    };
  });

  return (
    <div className="roadmap-layout max-w-5xl mx-auto space-y-5 pb-12">
      {/* Target & Countdown Banner */}
      <div className="roadmap-goal-frame ui-hero ui-hero--amber bg-gradient-to-r from-blue-50 via-indigo-50 to-white border border-blue-200 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200 mb-2">
              <Flame className="w-3.5 h-3.5 text-amber-600" />
              <span>
                Nước Rút Bứt Phá {currentBand.toFixed(1)} → {targetBand.toFixed(1)}+ (Mục Tiêu Thi:{' '}
                {examDateLabel})
              </span>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Phòng Luyện Tư Duy Phản Xạ & Lộ Trình Nước Rút
            </h2>
            <p className="text-xs text-slate-600 mt-1 font-medium">
              Lộ trình được dựng từ chính kết quả làm bài và lỗi sai của bạn: mục tiêu band {targetBand.toFixed(1)} tương đương tối thiểu {requiredCorrect}/40 câu đúng.
            </p>
          </div>

          <div className="ui-stat ui-stat--target bg-white border border-slate-200 rounded-xl p-3.5 text-center shrink-0 shadow-2xs">
            <div className="text-[10px] text-slate-500 font-bold uppercase">
              Chỉ Tiêu Band {targetBand.toFixed(1)}+
            </div>
            <div className="text-2xl font-black text-blue-700 font-mono">≥ {requiredCorrect} / 40</div>
            <div className="text-[11px] text-emerald-700 font-bold">
              Tối đa {Math.max(0, 40 - requiredCorrect)} câu sai
            </div>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="ui-subtabs flex items-center gap-2 mt-5 border-t border-blue-100 pt-4">
          <button
            type="button"
            onClick={() => setActiveSubTab('mindset')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeSubTab === 'mindset'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 hover:bg-blue-50 border border-slate-200'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>Phòng Luyện Tư Duy Phản Xạ (Khắc chế bẫy)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('roadmap')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeSubTab === 'roadmap'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 hover:bg-blue-50 border border-slate-200'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Kế Hoạch {totalWeeks} Tuần Chiến Lược</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* SUBTAB 1: PHÒNG LUYỆN TƯ DUY PHẢN XẠ (MINDSET ARENA)     */}
      {/* ======================================================== */}
      {activeSubTab === 'mindset' && (
        <div className="roadmap-mindset-stack space-y-6 animate-in fade-in duration-200">
          {/* Top Weakness Radar based on user's mistakes */}
          <div className="roadmap-radar-frame bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Radar Lỗ Hổng Tư Duy Của Riêng Bạn (Dựa trên {allUserQuestions.length} câu đã sửa)
                </h3>
              </div>

              {allUserQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerateAiDrill}
                  disabled={isGeneratingAi}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isGeneratingAi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>{isGeneratingAi ? 'Đang tạo bài tập tư duy...' : '⚡ AI Tạo Bài Tập Từ Lỗi Tôi Hay Sai'}</span>
                </button>
              )}
            </div>

            {sortedWeaknesses.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                Bạn chưa lưu đề nào hoặc chưa có câu sai. Hãy thử sức ngay với các <strong>Thử Thách Phản Xạ Chuẩn Cambridge</strong> dưới đây để rèn luyện thói quen tư duy Band 8.0!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {sortedWeaknesses.map((w, idx) => (
                  <div key={w.code} className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
                    <div className="flex items-center justify-between text-xs font-bold mb-1">
                      <span className="font-mono text-rose-700 bg-white px-2 py-0.5 rounded border border-rose-300">
                        {w.code} · Top {idx + 1}
                      </span>
                      <span className="text-rose-800">{w.count} câu sai</span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 mb-1">{w.name}</div>
                    <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">{w.desc}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Drill Arena Header */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-500" />
                <span>{aiDrillTitle || 'Thử Thách Luyện Phản Xạ Tư Duy Nhanh (Mindset Drills)'}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Đọc đoạn văn ngắn, phân biệt chủ thể, bóc trần paraphrase và loại bỏ distractor trong 3 giây.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                Đã hoàn thành: {completedDrillCount} / {activeDrills.length}
              </span>
              {completedDrillCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetDrills}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title="Làm lại từ đầu"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Mindset Drills List */}
          <div className="space-y-5">
            {activeDrills.map((drill, drillIdx) => {
              const selectedIdx = selectedAnswers[drill.id];
              const isAnswered = selectedIdx !== undefined;
              const isCorrect = isAnswered && selectedIdx === drill.correctIndex;

              return (
                <div
                  key={drill.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs transition-all space-y-4"
                >
                  {/* Drill Header */}
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-blue-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                        #{drillIdx + 1}
                      </span>
                      <span className="text-xs font-extrabold text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded border border-blue-200 font-mono">
                        {drill.targetTrap}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-500 italic">
                      Trọng tâm: {drill.skillFocus}
                    </span>
                  </div>

                  {/* Passage Excerpt */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 leading-relaxed font-sans">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">
                      📖 Đoạn trích tình huống Reading:
                    </span>
                    <p className="italic text-slate-700">"{drill.passageExcerpt}"</p>
                  </div>

                  {/* Question */}
                  <div className="text-sm font-bold text-slate-900 leading-snug">
                    <span className="text-blue-700 mr-1.5">❓ Thử thách tư duy:</span>
                    {drill.question}
                  </div>

                  {/* Options */}
                  <div className="space-y-2">
                    {drill.options.map((opt, optIdx) => {
                      let btnStyle = 'bg-slate-50/70 border-slate-200 hover:border-blue-400 text-slate-800';

                      if (isAnswered) {
                        if (optIdx === drill.correctIndex) {
                          btnStyle = 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold ring-1 ring-emerald-500';
                        } else if (optIdx === selectedIdx) {
                          btnStyle = 'bg-rose-50 border-rose-500 text-rose-950 font-medium line-through';
                        } else {
                          btnStyle = 'bg-slate-50 border-slate-200 text-slate-400 opacity-60';
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => handleSelectAnswer(drill.id, optIdx)}
                          disabled={isAnswered}
                          className={`w-full text-left p-3 rounded-xl border text-xs transition-all flex items-start justify-between gap-2.5 cursor-pointer disabled:cursor-default ${btnStyle}`}
                        >
                          <span className="leading-relaxed">{opt}</span>
                          {isAnswered && optIdx === drill.correctIndex && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                          {isAnswered && optIdx === selectedIdx && optIdx !== drill.correctIndex && (
                            <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Explanation & Golden Rule reveal on answer */}
                  {isAnswered && (
                    <div className="space-y-3 pt-3 border-t border-slate-100 animate-in fade-in duration-200">
                      <div
                        className={`p-3.5 rounded-xl text-xs leading-relaxed border ${
                          isCorrect
                            ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                            : 'bg-rose-50/70 border-rose-300 text-rose-950'
                        }`}
                      >
                        <div className="font-bold mb-1 flex items-center gap-1.5">
                          {isCorrect ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span className="text-emerald-800">Chuẩn xác! Bạn đã bắt đúng bản chất câu hỏi.</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-4 h-4 text-rose-600" />
                              <span className="text-rose-800">Chưa chuẩn xác! Bạn đã bị mắc bẫy đánh lạc hướng.</span>
                            </>
                          )}
                        </div>
                        <p className="text-slate-800 whitespace-pre-wrap">{drill.trapExplanation}</p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed font-medium">
                        <strong className="text-amber-900 block mb-1 flex items-center gap-1.5 font-bold">
                          <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                          Bài Học Phản Xạ Cốt Lõi:
                        </strong>
                        <p className="text-slate-800">{drill.ruleTakeaway}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SUBTAB 2: KẾ HOẠCH 7 TUẦN CHIẾN LƯỢC                     */}
      {/* ======================================================== */}
      {activeSubTab === 'roadmap' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Pacing Strategy Box */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h3 className="text-base font-bold text-slate-900 mb-2 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Chiến Thuật Phân Bổ Thời Gian 60 Phút Chuẩn Thi Thật</span>
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Tuyệt đối không chia đều 20 - 20 - 20 phút! Áp dụng công thức vàng 16 - 19 - 22 - 3 phút:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-bold text-slate-600">Passage 1</div>
                <div className="text-xl font-extrabold text-emerald-600 font-mono mt-1">15 – 16 phút</div>
                <div className="text-[11px] text-slate-500 mt-1">Chỉ tiêu: Ăn chắc 12-13/13 câu</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-bold text-slate-600">Passage 2</div>
                <div className="text-xl font-extrabold text-blue-600 font-mono mt-1">18 – 19 phút</div>
                <div className="text-[11px] text-slate-500 mt-1">Chỉ tiêu: Đúng 11-12/13 câu</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-bold text-slate-600">Passage 3</div>
                <div className="text-xl font-extrabold text-amber-600 font-mono mt-1">21 – 22 phút</div>
                <div className="text-[11px] text-slate-500 mt-1">Chỉ tiêu: Đúng 11-12/14 câu</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-bold text-slate-600">Dò lại & Kiểm tra</div>
                <div className="text-xl font-extrabold text-rose-600 font-mono mt-1">3 – 4 phút</div>
                <div className="text-[11px] text-slate-500 mt-1">Kiểm tra chính tả, số ít/nhiều</div>
              </div>
            </div>

            <div className="mt-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Quy tắc Sống Còn:</strong> Nếu đọc 1 câu quá 90 giây mà chưa tìm thấy vùng thông tin, hãy khoanh tròn số câu, chọn 1 phương án khả quan nhất và <em>nhảy sang câu tiếp theo ngay lập tức</em>!
              </span>
            </div>
          </div>

          {/* 7-Week Sprint Roadmap */}
          <div className="space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-600" />
              <span>Lộ Trình Từng Tuần Đến Ngày Thi ({examDateLabel})</span>
            </h3>

            <div className="space-y-3">
              {sprintWeeks.map((w) => (
                <div
                  key={w.week}
                  className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-all shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5 mb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center font-mono shrink-0">
                        W{w.week}
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">{w.title}</h4>
                        <span className="text-[11px] text-slate-500">{w.range}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-xs font-mono font-bold text-blue-700 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200">
                        Chỉ tiêu: {w.targetScore}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 mb-2">
                    <strong className="text-blue-700">Mục tiêu:</strong> {w.goal}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] font-bold text-slate-600 mb-1">Dạng bài trọng tâm:</div>
                      <div className="flex flex-wrap gap-1">
                        {w.focus.map((f, i) => (
                          <span key={i} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white text-slate-700 border border-slate-200 shadow-2xs">
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] font-bold text-slate-600 mb-1">Khẩu quyết phản xạ:</div>
                      <ul className="text-[11px] text-slate-700 space-y-1 list-disc list-inside">
                        {w.rules.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
