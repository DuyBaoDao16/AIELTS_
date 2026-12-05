import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Circle,
  Clock3,
  FileText,
  Image as ImageIcon,
  Lightbulb,
  PenLine,
  Target,
  TrendingUp,
} from 'lucide-react';
import { UserProfile, daysUntilExam, formatExamDate, getTargetBand } from '../../types';
import { WritingTest } from '../../writingTypes';

interface Props {
  tests: WritingTest[];
  profile?: UserProfile | null;
  onGoWorkspace: () => void;
}

const CHECKLIST_KEY = 'aielts_writing_roadmap_checklist_v1';

const CHECKLIST_ITEMS = [
  'Hoàn thành ít nhất 2 bài Task 1 có overview rõ ràng.',
  'Viết ít nhất 2 bài Task 2 đủ 250 từ với position nhất quán.',
  'Học và dùng lại 20 cụm từ học thuật cho Writing.',
  'Tự chấm 1 bài theo 4 tiêu chí trong mục Ước Lượng Điểm.',
  'Đọc lại lỗi cũ và sửa 3 lỗi lặp lại nhiều nhất.',
];

const PLAN = [
  {
    week: 'Tuần 1',
    tag: 'Task 1',
    title: 'Nắm khung Overview & ngôn ngữ so sánh',
    goal: 'Nhìn biểu đồ trong 3 phút và viết được overview 2 câu.',
    drills: ['Phân biệt số liệu tăng/giảm/ổn định', 'Luyện cấu trúc "Overall, ..."', 'So sánh 2 nhóm số liệu nổi bật'],
    icon: ImageIcon,
    color: '#2f5fe8',
  },
  {
    week: 'Tuần 2',
    tag: 'Task 2',
    title: 'Introduction & Thesis statement',
    goal: 'Mở bài 2 câu: paraphrase đề + nêu position rõ ràng.',
    drills: ['Paraphrase 10 đề Task 2', 'Viết 5 thesis cho dạng Opinion', 'Tránh copy nguyên văn đề bài'],
    icon: PenLine,
    color: '#7c3aed',
  },
  {
    week: 'Tuần 3',
    tag: 'Task 2',
    title: 'Body paragraph theo PEEL',
    goal: 'Mỗi đoạn có Point – Explain – Example – Link rõ ràng.',
    drills: ['Viết 6 topic sentence', 'Phát triển ý bằng ví dụ cụ thể', 'Kiểm tra tính nhất quán của lập luận'],
    icon: FileText,
    color: '#0891b2',
  },
  {
    week: 'Tuần 4',
    tag: 'Lexical',
    title: 'Từ vựng theo chủ đề & collocation',
    goal: 'Dùng đúng 15 cụm từ học thuật thay vì từ đơn lẻ.',
    drills: ['Gom từ theo 5 chủ đề hay gặp', 'Sửa lỗi collocation', 'Tránh lặp từ trong cùng đoạn'],
    icon: Lightbulb,
    color: '#d97706',
  },
  {
    week: 'Tuần 5',
    tag: 'Grammar',
    title: 'Đa dạng cấu trúc & kiểm soát lỗi',
    goal: 'Giảm lỗi câu phức và dùng đúng mệnh đề quan hệ.',
    drills: ['Luyện câu điều kiện & mệnh đề quan hệ', 'Sửa 20 lỗi ngữ pháp thường gặp', 'Đọc lại bài với checklist 5 điểm'],
    icon: TrendingUp,
    color: '#0b8f64',
  },
  {
    week: 'Tuần 6',
    tag: 'Mock',
    title: 'Viết đúng giờ & tự đánh giá',
    goal: 'Hoàn thành Task 1 trong 20 phút, Task 2 trong 40 phút.',
    drills: ['Làm 1 đề full Writing', 'Tự chấm 4 tiêu chí', 'Ghi lại 3 điều cần sửa cho tuần sau'],
    icon: Clock3,
    color: '#e11d48',
  },
];

function readChecklist(): number[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => Number.isInteger(item)) : [];
  } catch {
    return [];
  }
}

