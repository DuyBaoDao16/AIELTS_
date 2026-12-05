import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  Maximize2,
  PenLine,
  Plus,
  Save,
  Sparkles,
  Tag,
  UploadCloud,
  X,
} from 'lucide-react';
import { WritingTaskId, countWritingWords } from '../../writingTypes';

export interface WritingQuickCheck {
  hasTask1: boolean;
  hasTask2: boolean;
  task1Images: number;
  task1Words: number;
  task2Words: number;
}

interface Props {
  editingId: string | null;
  name: string;
  onNameChange: (value: string) => void;
  date: string;
  onDateChange: (value: string) => void;
  task: WritingTaskId;
  onTaskChange: (task: WritingTaskId) => void;
  task1Prompt: string;
  onTask1PromptChange: (value: string) => void;
  task1Images: string[];
  onRemoveTask1Image: (index: number) => void;
  onClearTask1Images: () => void;
  task1Essay: string;
  onTask1EssayChange: (value: string) => void;
  task2Prompt: string;
  onTask2PromptChange: (value: string) => void;
  task2Essay: string;
  onTask2EssayChange: (value: string) => void;
  isProcessingImages: boolean;
  onAddImages: (files: FileList | File[] | null) => void;
  onNew: () => void;
  onSave: (isDraft: boolean) => void;
  onGrade: () => void;
  isGrading?: boolean;
  gradingError?: string | null;
  quickCheck: WritingQuickCheck | null;
  onDismissQuickCheck: () => void;
  onOpenEstimator: () => void;
}

const hasText = (value: string) => value.trim().length > 0;

