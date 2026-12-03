import React, { useState } from 'react';
import { IELTSTest, calculateAcademicReadingBand } from '../types';
import { Layers, X, Check } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  tests: IELTSTest[];
  onMergeSuccess: (mergedTest: IELTSTest) => void;
}

export const MergePassagesModal: React.FC<Props> = ({
  isOpen,
  onClose,
  tests,
  onMergeSuccess,
}) => {
  const [selectedP1, setSelectedP1] = useState<string>('');
  const [selectedP2, setSelectedP2] = useState<string>('');
  const [selectedP3, setSelectedP3] = useState<string>('');
  const [mergedName, setMergedName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const passageTests = tests.filter((t) => t.mode === 'passage');

  const t1 = tests.find((t) => t.id === selectedP1);
  const t2 = tests.find((t) => t.id === selectedP2);
  const t3 = tests.find((t) => t.id === selectedP3);

  const totalCorrect = (t1?.correct || 0) + (t2?.correct || 0) + (t3?.correct || 0);
  const totalQuestions = (t1?.total || 0) + (t2?.total || 0) + (t3?.total || 0);
  const estimatedBand = calculateAcademicReadingBand(totalCorrect, totalQuestions || 40);

  const handleMerge = () => {
    setErrorMsg(null);
    const chosenCount = [t1, t2, t3].filter(Boolean).length;
    if (chosenCount < 2) {
      setErrorMsg('Vui lòng chọn ít nhất 2 passage để gộp thành 1 đề!');
      return;
    }

    const defaultTitle = mergedName.trim() || `Đề Gộp: ${t1?.name || ''} + ${t2?.name || ''} + ${t3?.name || ''}`.slice(0, 60);

    const mergedQuestions = [
      ...(t1?.questions || []),
      ...(t2?.questions || []),
      ...(t3?.questions || []),
    ];

    const mergedTest: IELTSTest = {
      id: `merged-${Date.now()}`,
      name: defaultTitle,
      date: new Date().toISOString().slice(0, 10),
      mode: 'full_test',
      correct: totalCorrect,
      total: totalQuestions || 40,
      band: estimatedBand,
      difficulty: 'cambridge_standard',
      topic: `${t1?.topic || ''}, ${t2?.topic || ''}, ${t3?.topic || ''}`.replace(/^, |, $/g, ''),
      lesson: `Bài học tổng hợp từ 3 passage: ${t1?.lesson || ''} | ${t2?.lesson || ''} | ${t3?.lesson || ''}`,
      passageText: `--- PASSAGE 1 ---\n${t1?.passageText || ''}\n\n--- PASSAGE 2 ---\n${t2?.passageText || ''}\n\n--- PASSAGE 3 ---\n${t3?.passageText || ''}`,
      isDraft: false,
      questions: mergedQuestions,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    onMergeSuccess(mergedTest);
    onClose();
  };

  return (
    <div className="theme-modal fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="theme-modal-card bg-white border border-slate-200 rounded-3xl max-w-xl w-full p-6 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Gộp Các Passage Lẻ Thành Đề 40 Câu</h2>
            <p className="text-xs text-slate-500">
              Chọn các passage bạn đã làm rải rác để gộp thành 1 đề Full Test hoàn chỉnh tính Band chuẩn
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            ⚠️ {errorMsg}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Tên đề gộp mới:</label>
            <input
              type="text"
              value={mergedName}
              onChange={(e) => setMergedName(e.target.value)}
              placeholder="VD: Đề Full Test 01"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-blue-700 block mb-1">Passage 1 (13 câu):</label>
              <select
                value={selectedP1}
                onChange={(e) => setSelectedP1(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
              >
                <option value="">-- Chọn Passage 1 --</option>
                {passageTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.correct}/{t.total})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-blue-700 block mb-1">Passage 2 (13 câu):</label>
              <select
                value={selectedP2}
                onChange={(e) => setSelectedP2(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
              >
                <option value="">-- Chọn Passage 2 --</option>
                {passageTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.correct}/{t.total})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-blue-700 block mb-1">Passage 3 (14 câu):</label>
              <select
                value={selectedP3}
                onChange={(e) => setSelectedP3(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500"
              >
                <option value="">-- Chọn Passage 3 --</option>
                {passageTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.correct}/{t.total})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Aggregate Preview Banner */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-medium">Tổng kết quả sau gộp:</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5">
                {totalCorrect} / {totalQuestions} câu đúng
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500 font-medium">Band Dự Đoán:</div>
              <div className="text-2xl font-black text-amber-600 font-mono">Band {estimatedBand}</div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              Hủy
            </button>
            <button
              onClick={handleMerge}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Gộp Thành Đề Hoàn Chỉnh</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
