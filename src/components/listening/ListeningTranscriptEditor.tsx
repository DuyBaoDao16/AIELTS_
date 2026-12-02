import React, { useState } from 'react';
import { FileText, Copy, ChevronDown, ChevronUp, Layers, Scissors } from 'lucide-react';
import { splitCombinedListeningTranscript } from '../../utils/listeningAnalysisUtils';

interface Props {
  mode: 'full_test' | 'section';
  sectionNumber?: 1 | 2 | 3 | 4;
  transcript: string;
  transcripts?: {
    s1?: string;
    s2?: string;
    s3?: string;
    s4?: string;
  };
  onChangeTranscript: (text: string) => void;
  onChangeMultiTranscript: (transcripts: { s1: string; s2: string; s3: string; s4: string }) => void;
}

const PART_RANGES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Q1–10',
  2: 'Q11–20',
  3: 'Q21–30',
  4: 'Q31–40',
};

const PART_DESCS: Record<1 | 2 | 3 | 4, string> = {
  1: '1–10 (Hội thoại đời sống)',
  2: '11–20 (Độc thoại / Bản đồ)',
  3: '21–30 (Thảo luận học thuật)',
  4: '31–40 (Bài giảng chuyên sâu)',
};

export const ListeningTranscriptEditor: React.FC<Props> = ({
  mode,
  sectionNumber = 1,
  transcript,
  transcripts = { s1: '', s2: '', s3: '', s4: '' },
  onChangeTranscript,
  onChangeMultiTranscript,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeFullTestPart, setActiveFullTestPart] = useState<1 | 2 | 3 | 4>(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [splitFeedback, setSplitFeedback] = useState<string | null>(null);

  const currentKey = `s${activeFullTestPart}` as 's1' | 's2' | 's3' | 's4';
  const currentText = mode === 'full_test' ? transcripts?.[currentKey] || '' : transcript;

  const countWords = (txt: string) => (txt ? txt.trim().split(/\s+/).filter(Boolean).length : 0);
  const currentWordCount = countWords(currentText);
  const totalFullTestWords =
    countWords(transcripts?.s1 || '') +
    countWords(transcripts?.s2 || '') +
    countWords(transcripts?.s3 || '') +
    countWords(transcripts?.s4 || '');

  const handleCopy = (txt: string, key: string) => {
    if (!txt) return;
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleTextChange = (val: string) => {
    if (mode === 'full_test') {
      onChangeMultiTranscript({
        s1: transcripts.s1 || '',
        s2: transcripts.s2 || '',
        s3: transcripts.s3 || '',
        s4: transcripts.s4 || '',
        [currentKey]: val,
      });
    } else {
      onChangeTranscript(val);
    }
  };

  const handleAutoSplitParts = () => {
    const split = splitCombinedListeningTranscript(currentText);
    if (!split) {
      setSplitFeedback('Không thấy đủ tiêu đề Part 1–4 / Section 1–4 trong ô hiện tại.');
      setTimeout(() => setSplitFeedback(null), 3000);
      return;
    }
    onChangeMultiTranscript({
      s1: split.s1 || transcripts.s1 || '',
      s2: split.s2 || transcripts.s2 || '',
      s3: split.s3 || transcripts.s3 || '',
      s4: split.s4 || transcripts.s4 || '',
    });
    setSplitFeedback('Đã tự tách sang 4 Part!');
    setTimeout(() => setSplitFeedback(null), 2500);
  };

  return (
    <div className="ui-passage-card bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs transition-all">
      {/* Header bar */}
      <div className="bg-slate-50/80 border-b border-slate-200 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center justify-center w-[22px] h-[22px] rounded-full bg-blue-600 text-white text-xs font-extrabold shrink-0 shadow-[0_0_0_3px_rgba(37,99,235,.16)]">2</span>
              <span className="text-base font-bold text-slate-900">
                {mode === 'full_test'
                  ? '4 Đoạn Transcript Băng Nghe (Part 1 – 2 – 3 – 4)'
                  : `Transcript Băng Nghe (Part ${sectionNumber})`}
              </span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {mode === 'full_test'
                  ? `Tổng ${totalFullTestWords} từ`
                  : `${currentWordCount} từ (~${Math.max(1, Math.round(currentWordCount / 145))} phút nghe)`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {mode === 'full_test'
                ? 'Phân chia rõ ràng 4 Part riêng biệt (Part 1 – 4) để AI tra chiếu chuẩn xác từng câu sai theo Q1–40.'
                : 'Dán transcript đoạn băng Part này (tùy chọn) để AI đối chiếu chính xác từng bẫy âm thanh & phản biện.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {currentText && (
            <button
              type="button"
              onClick={() => handleCopy(currentText, 'cur')}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white hover:bg-slate-100 text-slate-700 transition-colors flex items-center gap-1 border border-slate-200 shadow-2xs cursor-pointer"
              title="Sao chép transcript hiện tại"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedKey === 'cur' ? 'Đã chép!' : 'Copy'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            title={isCollapsed ? 'Mở rộng' : 'Thu gọn'}
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-4 sm:p-5 space-y-3">
          {/* Full Test Mode: 4 Part Tabs (Parity with Reading's 3 Passage Tabs) */}
          {mode === 'full_test' && (
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 flex-wrap">
              <span className="text-xs font-bold text-slate-600 mr-1 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                Chọn Part:
              </span>
              {([1, 2, 3, 4] as const).map((pNum) => {
                const key = `s${pNum}` as 's1' | 's2' | 's3' | 's4';
                const words = countWords(transcripts?.[key] || '');
                const isActive = activeFullTestPart === pNum;
                return (
                  <button
                    key={pNum}
                    type="button"
                    onClick={() => setActiveFullTestPart(pNum)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>Part {pNum}</span>
                    <span className="text-[10px] opacity-80 font-normal">({PART_RANGES[pNum]})</span>
                    {words > 0 && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 ml-0.5" title={`Đã có ${words} từ`} />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick Tools & Editing Indicator */}
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-500">
            <div className="flex items-center gap-2 flex-wrap">
              {mode === 'full_test' && (
                <>
                  <span className="text-[11px] text-slate-600 font-semibold">Công cụ transcript:</span>
                  <button
                    type="button"
                    onClick={handleAutoSplitParts}
                    disabled={!currentText.trim()}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-semibold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
                    title="Nếu bạn vừa dán cả transcript có dòng PART 1..4 hoặc SECTION 1..4 vào chung 1 ô, bấm để tự tách ra 4 Part"
                  >
                    <Scissors className="w-3 h-3 text-indigo-600" />
                    <span>Tự tách Part 1–4</span>
                  </button>
                  {splitFeedback && (
                    <span className="text-[11px] font-semibold text-indigo-700">{splitFeedback}</span>
                  )}
                </>
              )}
            </div>

            <div className="text-[11px] text-slate-500 font-medium">
              {mode === 'full_test' ? (
                <span>
                  Đang sửa: <strong className="text-indigo-700">Part {activeFullTestPart}</strong> ({currentWordCount} từ)
                </span>
              ) : (
                <span>Đã nhập {currentWordCount} từ</span>
              )}
            </div>
          </div>

          <textarea
            value={currentText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              mode === 'full_test'
                ? `Dán transcript Part ${activeFullTestPart} — câu ${PART_DESCS[activeFullTestPart]} vào đây (tùy chọn, hoặc để AI đọc trực tiếp từ ảnh)...`
                : `Dán transcript đoạn băng Part ${sectionNumber} vào đây (tùy chọn)...`
            }
            rows={6}
            className="w-full bg-slate-50/60 border border-slate-200 rounded-xl p-3 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-sans leading-relaxed resize-y min-h-[120px]"
          />
        </div>
      )}
    </div>
  );
};
