import React, { useState } from 'react';
import {
  IELTSTest,
  QUESTION_TYPES,
  EstimatedBandData,
  calculateAcademicReadingBand,
  getErrorTypeMeta,
  getRequiredCorrectForBand,
  formatExamDate,
  UserProfile,
  getTargetBand,
} from '../types';
import {
  Sparkles,
  TrendingUp,
  ShieldCheck,
  AlertTriangle,
  Award,
  Loader2,
  BarChart3,
  Compass,
} from 'lucide-react';

interface Props {
  tests: IELTSTest[];
  profile?: UserProfile | null;
}

export const BandEstimatorView: React.FC<Props> = ({ tests, profile }) => {
  const [aiData, setAiData] = useState<EstimatedBandData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const targetBand = getTargetBand(profile);
  const currentBand = profile?.currentBand ?? 7;
  const requiredForTarget = getRequiredCorrectForBand(targetBand);
  const examDateLabel = formatExamDate(profile?.examDate);

  const validTests = tests.filter((t) => t.total > 0 && !t.isDraft);
  const totalCorrect = validTests.reduce((acc, t) => acc + t.correct, 0);
  const totalQuestions = validTests.reduce((acc, t) => acc + t.total, 0);
  const avgAccuracy = totalQuestions > 0 ? (totalCorrect / totalQuestions) * 100 : 0;
  const scaledAvgCorrect = Math.round((avgAccuracy / 100) * 40);
  const currentCalculatedBand = calculateAcademicReadingBand(scaledAvgCorrect, 40);

  const errorCounts: Record<string, number> = {};
  validTests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      Object.entries(q.errors || {}).forEach(([c, n]) => {
        errorCounts[c] = (errorCounts[c] || 0) + n;
      });
    });
  });

  const sortedErrors = Object.entries(errorCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => {
      const def = getErrorTypeMeta(code);
      return { code, name: def.name, count, def };
    });

  const questionTypeErrors: Record<string, number> = {};
  validTests.forEach((t) => {
    (t.questions || []).forEach((q) => {
      questionTypeErrors[q.type] = (questionTypeErrors[q.type] || 0) + 1;
    });
  });

  const handleRunAiEvaluation = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/gemini/estimate-band-and-roadmap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: {
            targetBand,
            currentBand: Number(currentCalculatedBand) || profile?.currentBand || 0,
            examDate: profile?.examDate,
            displayName: profile?.displayName,
          },
          testsData: validTests.map((t) => ({
            name: t.name,
            date: t.date,
            mode: t.mode,
            passageNumber: t.passageNumber,
            correct: t.correct,
            total: t.total,
            band: t.band,
            difficulty: t.difficulty,
            errorCount: Object.keys(t.questions || {}).length,
            errorsRecorded: (t.questions || []).map((q) => ({
              num: q.num,
              type: q.type,
              errors: Object.keys(q.errors || {}),
              userAns: q.userAns,
              correctAns: q.correctAns,
            })),
          })),
        }),
      });

      const json = await res.json();
      if (json.success && json.data) {
        setAiData(json.data);
      } else {
        setErrorMsg('Không thể ước lượng: ' + (json.error || 'Vui lòng thử lại'));
      }
    } catch (err: any) {
      setErrorMsg('Lỗi: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header Banner */}
      <div className="ui-hero ui-hero--blue bg-gradient-to-r from-blue-50 via-indigo-50 to-white border border-blue-200 rounded-2xl p-6 shadow-xs relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200 mb-3">
              <Compass className="w-3.5 h-3.5 text-blue-600" />
              <span>Hệ Thống Ước Lượng Điểm Thi Thật & Mô Phỏng Độ Khó</span>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Đánh Giá Năng Lực & Dự Đoán Điểm Thi ({examDateLabel})
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Mô hình AI phân tích phân vị số câu đúng, tần suất bẫy ngôn ngữ & logic (Taxonomy v8.0) và khả năng chịu tải khi gặp đề khó (Actual Test) vs đề chuẩn (Cambridge).
            </p>
          </div>

          <button
            onClick={handleRunAiEvaluation}
            disabled={isLoading || validTests.length === 0}
            className="px-6 py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 shrink-0"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI Đang Phân Tích Dữ Liệu...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>⚡ Chạy Giám Khảo AI Đánh Giá</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-semibold text-rose-700 flex items-center justify-between">
          <span>⚠️ {errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs text-rose-500 hover:text-rose-800 underline ml-3"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Top 3 Core Metrics */}
      <div className="ui-stat-grid grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Estimated Band */}
        <div className="ui-stat ui-stat--band bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-2">
            <span>BAND THỰC TẾ DỰ ĐOÁN</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-amber-600 font-mono">
              {aiData?.estimatedBand?.currentBand || currentCalculatedBand}
            </span>
            <span className="text-xs text-slate-500 font-semibold">
              (Khoảng: {aiData?.estimatedBand?.minBand || Number(currentCalculatedBand) - 0.5} –{' '}
              {aiData?.estimatedBand?.maxBand || Number(currentCalculatedBand) + 0.5})
            </span>
          </div>
          <div className="mt-3 text-xs text-emerald-700 font-bold">
            🎯 Mục tiêu của bạn: <strong className="text-slate-900">Band {targetBand.toFixed(1)}</strong> (≥{' '}
            {requiredForTarget}/40 câu)
          </div>
        </div>

        {/* Stability Index */}
        <div className="ui-stat ui-stat--stability bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-2">
            <span>ĐỘ ỔN ĐỊNH ĐIỂM SỐ</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-emerald-600 font-mono">
              {aiData?.estimatedBand?.stabilityPercentage || Math.min(95, Math.round(avgAccuracy))}%
            </span>
            <span className="text-xs text-slate-500">qua {validTests.length} bài làm</span>
          </div>
          <div className="w-full bg-slate-100 h-2.5 rounded-full mt-3 overflow-hidden border border-slate-200">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-700"
              style={{ width: `${aiData?.estimatedBand?.stabilityPercentage || Math.min(95, Math.round(avgAccuracy))}%` }}
            />
          </div>
        </div>

        {/* Gap to 8.0 */}
        <div className="ui-stat ui-stat--gap bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-2">
            <span>KHOẢNG CÁCH TỚI {targetBand.toFixed(1)}</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {Math.max(0, requiredForTarget - scaledAvgCorrect)} câu đúng nữa
          </div>
          <p className="text-xs text-slate-600 mt-2 font-medium">
            {aiData?.estimatedBand?.gapToTarget ||
              `Hiện đúng trung bình ${scaledAvgCorrect}/40. Cần nâng thêm ~${Math.max(
                0,
                requiredForTarget - scaledAvgCorrect
              )} câu để khóa cứng band ${targetBand.toFixed(1)} trước ngày thi ${examDateLabel}.`}
          </p>
        </div>
      </div>

      {/* Difficulty Simulations Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
        <h3 className="text-base font-bold text-slate-900 mb-2 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-blue-600" />
          <span>Mô Phỏng Điểm Số Theo Độ Khó Đề Thi Thật (Difficulty Stress Test)</span>
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Khi thi thật, độ khó dao động tùy ca thi. Dưới đây là ước tính điểm bạn sẽ nhận được tương ứng với từng kiểu đề:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            aiData?.difficultySimulations || [
              {
                level: 'Đề Dễ (Cam 11–14)',
                expectedBand: '8.0 – 8.5',
                note: 'Chủ đề quen thuộc, ít bẫy phủ định/mức độ tuyệt đối và ít bẫy suy luận ngoài văn bản.',
              },
              {
                level: 'Đề Chuẩn (Cam 17–19)',
                expectedBand: '7.5 – 8.0',
                note: 'Mật độ lệch paraphrase, bẫy lặp từ khóa bề mặt và hoán đổi chủ thể tăng rõ ở Passage 2 & 3.',
              },
              {
                level: 'Đề Khó / Actual Test',
                expectedBand: '7.0 – 7.5',
                note: 'Bẫy khái quát hóa từ ví dụ, bẫy mệnh đề bổ nghĩa phức và bẫy nhầm nhân quả xuất hiện dày đặc.',
              },
            ]
          ).map((sim, i) => (
            <div key={i} className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="text-xs font-bold text-slate-600 mb-1">{sim.level}</div>
                <div className="text-2xl font-extrabold text-blue-700 font-mono">{sim.expectedBand}</div>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{sim.note}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Weaknesses & Error Traps */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
          <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <span>Kẻ Trộm Điểm Lớn Nhất (Top Bẫy Mắc Phải)</span>
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Triệt tiêu các mã lỗi hàng đầu dưới đây (thống kê riêng từ bài làm của bạn) sẽ trực tiếp đẩy bạn từ{' '}
            {(Number(currentCalculatedBand) || currentBand).toFixed(1)} lên {targetBand.toFixed(1)}+:
          </p>

          <div className="space-y-3">
            {sortedErrors.length === 0 ? (
              <div className="text-center py-6 text-slate-400 text-xs">Chưa có mã lỗi nào được ghi nhận.</div>
            ) : (
              sortedErrors.slice(0, 5).map((err) => (
                <div key={err.code} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <span className="font-mono text-rose-600 font-extrabold">{err.code}</span>
                      <span>·</span>
                      <span>{err.name}</span>
                    </span>
                    <span className="text-xs font-bold text-rose-700 font-mono px-2 py-0.5 rounded bg-rose-50 border border-rose-200">
                      {err.count} lần
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{err.def?.desc}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
          <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
            <Compass className="w-4 h-4 text-blue-600" />
            <span>Phân Vị Theo Dạng Câu Hỏi</span>
          </h3>
          <p className="text-xs text-slate-500 mb-4">Số câu làm sai theo từng dạng:</p>

          <div className="space-y-2.5">
            {Object.entries(questionTypeErrors).length === 0 ? (
              <div className="text-center py-6 text-slate-400 text-xs">Chưa có câu sai nào được lưu.</div>
            ) : (
              Object.entries(questionTypeErrors)
                .sort((a, b) => b[1] - a[1])
                .map(([qType, count]) => {
                  const qDef = QUESTION_TYPES.find((qt) => qt.code === qType);
                  return (
                    <div key={qType} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <span className="font-semibold text-slate-800">{qDef?.name || qType}</span>
                      <span className="font-mono font-bold text-blue-700 px-2.5 py-0.5 rounded bg-white border border-slate-200 shadow-2xs">
                        {count} câu sai
                      </span>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </div>

      {/* AI Coach Verdict */}
      {aiData?.coachVerdict && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 shadow-2xs">
          <h3 className="text-base font-bold text-emerald-800 mb-2 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>Đánh Giá Toàn Diện Của Huấn Luyện Viên IELTS</span>
          </h3>
          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">{aiData.coachVerdict}</p>
        </div>
      )}
    </div>
  );
};
