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
  const [mobilePane, setMobilePane] = useState<'transcript' | 'question'>('question');
  const [locateEvidence, setLocateEvidence] = useState(true);
  const [transcriptViewMode, setTranscriptViewMode] = useState<'chat' | 'raw'>('chat');
  const [fontSizeLevel, setFontSizeLevel] = useState<0 | 1 | 2>(1);
  const [isEditingTranscriptInline, setIsEditingTranscriptInline] = useState(false);
  const [isEditingQuestionInline, setIsEditingQuestionInline] = useState(false);
  const [isAnswerSheetOpen, setIsAnswerSheetOpen] = useState(false);
  const [isReAnalyzingActive, setIsReAnalyzingActive] = useState(false);
  const [reAnalyzeError, setReAnalyzeError] = useState<string | null>(null);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [playingMode, setPlayingMode] = useState<'snippet' | 'full' | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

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

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAllListeningAudio();
    };
  }, []);

  // Clamp activeIndex if questions shrink, or jump to newly added question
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
    if (rightScrollRef.current) {
      rightScrollRef.current.scrollTop = 0;
    }
  }, [activeQuestion?.id]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnswerSheetOpen) {
        if (e.key === 'Escape') setIsAnswerSheetOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft' && activeIndex > 0) {
        setActiveIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'ArrowRight' && activeIndex < orderedQuestions.length - 1) {
        setActiveIndex((idx) => Math.min(orderedQuestions.length - 1, idx + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, orderedQuestions.length, isAnswerSheetOpen]);

  const navigatorSummary = useMemo(
    () => buildListeningNavigatorSummary(orderedQuestions, sectionMode, sectionNumber),
    [orderedQuestions, sectionMode, sectionNumber]
  );

  const activePartRef: 1 | 2 | 3 | 4 = activeQuestion
    ? sectionMode === 'section'
      ? sectionNumber
      : getListeningPartFromQuestion(activeQuestion)
    : sectionNumber;

  const activePartTranscript = activeQuestion
    ? resolveListeningPartFullTranscript(activeQuestion, transcript, sectionMode, transcripts)
    : sectionMode === 'full_test'
    ? transcripts[`s${activePartRef}` as keyof typeof transcripts] || transcript
    : transcript;

  const aiQuote = (activeQuestion?.aiDetailed?.quote || '').trim();
  const rawQTranscript = (activeQuestion?.transcript || '').trim();
  const rawQIsFullTranscript = Boolean(
    rawQTranscript &&
      (rawQTranscript.length > 360 ||
        (activePartTranscript && rawQTranscript === activePartTranscript.trim()))
  );
  const kwQText = activeQuestion?.kwQ || activeQuestion?.aiDetailed?.kwQ || '';
  const kwPText = activeQuestion?.kwP || activeQuestion?.aiDetailed?.kwP || '';
  const evidenceQuote =
    aiQuote || (!rawQIsFullTranscript ? rawQTranscript : '') || kwPText.trim();

  const locatedTranscript = useMemo(
    () =>
      locateEvidenceInListeningTurns(
        activePartTranscript,
        activePartRef,
        evidenceQuote,
        kwPText,
        locateEvidence
      ),
    [activePartTranscript, activePartRef, evidenceQuote, kwPText, locateEvidence]
  );

  // Scroll left transcript smoothly to matched bubble when switching question or toggling locateEvidence
  useEffect(() => {
    if (!locateEvidence || !locatedTranscript.matchedTurnId) return;
    const container = leftScrollRef.current;
    if (!container) return;
    const el = container.querySelector(
      `[data-turn-id="${locatedTranscript.matchedTurnId}"]`
    ) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [locateEvidence, locatedTranscript.matchedTurnId, activeQuestion?.id, transcriptViewMode]);

  const signalPairs = useMemo(
    () => (activeQuestion ? extractListeningSignalPairs(activeQuestion) : []),
    [activeQuestion]
  );

  const activeTraps = useMemo(
    () => (activeQuestion ? getCanonicalListeningDetectedTraps(activeQuestion) : []),
    [activeQuestion]
  );

  const primaryTrapMeta = activeTraps[0] ? getListeningTrapMeta(activeTraps[0].code) : null;

  const transcriptFontSizeClass =
    fontSizeLevel === 0
      ? 'text-[13.5px] leading-[1.68]'
      : fontSizeLevel === 1
      ? 'text-[14.5px] leading-[1.74]'
      : 'text-[16px] leading-[1.82]';

  const handleSelectPartInNav = (partNum: 1 | 2 | 3 | 4) => {
    const firstInPart = navigatorSummary.itemsByPart[partNum]?.[0];
    if (firstInPart) {
      setActiveIndex(firstInPart.index);
    }
  };

  const handleToggleMarkReview = () => {
    if (!activeQuestion) return;
    onUpdateQuestion({
      ...activeQuestion,
      markedForReview: !activeQuestion.markedForReview,
    });
  };

  const handleReAnalyzeActive = async () => {
    if (!activeQuestion || isReAnalyzingActive) return;
    setIsReAnalyzingActive(true);
    setReAnalyzeError(null);
    try {
      const result = await reAnalyzeSingleListeningQuestionApi(
        activeQuestion,
        activePartTranscript,
        testName,
        testImages
      );
      if (result.ok) {
        onUpdateQuestion(result.updated);
      } else {
        setReAnalyzeError(result.error);
      }
    } finally {
      setIsReAnalyzingActive(false);
    }
  };

  const handleLeftTranscriptChange = (nextText: string) => {
    if (sectionMode === 'full_test') {
      const key = `s${activePartRef}` as 's1' | 's2' | 's3' | 's4';
      onUpdateMultiTranscripts({
        ...transcripts,
        [key]: nextText,
      });
    } else {
      onUpdateTranscript(nextText);
    }
  };

  const handlePlayAudioSnippet = (mode: 'snippet' | 'full', overrideText?: string) => {
    const scriptText = (
      overrideText ||
      (mode === 'full'
        ? activePartTranscript
        : locatedTranscript.listenFromHereText || evidenceQuote || activePartTranscript.slice(0, 800))
    ).trim();

    if (!scriptText) {
      setAudioError('Chưa có transcript cho đoạn nghe này.');
      return;
    }

    if ((audioStatus === 'playing' || audioStatus === 'loading') && playingMode === mode && !overrideText) {
      stopAllListeningAudio();
      setAudioStatus('idle');
      setPlayingMode(null);
      return;
    }

    setAudioError(null);
    setAudioStatus('loading');
    setPlayingMode(mode);
    playConversationalListeningAudio({
      text: scriptText,
      accent: 'gb',
      playbackRate: 1.0,
      onStart: () => setAudioStatus('playing'),
      onEnd: () => {
        setAudioStatus('idle');
        setPlayingMode(null);
      },
      onError: (msg) => {
        setAudioError(msg);
        setAudioStatus('idle');
        setPlayingMode(null);
      },
    });
  };

  const bandNumeric = parseFloat(bandScore || '0');
  const bandRatio = Number.isFinite(bandNumeric) && bandNumeric > 0 ? Math.min(1, bandNumeric / 9) : 0;
  const ringCircumference = 2 * Math.PI * 16;
  const ringOffset = ringCircumference * (1 - bandRatio);

  const renderFormatInteractiveWidget = (q: ListeningQuestion) => {
    const normType = normalizeListeningQuestionType(q.type);
    const displayNum = normalizeListeningQuestionNum(q.num) || String(q.num || '').trim();
    const rawSanitized = sanitizeBlankPlaceholder(q.qText || q.transcript || '');
    const cleanedStemText =
      stripDuplicateListeningQuestionPrefix(rawSanitized, displayNum) ||
      rawSanitized ||
      '(Chưa có nội dung câu hỏi)';
    const cleanUserAns = normalizeAnswerPlaceholder(q.userAns, 'Chưa chọn');
    const cleanCorrectAns = normalizeAnswerPlaceholder(q.correctAns, 'Chưa rõ');
    const layout = classifyListeningInteractiveLayout({
      ...q,
      type: normType,
      qText: cleanedStemText,
    });
    const parsedOptions = parseListeningExplicitOptions({
      qText: cleanedStemText,
      options: q.options,
    });
    const userLetters = extractListeningLetterList(cleanUserAns);
    const correctLetters = extractListeningLetterList(cleanCorrectAns);
    const fallbackUserLetter = extractStandaloneAnswerLetter(cleanUserAns);
    const fallbackCorrectLetter = extractStandaloneAnswerLetter(cleanCorrectAns);
    const activeUserLetters =
      userLetters.length > 0 ? userLetters : fallbackUserLetter ? [fallbackUserLetter] : [];
    const activeCorrectLetters =
      correctLetters.length > 0 ? correctLetters : fallbackCorrectLetter ? [fallbackCorrectLetter] : [];

    const renderWordLimitBadge = () =>
      q.wordLimit ? (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold uppercase tracking-wide">
          <span>Giới hạn từ:</span>
          <span className="font-mono">{q.wordLimit}</span>
        </div>
      ) : null;

    const renderFullComparisonBoxes = (userTitle = '✕ Bạn chọn:', correctTitle = '✓ Đáp án đúng:') => (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div className="px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-950 space-y-1">
          <div className="font-bold text-rose-800 whitespace-nowrap">{userTitle}</div>
          <div className="font-mono font-bold text-[12.5px] leading-snug break-words">
            {cleanUserAns}
          </div>
        </div>
        <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-950 space-y-1">
          <div className="font-bold text-emerald-800 whitespace-nowrap">{correctTitle}</div>
          <div className="font-mono font-extrabold text-[12.5px] leading-snug break-words">
            {cleanCorrectAns}
          </div>
        </div>
      </div>
    );

    // 1. MULTIPLE CHOICE (Single A-C or Multi-select A-E)
    if (layout === 'mcq_choices' || layout === 'mcq_text_diff') {
      const stemText =
        stripDuplicateListeningQuestionPrefix(parsedOptions.stem || cleanedStemText, displayNum) ||
        cleanedStemText;
      const stemSegments = splitTextHighlightSegments(stemText, kwQText);

      return (
        <div className="space-y-3">
          {renderWordLimitBadge()}
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">
              {displayNum}.
            </span>
            {stemSegments.map((seg, i) =>
              seg.highlightIndex !== null ? (
                <mark
                  key={i}
                  className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}
                >
                  {seg.text}
                </mark>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </div>

          {layout === 'mcq_choices' ? (
            <div className="space-y-1.5" role="group" aria-label="Lựa chọn trắc nghiệm Listening">
              {parsedOptions.choices.map((choice, cIdx) => {
                const lbl = (choice.label || String.fromCharCode(65 + cIdx)).toUpperCase();
                const isCorrect = activeCorrectLetters.includes(lbl);
                const isWrongUser = activeUserLetters.includes(lbl) && !isCorrect;

                return (
                  <button
                    key={`${lbl}-${cIdx}`}
                    type="button"
                    onClick={() =>
                      onUpdateQuestion({
                        ...q,
                        userAns: `${lbl} (${choice.text})`,
                      })
                    }
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-[13.5px] flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      isCorrect
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                        : isWrongUser
                        ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold'
                        : 'bg-white border-slate-200/90 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full border font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                          isCorrect
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : isWrongUser
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'bg-slate-100 border-slate-300 text-slate-700'
                        }`}
                      >
                        {lbl}
                      </span>
                      <span className="leading-snug break-words">{choice.text}</span>
                    </div>
                    {(isCorrect || isWrongUser) && (
                      <span
                        className={`text-[11px] font-bold whitespace-nowrap shrink-0 mt-0.5 ${
                          isCorrect ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isCorrect ? '✓ Đúng' : '✕ Bạn chọn'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            renderFullComparisonBoxes()
          )}
        </div>
      );
    }

    // 2. LISTENING MATCHING (Explicit Phrase Bank / Explicit Letters / Phrase Diff / Lettered Box)
    if (
      layout === 'matching_options' ||
      layout === 'matching_letter_grid' ||
      layout === 'matching_phrase_diff'
    ) {
      const stemText =
        stripDuplicateListeningQuestionPrefix(parsedOptions.stem || cleanedStemText, displayNum) ||
        cleanedStemText;
      const stemSegments = splitTextHighlightSegments(stemText, kwQText);
      const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

      return (
        <div className="space-y-3" data-testid={`listening-matching-widget-${layout}`}>
          {renderWordLimitBadge()}
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">
              {displayNum}.
            </span>
            {stemSegments.map((seg, i) =>
              seg.highlightIndex !== null ? (
                <mark
                  key={i}
                  className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}
                >
                  {seg.text}
                </mark>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </div>

          {layout === 'matching_options' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {parsedOptions.hasLetterLabels
                  ? 'Bảng lựa chọn nối thông tin Listening'
                  : 'Danh sách cụm đáp án nối thông tin (không dùng chữ cái)'}
              </div>
              <div className="grid grid-cols-1 gap-1.5" role="group" aria-label="Lựa chọn Matching Listening">
                {parsedOptions.choices.map((choice, cIdx) => {
                  const lbl = choice.label ? choice.label.toUpperCase() : '';
                  const normText = choice.text.trim().toLowerCase();
                  const isCorrect = lbl
                    ? activeCorrectLetters.includes(lbl) || cleanCorrectAns.trim().toLowerCase() === normText
                    : cleanCorrectAns.trim().toLowerCase() === normText;
                  const isWrongUser =
                    (lbl
                      ? activeUserLetters.includes(lbl) || cleanUserAns.trim().toLowerCase() === normText
                      : cleanUserAns.trim().toLowerCase() === normText) && !isCorrect;

                  return (
                    <button
                      key={`${lbl || 'phrase'}-${cIdx}`}
                      type="button"
                      onClick={() =>
                        onUpdateQuestion({
                          ...q,
                          userAns: lbl ? `${lbl} (${choice.text})` : choice.text,
                        })
                      }
                      className={`text-left px-3 py-2 rounded-lg border text-[13px] flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                        isCorrect
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                          : isWrongUser
                          ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-baseline gap-2 min-w-0">
                        {lbl && (
                          <span
                            className={`font-mono font-extrabold text-xs shrink-0 px-1.5 py-0.5 rounded ${
                              isCorrect
                                ? 'bg-emerald-600 text-white'
                                : isWrongUser
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {lbl}
                          </span>
                        )}
                        <span className="leading-snug break-words">{choice.text}</span>
                      </div>
                      {(isCorrect || isWrongUser) && (
                        <span
                          className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${
                            isCorrect ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isCorrect ? '✓ Đúng' : '✕ Bạn chọn'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {layout === 'matching_letter_grid' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Mã chữ cái nối thông tin (A–H)
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {letters.map((letter) => {
                  const isCorrect = activeCorrectLetters.includes(letter);
                  const isWrongUser = activeUserLetters.includes(letter) && !isCorrect;
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => onUpdateQuestion({ ...q, userAns: letter })}
                      className={`min-w-[38px] h-9 px-2.5 rounded-lg border font-mono text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                        isCorrect
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : isWrongUser
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{letter}</span>
                      {isCorrect && <span aria-hidden="true">✓</span>}
                      {isWrongUser && <span aria-hidden="true">✕</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {layout === 'matching_phrase_diff' && (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-3.5 py-2.5 text-[12px] text-indigo-900 font-medium">
              Dạng Matching theo mệnh đề / lựa chọn chữ đầy đủ (không ép bảng chữ cái A–H). Đối chiếu trực tiếp đáp án bạn chọn với đáp án chuẩn bên dưới:
            </div>
          )}

          {(layout === 'matching_phrase_diff' ||
            layout === 'matching_options' ||
            activeCorrectLetters.length === 0 ||
            activeUserLetters.length === 0) &&
            renderFullComparisonBoxes()}
        </div>
      );
    }

    // 3. MAP / PLAN / DIAGRAM LABELLING (Lettered map A-H vs Diagram gap-fill)
    if (layout === 'map_letter_grid') {
      const stemSegments = splitTextHighlightSegments(cleanedStemText, kwQText);
      const mapLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];

      return (
        <div className="space-y-3" data-testid="listening-map-letter-widget">
          {renderWordLimitBadge()}
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">
              {displayNum}.
            </span>
            {stemSegments.map((seg, i) =>
              seg.highlightIndex !== null ? (
                <mark
                  key={i}
                  className={KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]}
                >
                  {seg.text}
                </mark>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Nhãn vị trí trên bản đồ / sơ đồ (A–I)
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {mapLetters.map((letter) => {
                const isCorrect = activeCorrectLetters.includes(letter);
                const isWrongUser = activeUserLetters.includes(letter) && !isCorrect;
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => onUpdateQuestion({ ...q, userAns: letter })}
                    className={`min-w-[36px] h-9 px-2.5 rounded-lg border font-mono text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                      isCorrect
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : isWrongUser
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{letter}</span>
                    {isCorrect && <span aria-hidden="true">✓</span>}
                    {isWrongUser && <span aria-hidden="true">✕</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {(activeCorrectLetters.length === 0 || activeUserLetters.length === 0) &&
            renderFullComparisonBoxes()}
        </div>
      );
    }

    // 4. FORM / NOTE / TABLE / FLOW-CHART / SENTENCE COMPLETION / SHORT ANSWER / DIAGRAM GAP-FILL
    const blankSegments = parseSummaryBlankSegments(cleanedStemText);
    const hasBlank = blankSegments.some((s) => s.type === 'blank');

    return (
      <div className="space-y-3" data-testid="listening-completion-widget">
        {renderWordLimitBadge()}
        <div className="text-[15px] font-semibold text-slate-900 leading-[1.85] whitespace-pre-line">
          <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">
            {displayNum}.
          </span>
          {hasBlank ? (
            blankSegments.map((seg, idx) =>
              seg.type === 'blank' ? (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 mx-1 px-2.5 py-0.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-mono align-baseline"
                >
                  <span className="text-rose-700 line-through font-bold">
                    {cleanUserAns}
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className="text-emerald-700 font-extrabold">
                    {cleanCorrectAns}
                  </span>
                </span>
              ) : (
                <span key={idx}>{seg.text}</span>
              )
            )
          ) : (
            <span>{cleanedStemText}</span>
          )}
        </div>

        {renderFullComparisonBoxes(
          normType === 'ShortAnswer' ? '✕ Bạn trả lời:' : '✕ Bạn điền:',
          '✓ Đáp án đúng:'
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="listening-split-review-workspace"
      className="fixed inset-0 z-40 bg-slate-50 text-slate-900 flex flex-col font-sans"
    >
      {/* ==================== TOP WORKSPACE BAR ==================== */}
      <header className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2 lg:py-0 lg:h-16 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 shrink-0">
        {/* Top Row (Mobile & Desktop) */}
        <div className="flex items-center justify-between gap-2 sm:gap-3 w-full">
          {/* Left: Exit / Back + Test Name + Answer Sheet + Band Score Ring */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                stopAllListeningAudio();
                onBackToSetup();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="Quay lại màn hình nhập ảnh & dán transcript"
              aria-label="Quay lại nhập ảnh & đề"
            >
              <X className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Nhập ảnh &amp; đề</span>
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="text-[13px] sm:text-[15px] font-extrabold text-slate-900 truncate tracking-tight">
                {testName ||
                  (sectionMode === 'full_test'
                    ? 'IELTS Listening · Full Test Review'
                    : `IELTS Listening · Part ${sectionNumber}`)}
              </h1>
              <div className="flex items-center gap-2 text-[11px] sm:text-xs">
                <button
                  type="button"
                  onClick={() => setIsAnswerSheetOpen(true)}
                  className="text-slate-600 hover:text-indigo-700 font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
                >
                  Xem Answer Sheet ({orderedQuestions.length} câu sai)
                </button>
                {testDate && (
                  <span className="hidden md:inline text-slate-400 font-medium whitespace-nowrap">
                    · {testDate}
                  </span>
                )}
              </div>
            </div>

            {/* Circular Band Score Indicator */}
            <div
              className="hidden sm:flex items-center justify-center relative w-10 h-10 shrink-0 ml-1"
              title={`Band điểm ước tính: ${bandScore || 'Chưa tính'}`}
            >
              <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="3.5"
                />
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="#DC2626"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="absolute text-[11px] font-extrabold text-rose-700 font-mono tabular-nums">
                {bandScore || '—'}
              </span>
            </div>
          </div>

          {/* Right Controls: Save CTA, Font Size Aa, Flag */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onSaveTest}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{editingTestId ? 'Cập nhật đề' : 'Lưu đề'}</span>
            </button>

            <button
              type="button"
              onClick={() => setFontSizeLevel((prev) => ((prev + 1) % 3) as 0 | 1 | 2)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              title="Thay đổi cỡ chữ transcript (Nhỏ / Vừa / Lớn)"
              aria-label="Thay đổi cỡ chữ transcript"
            >
              Aa
            </button>

            <button
              type="button"
              onClick={handleToggleMarkReview}
              disabled={!activeQuestion}
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-40 ${
                activeQuestion?.markedForReview
                  ? 'bg-amber-50 border-amber-300 text-amber-700'
                  : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
              title={
                activeQuestion?.markedForReview
                  ? 'Bỏ đánh dấu cần ôn kỹ câu này'
                  : 'Đánh dấu cờ cần ôn kỹ câu này'
              }
              aria-label="Đánh dấu câu cần ôn kỹ"
            >
              <Flag className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Dedicated Mobile Sub-Row (< lg) so mobile header never overlaps */}
        <div className="flex lg:hidden items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setMobilePane('transcript')}
              className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                mobilePane === 'transcript' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Transcript (P{activePartRef})
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('question')}
              className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                mobilePane === 'question' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Câu {activeQuestion?.num || activeIndex + 1}
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 tabular-nums whitespace-nowrap">
            <span>
              {orderedQuestions.length > 0 ? `${activeIndex + 1}/${orderedQuestions.length} câu` : '0 câu'}
            </span>
            {bandScore && (
              <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-mono font-extrabold">
                Band {bandScore}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ==================== SPLIT PANES (LEFT TRANSCRIPT | RIGHT QUESTION) ==================== */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 bg-white">
        {/* LEFT PANE: CONVERSATIONAL LISTENING TRANSCRIPT */}
        <section
          ref={leftScrollRef}
          aria-label="Nội dung hội thoại Listening Transcript"
          className={`lg:col-span-6 h-full overflow-y-auto border-r border-slate-200 bg-white px-4 sm:px-7 py-5 ${
            mobilePane === 'transcript' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Transcript Header Bar */}
            <div className="flex items-start justify-between gap-3 flex-wrap pb-3 border-b border-slate-100">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Part {activePartRef}
                  {topic ? ` · ${topic}` : ''}
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                  Transcript Hội Thoại · Part {activePartRef}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {locatedTranscript.isDialogue && (
                  <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setTranscriptViewMode('chat')}
                      className={`px-2.5 py-1 rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                        transcriptViewMode === 'chat'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Dạng hội thoại
                    </button>
                    <button
                      type="button"
                      onClick={() => setTranscriptViewMode('raw')}
                      className={`px-2.5 py-1 rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                        transcriptViewMode === 'raw'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Văn bản gốc
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsEditingTranscriptInline((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>{isEditingTranscriptInline ? 'Xong Transcript' : 'Sửa Transcript'}</span>
                </button>
              </div>
            </div>

            {isEditingTranscriptInline ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600">
                  Dán hoặc sửa trực tiếp Transcript <strong>Part {activePartRef}</strong> (hỗ trợ cả văn bản thiếu nhãn MAN/WOMAN — hệ thống vẫn tách lượt logic và đối chiếu theo ngữ cảnh):
                </p>
                <textarea
                  value={activePartTranscript}
                  onChange={(e) => handleLeftTranscriptChange(e.target.value)}
                  rows={18}
                  placeholder={`Dán nội dung Transcript Part ${activePartRef} vào đây...`}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-indigo-500 focus:outline-none p-3.5 text-sm text-slate-800 leading-relaxed"
                />
              </div>
            ) : locatedTranscript.turns.length > 0 ? (
              <div className="space-y-3.5 pb-6">
                {locatedTranscript.hasInferredSpeakers && transcriptViewMode === 'chat' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      Transcript dán vào chưa có nhãn người nói — hệ thống đã tự tách lượt thoại theo mạch hỏi–đáp (AI vẫn bám ngữ cảnh câu hỏi &amp; đáp án để phân tích chính xác).
                    </span>
                  </div>
                )}

                {locatedTranscript.isDialogue && transcriptViewMode === 'chat' ? (
                  <div className="space-y-3.5" data-testid="listening-chat-transcript">
                    {locatedTranscript.turns.map((turn) => {
                      const isRight = turn.side === 'right';
                      return (
                        <div
                          key={turn.id}
                          data-turn-id={turn.id}
                          className={`flex items-end gap-2.5 ${isRight ? 'justify-end' : 'justify-start'}`}
                        >
                          {!isRight && (
                            <div
                              className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 mb-0.5"
                              aria-hidden="true"
                            >
                              <User className="w-3.5 h-3.5" />
                            </div>
                          )}

                          <div
                            className={`max-w-[85%] flex flex-col ${isRight ? 'items-end' : 'items-start'}`}
                          >
                            <div className="flex items-center gap-2 mb-1 px-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                {turn.speaker}
                              </span>
                              {turn.isMatched && (
                                <button
                                  type="button"
                                  onClick={() => handlePlayAudioSnippet('snippet', turn.text)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                                  title="Nghe lại câu này"
                                >
                                  <Volume2 className="w-3 h-3" />
                                  <span>Nghe câu này</span>
                                </button>
                              )}
                            </div>

                            <div
                              className={`rounded-2xl px-4 py-2.5 border transition-colors ${
                                isRight ? 'rounded-br-sm' : 'rounded-bl-sm'
                              } ${
                                turn.isMatched
                                  ? 'bg-amber-50/90 border-amber-300 ring-1 ring-amber-200 text-slate-950'
                                  : isRight
                                  ? 'bg-slate-50 border-slate-200 text-slate-800'
                                  : 'bg-slate-100/90 border-slate-200/90 text-slate-900'
                              } ${transcriptFontSizeClass}`}
                            >
                              {turn.segments.map((seg, sIdx) => {
                                if (seg.isEvidence && seg.isKeyword) {
                                  return (
                                    <mark
                                      key={sIdx}
                                      className="bg-emerald-200/85 text-slate-950 font-semibold rounded px-0.5"
                                    >
                                      {seg.text}
                                    </mark>
                                  );
                                }
                                if (seg.isEvidence) {
                                  return (
                                    <mark
                                      key={sIdx}
                                      className="bg-amber-200/75 text-slate-950 rounded px-0.5"
                                    >
                                      {seg.text}
                                    </mark>
                                  );
                                }
                                if (seg.isKeyword) {
                                  return (
                                    <mark
                                      key={sIdx}
                                      className="bg-emerald-100/90 text-emerald-950 font-medium rounded px-0.5"
                                    >
                                      {seg.text}
                                    </mark>
                                  );
                                }
                                return <span key={sIdx}>{seg.text}</span>;
                              })}
                            </div>
                          </div>

                          {isRight && (
                            <div
                              className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 mb-0.5"
                              aria-hidden="true"
                            >
                              <User className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <article
                    data-testid="listening-monologue-transcript"
                    className={`space-y-4 text-slate-800 ${transcriptFontSizeClass}`}
                  >
                    {locatedTranscript.turns.map((turn) => (
                      <p
                        key={turn.id}
                        data-turn-id={turn.id}
                        className={`rounded-xl transition-colors ${
                          turn.isMatched ? 'bg-amber-50/60 px-3.5 py-2.5 -mx-3.5 ring-1 ring-amber-200/90' : ''
                        }`}
                      >
                        {locatedTranscript.isDialogue && (
                          <span className="font-mono text-xs font-extrabold text-slate-700 mr-2">
                            {turn.speaker}:
                          </span>
                        )}
                        {turn.segments.map((seg, sIdx) => {
                          if (seg.isEvidence && seg.isKeyword) {
                            return (
                              <mark
                                key={sIdx}
                                className="bg-emerald-200/85 text-slate-950 font-semibold rounded px-0.5"
                              >
                                {seg.text}
                              </mark>
                            );
                          }
                          if (seg.isEvidence) {
                            return (
                              <mark
                                key={sIdx}
                                className="bg-amber-200/75 text-slate-950 rounded px-0.5"
                              >
                                {seg.text}
                              </mark>
                            );
                          }
                          if (seg.isKeyword) {
                            return (
                              <mark
                                key={sIdx}
                                className="bg-emerald-100/90 text-emerald-950 font-medium rounded px-0.5"
                              >
                                {seg.text}
                              </mark>
                            );
                          }
                          return <span key={sIdx}>{seg.text}</span>;
                        })}
                      </p>
                    ))}
                  </article>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
                <Headphones className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800">
                    Chưa có nội dung Transcript cho Part {activePartRef}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Dán transcript để bật khung hội thoại 2 người, định vị bằng chứng và phát lại đoạn băng tại chỗ.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setIsEditingTranscriptInline(true)}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Dán Transcript ngay tại đây
                  </button>
                  <button
                    type="button"
                    onClick={onBackToSetup}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Quay lại màn nhập đề
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: ACTIVE QUESTION, LISTEN FROM HERE & 4-STEP AUDIO STUDIO */}
        <section
          ref={rightScrollRef}
          aria-label="Câu hỏi Listening đang sửa và phân tích chi tiết"
          className={`lg:col-span-6 h-full overflow-y-auto bg-slate-50/50 px-4 sm:px-7 py-5 ${
            mobilePane === 'question' ? 'block' : 'hidden lg:block'
          }`}
        >
          {!activeQuestion ? (
            <div className="max-w-xl mx-auto mt-10 bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-bold text-slate-800">Chưa có câu hỏi nào trong phiên sửa đề nghe này.</p>
              <div className="flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={onAddQuestion}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm câu thủ công</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToSetup}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Quay lại quét ảnh
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-4 pb-6">
              {/* Top Sub-Tabs (Giải thích | Từ vựng & Tín hiệu) + Action Strip */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div
                  role="tablist"
                  aria-label="Chế độ xem câu hỏi Listening"
                  className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-1 gap-1 shadow-2xs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'explanation'}
                    onClick={() => setRightTab('explanation')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      rightTab === 'explanation'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Giải thích</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'vocab'}
                    onClick={() => setRightTab('vocab')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      rightTab === 'vocab'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      Từ vựng &amp; Tín hiệu
                      {(activeQuestion.aiDetailed?.vocabulary?.length || 0) > 0
                        ? ` (${activeQuestion.aiDetailed?.vocabulary?.length})`
                        : ''}
                    </span>
                  </button>
                </div>

                {/* Compact Question Controls */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleReAnalyzeActive}
                    disabled={isReAnalyzingActive || enrichingQuestionIds.includes(activeQuestion.id)}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    title="AI phân tích lại 4 bước câu nghe này"
                  >
                    {isReAnalyzingActive || enrichingQuestionIds.includes(activeQuestion.id) ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Phân tích lại</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsEditingQuestionInline((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                      isEditingQuestionInline
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                    title="Sửa số câu, nội dung câu hỏi, đáp án đúng/sai"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>{isEditingQuestionInline ? 'Đóng sửa' : 'Sửa câu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onAddQuestion}
                    className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer shrink-0"
                    title="Thêm câu hỏi thủ công mới"
                    aria-label="Thêm câu hỏi thủ công mới"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onCopyQuestion(activeQuestion)}
                    className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer shrink-0"
                    title="Sao chép câu này"
                    aria-label={`Sao chép Câu ${activeQuestion.num}`}
                  >
                    <Copy className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteQuestion(activeQuestion.id)}
                    className="p-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 cursor-pointer shrink-0"
                    title="Xóa câu này"
                    aria-label={`Xóa Câu ${activeQuestion.num}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Format Header Row (Question num + Part + Type + Primary Trap) */}
              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 font-mono tabular-nums whitespace-nowrap">
                    Question {normalizeListeningQuestionNum(activeQuestion.num) || activeQuestion.num}
                  </span>

                  <select
                    value={activePartRef}
                    onChange={(e) =>
                      onUpdateQuestion({
                        ...activeQuestion,
                        sectionRef: Number(e.target.value) as 1 | 2 | 3 | 4,
                      })
                    }
                    aria-label="Chọn Part câu nghe"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value={1}>Part 1</option>
                    <option value={2}>Part 2</option>
                    <option value={3}>Part 3</option>
                    <option value={4}>Part 4</option>
                  </select>

                  <select
                    value={normalizeListeningQuestionType(activeQuestion.type)}
                    onChange={(e) =>
                      onUpdateQuestion({
                        ...activeQuestion,
                        type: e.target.value,
                      })
                    }
                    aria-label="Dạng câu hỏi Listening"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500 cursor-pointer max-w-[230px]"
                  >
                    {LISTENING_QUESTION_TYPES.map((qt) => (
                      <option key={qt.code} value={qt.code}>
                        {qt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-xs font-semibold text-slate-500 flex items-center gap-2 whitespace-nowrap">
                  {primaryTrapMeta ? (
                    <span className="text-purple-800 font-bold">
                      {primaryTrapMeta.name}
                    </span>
                  ) : (
                    <span>Chờ nhận diện bẫy</span>
                  )}
                  {activeQuestion.markedForReview && (
                    <span className="text-amber-700 font-bold">· Đang đánh dấu cờ</span>
                  )}
                </div>
              </div>

              {/* Interactive Question Card + Inline Editor */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                {isEditingQuestionInline ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Số câu</label>
                        <input
                          type="text"
                          value={activeQuestion.num}
                          onChange={(e) =>
                            onUpdateQuestion({ ...activeQuestion, num: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Part</label>
                        <select
                          value={activePartRef}
                          onChange={(e) =>
                            onUpdateQuestion({
                              ...activeQuestion,
                              sectionRef: Number(e.target.value) as 1 | 2 | 3 | 4,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-900"
                        >
                          <option value={1}>Part 1</option>
                          <option value={2}>Part 2</option>
                          <option value={3}>Part 3</option>
                          <option value={4}>Part 4</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-bold text-rose-700 block mb-1">Bạn chọn (Sai)</label>
                        <input
                          type="text"
                          value={activeQuestion.userAns}
                          onChange={(e) =>
                            onUpdateQuestion({ ...activeQuestion, userAns: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 font-mono font-bold text-rose-900"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-emerald-700 block mb-1">Đáp án đúng</label>
                        <input
                          type="text"
                          value={activeQuestion.correctAns}
                          onChange={(e) =>
                            onUpdateQuestion({ ...activeQuestion, correctAns: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 font-mono font-bold text-emerald-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Nội dung câu hỏi / Chỗ trống</label>
                      <textarea
                        rows={3}
                        value={activeQuestion.qText || ''}
                        onChange={(e) =>
                          onUpdateQuestion({ ...activeQuestion, qText: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Trích dẫn đoạn băng chứa đáp án
                      </label>
                      <textarea
                        rows={2}
                        value={activeQuestion.transcript || ''}
                        onChange={(e) =>
                          onUpdateQuestion({ ...activeQuestion, transcript: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-800 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-amber-800 block mb-1">Từ khóa câu hỏi (kwQ)</label>
                        <input
                          type="text"
                          value={activeQuestion.kwQ || ''}
                          onChange={(e) =>
                            onUpdateQuestion({ ...activeQuestion, kwQ: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-emerald-800 block mb-1">Tín hiệu Audio (kwP)</label>
                        <input
                          type="text"
                          value={activeQuestion.kwP || ''}
                          onChange={(e) =>
                            onUpdateQuestion({ ...activeQuestion, kwP: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-800"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setIsEditingQuestionInline(false)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Áp dụng chỉnh sửa</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  renderFormatInteractiveWidget(activeQuestion)
                )}

                {/* Original Cropped Question / Map Images Strip */}
                {activeQuestion.images && activeQuestion.images.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-2.5 overflow-x-auto">
                    <span className="text-[11px] font-bold text-slate-500 shrink-0">
                      Ảnh gốc / Bản đồ:
                    </span>
                    {activeQuestion.images.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onOpenImageModal(img)}
                        className="relative group w-20 h-14 rounded-lg border border-slate-200 overflow-hidden shrink-0 bg-slate-100 cursor-pointer"
                        title="Bấm để phóng to ảnh gốc"
                      >
                        <img src={img} alt={`Ảnh gốc ${i + 1}`} className="w-full h-full object-contain" />
                        <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Maximize2 className="w-3.5 h-3.5 text-white" />
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* ==================== RIGHT TAB: GIẢI THÍCH (LISTEN FROM HERE + 4 STEPS) ==================== */}
              {rightTab === 'explanation' ? (
                <div className="space-y-4">
                  {/* Locate Switch Header */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <h3 className="text-[13px] font-bold text-slate-800">
                      Giải thích chi tiết &amp; Phân tích 4 bước
                    </h3>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={locateEvidence}
                      onClick={() => setLocateEvidence((v) => !v)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <span className="whitespace-nowrap">Định vị đáp án</span>
                      <span
                        className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          locateEvidence ? 'bg-emerald-600 justify-end' : 'bg-slate-300 justify-start'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-white shadow-2xs" />
                      </span>
                    </button>
                  </div>

                  {/* "Bắt đầu nghe ở -> Listen from here" & Audio Signal Card (matching reference) */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-[14px] font-extrabold text-rose-700">
                        <Headphones className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Bắt đầu nghe ở</span>
                      </div>

                      {locatedTranscript.matchedTurnId && locateEvidence && (
                        <button
                          type="button"
                          onClick={() => {
                            const container = leftScrollRef.current;
                            const el = container?.querySelector(
                              `[data-turn-id="${locatedTranscript.matchedTurnId}"]`
                            ) as HTMLElement | null;
                            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
                          className="text-xs font-bold text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Cuộn tới lượt nói ↗
                        </button>
                      )}
                    </div>

                    {evidenceQuote || locatedTranscript.listenFromHereText ? (
                      <p className="text-[13.5px] text-slate-700 leading-relaxed italic">
                        "{evidenceQuote || locatedTranscript.listenFromHereText}"
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Chưa có trích dẫn riêng — bấm nút bên dưới để nghe trực tiếp đoạn hội thoại chứa đáp án.
                      </p>
                    )}

                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handlePlayAudioSnippet('snippet')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          audioStatus !== 'idle' && playingMode === 'snippet'
                            ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                            : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                        }`}
                      >
                        {audioStatus === 'loading' && playingMode === 'snippet' ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Đang tạo audio...</span>
                          </>
                        ) : audioStatus === 'playing' && playingMode === 'snippet' ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>Dừng nghe</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Listen from here</span>
                          </>
                        )}
                      </button>

                      {activePartTranscript.trim() && (
                        <button
                          type="button"
                          onClick={() => handlePlayAudioSnippet('full')}
                          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            audioStatus !== 'idle' && playingMode === 'full'
                              ? 'bg-rose-50 text-rose-700 border-rose-300'
                              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>
                            {audioStatus !== 'idle' && playingMode === 'full'
                              ? 'Dừng cả đoạn'
                              : `Nghe cả Part ${activePartRef}`}
                          </span>
                        </button>
                      )}
                    </div>

                    {audioError && (
                      <p className="text-xs text-rose-600 font-medium">{audioError}</p>
                    )}

                    {/* Keyword / Audio Signal Comparison Pairs */}
                    {signalPairs.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="text-xs font-bold text-slate-700">
                          Đối chiếu từ khóa đề bài ↔ Tín hiệu trên băng:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {signalPairs.map((pair, pIdx) => (
                            <div
                              key={pIdx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex-wrap"
                            >
                              <span className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 font-semibold">
                                {pair.qPhrase}
                              </span>
                              <span className="font-mono font-bold text-slate-500">
                                {pair.relation}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 font-semibold">
                                {pair.pPhrase}
                              </span>
                              {pair.note && (
                                <span className="text-[11px] text-slate-500 ml-0.5">
                                  ({pair.note})
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Full 4-Step Interactive Listening Examiner Studio */}
                  <ListeningQuestionCard
                    key={activeQuestion.id}
                    variant="embedded"
                    question={activeQuestion}
                    index={activeIndex}
                    totalQuestions={orderedQuestions.length}
                    onUpdate={onUpdateQuestion}
                    onDelete={onDeleteQuestion}
                    onMove={() => {}}
                    onCopy={onCopyQuestion}
                    fullTranscript={activePartTranscript}
                    testImages={testImages}
                    testName={testName}
                    isAutoEnriching={enrichingQuestionIds.includes(activeQuestion.id)}
                    externalAnalyzing={isReAnalyzingActive}
                    externalAnalyzeError={reAnalyzeError}
                  />
                </div>
              ) : (
                /* ==================== RIGHT TAB: TỪ VỰNG & TÍN HIỆU ==================== */
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Từ vựng &amp; Tín hiệu Audio — Câu {activeQuestion.num}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Cụm paraphrase nghe hiểu và từ vựng bẫy phát âm trong băng ghi âm.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleReAnalyzeActive}
                        disabled={isReAnalyzingActive}
                        className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isReAnalyzingActive ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>Cập nhật từ vựng bằng AI</span>
                      </button>
                    </div>

                    {reAnalyzeError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                        {reAnalyzeError}
                      </div>
                    )}

                    {Array.isArray(activeQuestion.aiDetailed?.vocabulary) &&
                    activeQuestion.aiDetailed!.vocabulary!.length > 0 ? (
                      <div className="space-y-2.5">
                        {activeQuestion.aiDetailed!.vocabulary!.map((v, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 flex-wrap"
                          >
                            <div className="space-y-1">
                              <div className="text-sm font-extrabold text-slate-900">
                                {v.word}
                              </div>
                              <div className="text-xs text-slate-700 font-medium">
                                {v.meaning}
                              </div>
                            </div>
                            {v.synonym && (
                              <div className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
                                Đồng nghĩa: {v.synonym}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-2">
                        <p className="text-xs font-semibold text-slate-700">
                          Câu này chưa có danh sách từ vựng tách riêng.
                        </p>
                        <p className="text-xs text-slate-500">
                          Bấm "Cập nhật từ vựng bằng AI" ở trên để trích xuất ngay các cụm paraphrase và từ bẫy phát âm từ đoạn băng.
                        </p>
                      </div>
                    )}

                    {signalPairs.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          Cặp tín hiệu đối ứng (Câu hỏi ↔ Băng ghi âm)
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {signalPairs.map((pair, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-xl border border-slate-200 bg-white text-xs flex items-center gap-2 flex-wrap"
                            >
                              <span className="font-bold text-amber-800">{pair.qPhrase}</span>
                              <span className="font-mono text-slate-400">{pair.relation}</span>
                              <span className="font-bold text-emerald-800">{pair.pPhrase}</span>
                              {pair.note && <span className="text-slate-500">({pair.note})</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeQuestion.debateSummary?.coreTakeaway && (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                        <div className="font-extrabold text-amber-900">
                          Ghi nhớ từ phiên phản biện:
                        </div>
                        <p className="leading-relaxed">{activeQuestion.debateSummary.coreTakeaway}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* ==================== BOTTOM STICKY NAVIGATOR BAR ==================== */}
      <footer className="h-16 bg-white border-t border-slate-200 px-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        {/* Left Stats */}
        <div className="hidden md:flex flex-col min-w-[140px]">
          <span className="text-xs font-extrabold text-slate-900">
            Part {activePartRef}
          </span>
          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
            {orderedQuestions.length > 0
              ? `Câu ${activeIndex + 1}/${orderedQuestions.length} câu sai${
                  typeof correctCount === 'number' && typeof totalCount === 'number'
                    ? ` · Đúng ${correctCount}/${totalCount}`
                    : ''
                }`
              : 'Chưa có câu hỏi'}
          </span>
        </div>

        {/* Center Part Tabs + Clickable Question Circles */}
        <nav
          aria-label="Điều hướng từng câu hỏi Listening"
          className="flex-1 min-w-0 flex items-center justify-start sm:justify-center gap-1.5 sm:gap-2 overflow-x-auto py-1 px-0.5"
        >
          {navigatorSummary.partsPresent.map((partNum) => {
            const pItems = navigatorSummary.itemsByPart[partNum] || [];
            const isCurrentPart = partNum === activePartRef;
            return (
              <div key={partNum} className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectPartInNav(partNum)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    isCurrentPart
                      ? 'border-2 border-indigo-600 bg-indigo-50/70 text-indigo-800'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                  }`}
                >
                  {isCurrentPart ? `PART ${partNum}` : `P${partNum}`}
                </button>

                {isCurrentPart && (
                  <div className="flex items-center gap-1.5 pl-1 pr-1">
                    {pItems.map((item) => {
                      const isActive = item.index === activeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveIndex(item.index)}
                          aria-label={`Chuyển đến Câu ${item.displayNum}`}
                          aria-current={isActive ? 'step' : undefined}
                          title={`Câu ${item.displayNum}: ${item.userAnsLabel} → ${item.correctAnsLabel}`}
                          className={`relative min-w-[30px] h-[30px] px-1.5 rounded-full text-xs font-extrabold font-mono tabular-nums flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                            isActive
                              ? 'bg-slate-900 text-white ring-2 ring-indigo-600 ring-offset-2'
                              : item.isResolved
                              ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                              : 'bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300'
                          }`}
                        >
                          <span>{item.displayNum}</span>
                          {item.isMarkedForReview && (
                            <span
                              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 border border-white"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {orderedQuestions.length === 0 && (
            <span className="text-xs text-slate-400">Chưa có câu hỏi</span>
          )}
        </nav>

        {/* Right Prev / Next Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveIndex((idx) => Math.max(0, idx - 1))}
            disabled={activeIndex <= 0}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40 cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Trước</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveIndex((idx) => Math.min(orderedQuestions.length - 1, idx + 1))}
            disabled={activeIndex >= orderedQuestions.length - 1}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40 cursor-pointer transition-colors"
          >
            <span>Tiếp</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </footer>

      {/* ==================== ANSWER SHEET SUMMARY MODAL ==================== */}
      {isAnswerSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setIsAnswerSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Bảng tổng hợp Answer Sheet Listening"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[82vh] flex flex-col shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Answer Sheet · Tổng hợp câu nghe sai ({orderedQuestions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Bấm vào bất kỳ dòng nào để nhảy thẳng đến câu đó trong không gian chia đôi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAnswerSheetOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label="Đóng Answer Sheet"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {orderedQuestions.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">Chưa có câu hỏi nào.</p>
              ) : (
                <div className="space-y-2">
                  {navigatorSummary.items.map((item) => {
                    const qObj = orderedQuestions[item.index];
                    const isCurrent = item.index === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveIndex(item.index);
                          setIsAnswerSheetOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 flex-wrap transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-indigo-50 border-indigo-300'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-bold tabular-nums shrink-0">
                            Câu {item.displayNum}
                          </span>
                          <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                            Part {item.sectionRef} · {normalizeListeningQuestionType(qObj?.type)}
                          </span>
                          {item.trapCodes.length > 0 && (
                            <span className="text-[11px] font-mono font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">
                              {item.trapCodes.join(', ')}
                            </span>
                          )}
                          {item.errorCodes.length > 0 && (
                            <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                              {item.errorCodes.join(', ')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs font-mono shrink-0">
                          <span className="text-rose-700 font-bold">✕ {item.userAnsLabel}</span>
                          <span className="text-slate-400">→</span>
                          <span className="text-emerald-700 font-extrabold">✓ {item.correctAnsLabel}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
