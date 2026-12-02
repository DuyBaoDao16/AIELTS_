import React, { useState } from 'react';
import { IELTSTest, IELTSQuestion, ERROR_TYPES, ERROR_GROUPS, QUESTION_TYPES, matchesQuestionType, getErrorTypeMeta } from '../types';
import {
  Search,
  Trash2,
  Edit3,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { FormattedProse } from './FormattedProse';

interface Props {
  tests: IELTSTest[];
  onEditTest: (testId: string) => void;
  onDeleteQuestion: (testId: string, qId: string) => void;
}

export const LibraryView: React.FC<Props> = ({ tests, onEditTest, onDeleteQuestion }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterError, setFilterError] = useState('');
  const [filterTime, setFilterTime] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (name: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const allQuestions: Array<IELTSQuestion & { parentTest: IELTSTest }> = [];
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      allQuestions.push({
        ...q,
        parentTest: t,
      });
    });
  });

  const filtered = allQuestions.filter((item) => {
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const combined = `${item.qText} ${item.pText} ${item.analysis} ${item.lesson} ${item.kwQ} ${item.kwP} ${item.parentTest.name} ${item.customErrorNote || ''} ${item.debateSummary?.userArguments || ''} ${item.debateSummary?.finalClarification || ''} ${item.debateSummary?.coreTakeaway || ''}`.toLowerCase();
      if (!combined.includes(q)) return false;
    }
    if (filterType && !matchesQuestionType(item.type, filterType)) return false;
    if (filterError && !((item.errors && item.errors[filterError]) || item.aiAnalysis?.primaryErrorCode === filterError)) return false;
    if (filterTime) {
      const days = parseInt(filterTime);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      if (new Date(item.parentTest.date) < cutoff) return false;
    }
    return true;
  });

  // Gom câu sai theo tên đề để dễ nhìn và ôn theo từng đề.
  const grouped = filtered.reduce<Array<{ name: string; items: typeof filtered }>>((groups, item) => {
    const name = item.parentTest.name || 'Không tên';
    const existing = groups.find((group) => group.name === name);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.push({ name, items: [item] });
    }
    return groups;
  }, []);

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-12">
      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="🔍 Tìm theo nội dung câu hỏi, từ khóa, phân tích tư duy, bài học, tên đề..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 font-medium"
            />
          </div>
        </div>

        {/* Thống kê lỗi riêng của tài khoản này */}
        {(() => {
          const freq: Record<string, number> = {};
          allQuestions.forEach((q) => {
            Object.keys(q.errors || {}).forEach((code) => {
              freq[code] = (freq[code] || 0) + 1;
            });
          });
          const top = Object.entries(freq)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3);
          if (top.length === 0) return null;
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-slate-600 mr-1">🎯 Bẫy bạn hay mắc:</span>
              {top.map(([code, count]) => {
                const def = getErrorTypeMeta(code);
                return (
                  <span
                    key={code}
                    className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                  >
                    {code} · {def.name} ({count})
                  </span>
                );
              })}
            </div>
          );
        })()}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
          >
            <option value="">-- Tất cả dạng câu hỏi --</option>
            {QUESTION_TYPES.map((qt) => (
              <option key={qt.code} value={qt.code}>
                {qt.name}
              </option>
            ))}
          </select>

          <select
            value={filterError}
            onChange={(e) => setFilterError(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
          >
            <option value="">-- Tất cả mã lỗi (Taxonomy v8.0) --</option>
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

          <select
            value={filterTime}
            onChange={(e) => setFilterTime(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl p-2.5 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
          >
            <option value="">-- Mọi thời gian --</option>
            <option value="7">7 ngày qua</option>
            <option value="14">14 ngày qua</option>
            <option value="30">30 ngày qua</option>
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span>
          Tìm thấy <strong className="text-slate-900 font-mono font-bold">{filtered.length}</strong> câu sai trong thư viện
        </span>
      </div>

      {/* Questions List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400 text-sm">
          Không tìm thấy câu sai nào khớp với bộ lọc tìm kiếm.
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => {
            const isGroupExpanded = expandedGroups.has(group.name);
            return (
            <div key={group.name} className="space-y-3.5">
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-extrabold text-slate-900">{group.name}</h3>
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded-full px-2 py-0.5">
                    {group.items.length} câu sai
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.name)}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 flex items-center gap-1.5 cursor-pointer"
                  aria-expanded={isGroupExpanded}
                >
                  {isGroupExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  <span>{isGroupExpanded ? 'Ẩn câu sai' : 'Hiện câu sai'}</span>
                </button>
              </div>
              {isGroupExpanded && group.items.map((q) => {
            const errorKeys = Object.keys(q.errors || {});
            const hasDetails = Boolean(q.analysis || q.debateSummary || q.lesson);
            const isExpanded = expandedIds.has(q.id);
            return (
              <div
                key={q.id}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-all shadow-2xs"
              >
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-sm text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded border border-blue-200">
                      Câu <strong className="font-black text-blue-900">{q.num}</strong>
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                      {q.type}
                    </span>
                    <span className="text-xs text-slate-500">
                      Từ: <strong className="text-slate-800">{q.parentTest.name}</strong> ({q.parentTest.date})
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-auto flex-wrap justify-end">
                    {hasDetails && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpanded(q.id);
                        }}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 flex items-center gap-1 cursor-pointer"
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        <span>{isExpanded ? 'Thu gọn' : 'Xem chi tiết'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditTest(q.parentTest.id);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Sửa Đề</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteQuestion(q.parentTest.id, q.id);
                      }}
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer transition-colors"
                      title="Xóa câu này khỏi đề"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Error Tags */}
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {errorKeys.map((code) => {
                    const eDef = getErrorTypeMeta(code);
                    return (
                      <span
                        key={code}
                        title={eDef.desc}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200"
                      >
                        <span className="font-mono">{code}</span>
                        <span>·</span>
                        <span>{eDef.name}</span>
                      </span>
                    );
                  })}
                  {q.customErrorNote && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                      <span>Lỗi riêng: {q.customErrorNote}</span>
                    </span>
                  )}
                </div>

                {/* Question & Answer Details */}
                {q.qText && (
                  <div className="text-xs text-slate-800 mb-2 font-medium">
                    <strong className="text-slate-500">Câu hỏi:</strong> {q.qText}
                  </div>
                )}

                {(q.userAns || q.correctAns) && (
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center gap-3 mb-2 flex-wrap font-mono">
                    <span className="text-rose-600 font-bold">❌ Bạn chọn: {q.userAns || 'Chưa rõ'}</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-emerald-700 font-bold">✅ Đáp án đúng: {q.correctAns || 'Chưa rõ'}</span>
                  </div>
                )}

                {/* Analysis & Lesson */}
                {isExpanded && (
                  <>
                {q.analysis && (
                  <div className="bg-slate-50/80 p-3.5 rounded-lg border border-slate-200 mb-2.5 space-y-1">
                    <strong className="text-blue-700 block text-[13px]">🔍 Phân tích chi tiết:</strong>
                    <FormattedProse text={q.analysis} className="text-[13.5px] text-slate-700" />
                  </div>
                )}

                {q.debateSummary && (
                  <div className="text-[13.5px] text-indigo-950 bg-indigo-50/70 p-3.5 rounded-lg border border-indigo-200 mb-2.5 space-y-1.5 leading-relaxed">
                    <strong className="text-indigo-800 block text-[13px]">💬 Tóm tắt tranh luận đã lưu:</strong>
                    <div><strong>Phản biện:</strong> {q.debateSummary.userArguments}</div>
                    <div><strong>Chốt hạ:</strong> {q.debateSummary.finalClarification}</div>
                    <div><strong>Bài học:</strong> {q.debateSummary.coreTakeaway}</div>
                  </div>
                )}

                {q.lesson && (
                  <div className="text-[13.5px] text-amber-900 bg-amber-50 p-3 rounded-lg border border-amber-200 leading-relaxed font-medium">
                    <strong>💡 Bài học phản xạ:</strong> {q.lesson}
                  </div>
                )}
                  </>
                )}
              </div>
            );
              })}
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
