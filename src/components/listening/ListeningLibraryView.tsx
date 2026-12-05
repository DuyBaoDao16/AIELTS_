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
import { parseListeningTranscriptForTTS } from '../../utils/listeningAnalysisUtils';
import { FormattedProse } from '../FormattedProse';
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
  Volume2,
  Square,
  Loader2,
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
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playbackRatio, setPlaybackRatio] = useState(0);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);

  useEffect(() => () => { stopAllListeningAudio(); }, []);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleGroup = (name: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  };

  const allQuestions: Array<ListeningQuestion & { parentTest: ListeningTest }> = [];
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      allQuestions.push({ ...q, parentTest: t });
    });
  });

  const filtered = allQuestions.filter((item) => {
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
      const primary = item.aiDetailed?.primaryErrorCode ? normalizeListeningErrorCode(item.aiDetailed.primaryErrorCode) : '';
      if (!canonical.includes(filterCode) && primary !== filterCode) return false;
    }
    if (filterTrap && !traps.some((tr) => tr.code === filterTrap)) return false;
    if (filterTime) {
      const days = parseInt(filterTime, 10);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      if (new Date(item.parentTest.date) < cutoff) return false;
    }
    return true;
  });

  const grouped = filtered.reduce<Array<{ name: string; date: string; mode?: string; sectionNumber?: number; items: typeof filtered }>>((groups, item) => {
    const name = item.parentTest.name || 'Không tên';
    const existing = groups.find((group) => group.name === name);
    if (existing) existing.items.push(item);
    else groups.push({ name, date: item.parentTest.date, mode: item.parentTest.sectionMode, sectionNumber: item.parentTest.sectionNumber, items: [item] });
    return groups;
  }, []);

  const hasActiveFilters = Boolean(searchTerm.trim() || filterType || filterCode || filterTrap || filterTime);
  const allGroupsExpanded = grouped.length > 0 && grouped.every((g) => expandedGroups.has(g.name));
  const toggleAllGroups = () => { if (allGroupsExpanded) setExpandedGroups(new Set()); else setExpandedGroups(new Set(grouped.map((g) => g.name))); };

  const handleToggleAudio = (id: string, transcript: string) => {
    if (!transcript.trim()) return;
    if (playingId === id || loadingAudioId === id) { stopAllListeningAudio(); setPlayingId(null); setLoadingAudioId(null); return; }
    setLoadingAudioId(id);
    playConversationalListeningAudio({
      text: transcript, accent: 'gb', playbackRate: 1.0,
      onStart: () => { setLoadingAudioId(null); setPlayingId(id); },
      onEnd: () => { setLoadingAudioId(null); setPlayingId(null); },
      onError: () => { setLoadingAudioId(null); setPlayingId(null); },
    });
  };

  return (
    <div className="rd-lib-page max-w-6xl mx-auto space-y-4 pb-12">
      <div className="rd-toolbar-card">
        <div className="rd-search-box">
          <Search className="w-4 h-4 rd-search-icon" />
          <input type="text" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Tìm theo câu hỏi, transcript, bẫy, tranh luận, bài học, tên đề..." className="rd-search-input" />
          {searchTerm && <button type="button" onClick={() => setSearchTerm('')} className="rd-search-clear" title="Xóa tìm kiếm"><X className="w-3.5 h-3.5" /></button>}
        </div>

        {(() => {
          const freq: Record<string, number> = {};
          allQuestions.forEach((q) => { getCanonicalListeningErrorCodes(q).forEach((code) => { freq[code] = (freq[code] || 0) + 1; }); });
          const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3);
          if (top.length === 0) return null;
          return (
            <div className="rd-trap-row">
              <span className="rd-trap-label"><Target className="w-3.5 h-3.5" /><span>Bẫy bạn hay mắc:</span></span>
              {top.map(([code, count]) => {
                const def = getListeningErrorMeta(code);
                const isSelected = filterCode === code;
                return (
                  <button key={code} type="button" onClick={() => setFilterCode(isSelected ? '' : code)} className={`rd-trap-chip ${isSelected ? 'is-active' : ''}`} title={isSelected ? 'Bấm để bỏ lọc mã lỗi này' : `Lọc câu sai mã ${code}`}>
                    <span className="font-mono font-bold">{code}</span><span>·</span><span>{def.name}</span><span className="rd-trap-count">{count}</span>
                  </button>
                );
              })}
            </div>
          );
        })()}

        <div className="rd-filter-row rd-filter-row--3">
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="rd-filter-select">
            <option value="">-- Tất cả dạng câu hỏi --</option>
            {LISTENING_QUESTION_TYPES.map((qt) => <option key={qt.code} value={qt.code}>{qt.name}</option>)}
          </select>
          <select value={filterCode} onChange={(e) => setFilterCode(e.target.value)} className="rd-filter-select">
            <option value="">-- Tất cả mã lỗi (A · B · P · S) --</option>
            {LISTENING_ERROR_GROUPS.map((grp) => (
              <optgroup key={grp.id} label={grp.title}>
                {LISTENING_ERROR_TYPES.filter((e) => e.group === grp.id).map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}
              </optgroup>
            ))}
          </select>
          <select value={filterTime} onChange={(e) => setFilterTime(e.target.value)} className="rd-filter-select">
            <option value="">-- Mọi thời gian --</option>
            <option value="7">7 ngày qua</option>
            <option value="14">14 ngày qua</option>
            <option value="30">30 ngày qua</option>
          </select>
        </div>
        <div className="rd-filter-row rd-filter-row--3">
          <select value={filterTrap} onChange={(e) => setFilterTrap(e.target.value)} className="rd-filter-select">
            <option value="">-- Tất cả Cú Lừa Nhóm T · D · C --</option>
            {LISTENING_TRAP_GROUPS.map((grp) => (
              <optgroup key={grp.id} label={grp.title}>
                {LISTENING_TRAP_TYPES.filter((tr) => tr.group === grp.id).map((tr) => <option key={tr.code} value={tr.code}>{tr.code} · {tr.name}</option>)}
              </optgroup>
            ))}
          </select>
          <div />
          <div />
        </div>
      </div>

      <div className="rd-list-meta">
        <span>Tìm thấy <strong>{filtered.length}</strong> câu sai trong thư viện{grouped.length > 0 && <> · thuộc <strong>{grouped.length}</strong> đề</>}</span>
        <div className="flex items-center gap-2">
          {hasActiveFilters && <button type="button" onClick={() => { setSearchTerm(''); setFilterType(''); setFilterCode(''); setFilterTrap(''); setFilterTime(''); }} className="rd-reset-filter"><RotateCcw className="w-3 h-3" /><span>Xóa bộ lọc</span></button>}
          {grouped.length > 0 && <button type="button" onClick={toggleAllGroups} className="rd-expand-all-btn"><ChevronsUpDown className="w-3.5 h-3.5" /><span>{allGroupsExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}</span></button>}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rd-empty-card">Không tìm thấy câu sai nào khớp với bộ lọc tìm kiếm.</div>
      ) : (
        <div className="rd-lib-groups">
          {grouped.map((group) => {
            const isGroupExpanded = expandedGroups.has(group.name);
            return (
              <div key={group.name} className={`rd-lib-group ${isGroupExpanded ? 'is-expanded' : ''}`}>
                <div className="rd-lib-group-head" onClick={() => toggleGroup(group.name)}>
                  <div className="rd-lib-group-left">
                    <div className="rd-lib-group-title-row">
                      <h3 className="rd-lib-group-title">{group.name}</h3>
                      <span className={`rd-mode-pill ${group.mode === 'section' ? 'rd-mode-pill--passage' : 'rd-mode-pill--full'}`}>{group.mode === 'section' ? `Part ${group.sectionNumber || ''}` : 'Full Test 40Q'}</span>
                      <span className="rd-wrong-count-pill">{group.items.length} câu sai</span>
                    </div>
                    {group.date && <div className="rd-lib-group-sub"><Calendar className="w-3.5 h-3.5" /><span>{group.date}</span></div>}
                  </div>
                  <button type="button" onClick={(e) => { e.stopPropagation(); toggleGroup(group.name); }} className={`rd-lib-toggle-btn ${isGroupExpanded ? 'is-open' : ''}`} aria-expanded={isGroupExpanded}>
                    {isGroupExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}<span>{isGroupExpanded ? 'Ẩn câu sai' : 'Hiện câu sai'}</span>
                  </button>
                </div>

                {isGroupExpanded && (
                  <div className="rd-lib-group-body">
                    {group.items.map((q) => {
                      const canonicalCodes = getCanonicalListeningErrorCodes(q);
                      const traps = getCanonicalListeningDetectedTraps(q);
                      const counterArgs = getCleanListeningCounterArguments(q);
                      const hasDetails = Boolean(q.aiDetailed?.step1_correctExplanation || q.aiAnalysis || q.debateSummary || q.lesson || traps.length > 0 || counterArgs.length > 0);
                      const isExpanded = expandedIds.has(q.id);
                      const isPlaying = playingId === q.id;
                      const isLoadingAudio = loadingAudioId === q.id;
                      return (
                        <div key={q.id} className="rd-lib-qcard">
                          <div className="rd-lib-qcard-head">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="rd-qnum-pill">Câu <strong>{q.num}</strong></span>
                              <span className="rd-qtype-pill">{q.type}</span>
                              {q.sectionRef && <span className="rd-qtype-pill">Part {q.sectionRef}</span>}
                              <span className="text-xs text-slate-500">{q.parentTest.date}</span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                              {q.transcript && (
                                <button type="button" onClick={(e) => { e.stopPropagation(); handleToggleAudio(q.id, q.transcript); }} className="rd-act-btn rd-act-btn--dup" title={isPlaying ? 'Dừng audio' : 'Nghe lại'}>
                                  {isLoadingAudio ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isPlaying ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                                  <span>{isLoadingAudio ? 'Đang tải' : isPlaying ? 'Dừng' : 'Nghe lại'}</span>
                                </button>
                              )}
                              {hasDetails && (
                                <button type="button" onClick={(e) => { e.stopPropagation(); toggleExpanded(q.id); }} className="rd-act-btn rd-act-btn--dup" aria-expanded={isExpanded}>
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}<span>{isExpanded ? 'Thu gọn' : 'Xem chi tiết'}</span>
                                </button>
                              )}
                              <button type="button" onClick={(e) => { e.stopPropagation(); onEditTest?.(q.parentTest.id); }} className="rd-act-btn rd-act-btn--edit"><Edit3 className="w-3.5 h-3.5" /><span>Sửa Đề</span></button>
                              <button type="button" onClick={(e) => { e.stopPropagation(); onDeleteQuestion?.(q.parentTest.id, q.id); }} className="rd-act-btn rd-act-btn--del" title="Xóa câu này khỏi đề"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                          </div>

                          {(traps.length > 0 || canonicalCodes.length > 0) && (
                            <div className="flex flex-wrap gap-1.5 mb-2.5">
                              {traps.map((tr) => { const meta = getListeningTrapMeta(tr.code); return <span key={tr.code} className="library-error-tag inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200" title={tr.evidence || meta.name}><span className="font-mono">{meta.code}</span><span>·</span><span>{meta.name}</span></span>; })}
                              {canonicalCodes.map((code) => { const def = getListeningErrorMeta(code); return <span key={code} className="library-error-tag inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200"><span className="font-mono">{code}</span><span>·</span><span>{def.name}</span></span>; })}
                            </div>
                          )}

                          {q.qText && <div className="text-[15px] text-slate-800 mb-2.5 font-medium leading-relaxed"><strong className="text-slate-500 font-semibold mr-1">Câu hỏi:</strong><span>{q.qText}</span></div>}
                          {(q.userAns || q.correctAns) && <div className="rd-lib-ans-strip"><span className="text-rose-600 font-bold">❌ Bạn chọn: {q.userAns || 'Chưa rõ'}</span><span className="text-slate-300">|</span><span className="text-emerald-700 font-bold">✅ Đáp án đúng: {q.correctAns || 'Chưa rõ'}</span></div>}

                          {isExpanded && (
                            <div className="mt-3 space-y-2.5">
                              {q.transcript && <div className="bg-slate-50/80 p-3.5 rounded-lg border border-slate-200 space-y-1"><strong className="text-indigo-700 block text-sm">Transcript đoạn nghe:</strong>{(() => {
                                const lines = String(q.transcript || '').split(/\n+/).map((l)=>l.trim()).filter(Boolean);
                                const total = lines.reduce((sum,l)=>sum+Math.max(1,l.length),0) || 1;
                                let cum = 0;
                                const activeIdx = (playingId === q.id && lines.length>0) ? lines.findIndex((l)=>{ cum += Math.max(1,l.length); return (cum/total) >= playbackRatio - 0.01; }) : -1;
                                return <div className="space-y-1">{lines.map((line, idx) => {
                                  const isActive = playingId === q.id && activeIdx === idx;
                                  const isPast = playingId === q.id && activeIdx >= 0 && idx < activeIdx;
                                  return <p key={idx} className={`text-[15px] leading-relaxed whitespace-pre-line transition-all ${isActive ? 'font-extrabold text-slate-900 not-italic' : isPast ? 'text-slate-600 italic' : 'text-slate-700 italic'}`}>{line}</p>;
                                })}</div>;
                              })()}</div>}
                              {(q.aiDetailed?.step1_correctExplanation || q.aiAnalysis) && (
                                <div className="bg-slate-50/80 p-3.5 rounded-lg border border-slate-200 space-y-1">
                                  <strong className="text-blue-700 block text-sm">🔍 Phân tích chi tiết:</strong>
                                  {q.aiDetailed?.step1_correctExplanation ? <div className="space-y-2"><FormattedProse text={q.aiDetailed.step1_correctExplanation} className="text-[15px] text-slate-700" />{q.aiDetailed.step2_distractorTrap && <div className="border-t border-slate-200 pt-2"><FormattedProse text={q.aiDetailed.step2_distractorTrap} className="text-[15px] text-slate-700" /></div>}</div> : <FormattedProse text={q.aiAnalysis || ''} className="text-[15px] text-slate-700" />}
                                </div>
                              )}
                              {counterArgs.length > 0 && (
                                <div className="text-[15px] text-rose-950 bg-rose-50/70 p-3.5 rounded-lg border border-rose-200 space-y-2 leading-relaxed">
                                  <strong className="text-rose-800 block text-sm">Phản biện phủ đầu ({counterArgs.length} góc):</strong>
                                  {counterArgs.map((ca, idx) => <div key={idx}><div className="font-semibold">Cãi #{idx + 1}: {ca.objection}</div><div className="text-slate-700 pl-2.5 border-l-2 border-emerald-500 mt-1"><FormattedProse text={ca.rebuttal} className="text-sm text-slate-700" /></div></div>)}
                                </div>
                              )}
                              {q.debateSummary && <div className="text-[15px] text-indigo-950 bg-indigo-50/70 p-3.5 rounded-lg border border-indigo-200 space-y-1.5 leading-relaxed"><strong className="text-indigo-800 block text-sm">💬 Tóm tắt tranh luận đã lưu:</strong><div><strong>Phản biện:</strong> {q.debateSummary.userArguments}</div><div><strong>Chốt hạ:</strong> {q.debateSummary.finalClarification}</div><div><strong>Bài học:</strong> {q.debateSummary.coreTakeaway}</div></div>}
                              {(q.lesson || q.aiDetailed?.step4_actionableRule) && <div className="text-[15px] text-amber-900 bg-amber-50 p-3 rounded-lg border border-amber-200 leading-relaxed font-medium"><strong>💡 Bài học phản xạ:</strong> <FormattedProse text={q.lesson || q.aiDetailed?.step4_actionableRule || ''} className="text-[15px] text-amber-900 inline" /></div>}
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