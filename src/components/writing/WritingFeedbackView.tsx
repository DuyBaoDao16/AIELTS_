import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Award,
  BookOpenCheck,
  CheckCircle2,
  ChevronRight,
  FileText,
  Lightbulb,
  ListChecks,
  Loader2,
  Quote,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Wand2,
  X,
} from 'lucide-react';
import {
  WRITING_CRITERIA,
  WritingAiFeedback,
  WritingCriterionFeedback,
  WritingFocusFeedback,
  WritingTask1Feedback,
  WritingTask2Feedback,
} from '../../writingTypes';

interface Props {
  feedback: WritingAiFeedback;
  onClose: () => void;
  onRegrade: () => void;
  isGrading?: boolean;
}

const bandText = (value?: number | null) => (typeof value === 'number' ? value.toFixed(1) : '–');

const bandTone = (band: number) => {
  if (band >= 7.5) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (band >= 6.5) return 'border-blue-200 bg-blue-50 text-blue-700';
  if (band >= 5.5) return 'border-amber-200 bg-amber-50 text-amber-700';
  return 'border-rose-200 bg-rose-50 text-rose-700';
};

const CriterionCard: React.FC<{ label: string; data: WritingCriterionFeedback }> = ({ label, data }) => (
  <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
    <header className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
      <h4 className="text-sm font-extrabold text-slate-900">{label}</h4>
      <span
        className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-sm font-extrabold ${bandTone(data.band)}`}
      >
        {bandText(data.band)}
      </span>
    </header>
    <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{data.summary}</p>

    {data.evidence && (
      <blockquote className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] italic leading-relaxed text-slate-500">
        <Quote className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
        <span>{data.evidence}</span>
      </blockquote>
    )}

    {data.strengths.length > 0 && (
      <div className="mt-2.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wide text-emerald-700">Điểm mạnh</div>
        <ul className="mt-1 space-y-1">
          {data.strengths.map((item, index) => (
            <li key={index} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600">
              <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    )}

    {data.improvements.length > 0 && (
      <div className="mt-2.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wide text-amber-700">Cần cải thiện</div>
        <ul className="mt-1 space-y-1">
          {data.improvements.map((item, index) => (
            <li key={index} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600">
              <ChevronRight className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    )}
  </article>
);

const FocusCard: React.FC<{ label: string; hint: string; data: WritingFocusFeedback }> = ({ label, hint, data }) => (
  <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
    <header className="flex items-start justify-between gap-3">
      <div>
        <h4 className="text-sm font-extrabold text-slate-900">{label}</h4>
        <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>
      </div>
      <span
        className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-sm font-extrabold ${bandTone(data.band)}`}
      >
        {bandText(data.band)}
      </span>
    </header>
    <p className="mt-2.5 text-xs leading-relaxed text-slate-700">{data.verdict}</p>
    <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px] leading-relaxed text-blue-900">
      <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-blue-600" />
      <span>{data.suggestion}</span>
    </div>
  </article>
);

