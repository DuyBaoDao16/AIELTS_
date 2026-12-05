import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Info,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { UserProfile, getTargetBand } from '../../types';
import {
  WRITING_BAND_OPTIONS,
  WRITING_CRITERIA,
  WritingCriteriaScores,
  WritingTest,
  averageWritingCriteria,
  calculateWritingBand,
  defaultWritingCriteriaScores,
  getWritingStats,
} from '../../writingTypes';

interface Props {
  tests: WritingTest[];
  profile?: UserProfile | null;
  onGoWorkspace: () => void;
}

const bandText = (value: number) => value.toFixed(1);

export const WritingEstimatorView: React.FC<Props> = ({ tests, profile, onGoWorkspace }) => {
  const [task1Scores, setTask1Scores] = useState<WritingCriteriaScores>(() => defaultWritingCriteriaScores(6));
  const [task2Scores, setTask2Scores] = useState<WritingCriteriaScores>(() => defaultWritingCriteriaScores(6));

  const targetBand = getTargetBand(profile);
  const task1Band = averageWritingCriteria(task1Scores);
  const task2Band = averageWritingCriteria(task2Scores);
  const overallBand = useMemo(() => calculateWritingBand(task1Scores, task2Scores), [task1Scores, task2Scores]);
  const gap = Math.max(0, targetBand - overallBand);

  const latestTest = tests[0];
  const latestStats = latestTest ? getWritingStats(latestTest) : null;

  const updateScore = (
    task: 'task1' | 'task2',
    key: keyof WritingCriteriaScores,
    value: number
  ) => {
    const setter = task === 'task1' ? setTask1Scores : setTask2Scores;
    setter((prev) => ({ ...prev, [key]: value }));
  };

  const resetScores = () => {
    setTask1Scores(defaultWritingCriteriaScores(6));
    setTask2Scores(defaultWritingCriteriaScores(6));
  };

  const renderCriteriaCard = (task: 'task1' | 'task2') => {
    const scores = task === 'task1' ? task1Scores : task2Scores;
    const taskBand = task === 'task1' ? task1Band : task2Band;
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {task === 'task1' ? 'Task 1' : 'Task 2'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {task === 'task1' ? 'Trọng số 1/3 band tổng' : 'Trọng số 2/3 band tổng'}
            </p>
          </div>
          <span className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 font-mono text-sm font-extrabold text-blue-700">
            {bandText(taskBand)}
          </span>
        </div>

        <div className="space-y-3">
          {WRITING_CRITERIA.map((criterion) => (
            <div
              key={criterion.key}
              className="flex flex-col gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold text-slate-800">
                  {task === 'task1' ? criterion.task1Label : criterion.task2Label}
                </div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{criterion.hint}</div>
              </div>
              <select
                value={scores[criterion.key]}
                onChange={(e) => updateScore(task, criterion.key, Number(e.target.value))}
                className="w-24 shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                aria-label={`Band ${task === 'task1' ? 'Task 1' : 'Task 2'} cho ${criterion.label}`}
              >
                {WRITING_BAND_OPTIONS.map((band) => (
                  <option key={band} value={band}>
                    {band.toFixed(1)}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-12">
      <section className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50 to-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-[11px] font-extrabold text-amber-800">
              <Sparkles className="h-3.5 w-3.5" />
              Công cụ tự đánh giá theo 4 tiêu chí IELTS Writing
            </span>
            <h2 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Ước Lượng Điểm Writing
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
              Chọn mức band bạn thấy phù hợp cho từng tiêu chí. Band tổng dùng đúng trọng số IELTS: Task 2
              chiếm gấp đôi Task 1.
            </p>
          </div>
          <button
            type="button"
            onClick={resetScores}
            className="dm-btn shrink-0 px-4 py-2.5 text-xs font-bold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Đặt lại 6.0</span>
          </button>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            BAND ƯỚC LƯỢNG
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-amber-600">{bandText(overallBand)}</div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">Tổng hợp Task 1 + Task 2</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            TASK 1
            <FileText className="h-4 w-4 text-blue-500" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-blue-600">{bandText(task1Band)}</div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">Trung bình 4 tiêu chí</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            TASK 2
            <FileText className="h-4 w-4 text-violet-500" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-violet-600">{bandText(task2Band)}</div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">Trọng số gấp đôi</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            KHOẢNG CÁCH
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-emerald-600">{gap.toFixed(1)}</div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500">Tới mục tiêu {targetBand.toFixed(1)}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {renderCriteriaCard('task1')}
        {renderCriteriaCard('task2')}
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <Target className="h-5 w-5 text-blue-600" />
            <h3 className="text-sm font-extrabold text-slate-900">Mục tiêu của bạn</h3>
          </div>
          <div className="flex items-end gap-2">
            <span className="font-mono text-4xl font-extrabold text-blue-700">{targetBand.toFixed(1)}</span>
            <span className="pb-1 text-xs font-semibold text-slate-500">Band mục tiêu</span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full border border-slate-200 bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-500 transition-all"
              style={{ width: `${Math.min(100, (overallBand / Math.max(targetBand, 0.5)) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {overallBand >= targetBand
              ? 'Bạn đang ở hoặc vượt mục tiêu theo tự đánh giá. Hãy luyện giữ ổn định dưới áp lực thời gian.'
              : `Còn thiếu khoảng ${gap.toFixed(1)} band. Tập trung vào tiêu chí có điểm thấp nhất trước.`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <h3 className="text-sm font-extrabold text-slate-900">Bài gần nhất</h3>
          </div>
          {latestTest ? (
            <div>
              <div className="truncate text-sm font-bold text-slate-900">{latestTest.name}</div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <ImageIcon className="h-3.5 w-3.5" />
                  Task 1: {latestStats?.task1Images || 0} ảnh
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  Task 2: {latestStats?.task2Words || 0} từ
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${
                    latestStats?.task2MeetsMin
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-700'
                  }`}
                >
                  {latestStats?.task2MeetsMin ? 'Đạt tối thiểu 250 từ' : 'Chưa đạt 250 từ'}
                </span>
              </div>
              <button
                type="button"
                onClick={onGoWorkspace}
                className="mt-3 text-xs font-extrabold text-blue-600 underline decoration-blue-300 underline-offset-4 hover:text-blue-800"
              >
                Mở lại workspace Writing
              </button>
            </div>
          ) : (
            <div className="text-sm text-slate-500">
              Chưa có bài nào. Hãy lưu một bài Writing để xem thống kê nhanh tại đây.
            </div>
          )}
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <span>
          Đây là công cụ <strong>tự đánh giá</strong> để luyện phản xạ với 4 tiêu chí, không phải điểm chấm
          chính thức. Khi tính năng chấm bài AI được bật, band sẽ được đối chiếu với nhận xét chi tiết của
          giám khảo.
        </span>
      </div>
    </div>
  );
};

export default WritingEstimatorView;
