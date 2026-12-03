import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit2,
  FileText,
  Flag,
  Headphones,
  HelpCircle,
  Loader2,
  Maximize2,
  Play,
  Plus,
  Save,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {
  LISTENING_QUESTION_TYPES,
  ListeningDifficulty,
  ListeningQuestion,
  getListeningTrapMeta,
  normalizeListeningQuestionType,
} from '../../listeningTypes';
import {
  getCanonicalListeningDetectedTraps,
  getListeningPartFromQuestion,
  reAnalyzeSingleListeningQuestionApi,
  resolveListeningPartFullTranscript,
} from '../../utils/listeningAnalysisUtils';
import {
  buildListeningNavigatorSummary,
  extractListeningSignalPairs,
  locateEvidenceInListeningTurns,
  parseMcqStemAndOptions,
  parseSummaryBlankSegments,
  splitTextHighlightSegments,
} from '../../utils/listeningReviewUiUtils';
import { extractStandaloneAnswerLetter, normalizeAnswerPlaceholder, sanitizeBlankPlaceholder } from '../../utils/wordBankUtils';
import {
  classifyListeningInteractiveLayout,
  extractListeningLetterList,
  normalizeListeningQuestionNum,
  parseListeningExplicitOptions,
  stripDuplicateListeningQuestionPrefix,
} from '../../utils/listeningFormatCatalog';
import { playConversationalListeningAudio, stopAllListeningAudio } from '../../utils/ttsPlayer';
import { ListeningQuestionCard } from './ListeningQuestionCard';

interface ListeningSplitReviewWorkspaceProps {
  testName: string;
  testDate: string;
  sectionMode: 'full_test' | 'section';
  sectionNumber: 1 | 2 | 3 | 4;
  testDifficulty: ListeningDifficulty;
  correctCount: number | '';
  totalCount: number | '';
  bandScore: string;
  topic: string;
  transcript: string;
  transcripts: { s1: string; s2: string; s3: string; s4: string };
  questions: ListeningQuestion[];
  testImages: string[];
  editingTestId: string | null;
  enrichingQuestionIds: string[];
  onBackToSetup: () => void;
  onSaveTest: () => void;
  onUpdateQuestion: (updated: ListeningQuestion) => void;
  onDeleteQuestion: (id: string) => void;
  onAddQuestion: () => void;
  onCopyQuestion: (q: ListeningQuestion) => void;
  onUpdateTranscript: (txt: string) => void;
  onUpdateMultiTranscripts: (t: { s1: string; s2: string; s3: string; s4: string }) => void;
  onOpenImageModal: (imgUrl: string) => void;
}

const KEYWORD_HIGHLIGHT_STYLES = [
  'bg-amber-100/90 text-amber-950 rounded px-1 py-0.5',
  'bg-emerald-100/90 text-emerald-950 rounded px-1 py-0.5',
  'bg-rose-100/90 text-rose-950 rounded px-1 py-0.5',
  'bg-sky-100/90 text-sky-950 rounded px-1 py-0.5',
];