const TaskHeader: React.FC<{ title: string; subtitle: string; band: number; badge: string }> = ({
  title,
  subtitle,
  band,
  badge,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white px-5 py-4">
    <div className="flex items-center gap-3">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
        <FileText className="h-5 w-5" />
      </span>
      <div>
        <h3 className="text-base font-extrabold text-slate-900">{title}</h3>
        <p className="text-[11px] font-semibold text-slate-500">{subtitle}</p>
      </div>
    </div>
    <div className="flex items-center gap-2">
      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
        {badge}
      </span>
      <span className={`rounded-xl border px-3 py-1.5 font-mono text-lg font-extrabold ${bandTone(band)}`}>
        {bandText(band)}
      </span>
    </div>
  </div>
);

const LanguageFixes: React.FC<{
  upgrades: Array<{ original: string; upgrade: string; reason: string }>;
  corrections: Array<{ original: string; corrected: string; explanation: string }>;
}> = ({ upgrades, corrections }) => (
  <div className="grid gap-4 lg:grid-cols-2">
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="mb-3 flex items-center gap-2">
        <Wand2 className="h-4 w-4 text-violet-600" />
        <h4 className="text-sm font-extrabold text-slate-900">Nâng cấp từ vựng</h4>
      </div>
      {upgrades.length === 0 ? (
        <p className="text-xs text-slate-500">Không có gợi ý từ vựng riêng.</p>
      ) : (
        <ul className="space-y-2">
          {upgrades.map((item, index) => (
            <li key={index} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-rose-600 line-through">{item.original}</span>
                <ChevronRight className="h-3 w-3 text-slate-400" />
                <span className="font-extrabold text-emerald-700">{item.upgrade}</span>
              </div>
              {item.reason && <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.reason}</p>}
            </li>
          ))}
        </ul>
      )}
    </article>

    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="mb-3 flex items-center gap-2">
        <BookOpenCheck className="h-4 w-4 text-blue-600" />
        <h4 className="text-sm font-extrabold text-slate-900">Sửa ngữ pháp</h4>
      </div>
      {corrections.length === 0 ? (
        <p className="text-xs text-slate-500">Không có lỗi ngữ pháp đáng chú ý.</p>
      ) : (
        <ul className="space-y-2">
          {corrections.map((item, index) => (
            <li key={index} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
              <div className="text-xs font-semibold text-rose-600 line-through">{item.original}</div>
              <div className="mt-0.5 flex items-start gap-1 text-xs font-extrabold text-emerald-700">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{item.corrected}</span>
              </div>
              {item.explanation && (
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.explanation}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  </div>
);

const ActionPlan: React.FC<{ summary: string; plan: string[] }> = ({ summary, plan }) => (
  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
    <div className="flex items-center gap-2">
      <Sparkles className="h-4 w-4 text-amber-600" />
      <h4 className="text-sm font-extrabold text-amber-950">Nhận xét của giám khảo AI</h4>
    </div>
    {summary && <p className="mt-2 text-xs leading-relaxed text-amber-900">{summary}</p>}
    {plan.length > 0 && (
      <>
        <div className="mt-3 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-800">
          <Target className="h-3.5 w-3.5" />
          Kế hoạch hành động
        </div>
        <ol className="mt-1.5 space-y-1.5">
          {plan.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed text-amber-900">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-200 font-mono text-[9px] font-extrabold text-amber-900">
                {index + 1}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>
      </>
    )}
  </div>
);

const TaskSection: React.FC<{ task: WritingTask1Feedback | WritingTask2Feedback }> = ({ task }) => {
  const isTask1 = task.task === 'task1';
  return (
    <section className="space-y-4">
      <TaskHeader
        title={isTask1 ? 'Task 1' : 'Task 2'}
        subtitle={`${task.wordCount} từ · ${
          isTask1 ? (task.wordCount >= 150 ? 'đạt tối thiểu 150 từ' : 'dưới 150 từ') : task.wordCount >= 250 ? 'đạt tối thiểu 250 từ' : 'dưới 250 từ'
        }`}
        band={task.band}
        badge={isTask1 ? 'Academic Report' : 'Essay'}
      />

      <div className="grid gap-3 md:grid-cols-2">
        {WRITING_CRITERIA.map((criterion) => (
          <CriterionCard
            key={criterion.key}
            label={isTask1 ? criterion.task1Label : criterion.task2Label}
            data={task.criteria[criterion.key]}
          />
        ))}
      </div>

      {isTask1 && (
        <div className="grid gap-3 lg:grid-cols-3">
          <FocusCard
            label="Overview"
            hint="Clarity & accuracy of the overview"
            data={(task as WritingTask1Feedback).overview}
          />
          <FocusCard
            label="Main features"
            hint="Selection of the most important features"
            data={(task as WritingTask1Feedback).mainFeatures}
          />
          <FocusCard
            label="Data & comparisons"
            hint="Accuracy of figures and meaningful comparisons"
            data={(task as WritingTask1Feedback).dataComparisons}
          />
        </div>
      )}

      {!isTask1 && (task as WritingTask2Feedback).academicToneNotes.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-2 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-indigo-600" />
            <h4 className="text-sm font-extrabold text-slate-900">Học thuật hóa ngôn ngữ</h4>
          </div>
          <ul className="space-y-1.5">
            {(task as WritingTask2Feedback).academicToneNotes.map((note, index) => (
              <li key={index} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-indigo-500" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <LanguageFixes upgrades={task.vocabularyUpgrades} corrections={task.grammarCorrections} />
      <ActionPlan summary={task.examinerSummary} plan={task.actionPlan} />
    </section>
  );
};

export const WritingFeedbackView: React.FC<Props> = ({ feedback, onClose, onRegrade, isGrading }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [feedback.gradedAt]);

  return (
    <div ref={rootRef} className="mx-auto w-full max-w-6xl scroll-mt-6 space-y-5 pb-12">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-[11px] font-extrabold text-amber-800">
              <Sparkles className="h-3.5 w-3.5" />
              Kết quả chấm bằng AI · {new Date(feedback.gradedAt).toLocaleString('vi-VN')}
            </span>
            <h2 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Band tổng Writing: <span className="font-mono text-amber-600">{bandText(feedback.overallBand)}</span>
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
              Band tổng dùng đúng trọng số IELTS: Task 2 chiếm gấp đôi Task 1, làm tròn tới 0.5. Đây là ước lượng
              luyện tập, không phải điểm thi chính thức.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onRegrade}
              disabled={isGrading}
              className="dm-btn px-4 py-2.5 text-xs font-bold disabled:opacity-50"
            >
              {isGrading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>{isGrading ? 'Đang chấm lại…' : 'Chấm lại'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              aria-label="Đóng kết quả chấm"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wide text-amber-700">
              Band tổng
              <Award className="h-4 w-4" />
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold text-amber-600">{bandText(feedback.overallBand)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
              Task 1
              <FileText className="h-4 w-4 text-blue-500" />
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold text-blue-600">
              {feedback.task1 ? bandText(feedback.task1.band) : '–'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
              Task 2
              <ListChecks className="h-4 w-4 text-violet-500" />
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold text-violet-600">
              {feedback.task2 ? bandText(feedback.task2.band) : '–'}
            </div>
          </div>
        </div>
      </section>

      {feedback.task1 && <TaskSection task={feedback.task1} />}
      {feedback.task2 && <TaskSection task={feedback.task2} />}
    </div>
  );
};

export default WritingFeedbackView;