export const WritingRoadmapView: React.FC<Props> = ({ tests, profile, onGoWorkspace }) => {
  const [completed, setCompleted] = useState<number[]>(readChecklist);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify(completed));
    } catch {
      // localStorage đầy hoặc bị chặn: bỏ qua, checklist vẫn dùng trong phiên hiện tại.
    }
  }, [completed]);

  const targetBand = getTargetBand(profile);
  const daysLeft = daysUntilExam(profile?.examDate);
  const examDateLabel = profile?.examDate ? formatExamDate(profile.examDate) : 'chưa đặt';
  const completion = Math.round((completed.length / CHECKLIST_ITEMS.length) * 100);
  const savedTests = tests.filter((test) => !test.isDraft).length;

  const toggleItem = (index: number) => {
    setCompleted((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index]
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-12">
      <section className="overflow-hidden rounded-2xl border border-cyan-200 bg-gradient-to-r from-cyan-50 via-sky-50 to-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-100 px-3 py-1 text-[11px] font-extrabold text-cyan-800">
              <CalendarDays className="h-3.5 w-3.5" />
              Lộ trình Writing cá nhân hóa
            </span>
            <h2 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Kế hoạch từng tuần tới band {targetBand.toFixed(1)}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
              Ưu tiên Task 1, Task 2 và 4 tiêu chí chấm thi. Ngày thi: <strong>{examDateLabel}</strong>
              {profile?.examDate ? ` · còn ${daysLeft} ngày` : ' · hãy cập nhật ngày thi trong hồ sơ'}.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoWorkspace}
            className="dm-btn dm-btn-primary shrink-0 px-5 py-3 text-sm font-black"
          >
            <PenLine className="h-4 w-4" />
            <span>Luyện viết ngay</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            MỤC TIÊU
            <Target className="h-4 w-4 text-cyan-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-cyan-700">{targetBand.toFixed(1)}</div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">Band Writing</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            CÒN LẠI
            <CalendarDays className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-blue-700">
            {profile?.examDate ? daysLeft : '–'}
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">Ngày tới kỳ thi</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            BÀI ĐÃ LƯU
            <FileText className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-emerald-700">{savedTests}</div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">/ {tests.length} bài Writing</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            CHECKLIST
            <Check className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-amber-700">{completion}%</div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${completion}%` }} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Lộ trình 6 tuần</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Đi theo thứ tự, mỗi tuần chỉ cần hoàn thành mục tiêu chính.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {PLAN.map((phase, index) => {
              const Icon = phase.icon;
              return (
                <article
                  key={phase.week}
                  className="relative rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 pl-4"
                  style={{ borderLeft: `4px solid ${phase.color}` }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center rounded-lg px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide"
                      style={{ background: `${phase.color}14`, color: phase.color }}
                    >
                      {phase.week}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-extrabold text-slate-600">
                      <Icon className="h-3 w-3" />
                      {phase.tag}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">Bước {index + 1}/6</span>
                  </div>
                  <h4 className="mt-2 text-sm font-extrabold text-slate-900">{phase.title}</h4>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{phase.goal}</p>
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500">
                    {phase.drills.map((drill) => (
                      <li key={drill} className="inline-flex items-center gap-1.5">
                        <span className="h-1 w-1 rounded-full bg-slate-400" />
                        {drill}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h3 className="text-base font-extrabold text-slate-900">Checklist tiến bộ</h3>
            <p className="mt-0.5 text-xs text-slate-500">Đánh dấu khi bạn đã hoàn thành.</p>
            <div className="mt-3 space-y-2">
              {CHECKLIST_ITEMS.map((item, index) => {
                const checked = completed.includes(index);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(index)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs leading-relaxed transition ${
                      checked
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {checked ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span className={checked ? 'font-semibold line-through decoration-emerald-400' : ''}>
                      {item}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-5 w-5 text-amber-600" />
              <h3 className="text-sm font-extrabold text-amber-950">Nguyên tắc vàng</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-amber-900">
              Đừng viết thêm thật nhiều đề. Hãy viết ít hơn, nhưng mỗi bài đều được chấm theo 4 tiêu chí và
              sửa đúng 3 lỗi lặp lại trước khi sang bài tiếp theo.
            </p>
            <button
              type="button"
              onClick={onGoWorkspace}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900 underline decoration-amber-400 underline-offset-4 hover:text-amber-700"
            >
              Mở workspace Writing
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-blue-600" />
            <h3 className="text-sm font-extrabold text-slate-900">Khung Task 1</h3>
          </div>
          <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
            <li><b>1. Introduction:</b> paraphrase đề và nêu loại biểu đồ.</li>
            <li><b>2. Overview:</b> 2 xu hướng/đặc điểm nổi bật nhất, không đưa số liệu vụn.</li>
            <li><b>3. Body 1:</b> nhóm số liệu thứ nhất, so sánh có chọn lọc.</li>
            <li><b>4. Body 2:</b> nhóm còn lại, nêu điểm tương phản rõ ràng.</li>
          </ol>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-2">
            <PenLine className="h-5 w-5 text-violet-600" />
            <h3 className="text-sm font-extrabold text-slate-900">Khung Task 2</h3>
          </div>
          <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
            <li><b>1. Introduction:</b> paraphrase đề + thesis trả lời trực tiếp câu hỏi.</li>
            <li><b>2. Body 1:</b> lý do/ ví dụ thứ nhất theo PEEL.</li>
            <li><b>3. Body 2:</b> lý do/ ví dụ thứ hai, có thể nhượng bộ và phản biện.</li>
            <li><b>4. Conclusion:</b> khẳng định lại position, không thêm ý mới.</li>
          </ol>
        </div>
      </section>
    </div>
  );
};

export default WritingRoadmapView;