export const ListeningSplitReviewWorkspace: React.FC<ListeningSplitReviewWorkspaceProps> = ({
  testName,
  testDate,
  sectionMode,
  sectionNumber,
  correctCount,
  totalCount,
  bandScore,
  topic,
  transcript,
  transcripts,
  questions,
  testImages,
  editingTestId,
  enrichingQuestionIds,
  onBackToSetup,
  onSaveTest,
  onUpdateQuestion,
  onDeleteQuestion,
  onAddQuestion,
  onCopyQuestion,
  onUpdateTranscript,
  onUpdateMultiTranscripts,
  onOpenImageModal,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [rightTab, setRightTab] = useState<'explanation' | 'vocab'>('explanation');
  const [mv, setMv] = useState<'p' | 'q'>('q');
  const [locateEvidence, setLocateEvidence] = useState(true);
  const [transcriptViewMode, setTranscriptViewMode] = useState<'chat' | 'raw'>('chat');
  const [fontSizeLevel, setFontSizeLevel] = useState<0 | 1 | 2>(1);
  const [isEditingTranscriptInline, setIsEditingTranscriptInline] = useState(false);
  const [isEditingQuestionInline, setIsEditingQuestionInline] = useState(false);
  const [isReAnalyzingActive, setIsReAnalyzingActive] = useState(false);
  const [reAnalyzeError, setReAnalyzeError] = useState<string | null>(null);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [playingMode, setPlayingMode] = useState<'snippet' | 'full' | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [splitWidth, setSplitWidth] = useState<number>(() => {
    try {
      const saved = parseFloat(localStorage.getItem('aielts_sp_w') || '');
      return saved >= 28 && saved <= 72 ? saved : 50;
    } catch {
      return 50;
    }
  });

  const orderedQuestions = useMemo(() => {
    return [...questions]
      .map((q, idx) => ({
        q,
        idx,
        partRef: sectionMode === 'section' ? sectionNumber : getListeningPartFromQuestion(q),
        qNum: parseInt(String(q.num || '').replace(/[^\d]/g, ''), 10) || 999 + idx,
      }))
      .sort((a, b) => a.partRef - b.partRef || a.qNum - b.qNum || a.idx - b.idx)
      .map((entry) => entry.q);
  }, [questions, sectionMode, sectionNumber]);

  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const prevQuestionIdsRef = useRef<string[]>(questions.map((q) => q.id));
  const splitMainRef = useRef<HTMLElement | null>(null);
  const splitWidthRef = useRef(50);
  splitWidthRef.current = splitWidth;

  useEffect(() => () => { stopAllListeningAudio(); }, []);

  useEffect(() => {
    const prevIds = new Set(prevQuestionIdsRef.current);
    const addedQ = questions.find((q) => !prevIds.has(q.id));
    if (addedQ && questions.length > prevQuestionIdsRef.current.length) {
      const nextIdx = orderedQuestions.findIndex((q) => q.id === addedQ.id);
      if (nextIdx >= 0) setActiveIndex(nextIdx);
    } else if (activeIndex >= orderedQuestions.length && orderedQuestions.length > 0) {
      setActiveIndex(orderedQuestions.length - 1);
    }
    prevQuestionIdsRef.current = questions.map((q) => q.id);
  }, [questions, orderedQuestions, activeIndex]);

  const activeQuestion = orderedQuestions[activeIndex] || null;

  useEffect(() => {
    setIsEditingQuestionInline(false);
    setReAnalyzeError(null);
    setAudioError(null);
    if (rightScrollRef.current) rightScrollRef.current.scrollTop = 0;
  }, [activeQuestion?.id]);

  useEffect(() => {
    document.body.classList.add('sp-open');
    return () => document.body.classList.remove('sp-open');
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if ((e.target as HTMLElement | null)?.getAttribute?.('role') === 'separator') return;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.key === 'ArrowLeft' && activeIndex > 0) setActiveIndex((idx) => Math.max(0, idx - 1));
      else if (e.key === 'ArrowRight' && activeIndex < orderedQuestions.length - 1) setActiveIndex((idx) => Math.min(orderedQuestions.length - 1, idx + 1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, orderedQuestions.length]);

  const navigatorSummary = useMemo(
    () => buildListeningNavigatorSummary(orderedQuestions, sectionMode, sectionNumber),
    [orderedQuestions, sectionMode, sectionNumber]
  );

  const activePartRef: 1 | 2 | 3 | 4 = activeQuestion
    ? sectionMode === 'section' ? sectionNumber : getListeningPartFromQuestion(activeQuestion)
    : sectionNumber;

  const activePartTranscript = activeQuestion
    ? resolveListeningPartFullTranscript(activeQuestion, transcript, sectionMode, transcripts)
    : sectionMode === 'full_test'
    ? transcripts[`s${activePartRef}` as keyof typeof transcripts] || transcript
    : transcript;

  const aiQuote = (activeQuestion?.aiDetailed?.quote || '').trim();
  const rawQTranscript = (activeQuestion?.transcript || '').trim();
  const rawQIsFullTranscript = Boolean(rawQTranscript && (rawQTranscript.length > 360 || (activePartTranscript && rawQTranscript === activePartTranscript.trim())));
  const kwQText = activeQuestion?.kwQ || activeQuestion?.aiDetailed?.kwQ || '';
  const kwPText = activeQuestion?.kwP || activeQuestion?.aiDetailed?.kwP || '';
  const evidenceQuote = aiQuote || (!rawQIsFullTranscript ? rawQTranscript : '') || kwPText.trim();

  const locatedTranscript = useMemo(
    () => locateEvidenceInListeningTurns(activePartTranscript, activePartRef, evidenceQuote, kwPText, locateEvidence),
    [activePartTranscript, activePartRef, evidenceQuote, kwPText, locateEvidence]
  );

  useEffect(() => {
    if (!locateEvidence || !locatedTranscript.matchedTurnId) return;
    const container = leftScrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-turn-id="${locatedTranscript.matchedTurnId}"]`) as HTMLElement | null;
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [locateEvidence, locatedTranscript.matchedTurnId, activeQuestion?.id, transcriptViewMode]);

  const signalPairs = useMemo(() => (activeQuestion ? extractListeningSignalPairs(activeQuestion) : []), [activeQuestion]);
  const activeTraps = useMemo(() => (activeQuestion ? getCanonicalListeningDetectedTraps(activeQuestion) : []), [activeQuestion]);
  const primaryTrapMeta = activeTraps[0] ? getListeningTrapMeta(activeTraps[0].code) : null;

  const transcriptFontSizeClass = fontSizeLevel === 0 ? 'text-[13.5px] leading-[1.68]' : fontSizeLevel === 1 ? 'text-[14.5px] leading-[1.74]' : 'text-[16px] leading-[1.82]';

  const handleSelectPartInNav = (partNum: 1 | 2 | 3 | 4) => {
    const firstInPart = navigatorSummary.itemsByPart[partNum]?.[0];
    if (firstInPart) setActiveIndex(firstInPart.index);
  };

  const handleToggleMarkReview = () => {
    if (!activeQuestion) return;
    onUpdateQuestion({ ...activeQuestion, markedForReview: !activeQuestion.markedForReview });
  };

  const handleReAnalyzeActive = async () => {
    if (!activeQuestion || isReAnalyzingActive) return;
    setIsReAnalyzingActive(true);
    setReAnalyzeError(null);
    try {
      const result = await reAnalyzeSingleListeningQuestionApi(activeQuestion, activePartTranscript, testName, testImages);
      if (result.ok) onUpdateQuestion(result.updated);
      else setReAnalyzeError(result.error);
    } finally {
      setIsReAnalyzingActive(false);
    }
  };

  const handleLeftTranscriptChange = (nextText: string) => {
    if (sectionMode === 'full_test') {
      const key = `s${activePartRef}` as 's1' | 's2' | 's3' | 's4';
      onUpdateMultiTranscripts({ ...transcripts, [key]: nextText });
    } else {
      onUpdateTranscript(nextText);
    }
  };

  const handlePlayAudioSnippet = (mode: 'snippet' | 'full', overrideText?: string) => {
    const scriptText = (overrideText || (mode === 'full' ? activePartTranscript : locatedTranscript.listenFromHereText || evidenceQuote || activePartTranscript.slice(0, 800))).trim();
    if (!scriptText) { setAudioError('Chưa có transcript cho đoạn nghe này.'); return; }
    if ((audioStatus === 'playing' || audioStatus === 'loading') && playingMode === mode && !overrideText) {
      stopAllListeningAudio(); setAudioStatus('idle'); setPlayingMode(null); return;
    }
    setAudioError(null); setAudioStatus('loading'); setPlayingMode(mode);
    playConversationalListeningAudio({
      text: scriptText, accent: 'gb', playbackRate: 1.0,
      onStart: () => setAudioStatus('playing'),
      onEnd: () => { setAudioStatus('idle'); setPlayingMode(null); },
      onError: (msg) => { setAudioError(msg); setAudioStatus('idle'); setPlayingMode(null); },
    });
  };

  const renderFormatInteractiveWidget = (q: ListeningQuestion) => {
    const normType = normalizeListeningQuestionType(q.type);
    const displayNum = normalizeListeningQuestionNum(q.num) || String(q.num || '').trim();
    const rawSanitized = sanitizeBlankPlaceholder(q.qText || q.transcript || '');
    const cleanedStemText = stripDuplicateListeningQuestionPrefix(rawSanitized, displayNum) || rawSanitized || '(Chưa có nội dung câu hỏi)';
    const cleanUserAns = normalizeAnswerPlaceholder(q.userAns, 'Chưa chọn');
    const cleanCorrectAns = normalizeAnswerPlaceholder(q.correctAns, 'Chưa rõ');
    const layout = classifyListeningInteractiveLayout({ ...q, type: normType, qText: cleanedStemText });
    const parsedOptions = parseListeningExplicitOptions({ qText: cleanedStemText, options: q.options });
    const userLetters = extractListeningLetterList(cleanUserAns);
    const correctLetters = extractListeningLetterList(cleanCorrectAns);
    const fallbackUserLetter = extractStandaloneAnswerLetter(cleanUserAns);
    const fallbackCorrectLetter = extractStandaloneAnswerLetter(cleanCorrectAns);
    const activeUserLetters = userLetters.length > 0 ? userLetters : fallbackUserLetter ? [fallbackUserLetter] : [];
    const activeCorrectLetters = correctLetters.length > 0 ? correctLetters : fallbackCorrectLetter ? [fallbackCorrectLetter] : [];

    const renderWordLimitBadge = () => q.wordLimit ? (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold uppercase tracking-wide">
        <span>Giới hạn từ:</span><span className="font-mono">{q.wordLimit}</span>
      </div>
    ) : null;

    const renderFullComparisonBoxes = (userTitle = '✕ Bạn chọn:', correctTitle = '✓ Đáp án đúng:') => (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div className="px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-950 space-y-1">
          <div className="font-bold text-rose-800 whitespace-nowrap">{userTitle}</div>
          <div className="font-mono font-bold text-[12.5px] leading-snug break-words">{cleanUserAns}</div>
        </div>
        <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-950 space-y-1">
          <div className="font-bold text-emerald-800 whitespace-nowrap">{correctTitle}</div>
          <div className="font-mono font-extrabold text-[12.5px] leading-snug break-words">{cleanCorrectAns}</div>
        </div>
      </div>
    );

    if (layout === 'mcq_choices' || layout === 'mcq_text_diff') {
      const stemText = stripDuplicateListeningQuestionPrefix(parsedOptions.stem || cleanedStemText, displayNum) || cleanedStemText;
      const stemSegments = splitTextHighlightSegments(stemText, kwQText);
      return (
        <div className="space-y-3">
          {renderWordLimitBadge()}
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{displayNum}.</span>
            {stemSegments.map((seg, i) => seg.highlightIndex !== null ? <mark key={i} className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}>{seg.text}</mark> : <span key={i}>{seg.text}</span>)}
          </div>
          {layout === 'mcq_choices' ? (
            <div className="space-y-1.5" role="group" aria-label="Lựa chọn trắc nghiệm Listening">
              {parsedOptions.choices.map((choice, cIdx) => {
                const lbl = (choice.label || String.fromCharCode(65 + cIdx)).toUpperCase();
                const isCorrect = activeCorrectLetters.includes(lbl);
                const isWrongUser = activeUserLetters.includes(lbl) && !isCorrect;
                return (
                  <button key={`${lbl}-${cIdx}`} type="button" onClick={() => onUpdateQuestion({ ...q, userAns: `${lbl} (${choice.text})` })}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-[13.5px] flex items-start justify-between gap-3 transition-colors cursor-pointer ${isCorrect ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold' : isWrongUser ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold' : 'bg-white border-slate-200/90 text-slate-700 hover:bg-slate-50'}`}>
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className={`w-6 h-6 rounded-full border font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${isCorrect ? 'bg-emerald-600 border-emerald-600 text-white' : isWrongUser ? 'bg-rose-600 border-rose-600 text-white' : 'bg-slate-100 border-slate-300 text-slate-700'}`}>{lbl}</span>
                      <span className="leading-snug break-words">{choice.text}</span>
                    </div>
                    {(isCorrect || isWrongUser) && <span className={`text-[11px] font-bold whitespace-nowrap shrink-0 mt-0.5 ${isCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>{isCorrect ? '✓ Đúng' : '✕ Bạn chọn'}</span>}
                  </button>
                );
              })}
            </div>
          ) : renderFullComparisonBoxes()}
        </div>
      );
    }

    if (layout === 'matching_options' || layout === 'matching_letter_grid' || layout === 'matching_phrase_diff') {
      const stemText = stripDuplicateListeningQuestionPrefix(parsedOptions.stem || cleanedStemText, displayNum) || cleanedStemText;
      const stemSegments = splitTextHighlightSegments(stemText, kwQText);
      const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      return (
        <div className="space-y-3">
          {renderWordLimitBadge()}
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{displayNum}.</span>
            {stemSegments.map((seg, i) => seg.highlightIndex !== null ? <mark key={i} className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}>{seg.text}</mark> : <span key={i}>{seg.text}</span>)}
          </div>
          {layout === 'matching_options' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{parsedOptions.hasLetterLabels ? 'Bảng lựa chọn nối thông tin Listening' : 'Danh sách cụm đáp án nối thông tin'}</div>
              <div className="grid grid-cols-1 gap-1.5">
                {parsedOptions.choices.map((choice, cIdx) => {
                  const lbl = choice.label ? choice.label.toUpperCase() : '';
                  const normText = choice.text.trim().toLowerCase();
                  const isCorrect = lbl ? activeCorrectLetters.includes(lbl) || cleanCorrectAns.trim().toLowerCase() === normText : cleanCorrectAns.trim().toLowerCase() === normText;
                  const isWrongUser = (lbl ? activeUserLetters.includes(lbl) || cleanUserAns.trim().toLowerCase() === normText : cleanUserAns.trim().toLowerCase() === normText) && !isCorrect;
                  return (
                    <button key={`${lbl || 'phrase'}-${cIdx}`} type="button" onClick={() => onUpdateQuestion({ ...q, userAns: lbl ? `${lbl} (${choice.text})` : choice.text })}
                      className={`text-left px-3 py-2 rounded-lg border text-[13px] flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${isCorrect ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold' : isWrongUser ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                      <div className="flex items-baseline gap-2 min-w-0">{lbl && <span className={`font-mono font-extrabold text-xs shrink-0 px-1.5 py-0.5 rounded ${isCorrect ? 'bg-emerald-600 text-white' : isWrongUser ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{lbl}</span>}<span className="leading-snug break-words">{choice.text}</span></div>
                      {(isCorrect || isWrongUser) && <span className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${isCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>{isCorrect ? '✓ Đúng' : '✕ Bạn chọn'}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {layout === 'matching_letter_grid' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Mã chữ cái nối thông tin (A–H)</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {letters.map((letter) => {
                  const isCorrect = activeCorrectLetters.includes(letter);
                  const isWrongUser = activeUserLetters.includes(letter) && !isCorrect;
                  return (
                    <button key={letter} type="button" onClick={() => onUpdateQuestion({ ...q, userAns: letter })}
                      className={`min-w-[38px] h-9 px-2.5 rounded-lg border font-mono text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-center gap-1 ${isCorrect ? 'bg-emerald-600 border-emerald-600 text-white' : isWrongUser ? 'bg-rose-600 border-rose-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'}`}>
                      <span>{letter}</span>{isCorrect && <span aria-hidden="true">✓</span>}{isWrongUser && <span aria-hidden="true">✕</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {(layout === 'matching_phrase_diff' || layout === 'matching_options' || activeCorrectLetters.length === 0 || activeUserLetters.length === 0) && renderFullComparisonBoxes()}
        </div>
      );
    }

    if (layout === 'map_letter_grid') {
      const stemSegments = splitTextHighlightSegments(cleanedStemText, kwQText);
      const mapLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
      return (
        <div className="space-y-3">
          {renderWordLimitBadge()}
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{displayNum}.</span>
            {stemSegments.map((seg, i) => seg.highlightIndex !== null ? <mark key={i} className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}>{seg.text}</mark> : <span key={i}>{seg.text}</span>)}
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Nhãn vị trí trên bản đồ / sơ đồ (A–I)</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {mapLetters.map((letter) => {
                const isCorrect = activeCorrectLetters.includes(letter);
                const isWrongUser = activeUserLetters.includes(letter) && !isCorrect;
                return (
                  <button key={letter} type="button" onClick={() => onUpdateQuestion({ ...q, userAns: letter })}
                    className={`min-w-[36px] h-9 px-2.5 rounded-lg border font-mono text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-center gap-1 ${isCorrect ? 'bg-emerald-600 border-emerald-600 text-white' : isWrongUser ? 'bg-rose-600 border-rose-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'}`}>
                    <span>{letter}</span>{isCorrect && <span aria-hidden="true">✓</span>}{isWrongUser && <span aria-hidden="true">✕</span>}
                  </button>
                );
              })}
            </div>
          </div>
          {(activeCorrectLetters.length === 0 || activeUserLetters.length === 0) && renderFullComparisonBoxes()}
        </div>
      );
    }

    const blankSegments = parseSummaryBlankSegments(cleanedStemText);
    const hasBlank = blankSegments.some((s) => s.type === 'blank');
    return (
      <div className="space-y-3">
        {renderWordLimitBadge()}
        <div className="text-[15px] font-semibold text-slate-900 leading-[1.85] whitespace-pre-line">
          <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{displayNum}.</span>
          {hasBlank ? blankSegments.map((seg, idx) => seg.type === 'blank' ? (
            <span key={idx} className="inline-flex items-center gap-1.5 mx-1 px-2.5 py-0.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-mono align-baseline">
              <span className="text-rose-700 line-through font-bold">{cleanUserAns}</span>
              <span className="text-slate-400">→</span>
              <span className="text-emerald-700 font-extrabold">{cleanCorrectAns}</span>
            </span>
          ) : <span key={idx}>{seg.text}</span>) : <span>{cleanedStemText}</span>}
        </div>
        {renderFullComparisonBoxes(normType === 'ShortAnswer' ? '✕ Bạn trả lời:' : '✕ Bạn điền:', '✓ Đáp án đúng:')}
      </div>
    );
  };

  const go = (d: number) => { const idx = activeIndex + d; if (idx >= 0 && idx < orderedQuestions.length) setActiveIndex(idx); };
  const pickPart = (pNum: 1 | 2 | 3 | 4) => { const first = navigatorSummary.itemsByPart[pNum]?.[0]; if (first) setActiveIndex(first.index); setMv('p'); };
  const curList = navigatorSummary.itemsByPart[activePartRef] || [];
  const curInList = curList.findIndex((x) => x.index === activeIndex);

  const saveSplitWidth = (v: number) => {
    try {
      localStorage.setItem('aielts_sp_w', String(v));
    } catch {
      // ignore storage errors
    }
  };
  const handleSplitDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = splitMainRef.current?.getBoundingClientRect();
    if (!rect) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('sp-drag');
    const handleMove = (ev: PointerEvent) => {
      setSplitWidth(Math.min(72, Math.max(28, ((ev.clientX - rect.left) / rect.width) * 100)));
    };
    const handleUp = () => {
      el.removeEventListener('pointermove', handleMove);
      el.removeEventListener('pointerup', handleUp);
      el.removeEventListener('pointercancel', handleUp);
      document.body.classList.remove('sp-drag');
      saveSplitWidth(splitWidthRef.current);
    };
    el.addEventListener('pointermove', handleMove);
    el.addEventListener('pointerup', handleUp);
    el.addEventListener('pointercancel', handleUp);
  };
  const handleSplitGripKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0;
    if (!delta) return;
    e.preventDefault();
    e.stopPropagation();
    setSplitWidth((v) => {
      const next = Math.min(72, Math.max(28, v + delta));
      saveSplitWidth(next);
      return next;
    });
  };

  return (
    <div data-testid="listening-split-review-workspace" className={`sp-root sp-mv-${mv}`} role="dialog" aria-modal="true" aria-label="Giao diện Sửa Đề Chia Đôi - Listening">
      <header className="sp-top">
        <button type="button" className="sp-back" onClick={() => { stopAllListeningAudio(); onBackToSetup(); }}>
          <X className="w-4 h-4" /><span>Nhập ảnh &amp; đề</span>
        </button>
        <div className="sp-title">
          <b>{testName || (sectionMode === 'full_test' ? 'Đề nghe chưa đặt tên' : `Part ${sectionNumber}`)}</b>
          <span>{orderedQuestions.length} câu sai{typeof correctCount === 'number' && typeof totalCount === 'number' ? ` · Đúng ${correctCount}/${totalCount}` : ''}</span>
        </div>
        <div className="sp-seg" role="tablist">
          <button type="button" role="tab" aria-selected={mv === 'p'} className={mv === 'p' ? 'on' : ''} onClick={() => setMv('p')}>Transcript</button>
          <button type="button" role="tab" aria-selected={mv === 'q'} className={mv === 'q' ? 'on' : ''} onClick={() => setMv('q')}>Câu sai</button>
        </div>
        {bandScore ? <span className="sp-band" title="Band ước tính"><small>Band</small>{bandScore}</span> : null}
        <button type="button" onClick={() => setFontSizeLevel((prev) => ((prev + 1) % 3) as 0 | 1 | 2)} className="sp-tool" title="Thay đổi cỡ chữ transcript" aria-label="Thay đổi cỡ chữ transcript" style={{ padding: '9px 12px' }}>Aa</button>
        <button type="button" onClick={handleToggleMarkReview} disabled={!activeQuestion} className="sp-tool" title={activeQuestion?.markedForReview ? 'Bỏ đánh dấu cần ôn kỹ' : 'Đánh dấu cờ cần ôn kỹ'} style={{ padding: '9px 12px', color: activeQuestion?.markedForReview ? 'var(--rd-amber)' : undefined }}><Flag className="w-4 h-4" /></button>
        <button type="button" className="sp-save" onClick={onSaveTest}><Save className="w-4 h-4" /><span>{editingTestId ? 'Cập nhật đề' : 'Lưu đề'}</span></button>
      </header>

      <main
        className="sp-main"
        ref={splitMainRef}
        style={{ gridTemplateColumns: `minmax(0,${splitWidth}fr) 16px minmax(0,${100 - splitWidth}fr)` }}
      >
        <section className="sp-pane sp-pane-p" aria-label="Transcript">
          <div className="sp-pane-head">
            {sectionMode === 'full_test' ? (
              <div className="sp-ptabs" role="tablist">
                {[1, 2, 3, 4].map((n) => {
                  const pn = n as 1 | 2 | 3 | 4;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="tab"
                      aria-selected={pn === activePartRef}
                      className={`sp-ptab sp-p${n}${pn === activePartRef ? ' on' : ''}`}
                      onClick={() => pickPart(pn)}
                    >
                      <span className="sp-ptab-t"><small>Part</small><b>{n}</b></span>
                      <em>{(navigatorSummary.itemsByPart[pn] || []).length}</em>
                    </button>
                  );
                })}
              </div>
            ) : <span className="sp-kicker">TRANSCRIPT</span>}
            <div className="flex items-center gap-1.5 flex-wrap">
              {locatedTranscript.isDialogue && (
                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-bold">
                  <button type="button" onClick={() => setTranscriptViewMode('chat')} className={`px-2.5 py-1 rounded-md whitespace-nowrap cursor-pointer ${transcriptViewMode === 'chat' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}>Hội thoại</button>
                  <button type="button" onClick={() => setTranscriptViewMode('raw')} className={`px-2.5 py-1 rounded-md whitespace-nowrap cursor-pointer ${transcriptViewMode === 'raw' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}>Văn bản gốc</button>
                </div>
              )}
              <button type="button" className="sp-tool" onClick={() => setIsEditingTranscriptInline((v) => !v)}>
                {isEditingTranscriptInline ? <Check className="w-4 h-4" /> : <Edit2 className="w-4 h-4" />}
                <span>{isEditingTranscriptInline ? 'Xong' : 'Sửa transcript'}</span>
              </button>
            </div>
          </div>
          <div ref={leftScrollRef} className="sp-pane-body sp-read">
            {isEditingTranscriptInline ? (
              <textarea className="sp-edit" value={activePartTranscript} placeholder={`Dán nội dung Transcript Part ${activePartRef} vào đây...`} onChange={(e) => handleLeftTranscriptChange(e.target.value)} autoFocus />
            ) : locatedTranscript.turns.length > 0 ? (
              <article>
                <div className="sp-kicker">{sectionMode === 'full_test' ? `PART ${activePartRef}` : 'TRANSCRIPT'}{topic ? ` · ${topic}` : ''}</div>
                <h2>Transcript Hội Thoại · Part {activePartRef}</h2>
                <div className={transcriptFontSizeClass}>
                  {locatedTranscript.isDialogue && transcriptViewMode === 'chat' ? (
                    <div className="space-y-3.5" data-testid="listening-chat-transcript">
                      {locatedTranscript.turns.map((turn) => {
                        const isRight = turn.side === 'right';
                        return (
                          <div key={turn.id} data-turn-id={turn.id} className={`flex items-end gap-2.5 ${isRight ? 'justify-end' : 'justify-start'}`}>
                            {!isRight && <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 mb-0.5" aria-hidden="true"><User className="w-3.5 h-3.5" /></div>}
                            <div className={`max-w-[85%] flex flex-col ${isRight ? 'items-end' : 'items-start'}`}>
                              <div className="flex items-center gap-2 mb-1 px-1">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{turn.speaker}</span>
                                {turn.isMatched && <button type="button" onClick={() => handlePlayAudioSnippet('snippet', turn.text)} className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer"><Volume2 className="w-3 h-3" /><span>Nghe câu này</span></button>}
                              </div>
                              <div className={`rounded-2xl px-4 py-2.5 border transition-colors ${isRight ? 'rounded-br-sm' : 'rounded-bl-sm'} ${turn.isMatched ? 'bg-amber-50/90 border-amber-300 ring-1 ring-amber-200 text-slate-950' : isRight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-100/90 border-slate-200/90 text-slate-900'}`}>
                                {turn.segments.map((seg, sIdx) => seg.isEvidence && seg.isKeyword ? <mark key={sIdx} className="bg-emerald-200/85 text-slate-950 font-semibold rounded px-0.5">{seg.text}</mark> : seg.isEvidence ? <mark key={sIdx} className="bg-amber-200/75 text-slate-950 rounded px-0.5">{seg.text}</mark> : seg.isKeyword ? <mark key={sIdx} className="bg-emerald-100/90 text-emerald-950 font-medium rounded px-0.5">{seg.text}</mark> : <span key={sIdx}>{seg.text}</span>)}
                              </div>
                            </div>
                            {isRight && <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 mb-0.5" aria-hidden="true"><User className="w-3.5 h-3.5" /></div>}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-4" data-testid="listening-monologue-transcript">
                      {locatedTranscript.turns.map((turn) => (
                        <p key={turn.id} data-turn-id={turn.id} className={`rounded-xl transition-colors ${turn.isMatched ? 'bg-amber-50/60 px-3.5 py-2.5 -mx-3.5 ring-1 ring-amber-200/90' : ''}`}>
                          {locatedTranscript.isDialogue && <span className="font-mono text-xs font-extrabold text-slate-700 mr-2">{turn.speaker}:</span>}
                          {turn.segments.map((seg, sIdx) => seg.isEvidence && seg.isKeyword ? <mark key={sIdx} className="bg-emerald-200/85 text-slate-950 font-semibold rounded px-0.5">{seg.text}</mark> : seg.isEvidence ? <mark key={sIdx} className="bg-amber-200/75 text-slate-950 rounded px-0.5">{seg.text}</mark> : seg.isKeyword ? <mark key={sIdx} className="bg-emerald-100/90 text-emerald-950 font-medium rounded px-0.5">{seg.text}</mark> : <span key={sIdx}>{seg.text}</span>)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ) : (
              <div className="sp-empty">
                <Headphones className="w-8 h-8 sp-ic" />
                <b>Chưa có transcript cho Part {activePartRef}</b>
                <span>Bấm "Sửa transcript" để dán nội dung, câu sai bên phải sẽ đối chiếu với đoạn này.</span>
              </div>
            )}
          </div>
        </section>

        <div
          className="sp-grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo để đổi độ rộng transcript và câu sai"
          aria-valuenow={Math.round(splitWidth)}
          aria-valuemin={28}
          aria-valuemax={72}
          tabIndex={0}
          title="Kéo để chỉnh · bấm đúp để về 50/50"
          onPointerDown={handleSplitDragStart}
          onKeyDown={handleSplitGripKeyDown}
          onDoubleClick={() => {
            setSplitWidth(50);
            saveSplitWidth(50);
          }}
        >
          <i />
        </div>

        <section className="sp-pane sp-pane-q" aria-label="Câu sai">
          <div className="sp-pane-head">
            <span className="sp-kicker">CÂU SAI{sectionMode === 'full_test' ? ` · PART ${activePartRef}` : ''}</span>
            <span className="sp-count">{activeQuestion ? `Câu ${curInList >= 0 ? curInList + 1 : activeIndex + 1}/${curList.length || orderedQuestions.length}` : '0 câu'}</span>
          </div>
          <div ref={rightScrollRef} className="sp-pane-body sp-qbody">
            {!activeQuestion ? (
              <div className="sp-empty"><Check className="w-8 h-8 sp-ic" /><b>Part {activePartRef} chưa có câu sai</b><span>Chọn Part khác ở phía trên hoặc quay lại để quét thêm ảnh.</span></div>
            ) : (
              <div className="sp-qwrap space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div role="tablist" aria-label="Chế độ xem câu hỏi" className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-1 gap-1 shadow-2xs">
                    <button type="button" role="tab" aria-selected={rightTab === 'explanation'} onClick={() => setRightTab('explanation')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${rightTab === 'explanation' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}><HelpCircle className="w-3.5 h-3.5" /><span>Giải thích</span></button>
                    <button type="button" role="tab" aria-selected={rightTab === 'vocab'} onClick={() => setRightTab('vocab')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${rightTab === 'vocab' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}><FileText className="w-3.5 h-3.5" /><span>Từ vựng{(activeQuestion.aiDetailed?.vocabulary?.length || 0) > 0 ? ` (${activeQuestion.aiDetailed?.vocabulary?.length})` : ''}</span></button>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button type="button" onClick={handleReAnalyzeActive} disabled={isReAnalyzingActive || enrichingQuestionIds.includes(activeQuestion.id)} className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50" title="AI phân tích lại 4 bước câu hỏi này">
                      {isReAnalyzingActive || enrichingQuestionIds.includes(activeQuestion.id) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}<span>Phân tích lại</span>
                    </button>
                    <button type="button" onClick={() => setIsEditingQuestionInline((v) => !v)} className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${isEditingQuestionInline ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'}`}><Edit2 className="w-3.5 h-3.5" /><span>{isEditingQuestionInline ? 'Đóng sửa' : 'Sửa câu'}</span></button>
                    <button type="button" onClick={onAddQuestion} className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer shrink-0" title="Thêm câu hỏi"><Plus className="w-4 h-4" /></button>
                    <button type="button" onClick={() => onCopyQuestion(activeQuestion)} className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer shrink-0" title="Sao chép câu"><Copy className="w-4 h-4" /></button>
                    <button type="button" onClick={() => onDeleteQuestion(activeQuestion.id)} className="p-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 cursor-pointer shrink-0" title="Xóa câu"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 font-mono tabular-nums whitespace-nowrap">Question {activeQuestion.num}</span>
                    <select value={normalizeListeningQuestionType(activeQuestion.type)} onChange={(e) => onUpdateQuestion({ ...activeQuestion, type: e.target.value as any })} aria-label="Dạng câu hỏi" className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer">
                      {LISTENING_QUESTION_TYPES.map((qt) => <option key={qt.code} value={qt.code}>{qt.name}</option>)}
                    </select>
                  </div>
                  <div className="text-xs font-semibold text-slate-500 flex items-center gap-2 whitespace-nowrap">
                    <span>Part {activePartRef}</span>
                    {activeQuestion.markedForReview && <span className="text-amber-700 font-bold">· Đang đánh dấu cờ</span>}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                  {isEditingQuestionInline ? (
                    <div className="space-y-3 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div><label className="font-bold text-slate-700 block mb-1">Số câu</label><input type="text" value={activeQuestion.num} onChange={(e) => onUpdateQuestion({ ...activeQuestion, num: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900" /></div>
                        <div><label className="font-bold text-slate-700 block mb-1">Part</label><select value={activePartRef} onChange={(e) => onUpdateQuestion({ ...activeQuestion, sectionRef: Number(e.target.value) as 1 | 2 | 3 | 4 })} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-900"><option value={1}>Part 1</option><option value={2}>Part 2</option><option value={3}>Part 3</option><option value={4}>Part 4</option></select></div>
                        <div><label className="font-bold text-rose-700 block mb-1">Bạn chọn (Sai)</label><input type="text" value={activeQuestion.userAns} onChange={(e) => onUpdateQuestion({ ...activeQuestion, userAns: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 font-mono font-bold text-rose-900" /></div>
                        <div><label className="font-bold text-emerald-700 block mb-1">Đáp án đúng</label><input type="text" value={activeQuestion.correctAns} onChange={(e) => onUpdateQuestion({ ...activeQuestion, correctAns: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 font-mono font-bold text-emerald-900" /></div>
                      </div>
                      <div><label className="font-bold text-slate-700 block mb-1">Nội dung câu hỏi</label><textarea rows={3} value={activeQuestion.qText} onChange={(e) => onUpdateQuestion({ ...activeQuestion, qText: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 text-xs sm:text-sm" /></div>
                      <div><label className="font-bold text-slate-700 block mb-1">Transcript đoạn nghe</label><textarea rows={2} value={activeQuestion.transcript} onChange={(e) => onUpdateQuestion({ ...activeQuestion, transcript: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-800 text-xs" /></div>
                      <div className="flex justify-end"><button type="button" onClick={() => setIsEditingQuestionInline(false)} className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"><Check className="w-3.5 h-3.5" /><span>Áp dụng chỉnh sửa</span></button></div>
                    </div>
                  ) : renderFormatInteractiveWidget(activeQuestion)}

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <div className="flex items-center gap-2 text-xs flex-wrap">
                      <button type="button" onClick={() => handlePlayAudioSnippet('snippet')} className={`px-2.5 py-1.5 rounded-xl border font-bold inline-flex items-center gap-1.5 cursor-pointer ${audioStatus !== 'idle' && playingMode === 'snippet' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                        {audioStatus === 'loading' && playingMode === 'snippet' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : audioStatus === 'playing' && playingMode === 'snippet' ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3.5 h-3.5" />}<span>Nghe đoạn này</span>
                      </button>
                      <button type="button" onClick={() => handlePlayAudioSnippet('full')} className={`px-2.5 py-1.5 rounded-xl border font-bold inline-flex items-center gap-1.5 cursor-pointer ${audioStatus !== 'idle' && playingMode === 'full' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                        {audioStatus === 'loading' && playingMode === 'full' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : audioStatus === 'playing' && playingMode === 'full' ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}<span>Nghe cả Part</span>
                      </button>
                      {audioError && <span className="text-rose-600 font-medium">{audioError}</span>}
                    </div>
                  </div>

                  {activeQuestion.images && activeQuestion.images.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-2.5 overflow-x-auto">
                      <span className="text-[11px] font-bold text-slate-500 shrink-0">Ảnh câu hỏi gốc:</span>
                      {activeQuestion.images.map((img, i) => (
                        <button key={i} type="button" onClick={() => onOpenImageModal(img)} className="relative group w-20 h-14 rounded-lg border border-slate-200 overflow-hidden shrink-0 bg-slate-100 cursor-pointer" title="Bấm để phóng to ảnh gốc">
                          <img src={img} alt={`Ảnh gốc ${i + 1}`} className="w-full h-full object-contain" />
                          <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"><Maximize2 className="w-3.5 h-3.5 text-white" /></span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {rightTab === 'explanation' ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <h3 className="text-[13px] font-bold text-slate-800">Giải thích chi tiết &amp; Phân tích 4 bước</h3>
                      <button type="button" role="switch" aria-checked={locateEvidence} onClick={() => setLocateEvidence((v) => !v)} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors">
                        <span className="whitespace-nowrap">Định vị đáp án</span>
                        <span className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${locateEvidence ? 'bg-emerald-600 justify-end' : 'bg-slate-300 justify-start'}`}><span className="w-3.5 h-3.5 rounded-full bg-white shadow-2xs" /></span>
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                        <div className="flex items-center gap-2 font-bold text-slate-900"><span className="text-blue-600 font-mono">≡</span><span>Tín hiệu nghe</span><span className="text-slate-300">|</span><span className="text-slate-500 font-medium">So sánh câu hỏi & transcript</span></div>
                        {locatedTranscript.matchedTurnId && locateEvidence && (
                          <button type="button" onClick={() => { const container = leftScrollRef.current; const el = container?.querySelector(`[data-turn-id="${locatedTranscript.matchedTurnId}"]`) as HTMLElement | null; el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} className="text-xs font-bold text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer">Cuộn tới dẫn chứng ↗</button>
                        )}
                      </div>
                      {signalPairs.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap gap-2.5">
                            {signalPairs.map((pair, pIdx) => (
                              <div key={pIdx} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex-wrap">
                                <span className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 font-semibold">{pair.qPhrase}</span>
                                <span className="font-mono font-bold text-slate-500">{pair.relation}</span>
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 font-semibold">{pair.pPhrase}</span>
                                {pair.note && <span className="text-[11px] text-slate-500 ml-0.5">({pair.note})</span>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="text-[13.5px] text-slate-800 leading-relaxed">
                        <span className="font-bold text-slate-900 mr-1.5">Question:</span>
                        {splitTextHighlightSegments(sanitizeBlankPlaceholder(activeQuestion.qText), kwQText).map((seg, i) => seg.highlightIndex !== null ? <mark key={i} className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}>{seg.text}</mark> : <span key={i}>{seg.text}</span>)}
                      </div>
                      {(evidenceQuote || locatedTranscript.matchedTurnId) && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/55 p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-900">Dẫn chứng transcript</span>
                            {locatedTranscript.matchedTurnId && locateEvidence && <span className="text-[11px] font-bold text-amber-700">Đã highlight bên trái</span>}
                          </div>
                          <p className="text-[13px] text-slate-800 leading-relaxed whitespace-pre-line">
                            "{(locatedTranscript.turns.find((t) => t.id === locatedTranscript.matchedTurnId)?.text) || evidenceQuote || 'Chưa có dẫn chứng transcript.'}"
                          </p>
                        </div>
                      )}
                    </div>

                    {reAnalyzeError && <div className="px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-medium">{reAnalyzeError}</div>}

                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
                      <h4 className="text-sm font-extrabold text-slate-900">Phân tích 4 bước</h4>
                      <div className="space-y-3 text-[13.5px] text-slate-800 leading-relaxed">
                        {activeQuestion.aiDetailed?.step1_correctExplanation && <div><div className="text-xs font-bold text-emerald-700 mb-1">1. Vì sao đáp án đúng</div><p className="whitespace-pre-line">{activeQuestion.aiDetailed.step1_correctExplanation}</p></div>}
                        {activeQuestion.aiDetailed?.step2_distractorTrap && <div className="pt-2 border-t border-slate-100"><div className="text-xs font-bold text-rose-700 mb-1">2. Bẫy / distractor</div><p className="whitespace-pre-line">{activeQuestion.aiDetailed.step2_distractorTrap}</p></div>}
                        {activeQuestion.aiDetailed?.step3_cognitiveDiagnosis && <div className="pt-2 border-t border-slate-100"><div className="text-xs font-bold text-blue-700 mb-1">3. Chẩn đoán nhận thức</div><p className="whitespace-pre-line">{activeQuestion.aiDetailed.step3_cognitiveDiagnosis}</p></div>}
                        {activeQuestion.aiDetailed?.step4_actionableRule && <div className="pt-2 border-t border-slate-100"><div className="text-xs font-bold text-amber-700 mb-1">4. Quy tắc hành động</div><p className="whitespace-pre-line">{activeQuestion.aiDetailed.step4_actionableRule}</p></div>}
                        {!activeQuestion.aiDetailed?.step1_correctExplanation && !activeQuestion.aiDetailed?.step2_distractorTrap && !activeQuestion.aiDetailed?.step3_cognitiveDiagnosis && !activeQuestion.aiDetailed?.step4_actionableRule && (
                          <p className="text-slate-500 italic">Chưa có phân tích 4 bước. Bấm "Phân tích lại" để AI tạo phân tích.</p>
                        )}
                      </div>
                    </div>

                    {activeTraps.length > 0 && (
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
                        <h4 className="text-sm font-extrabold text-slate-900">Cú lừa Examiner</h4>
                        <div className="flex flex-wrap gap-2">
                          {activeTraps.map((tr, i) => {
                            const meta = getListeningTrapMeta(tr.code);
                            return <span key={`${tr.code}-${i}`} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-purple-50 text-purple-900 border border-purple-200" title={tr.evidence || meta.name}><span className="font-mono mr-1">{meta.code}</span>{meta.name}</span>;
                          })}
                        </div>
                        {primaryTrapMeta && <p className="text-xs text-slate-600">{primaryTrapMeta.groupLabel} · {primaryTrapMeta.name}</p>}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
                      <h3 className="text-[13px] font-bold text-slate-800">Từ vựng & cụm cần nhớ</h3>
                      {(activeQuestion.aiDetailed?.vocabulary || []).length > 0 ? (
                        <div className="space-y-2">
                          {(activeQuestion.aiDetailed?.vocabulary || []).map((v, i) => (
                            <div key={i} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                              <div className="font-bold text-slate-900 text-sm">{v.word}</div>
                              {v.meaning && <div className="text-xs text-slate-700 mt-0.5">{v.meaning}</div>}
                              {v.synonym && <div className="text-xs text-slate-500 mt-1 italic">Synonym: {v.synonym}</div>}
                            </div>
                          ))}
                        </div>
                      ) : <p className="text-sm text-slate-500 italic">Chưa có danh sách từ vựng cho câu này.</p>}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="sp-foot">
            <div className="sp-where">
              <b>Câu {activeQuestion?.num || '—'}</b>
              <span>{sectionMode === 'full_test' ? `Part ${activePartRef}` : `Part ${sectionNumber}`} · {curInList >= 0 ? curInList + 1 : 0}/{curList.length || orderedQuestions.length}</span>
            </div>
            <div className="sp-dots" role="navigation" aria-label="Chọn câu sai">
              {sectionMode === 'full_test' && [1, 2, 3, 4].map((p) => {
                const pn = p as 1 | 2 | 3 | 4;
                const items = navigatorSummary.itemsByPart[pn] || [];
                if (items.length === 0) return null;
                return (
                  <React.Fragment key={pn}>
                    <button type="button" className="sp-dot-p" onClick={() => pickPart(pn)}>P{pn}</button>
                    {items.map((it) => (
                      <button key={it.id} type="button" className={`sp-dot-q${it.index === activeIndex ? ' on' : ''}`} style={{ ['--c' as any]: it.isMarkedForReview ? '#d97706' : '#e03a52' }} onClick={() => setActiveIndex(it.index)} title={`Câu ${it.displayNum}`}>{it.displayNum}</button>
                    ))}
                  </React.Fragment>
                );
              })}
              {sectionMode !== 'full_test' && orderedQuestions.map((q, idx) => (
                <button key={q.id} type="button" className={`sp-dot-q${idx === activeIndex ? ' on' : ''}`} style={{ ['--c' as any]: '#e03a52' }} onClick={() => setActiveIndex(idx)} title={`Câu ${q.num}`}>{q.num}</button>
              ))}
            </div>
            <div className="sp-step">
              <button type="button" className="sp-nav" disabled={activeIndex <= 0} onClick={() => go(-1)}><ChevronLeft className="w-4 h-4" /><span>Trước</span></button>
              <button type="button" className="sp-nav sp-nav-next" disabled={activeIndex >= orderedQuestions.length - 1} onClick={() => go(1)}><span>Tiếp</span><ChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};