import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Copy, Layers, Type } from 'lucide-react';

interface Props {
  mode: 'full_test' | 'passage';
  passageNumber?: 1 | 2 | 3;
  passageText: string;
  passages?: {
    p1?: string;
    p2?: string;
    p3?: string;
  };
  activePassage?: 1 | 2 | 3;
  onChangeActivePassage?: (p: 1 | 2 | 3) => void;
  passageImageCounts?: {
    p1?: number;
    p2?: number;
    p3?: number;
  };
  onChangePassageText: (text: string) => void;
  onChangeMultiPassage: (passages: { p1: string; p2: string; p3: string }) => void;
  testName?: string;
}

export const PassageEditor: React.FC<Props> = ({
  mode,
  passageNumber = 1,
  passageText,
  passages = { p1: '', p2: '', p3: '' },
  activePassage,
  onChangeActivePassage,
  passageImageCounts,
  onChangePassageText,
  onChangeMultiPassage,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [internalActivePassage, setInternalActivePassage] = useState<1 | 2 | 3>(1);
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const activeFullTestPassage = activePassage ?? internalActivePassage;

  const setActiveFullTestPassage = (p: 1 | 2 | 3) => {
    setInternalActivePassage(p);
    onChangeActivePassage?.(p);
  };

  const currentText =
    mode === 'full_test' ? passages?.[`p${activeFullTestPassage}` as 'p1' | 'p2' | 'p3'] || '' : passageText;

  const countWords = (txt: string) => (txt ? txt.trim().split(/\s+/).filter(Boolean).length : 0);
  const currentWordCount = countWords(currentText);
  const totalFullTestWords =
    countWords(passages?.p1 || '') + countWords(passages?.p2 || '') + countWords(passages?.p3 || '');

  const handleCopy = (txt: string, key: string) => {
    if (!txt) return;
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleAddParagraphMarker = () => {
    const lines = currentText.split('\n');
    let markerIndex = 65;
    const updated = lines
      .map((line) => {
        if (line.trim().length > 40 && !line.trim().startsWith('[')) {
          const letter = String.fromCharCode(markerIndex++);
          return `[${letter}] ${line}`;
        }
        return line;
      })
      .join('\n');

    if (mode === 'full_test') {
      onChangeMultiPassage({
        p1: passages.p1 || '',
        p2: passages.p2 || '',
        p3: passages.p3 || '',
        [`p${activeFullTestPassage}`]: updated,
      } as { p1: string; p2: string; p3: string });
    } else {
      onChangePassageText(updated);
    }
  };

  const handleTextChange = (val: string) => {
    if (mode === 'full_test') {
      onChangeMultiPassage({
        p1: passages.p1 || '',
        p2: passages.p2 || '',
        p3: passages.p3 || '',
        [`p${activeFullTestPassage}`]: val,
      } as { p1: string; p2: string; p3: string });
    } else {
      onChangePassageText(val);
    }
  };

  const fontSizePx = fontSize === 'sm' ? '0.95rem' : fontSize === 'lg' ? '1.15rem' : '1.0625rem';

  return (
    <div className="ui-pane ui-passage-card bg-white border border-slate-200 rounded-2xl shadow-2xs transition-all mb-4">
      <div className="ui-pane-head px-6 pt-5 pb-1 flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-base font-bold text-slate-900">
                {mode === 'full_test'
                  ? '3 Đoạn Văn Bài Đọc (Passage 1 – 2 – 3)'
                  : `Đoạn Văn Bài Đọc (Passage ${passageNumber})`}
              </span>
              <span className="dm-badge">
                {mode === 'full_test' ? `Tổng ${totalFullTestWords} từ` : `${currentWordCount} từ`}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed max-w-2xl">
              {mode === 'full_test'
                ? 'Phân chia rõ ràng 3 Passage riêng biệt để AI tra chiếu chuẩn xác theo từng phần thi 40 câu.'
                : 'Dán bài đọc vào đây để AI tự động trích dẫn bằng chứng và bắt cặp paraphrase.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {currentText && (
            <button
              type="button"
              onClick={() => handleCopy(currentText, 'cur')}
              className="dm-tool"
              title="Sao chép bài đọc hiện tại"
            >
              <Copy className="w-4 h-4" />
              <span>{copiedKey === 'cur' ? 'Đã chép!' : 'Copy'}</span>
            </button>
          )}
          <button
            type="button"
            className="dm-tool"
            onClick={() => setIsCollapsed(!isCollapsed)}
            title={isCollapsed ? 'Mở rộng' : 'Thu gọn'}
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="ui-pane-body px-6 pb-6 pt-3 space-y-4">
          {mode === 'full_test' && (
            <div className="ui-passage-tabs flex items-center gap-3 flex-wrap">
              <span className="text-sm font-bold text-slate-700 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-blue-600" />
                Chọn Passage:
              </span>
              {[1, 2, 3].map((pNum) => {
                const pKey = `p${pNum}` as 'p1' | 'p2' | 'p3';
                const words = countWords(passages?.[pKey] || '');
                const imgCount = passageImageCounts?.[pKey] || 0;
                const isActive = activeFullTestPassage === pNum;
                return (
                  <button
                    key={pNum}
                    type="button"
                    className={`dm-chip${isActive ? ' on' : ''}`}
                    aria-pressed={isActive}
                    onClick={() => setActiveFullTestPassage(pNum as 1 | 2 | 3)}
                  >
                    <span>Passage {pNum}</span>
                    <small>(Q{pNum === 1 ? '1–13' : pNum === 2 ? '14–26' : '27–40'})</small>
                    {words > 0 && <span className="w-2 h-2 rounded-full bg-emerald-400 ml-0.5" title="Đã có văn bản" />}
                    {imgCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-blue-100 text-blue-700">
                        {imgCount} ảnh
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="dm-bar">
            <span className="dm-row">
              <span className="text-sm text-slate-600 font-semibold">Công cụ đoạn:</span>
              <button
                type="button"
                className="dm-tool"
                onClick={handleAddParagraphMarker}
                title="Gắn [A], [B], [C] cho từng đoạn"
              >
                <Type className="w-4 h-4 text-blue-600" />
                <span>Gắn nhãn [A] [B] [C]</span>
              </button>
              <span className="dm-fsz" role="group" aria-label="Cỡ chữ">
                <button type="button" aria-pressed={fontSize === 'sm'} aria-label="Chữ nhỏ" style={{ fontSize: '0.8rem' }} onClick={() => setFontSize('sm')}>A</button>
                <button type="button" aria-pressed={fontSize === 'md'} aria-label="Chữ vừa" onClick={() => setFontSize('md')}>A</button>
                <button type="button" aria-pressed={fontSize === 'lg'} aria-label="Chữ lớn" style={{ fontSize: '1.15rem' }} onClick={() => setFontSize('lg')}>A</button>
              </span>
            </span>
            <span className="text-sm text-slate-500 font-medium">
              {mode === 'full_test' ? (
                <span>
                  Đang sửa: <strong className="text-blue-700">Passage {activeFullTestPassage}</strong> ({currentWordCount} từ)
                </span>
              ) : (
                <span>Đã nhập {currentWordCount} từ</span>
              )}
            </span>
          </div>

          <textarea
            value={currentText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              mode === 'full_test'
                ? `Dán nội dung Passage ${activeFullTestPassage} (cho các câu từ ${
                    activeFullTestPassage === 1 ? '1 đến 13' : activeFullTestPassage === 2 ? '14 đến 26' : '27 đến 40'
                  }) vào đây...`
                : 'Dán toàn bộ văn bản Passage vào đây...'
            }
            rows={6}
            className="w-full focus:outline-none font-sans leading-relaxed resize-y min-h-[180px]"
            style={{ fontSize: fontSizePx }}
          />
        </div>
      )}
    </div>
  );
};
