import React, { useState } from 'react';
import {
  ListeningTest,
  LISTENING_ERROR_GROUPS,
  LISTENING_ERROR_TYPES,
  LISTENING_TRAP_GROUPS,
  LISTENING_TRAP_TYPES,
  LISTENING_QUESTION_TYPES,
  normalizeListeningQuestionType,
} from '../../listeningTypes';
import {
  getCanonicalListeningErrorCodes,
  getCanonicalListeningDetectedTraps,
} from '../../utils/listeningAnalysisUtils';
import { UserProfile, getRequiredCorrectForBand, formatExamDate, getTargetBand } from '../../types';
import {
  BarChart3,
  TrendingUp,
  Headphones,
  ShieldAlert,
  Target,
  Brain,
  Compass,
  Flame,
  Lightbulb,
} from 'lucide-react';

interface Props {
  tests: ListeningTest[];
  profile?: UserProfile | null;
}

export const ListeningAnalyticsView: React.FC<Props> = ({ tests, profile }) => {
  const targetBand = getTargetBand(profile);
  const requiredCorrect = getRequiredCorrectForBand(targetBand);
  const examDateLabel = formatExamDate(profile?.examDate);
  const totalTests = tests.length;
  const [selectedGroup, setSelectedGroup] = useState<string>(LISTENING_ERROR_GROUPS[0]?.id || 'audio');
  const totalQuestions = tests.reduce((sum, t) => sum + (t.total || 0), 0);
  const totalCorrect = tests.reduce((sum, t) => sum + (t.correct || 0), 0);
  const totalWrong = tests.reduce((sum, t) => sum + (t.questions || []).length, 0);
  const avgAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  // Normalize all stored student error codes (canonical A/B/P/S + legacy migrated)
  const codeCounts: Record<string, number> = {};
  // Count AI-detected Examiner traps (Nhóm T, D, C)
  const trapCounts: Record<string, number> = {};
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      const codes = getCanonicalListeningErrorCodes(q);
      codes.forEach((c) => {
        codeCounts[c] = (codeCounts[c] || 0) + 1;
      });
      const traps = getCanonicalListeningDetectedTraps(q);
      traps.forEach((tr) => {
        trapCounts[tr.code] = (trapCounts[tr.code] || 0) + 1;
      });
    });
  });

  // Question type frequency
  const typeCounts: Record<string, number> = {};
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      const norm = normalizeListeningQuestionType(q.type);
      typeCounts[norm] = (typeCounts[norm] || 0) + 1;
    });
  });

  // Section breakdown (Part 1 - 4)
  const sectionCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  tests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      const s = q.sectionRef || 1;
      sectionCounts[s] = (sectionCounts[s] || 0) + 1;
    });
  });

  const groupMetaStyles: Record<
    string,
    { barColor: string; badgeClass: string; icon: React.ReactNode }
  > = {
    audio: {
      barColor: 'bg-indigo-600 dark:bg-indigo-400',
      badgeClass: 'text-indigo-700 bg-indigo-50',
      icon: <ShieldAlert className="w-4 h-4 text-indigo-600" />,
    },
    logic: {
      barColor: 'bg-rose-600 dark:bg-rose-400',
      badgeClass: 'text-rose-700 bg-rose-50',
      icon: <Flame className="w-4 h-4 text-rose-600" />,
    },
    reflex: {
      barColor: 'bg-amber-500 dark:bg-amber-400',
      badgeClass: 'text-amber-700 bg-amber-50',
      icon: <Brain className="w-4 h-4 text-amber-600" />,
    },
    tactical: {
      barColor: 'bg-emerald-600 dark:bg-emerald-400',
      badgeClass: 'text-emerald-700 bg-emerald-50',
      icon: <Compass className="w-4 h-4 text-emerald-600" />,
    },
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5 text-indigo-600" />
            <span>Tổng số đề làm</span>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">{totalTests}</div>
          <div className="text-[11px] text-slate-400 font-medium">{totalQuestions} câu đã luyện tập</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
            <span>Số câu sai ghi nhận</span>
          </div>
          <div className="text-2xl font-black text-rose-600 font-mono">{totalWrong}</div>
          <div className="text-[11px] text-slate-400 font-medium">Đã gắn mã lỗi Nhóm A · B · P · S</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            <span>Độ chính xác trung bình</span>
          </div>
          <div className="text-2xl font-black text-emerald-600 font-mono">{avgAccuracy}%</div>
          <div className="text-[11px] text-slate-400 font-medium">
            {totalCorrect} / {totalQuestions} câu đúng
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-amber-500" />
            <span>Mục tiêu Nước Rút</span>
          </div>
          <div className="text-2xl font-black text-indigo-700 font-mono">
            {targetBand.toFixed(1)}+
          </div>
          <div className="text-[11px] text-indigo-600 font-bold">
            Cần đúng ≥ {requiredCorrect}/40 câu · thi {examDateLabel}
          </div>
        </div>
      </div>

      {/* Part 1 - 4 Breakdown */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-indigo-600" />
          <span>Phân Bổ Câu Sai Theo 4 Phần Nghe (Section / Part)</span>
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { part: 1, label: 'Part 1: Hội thoại đời sống', count: sectionCounts[1], color: 'border-blue-200 bg-blue-50/50 text-blue-900' },
            { part: 2, label: 'Part 2: Độc thoại / Bản đồ', count: sectionCounts[2], color: 'border-amber-200 bg-amber-50/50 text-amber-900' },
            { part: 3, label: 'Part 3: Thảo luận học thuật', count: sectionCounts[3], color: 'border-indigo-200 bg-indigo-50/50 text-indigo-900' },
            { part: 4, label: 'Part 4: Bài giảng chuyên ngành', count: sectionCounts[4], color: 'border-purple-200 bg-purple-50/50 text-purple-900' },
          ].map((s) => (
            <div key={s.part} className={`p-3 rounded-xl border ${s.color} space-y-1`}>
              <div className="text-xs font-bold">{s.label}</div>
              <div className="text-xl font-black font-mono">{s.count} câu sai</div>
              <div className="text-[10px] text-slate-500">
                {totalWrong > 0 ? `${Math.round((s.count / totalWrong) * 100)}% tổng số lỗi` : '0%'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4-Group Taxonomy Frequency Chart - single chart with group switch */}
      {(() => {
        const grp = LISTENING_ERROR_GROUPS.find((g) => g.id === selectedGroup) || LISTENING_ERROR_GROUPS[0];
        if (!grp) return null;
        const items = LISTENING_ERROR_TYPES.filter((e) => e.group === grp.id)
          .map((e) => ({ ...e, count: codeCounts[e.code] || 0 }))
          .sort((a, b) => b.count - a.count);
        const maxCount = Math.max(...items.map((i) => i.count), 1);
        const style = groupMetaStyles[grp.id] || groupMetaStyles.audio;
        return (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                {style.icon}
                <span>{grp.title}</span>
              </h3>
              <span className="text-xs font-bold text-slate-400 shrink-0">Số lần mắc</span>
            </div>

            <div className="flex items-end justify-between gap-3 sm:gap-4 pt-2">
              {items.map((item) => {
                const pct = maxCount > 0 ? Math.round((item.count / maxCount) * 100) : 0;
                const barH = item.count > 0 ? Math.max(8, pct) : 2;
                return (
                  <div key={item.code} className="flex-1 min-w-0 flex flex-col items-center gap-2">
                    <div className="w-full max-w-[56px] bg-slate-100 dark:bg-slate-700/70 rounded-t-lg overflow-hidden relative flex items-end" style={{ height: 160 }}>
                      <span className="absolute top-1 left-1/2 -translate-x-1/2 text-sm font-mono font-black text-slate-900 dark:text-white bg-white/95 dark:bg-slate-900/95 px-1.5 py-0.5 rounded shadow-sm z-10">{item.count}</span>
                      <div
                        className={`w-full rounded-t-lg transition-all duration-300 ${style.barColor}`}
                        style={{ height: `${barH}%` }}
                        title={`${item.code} ${item.name}: ${item.count}`}
                      />
                    </div>
                    <span className={`font-mono font-extrabold px-2 py-1 rounded text-xs sm:text-sm ${style.badgeClass}`}>{item.code}</span>
                    <span className="text-sm sm:text-[15px] text-slate-700 text-center leading-snug">{item.name}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap pt-2 border-t border-slate-100">
              {LISTENING_ERROR_GROUPS.map((g) => {
                const active = g.id === grp.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroup(g.id)}
                    className={`px-4 py-2.5 rounded-xl text-sm sm:text-base font-extrabold border transition-all cursor-pointer ${active ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'}`}
                  >
                    {g.title.split(':')[0]}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* 8 Examiner "Cú Lừa" Trap Frequency Charts (Nhóm T · D · C — AI tự bóc tách từ transcript) */}
      <div className="bg-white border border-purple-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap border-b border-purple-100 pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-purple-950 uppercase tracking-wide flex items-center gap-2">
              <Target className="w-5 h-5 text-purple-600" />
              <span>Thống Kê 8 Cú Lừa Examiner Cài Trên Băng (AI Tự Bóc Tách · Nhóm T · D · C)</span>
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Trục 1 (Thủ thuật đề thi): AI tự nhận diện trực tiếp từ transcript để kết hợp với mã lỗi học sinh sinh bài học.
            </p>
          </div>
          <span className="text-sm font-bold px-3 py-1.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            Tổng {Object.values(trapCounts).reduce((a, b) => a + b, 0)} lượt bẫy gặp phải
          </span>
        </div>

        <div className="grid grid-cols-[1.45fr_1.05fr_0.75fr] gap-2 sm:gap-3 items-stretch">
          {LISTENING_TRAP_GROUPS.map((tGrp) => {
            const items = LISTENING_TRAP_TYPES.filter((tr) => tr.group === tGrp.id)
              .map((tr) => ({ ...tr, count: trapCounts[tr.code] || 0 }))
              .sort((a, b) => b.count - a.count);
            const maxTrapCount = Math.max(...items.map((i) => i.count), 1);
            const tBarColor =
              tGrp.id === 'vocab' ? 'bg-purple-600 dark:bg-purple-400' : tGrp.id === 'data' ? 'bg-orange-500 dark:bg-orange-400' : 'bg-indigo-600 dark:bg-indigo-400';
            const tBadgeClass =
              tGrp.id === 'vocab'
                ? 'bg-purple-50 text-purple-800 border-purple-200'
                : tGrp.id === 'data'
                ? 'bg-orange-50 text-orange-800 border-orange-200'
                : 'bg-indigo-50 text-indigo-800 border-indigo-200';

            return (
              <div key={tGrp.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:p-4 space-y-3">
                <div className="text-sm font-extrabold text-slate-800 uppercase tracking-wide border-b border-slate-200 pb-2">
                  {tGrp.title}
                </div>
                <div className="flex items-end justify-between gap-2 pt-1">
                  {items.map((item) => {
                    const pct = maxTrapCount > 0 ? Math.round((item.count / maxTrapCount) * 100) : 0;
                    const barH = item.count > 0 ? Math.max(6, pct) : 2;
                    return (
                      <div key={item.code} className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
                        <div className="w-full max-w-[44px] bg-slate-200/60 dark:bg-slate-700/70 rounded-t-md overflow-hidden relative flex items-end" style={{ height: 110 }}>
                          <span className="absolute top-1 left-1/2 -translate-x-1/2 text-sm font-mono font-black text-slate-900 dark:text-white bg-white/95 dark:bg-slate-900/95 px-1.5 py-0.5 rounded shadow-sm z-10">{item.count}</span>
                          <div
                            className={`w-full rounded-t-md transition-all duration-300 ${tBarColor}`}
                            style={{ height: `${barH}%` }}
                            title={`${item.code} ${item.name}: ${item.count}`}
                          />
                        </div>
                        <span className={`font-mono font-extrabold px-1.5 py-0.5 rounded border text-[11px] ${tBadgeClass}`}>{item.code}</span>
                        <span className="text-xs sm:text-sm text-slate-600 text-center leading-snug">{item.name}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Question Types Distribution */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
          <Lightbulb className="w-4 h-4 text-amber-500" />
          <span>Phân Bổ Theo Dạng Câu Hỏi Listening</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
          {LISTENING_QUESTION_TYPES.map((qt) => {
            const c = typeCounts[qt.code] || 0;
            return (
              <div
                key={qt.code}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-slate-800">{qt.name}</span>
                <span className="text-xs font-mono font-extrabold text-indigo-700 shrink-0">{c} câu sai</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