export const WritingWorkspace: React.FC<Props> = ({
  editingId,
  name,
  onNameChange,
  date,
  onDateChange,
  task,
  onTaskChange,
  task1Prompt,
  onTask1PromptChange,
  task1Images,
  onRemoveTask1Image,
  onClearTask1Images,
  task1Essay,
  onTask1EssayChange,
  task2Prompt,
  onTask2PromptChange,
  task2Essay,
  onTask2EssayChange,
  isProcessingImages,
  onAddImages,
  onNew,
  onSave,
  onGrade,
  isGrading = false,
  gradingError = null,
  quickCheck,
  onDismissQuickCheck,
  onOpenEstimator,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const task1PromptWords = countWritingWords(task1Prompt);
  const task1Words = countWritingWords(task1Essay);
  const task2PromptWords = countWritingWords(task2Prompt);
  const task2Words = countWritingWords(task2Essay);

  const handlePaste = (event: React.ClipboardEvent) => {
    if (task !== 'task1') return;
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length === 0) return;
    event.preventDefault();
    onAddImages(files);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-10" onPaste={handlePaste}>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <PenLine className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold leading-snug text-slate-900 sm:text-lg">
                {editingId ? 'Chỉnh sửa bài Writing' : 'Chấm bài Writing'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                Chuẩn bị đề Task 1 &amp; Task 2, lưu lại và theo dõi tiến bộ theo từng tiêu chí.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onNew} className="dm-btn px-3.5 py-2 text-xs font-bold">
              <Plus className="h-3.5 w-3.5" />
              <span>Đề mới</span>
            </button>
            <button
              type="button"
              onClick={() => onSave(true)}
              className="dm-btn px-3.5 py-2 text-xs font-bold"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Lưu nháp</span>
            </button>
            <button
              type="button"
              onClick={() => onSave(false)}
              className="dm-btn dm-btn-primary px-4 py-2 text-xs font-black"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Lưu đề</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Tag className="h-3.5 w-3.5 text-blue-600" />
              Tên bài Writing
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Ví dụ: Writing Task 1 & 2 - Education"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-blue-600" />
              Ngày làm bài
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => onDateChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-1.5">
          <div className="dm-seg" role="tablist" aria-label="Chọn Writing Task">
            <button
              type="button"
              role="tab"
              aria-selected={task === 'task1'}
              className={task === 'task1' ? 'on' : ''}
              onClick={() => onTaskChange('task1')}
            >
              Task 1
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={task === 'task2'}
              className={task === 'task2' ? 'on' : ''}
              onClick={() => onTaskChange('task2')}
            >
              Task 2
            </button>
          </div>
          <span className="px-2 text-[11px] font-semibold text-slate-500">
            {task === 'task1'
              ? `${task1Images.length} ảnh số liệu · bài làm ${task1Words} từ`
              : `Bài làm ${task2Words} từ`}
          </span>
        </div>
      </section>

      {task === 'task1' ? (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="writing-task1-prompt" className="text-xs font-bold text-slate-700">
                Đề bài Task 1
              </label>
              <span className="font-mono text-[11px] text-slate-400">{task1PromptWords} từ</span>
            </div>
            <textarea
              id="writing-task1-prompt"
              value={task1Prompt}
              onChange={(e) => onTask1PromptChange(e.target.value)}
              rows={3}
              placeholder="Dán đề bài Task 1 vào đây (ví dụ: The chart below shows...)..."
              className="min-h-[84px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
                Ảnh số liệu / biểu đồ
              </label>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] text-slate-400">{task1Images.length} ảnh</span>
                {task1Images.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearTask1Images}
                    className="text-[11px] font-semibold text-rose-600 hover:underline"
                  >
                    Xóa tất cả
                  </button>
                )}
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                onAddImages(e.dataTransfer.files);
              }}
              className="dm-drop"
              style={isDragging ? { borderColor: '#2563eb', background: '#eff6ff' } : undefined}
            >
              {isProcessingImages ? (
                <Loader2 className="mb-2 h-8 w-8 animate-spin text-blue-600" />
              ) : (
                <ImagePlus className="mb-2 h-9 w-9 stroke-[1.5]" />
              )}
              <p className="max-w-md text-sm font-bold sm:text-base">
                Kéo thả ảnh số liệu vào đây, hoặc nhấn{' '}
                <span className="font-mono font-black">Ctrl + V</span> để dán
              </p>
              <p className="mt-1.5 text-sm leading-relaxed">
                Ảnh được nén nhẹ để tải nhanh và giữ độ sắc nét khi chấm bài.
              </p>
            </div>

            <div className="mt-2.5 flex items-center justify-end">
              <label className="dm-btn cursor-pointer">
                <UploadCloud className="h-4 w-4" />
                <span>Chọn ảnh từ máy</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    onAddImages(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {task1Images.length > 0 && (
              <div className="scrollbar-thin mt-3 flex gap-3 overflow-x-auto pb-2">
                {task1Images.map((img, index) => (
                  <div
                    key={`${index}-${img.slice(-16)}`}
                    className="group relative h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-2xs"
                  >
                    <img src={img} alt={`Ảnh số liệu ${index + 1}`} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => setPreviewImage(img)}
                        className="rounded bg-white p-1 text-slate-800 shadow"
                        title="Xem phóng to"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveTask1Image(index)}
                        className="rounded bg-rose-600 p-1 text-white shadow hover:bg-rose-700"
                        title="Xóa ảnh này"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="writing-task1-essay" className="text-xs font-bold text-slate-700">
                Bài làm Task 1
              </label>
              <span
                className={`font-mono text-[11px] font-bold ${
                  task1Words >= 150 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {task1Words} từ {task1Words >= 150 ? '· đạt tối thiểu' : '· tối thiểu 150'}
              </span>
            </div>
            <textarea
              id="writing-task1-essay"
              value={task1Essay}
              onChange={(e) => onTask1EssayChange(e.target.value)}
              rows={10}
              placeholder="Dán hoặc viết bài làm Task 1 vào đây..."
              className="min-h-[240px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-3 text-xs leading-relaxed text-blue-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <span>
              Task 1 lưu <strong>đề bài + ảnh số liệu + bài viết</strong>. AI chấm Task 1 theo{' '}
              <strong>Overview</strong> (độ rõ &amp; chính xác), <strong>chọn lọc đặc điểm chính</strong> và{' '}
              <strong>mô tả số liệu &amp; so sánh</strong>, kèm band TA, CC, LR, GRA.
            </span>
          </div>
        </section>
      ) : (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="writing-task2-prompt"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700"
              >
                <FileText className="h-3.5 w-3.5 text-blue-600" />
                Đề bài Task 2
              </label>
              <span className="font-mono text-[11px] text-slate-400">{task2PromptWords} từ</span>
            </div>
            <textarea
              id="writing-task2-prompt"
              value={task2Prompt}
              onChange={(e) => onTask2PromptChange(e.target.value)}
              rows={3}
              placeholder="Dán đề bài Task 2 vào đây..."
              className="min-h-[84px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="writing-task2-essay" className="text-xs font-bold text-slate-700">
                Bài làm Task 2
              </label>
              <span
                className={`font-mono text-[11px] font-bold ${
                  task2Words >= 250 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {task2Words} từ {task2Words >= 250 ? '· đạt tối thiểu' : '· tối thiểu 250'}
              </span>
            </div>
            <textarea
              id="writing-task2-essay"
              value={task2Essay}
              onChange={(e) => onTask2EssayChange(e.target.value)}
              rows={12}
              placeholder="Dán hoặc viết bài làm Task 2 vào đây..."
              className="min-h-[280px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
        </section>
      )}

      {quickCheck && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h3 className="text-sm font-extrabold text-amber-950">
                  {isGrading ? 'AI đang chấm bài Writing…' : 'Đã ghi nhận bài Writing'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-amber-900">
                  {isGrading
                    ? 'Hệ thống đang phân tích bài viết theo 4 tiêu chí IELTS. Kết quả chi tiết sẽ hiển thị ngay bên dưới.'
                    : 'Hệ thống đã lưu bài của bạn. Kết quả chấm AI chi tiết được hiển thị bên dưới nếu đã chấm; bạn cũng có thể tự ước lượng band theo 4 tiêu chí.'}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2 py-1 text-amber-900">
                    {quickCheck.hasTask1 ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    Task 1: {quickCheck.task1Images} ảnh · {quickCheck.task1Words} từ
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2 py-1 text-amber-900">
                    {quickCheck.hasTask2 ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    Task 2: {quickCheck.task2Words} từ
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenEstimator}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900 underline decoration-amber-400 underline-offset-4 hover:text-amber-700"
                >
                  Mở Ước Lượng Điểm
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissQuickCheck}
              className="rounded-lg p-1 text-amber-500 hover:bg-amber-100 hover:text-amber-800"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {gradingError && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold leading-relaxed text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{gradingError}</span>
        </div>
      )}

      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <p className="text-xs leading-relaxed text-slate-500">
          {hasText(task1Prompt) || hasText(task1Essay) || hasText(task2Prompt) || hasText(task2Essay)
            ? 'Bài đang được lưu tự động vào bản nháp trên thiết bị này.'
            : 'Bắt đầu bằng cách dán đề Task 1 hoặc Task 2 ở phía trên.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSave(true)}
            className="dm-btn px-4 py-3 text-xs font-bold"
          >
            <Save className="h-4 w-4" />
            <span>Lưu nháp</span>
          </button>
          <button
            type="button"
            onClick={onGrade}
            disabled={isGrading}
            className="dm-btn dm-btn-primary shrink-0 px-6 py-3 text-sm font-black disabled:cursor-wait disabled:opacity-70"
          >
            {isGrading ? (
              <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
            ) : (
              <Sparkles className="h-4 w-4 text-amber-300" />
            )}
            <span>{isGrading ? 'AI đang chấm…' : 'Chấm bài Writing'}</span>
          </button>
        </div>
      </section>

      {previewImage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            className="absolute right-5 top-5 rounded-xl bg-white/90 p-2 text-slate-800 shadow-lg"
            onClick={() => setPreviewImage(null)}
            aria-label="Đóng ảnh"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={previewImage}
            alt="Ảnh số liệu phóng to"
            className="max-h-[88vh] max-w-[92vw] rounded-2xl bg-white object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};

export default WritingWorkspace;
