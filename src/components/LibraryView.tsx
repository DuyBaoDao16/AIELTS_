import React, { useState } from 'react';
import { IELTSTest, IELTSQuestion, ERROR_TYPES, ERROR_GROUPS, QUESTION_TYPES, matchesQuestionType, getErrorTypeMeta } from '../types';
import {
  Search,
  Trash2,
  Edit3,
  ChevronDown,
  ChevronUp,
  Target,
  Calendar,
  X,
  RotateCcw,
  ChevronsUpDown,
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
  const grouped = filtered.reduce<
    Array<{
      name: string;
      date: string;
      mode?: string;
      passageNumber?: number;
      items: typeof filtered;
    }>
  >((groups, item) => {
    const name = item.parentTest.name || 'Không tên';
    const existing = groups.find((group) => group.name === name);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.push({
        name,
        date: item.parentTest.date,
        mode: item.parentTest.mode,
        passageNumber: item.parentTest.passageNumber,
        items: [item],
      });
    }
    return groups;
  }, []);

  const hasActiveFilters = Boolean(searchTerm.trim() || filterType || filterError || filterTime);
  const allGroupsExpanded = grouped.length > 0 && grouped.every((g) => expandedGroups.has(g.name));

  const toggleAllGroups = () => {
    if (allGroupsExpanded) {
      setExpandedGroups(new Set());
    } else {
      setExpandedGroups(new Set(grouped.map((g) => g.name)));
    }
  };

  return (
    <div className="rd-lib-page max-w-6xl mx-auto space-y-4 pb-12">
      {/* Search & Filters */}
      <div className="rd-toolbar-card">
        <div className="rd-search-box">
          <Search className="w-4 h-4 rd-search-icon" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo nội dung câu hỏi, từ khóa, phân tích tư duy, bài học, tên đề..."
            className="rd-search-input"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="rd-search-clear"
              title="Xóa tìm kiếm"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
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
            <div className="rd-trap-row">
              <span className="rd-trap-label">
                <Target className="w-3.5 h-3.5" />
                <span>Bẫy bạn hay mắc:</span>
              </span>
              {top.map(([code, count]) => {
                const def = getErrorTypeMeta(code);
                const isSelected = filterError === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setFilterError(isSelected ? '' : code)}
                    className={`rd-trap-chip ${isSelected ? 'is-active' : ''}`}
                    title={isSelected ? 'Bấm để bỏ lọc mã lỗi này' : `Lọc câu sai mã ${code}`}
                  >
                    <span className="font-mono font-bold">{code}</span>
                    <span>·</span>
                    <span>{def.name}</span>
                    <span className="rd-trap-count">{count}</span>
                  </button>
                );
              })}
            </div>
          );
        })()}

        <div className="rd-filter-row rd-filter-row--3">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rd-filter-select"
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
            className="rd-filter-select"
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
            className="rd-filter-select"
          >
            <option value="">-- Mọi thời gian --</option>
            <option value="7">7 ngày qua</option>
            <option value="14">14 ngày qua</option>
            <option value="30">30 ngày qua</option>
          </select>
        </div>
      </div>

      <div className="rd-list-meta">
        <span>
          Tìm thấy <strong>{filtered.length}</strong> câu sai trong thư viện
          {grouped.length > 0 && (
            <> · thuộc <strong>{grouped.length}</strong> đề</>
          )}
        </span>

        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFilterType('');
                setFilterError('');
                setFilterTime('');
              }}
              className="rd-reset-filter"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
          {grouped.length > 0 && (
            <button
              type="button"
              onClick={toggleAllGroups}
              className="rd-expand-all-btn"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span>{allGroupsExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Questions List */}
      {filtered.length === 0 ? (
        <div className="rd-empty-card">
          Không tìm thấy câu sai nào khớp với bộ lọc tìm kiếm.
        </div>
      ) : (
        <div className="rd-lib-groups">
          {grouped.map((group) => {
            const isGroupExpanded = expandedGroups.has(group.name);
            return (
              <div
                key={group.name}
                className={`rd-lib-group ${isGroupExpanded ? 'is-expanded' : ''}`}
              >
                <div
                  className="rd-lib-group-head"
                  onClick={() => toggleGroup(group.name)}
                >
                  <div className="rd-lib-group-left">
                    <div className="rd-lib-group-title-row">
                      <h3 className="rd-lib-group-title">{group.name}</h3>
                      <span
                        className={`rd-mode-pill ${
                          group.mode === 'passage' ? 'rd-mode-pill--passage' : 'rd-mode-pill--full'
                        }`}
                      >
                        {group.mode === 'passage' ? `Passage ${group.passageNumber || ''}` : 'Full Test 40Q'}
                      </span>
                      <span className="rd-wrong-count-pill">
                        {group.items.length} câu sai
                      </span>
                    </div>
                    {group.date && (
                      <div className="rd-lib-group-sub">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{group.date}</span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleGroup(group.name);
                    }}
                    className={`rd-lib-toggle-btn ${isGroupExpanded ? 'is-open' : ''}`}
                    aria-expanded={isGroupExpanded}
                  >
                    {isGroupExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    <span>{isGroupExpanded ? 'Ẩn câu sai' : 'Hiện câu sai'}</span>
                  </button>
                </div>

                {isGroupExpanded && (
                  <div className="rd-lib-group-body">
                    {group.items.map((q) => {
                      const errorKeys = Object.keys(q.errors || {});
                      const hasDetails = Boolean(q.analysis || q.debateSummary || q.lesson);
                      const isExpanded = expandedIds.has(q.id);
                      return (
                        <div
                          key={q.id}
                          className="rd-lib-qcard"
                        >
                          {/* Header */}
                          <div className="rd-lib-qcard-head">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="rd-qnum-pill">
                                Câu <strong>{q.num}</strong>
                              </span>
                              <span className="rd-qtype-pill">
                                {q.type}
                              </span>
                              <span className="text-xs text-slate-500">
                                {q.parentTest.date}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                              {hasDetails && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpanded(q.id);
                                  }}
                                  className="rd-act-btn rd-act-btn--dup"
                                  aria-expanded={isExpanded}
                                >
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  <span>{isExpanded ? 'Thu gọn' : 'Xem chi tiết'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditTest(q.parentTest.id);
                                }}
                                className="rd-act-btn rd-act-btn--edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Sửa Đề</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteQuestion(q.parentTest.id, q.id);
                                }}
                                className="rd-act-btn rd-act-btn--del"
                                title="Xóa câu này khỏi đề"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Error Tags */}
                          {(errorKeys.length > 0 || q.customErrorNote) && (
                            <div className="flex flex-wrap gap-1.5 mb-2.5">
                              {errorKeys.map((code) => {
                                const eDef = getErrorTypeMeta(code);
                                return (
                                  <span
                                    key={code}
                                    title={eDef.desc}
                                    className="library-error-tag inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200"
                                  >
                                    <span className="font-mono">{code}</span>
                                    <span>·</span>
                                    <span>{eDef.name}</span>
                                  </span>
                                );
                              })}
                              {q.customErrorNote && (
                                <span className="library-custom-error-tag inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                                  <span>Lỗi riêng: {q.customErrorNote}</span>
                                </span>
                              )}
                            </div>
                          )}

                          {/* Question & Answer Details */}
                          {q.qText && (
                            <div className="text-[13.5px] text-slate-800 mb-2.5 font-medium leading-relaxed">
                              <strong className="text-slate-500 font-semibold mr-1">Câu hỏi:</strong>
                              <span>{q.qText}</span>
                            </div>
                          )}

                          {(q.userAns || q.correctAns) && (
                            <div className="rd-lib-ans-strip">
                              <span className="text-rose-600 font-bold">❌ Bạn chọn: {q.userAns || 'Chưa rõ'}</span>
                              <span className="text-slate-300">|</span>
                              <span className="text-emerald-700 font-bold">✅ Đáp án đúng: {q.correctAns || 'Chưa rõ'}</span>
                            </div>
                          )}

                          {/* Analysis & Lesson */}
                          {isExpanded && (
                            <div className="mt-3 space-y-2.5">
                              {q.analysis && (
                                <div className="bg-slate-50/80 p-3.5 rounded-lg border border-slate-200 space-y-1">
                                  <strong className="text-blue-700 block text-[13px]">🔍 Phân tích chi tiết:</strong>
                                  <FormattedProse text={q.analysis} className="text-[13.5px] text-slate-700" />
                                </div>
                              )}

                              {q.debateSummary && (
                                <div className="text-[13.5px] text-indigo-950 bg-indigo-50/70 p-3.5 rounded-lg border border-indigo-200 space-y-1.5 leading-relaxed">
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
                            </div>
                          )}
                        </div>
                      );
                    })}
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
