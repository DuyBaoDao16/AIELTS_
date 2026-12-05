import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  FileText,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { WritingTest, countWritingWords, getWritingStats } from '../../writingTypes';

interface Props {
  tests: WritingTest[];
  onNew: () => void;
  onEdit: (test: WritingTest) => void;
  onDelete: (test: WritingTest) => void;
}

export const WritingListView: React.FC<Props> = ({ tests, onNew, onEdit, onDelete }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('updated-desc');

  const filteredTests = useMemo(() => {
    return tests
      .filter((test) => {
        const q = search.trim().toLowerCase();
        if (q && !`${test.name} ${test.task1Prompt} ${test.task1Essay || ''} ${test.task2Prompt} ${test.task2Essay}`.toLowerCase().includes(q)) {
          return false;
        }
        if (statusFilter === 'draft' && !test.isDraft) return false;
        if (statusFilter === 'saved' && test.isDraft) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'updated-asc') return (a.updatedAt || a.date).localeCompare(b.updatedAt || b.date);
        if (sortBy === 'date-desc') return b.date.localeCompare(a.date);
        if (sortBy === 'date-asc') return a.date.localeCompare(b.date);
        if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
        return (b.updatedAt || b.date).localeCompare(a.updatedAt || a.date);
      });
  }, [tests, search, statusFilter, sortBy]);

  const hasFilters = Boolean(search.trim() || statusFilter || sortBy !== 'updated-desc');

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 pb-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên đề, đề bài hoặc bài viết..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Xóa tìm kiếm"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button type="button" onClick={onNew} className="dm-btn dm-btn-primary px-4 py-2.5 text-xs font-black">
            <Plus className="h-4 w-4" />
            <span>Thêm bài Writing mới</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="draft">Bản nháp</option>
            <option value="saved">Đã lưu</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="updated-desc">Vừa cập nhật</option>
            <option value="date-desc">Ngày mới nhất</option>
            <option value="date-asc">Ngày cũ nhất</option>
            <option value="updated-asc">Cũ nhất theo cập nhật</option>
            <option value="name-asc">Tên A → Z</option>
          </select>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-600">
            <span>
              Hiển thị <strong className="text-slate-900">{filteredTests.length}</strong> / {tests.length} bài
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('');
                  setSortBy('updated-desc');
                }}
                className="inline-flex items-center gap-1 text-blue-600 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                Đặt lại
              </button>
            )}
          </div>
        </div>
      </div>

      {filteredTests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center shadow-2xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <FileText className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-extrabold text-slate-900">
            {tests.length === 0 ? 'Chưa có bài Writing nào' : 'Không tìm thấy bài phù hợp'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-500">
            {tests.length === 0
              ? 'Bắt đầu bằng một đề Task 1 hoặc Task 2, lưu lại để theo dõi tiến bộ.'
              : 'Thử xóa bộ lọc hoặc tìm bằng từ khóa khác.'}
          </p>
          <button
            type="button"
            onClick={onNew}
            className="dm-btn dm-btn-primary mx-auto mt-5 px-5 py-2.5 text-xs font-black"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm bài Writing mới</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTests.map((test) => {
            const stats = getWritingStats(test);
            const task1Preview =
              countWritingWords(test.task1Essay) > 0 ? test.task1Essay : test.task1Prompt;
            const task2Preview = countWritingWords(test.task2Essay) > 0 ? test.task2Essay : '';
            return (
              <article
                key={test.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-blue-200 hover:shadow-sm sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-extrabold text-slate-900">{test.name}</h3>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
                          test.isDraft
                            ? 'border border-amber-200 bg-amber-50 text-amber-700'
                            : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {test.isDraft ? 'Bản nháp' : 'Đã lưu'}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-extrabold text-slate-600">
                        {typeof test.band === 'number' ? `Band ${test.band.toFixed(1)}` : 'Chưa chấm'}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        {test.date}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <ImageIcon className="h-3.5 w-3.5" />
                        Task 1: {stats.task1Images} ảnh · {stats.task1Words} từ
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" />
                        Task 2: {stats.task2Words} từ
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(test)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Mở / sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(test)}
                      className="rounded-xl border border-slate-200 bg-white p-2 text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                      title="Xóa bài Writing"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-slate-600">
                    <b className="text-slate-800">Task 1:</b>{' '}
                    {task1Preview.trim() || stats.task1Images > 0
                      ? `${task1Preview.trim().slice(0, 150) || 'Chưa có nội dung'}${
                          task1Preview.length > 150 ? '…' : ''
                        }`
                      : 'Chưa có nội dung'}
                  </div>
                  <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-slate-600">
                    <b className="text-slate-800">Task 2:</b>{' '}
                    {task2Preview
                      ? `${task2Preview.trim().slice(0, 150)}${task2Preview.length > 150 ? '…' : ''}`
                      : 'Chưa có bài viết'}
                  </div>
                </div>

                {typeof test.band === 'number' && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-900">
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>Band đã chấm: {test.band.toFixed(1)}</span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default WritingListView;
