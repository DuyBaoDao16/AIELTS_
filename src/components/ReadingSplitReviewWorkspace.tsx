import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit2,
  FileText,
  Flag,
  HelpCircle,
  Loader2,
  Maximize2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  IELTSQuestion,
  QUESTION_TYPES,
  TestDifficulty,
  normalizeQuestionType,
} from '../types';
import {
  areOptionsValidForQuestionType,
  extractStandaloneAnswerLetter,
  normalizeAnswerPlaceholder,
  resolveAnswerWithWordBank,
  sanitizeBlankPlaceholder,
  SharedWordBank,
} from '../utils/wordBankUtils';
import {
  buildReviewNavigatorSummary,
  extractParaphraseComparisonPairs,
  locateEvidenceInPassage,
  parseMcqStemAndOptions,
  parseSummaryBlankSegments,
  splitTextHighlightSegments,
} from '../utils/readingReviewUiUtils';
import {
  getPassageRefFromQuestionNumber,
  reAnalyzeSingleQuestionApi,
  resolveQuestionPassageText,
} from '../utils/questionAnalysisUtils';
import { QuestionFourStepCard } from './QuestionFourStepCard';

interface ReadingSplitReviewWorkspaceProps {
  testName: string;
  testDate: string;
  testMode: 'full_test' | 'passage';
  passageNumber: 1 | 2 | 3;
  testDifficulty: TestDifficulty;
  correctCount: number | '';
  totalCount: number | '';
  bandScore: string;
  testTopic: string;
  passageText: string;
  passages: { p1: string; p2: string; p3: string };
  questions: IELTSQuestion[];
  sharedWordBanks: SharedWordBank[];
  editingTestId: string | null;
  enrichingQuestionIds: string[];
  onBackToSetup: () => void;
  onSaveTest: () => void;
  onUpdateQuestion: (updated: IELTSQuestion) => void;
  onDeleteQuestion: (id: string) => void;
  onAddQuestion: () => void;
  onCopyQuestion: (q: IELTSQuestion) => void;
  onUpdatePassageText: (txt: string) => void;
  onUpdateMultiPassages: (p: { p1: string; p2: string; p3: string }) => void;
  onOpenImageModal: (imgUrl: string) => void;
}

const KEYWORD_HIGHLIGHT_STYLES = [
  'bg-amber-100/90 text-amber-950 rounded px-1 py-0.5',
  'bg-emerald-100/90 text-emerald-950 rounded px-1 py-0.5',
  'bg-rose-100/90 text-rose-950 rounded px-1 py-0.5',
  'bg-sky-100/90 text-sky-950 rounded px-1 py-0.5',
];

export const ReadingSplitReviewWorkspace: React.FC<ReadingSplitReviewWorkspaceProps> = ({
  testName,
  testDate,
  testMode,
  passageNumber,
  correctCount,
  totalCount,
  bandScore,
  testTopic,
  passageText,
  passages,
  questions,
  sharedWordBanks,
  editingTestId,
  enrichingQuestionIds,
  onBackToSetup,
  onSaveTest,
  onUpdateQuestion,
  onDeleteQuestion,
  onAddQuestion,
  onCopyQuestion,
  onUpdatePassageText,
  onUpdateMultiPassages,
  onOpenImageModal,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [rightTab, setRightTab] = useState<'explanation' | 'vocab'>('explanation');
  const [mobilePane, setMobilePane] = useState<'passage' | 'question'>('question');
  const [locateEvidence, setLocateEvidence] = useState(true);
  const [fontSizeLevel, setFontSizeLevel] = useState<0 | 1 | 2>(1);
  const [isEditingPassageInline, setIsEditingPassageInline] = useState(false);
  const [isEditingQuestionInline, setIsEditingQuestionInline] = useState(false);
  const [isAnswerSheetOpen, setIsAnswerSheetOpen] = useState(false);
  const [isReAnalyzingActive, setIsReAnalyzingActive] = useState(false);
  const [reAnalyzeError, setReAnalyzeError] = useState<string | null>(null);

  const orderedQuestions = useMemo(() => {
    return [...questions]
      .map((q, idx) => ({
        q,
        idx,
        pRef: testMode === 'passage' ? passageNumber : getPassageRefFromQuestionNumber(q.num, q.passageRef || 1),
        qNum: parseInt(String(q.num || '').replace(/[^\d]/g, ''), 10) || 999 + idx,
      }))
      .sort((a, b) => a.pRef - b.pRef || a.qNum - b.qNum || a.idx - b.idx)
      .map((entry) => entry.q);
  }, [questions, testMode, passageNumber]);

  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const prevQuestionIdsRef = useRef<string[]>(questions.map((q) => q.id));

  // Clamp activeIndex if questions shrink, or jump to newly added manual question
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

  // Reset inline edit & right scroll smoothly when switching active question
  useEffect(() => {
    setIsEditingQuestionInline(false);
    setReAnalyzeError(null);
    if (rightScrollRef.current) {
      rightScrollRef.current.scrollTop = 0;
    }
  }, [activeQuestion?.id]);

  // Keyboard navigation (ArrowLeft / ArrowRight when not typing in an input)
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
    () => buildReviewNavigatorSummary(orderedQuestions, testMode, passageNumber),
    [orderedQuestions, testMode, passageNumber]
  );

  const activePassageRef: 1 | 2 | 3 = activeQuestion
    ? testMode === 'passage'
      ? passageNumber
      : getPassageRefFromQuestionNumber(activeQuestion.num, activeQuestion.passageRef || 1)
    : passageNumber;

  const activePassageText = activeQuestion
    ? resolveQuestionPassageText(activeQuestion, testMode, passageText, passages)
    : testMode === 'full_test'
    ? passages[`p${activePassageRef}` as keyof typeof passages] || passageText
    : passageText;

  const evidenceQuote = activeQuestion?.pText || activeQuestion?.aiAnalysis?.quote || '';
  const kwQText = activeQuestion?.kwQ || activeQuestion?.aiAnalysis?.kwQ || '';
  const kwPText = activeQuestion?.kwP || activeQuestion?.aiAnalysis?.kwP || '';

  const locatedPassage = useMemo(
    () => locateEvidenceInPassage(activePassageText, evidenceQuote, kwPText, locateEvidence),
    [activePassageText, evidenceQuote, kwPText, locateEvidence]
  );

  // Scroll Left Passage pane smoothly to the matched evidence paragraph when active or toggled
  useEffect(() => {
    if (!locateEvidence || !locatedPassage.matchedParagraphId) return;
    const container = leftScrollRef.current;
    if (!container) return;
    const targetEl = container.querySelector(
      `[data-paragraph-id="${locatedPassage.matchedParagraphId}"]`
    ) as HTMLElement | null;
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [locateEvidence, locatedPassage.matchedParagraphId, activeQuestion?.id]);

  const paraphrasePairs = useMemo(
    () => (activeQuestion ? extractParaphraseComparisonPairs(activeQuestion) : []),
    [activeQuestion]
  );

  const passageFontSizeClass =
    fontSizeLevel === 0
      ? 'text-[14px] leading-[1.75]'
      : fontSizeLevel === 1
      ? 'text-[15.5px] leading-[1.82]'
      : 'text-[17px] leading-[1.88]';

  const activePassageItems = navigatorSummary.itemsByPassage[activePassageRef] || [];

  const handleSelectPassageInNav = (pNum: 1 | 2 | 3) => {
    const firstInPassage = navigatorSummary.itemsByPassage[pNum]?.[0];
    if (firstInPassage) {
      setActiveIndex(firstInPassage.index);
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
      const result = await reAnalyzeSingleQuestionApi(activeQuestion, activePassageText, testName);
      if (result.ok) {
        onUpdateQuestion(result.updated);
      } else {
        setReAnalyzeError(result.error);
      }
    } finally {
      setIsReAnalyzingActive(false);
    }
  };

  const handleLeftPassageChange = (nextText: string) => {
    if (testMode === 'full_test') {
      const key = `p${activePassageRef}` as 'p1' | 'p2' | 'p3';
      onUpdateMultiPassages({
        ...passages,
        [key]: nextText,
      });
    } else {
      onUpdatePassageText(nextText);
    }
  };

  const bandNumeric = parseFloat(bandScore || '0');
  const bandRatio = Number.isFinite(bandNumeric) && bandNumeric > 0 ? Math.min(1, bandNumeric / 9) : 0;
  const ringCircumference = 2 * Math.PI * 16;
  const ringOffset = ringCircumference * (1 - bandRatio);

  const renderFormatInteractiveWidget = (q: IELTSQuestion) => {
    const normType = normalizeQuestionType(q.type);
    const sanitizedQText = sanitizeBlankPlaceholder(q.qText || q.aiAnalysis?.quote || '') || '(Chưa có nội dung câu hỏi)';
    const cleanUserAns = normalizeAnswerPlaceholder(q.userAns, 'Chưa chọn');
    const cleanCorrectAns = normalizeAnswerPlaceholder(q.correctAns, 'Chưa rõ');
    const hasWordBankOptions = areOptionsValidForQuestionType(q.type, q.options, q.qText);

    // 1. TRUE / FALSE / NOT GIVEN or YES / NO / NOT GIVEN
    if (normType === 'TFNG' || normType === 'YNNG') {
      const choices =
        normType === 'YNNG'
          ? ['YES', 'NO', 'NOT GIVEN']
          : ['TRUE', 'FALSE', 'NOT GIVEN'];
      const userUpper = cleanUserAns.toUpperCase();
      const correctUpper = cleanCorrectAns.toUpperCase();
      const qSegments = splitTextHighlightSegments(sanitizedQText, kwQText);

      return (
        <div className="space-y-3">
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{q.num}.</span>
            {qSegments.map((seg, i) =>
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

          <div className="space-y-1.5" role="group" aria-label={`Lựa chọn ${normType}`}>
            {choices.map((opt) => {
              const isCorrect = correctUpper === opt || (opt === 'NOT GIVEN' && correctUpper === 'NG');
              const isUser = userUpper === opt || (opt === 'NOT GIVEN' && userUpper === 'NG');
              const isWrongUser = isUser && !isCorrect;
              const formattedLabel = opt === 'NOT GIVEN' ? 'Not given' : opt[0] + opt.slice(1).toLowerCase();

              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onUpdateQuestion({ ...q, userAns: opt })}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-sm flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isCorrect
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                      : isWrongUser
                      ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold'
                      : 'bg-white border-slate-200/90 text-slate-700 hover:bg-slate-50'
                  }`}
                  title="Bấm để đặt đáp án bạn đã chọn cho câu này"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 text-xs font-bold ${
                        isCorrect
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : isWrongUser
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-300 bg-white text-transparent'
                      }`}
                    >
                      {isCorrect ? '✓' : isWrongUser ? '✕' : '•'}
                    </span>
                    <span>{formattedLabel}</span>
                  </div>
                  {(isCorrect || isWrongUser) && (
                    <span
                      className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${
                        isCorrect ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {isCorrect ? '✓ Đáp án đúng' : '✕ Bạn chọn'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // 2. MULTIPLE CHOICE (A / B / C / D)
    if (normType === 'MCQ1') {
      const parsedMcq = parseMcqStemAndOptions(sanitizedQText, q.options);
      const stemSegments = splitTextHighlightSegments(parsedMcq.stem || sanitizedQText, kwQText);
      const userLetter = extractStandaloneAnswerLetter(cleanUserAns);
      const correctLetter = extractStandaloneAnswerLetter(cleanCorrectAns);

      return (
        <div className="space-y-3">
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{q.num}.</span>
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

          {parsedMcq.choices.length > 0 && (
            <div className="space-y-1.5" role="group" aria-label="Lựa chọn trắc nghiệm">
              {parsedMcq.choices.map((choice) => {
                const lbl = choice.label.toUpperCase();
                const isCorrect = correctLetter === lbl;
                const isWrongUser = userLetter === lbl && !isCorrect;

                return (
                  <button
                    key={lbl}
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
                      <span className="leading-snug">{choice.text}</span>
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
          )}
        </div>
      );
    }

    // 3. SUMMARY / SENTENCE / SHORT ANSWER (Inline styled gap + optional Word Bank grid)
    if (normType === 'Summary' || normType === 'Sentence' || normType === 'ShortAnswer') {
      const blankSegments = parseSummaryBlankSegments(sanitizedQText);
      const hasBlank = blankSegments.some((s) => s.type === 'blank');
      const userLetter = extractStandaloneAnswerLetter(cleanUserAns);
      const correctLetter = extractStandaloneAnswerLetter(cleanCorrectAns);

      return (
        <div className="space-y-3.5">
          <div className="text-[15px] font-semibold text-slate-900 leading-[1.85]">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{q.num}.</span>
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
              <span>{sanitizedQText}</span>
            )}
          </div>

          {!hasBlank && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-900 flex items-center justify-between gap-2">
                <span className="font-bold whitespace-nowrap">✕ Bạn điền:</span>
                <span className="font-mono font-bold truncate">{cleanUserAns}</span>
              </div>
              <div className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 flex items-center justify-between gap-2">
                <span className="font-bold whitespace-nowrap">✓ Đáp án đúng:</span>
                <span className="font-mono font-extrabold truncate">{cleanCorrectAns}</span>
              </div>
            </div>
          )}

          {hasWordBankOptions && q.options && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Bảng từ điền vào chỗ trống (đã lưu theo dạng Summary)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {q.options.map((opt, optIdx) => {
                  const lbl = (opt.label || '').trim().toUpperCase();
                  const isCorrect = !!correctLetter && lbl === correctLetter.toUpperCase();
                  const isWrongUser = !!userLetter && lbl === userLetter.toUpperCase() && !isCorrect;
                  return (
                    <button
                      key={`${lbl}-${optIdx}`}
                      type="button"
                      onClick={() =>
                        onUpdateQuestion({
                          ...q,
                          userAns: `${opt.label} (${opt.text})`,
                        })
                      }
                      className={`text-left px-2.5 py-1.5 rounded-lg border text-[13px] flex items-baseline gap-2 transition-colors cursor-pointer ${
                        isCorrect
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                          : isWrongUser
                          ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`font-mono font-extrabold text-xs shrink-0 px-1.5 py-0.5 rounded ${
                          isCorrect
                            ? 'bg-emerald-600 text-white'
                            : isWrongUser
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="leading-snug">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    // 4. MATCHING INFORMATION (Paragraph letters A-H matrix, NO fake word bank)
    if (normType === 'MatchingInfo') {
      const qSegments = splitTextHighlightSegments(sanitizedQText, kwQText);
      const userLetter = extractStandaloneAnswerLetter(cleanUserAns);
      const correctLetter = extractStandaloneAnswerLetter(cleanCorrectAns);
      const paraLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

      return (
        <div className="space-y-3">
          <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
            <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{q.num}.</span>
            {qSegments.map((seg, i) =>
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
              Chọn đoạn văn chứa thông tin (A–H)
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {paraLetters.map((letter) => {
                const isCorrect = correctLetter === letter;
                const isWrongUser = userLetter === letter && !isCorrect;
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
                    title={
                      isCorrect
                        ? `Đáp án đúng: Đoạn ${letter}`
                        : isWrongUser
                        ? `Bạn chọn: Đoạn ${letter}`
                        : `Đặt bạn chọn là Đoạn ${letter}`
                    }
                  >
                    <span>{letter}</span>
                    {isCorrect && <span aria-hidden="true">✓</span>}
                    {isWrongUser && <span aria-hidden="true">✕</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // 5. MATCHING HEADINGS / MATCHING FEATURES (and any other format)
    const qSegments = splitTextHighlightSegments(sanitizedQText, kwQText);
    const userLetter = extractStandaloneAnswerLetter(cleanUserAns);
    const correctLetter = extractStandaloneAnswerLetter(cleanCorrectAns);

    return (
      <div className="space-y-3">
        <div className="text-[15px] font-semibold text-slate-900 leading-relaxed">
          <span className="font-mono font-extrabold text-slate-700 mr-2 tabular-nums">{q.num}.</span>
          {qSegments.map((seg, i) =>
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

        {hasWordBankOptions && q.options ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {normType === 'MatchingHeading'
                ? 'Danh sách Headings đã lưu (i–xii)'
                : 'Bảng đối tượng / lựa chọn đã lưu'}
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {q.options.map((opt, optIdx) => {
                const lbl = (opt.label || '').trim().toUpperCase();
                const isCorrect = !!correctLetter && lbl === correctLetter.toUpperCase();
                const isWrongUser = !!userLetter && lbl === userLetter.toUpperCase() && !isCorrect;
                return (
                  <button
                    key={`${lbl}-${optIdx}`}
                    type="button"
                    onClick={() =>
                      onUpdateQuestion({
                        ...q,
                        userAns: `${opt.label} (${opt.text})`,
                      })
                    }
                    className={`text-left px-3 py-2 rounded-lg border text-[13px] flex items-baseline justify-between gap-2 transition-colors cursor-pointer ${
                      isCorrect
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                        : isWrongUser
                        ? 'bg-rose-50 border-rose-300 text-rose-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span
                        className={`font-mono font-extrabold text-xs shrink-0 px-1.5 py-0.5 rounded ${
                          isCorrect
                            ? 'bg-emerald-600 text-white'
                            : isWrongUser
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="leading-snug">{opt.text}</span>
                    </div>
                    {(isCorrect || isWrongUser) && (
                      <span
                        className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${
                          isCorrect ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isCorrect ? '✓ Đáp án đúng' : '✕ Bạn chọn'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-900 flex items-center justify-between gap-2">
              <span className="font-bold whitespace-nowrap">✕ Bạn chọn:</span>
              <span className="font-mono font-bold truncate">{cleanUserAns}</span>
            </div>
            <div className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 flex items-center justify-between gap-2">
              <span className="font-bold whitespace-nowrap">✓ Đáp án đúng:</span>
              <span className="font-mono font-extrabold truncate">{cleanCorrectAns}</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="reading-split-review-workspace"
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
              onClick={onBackToSetup}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="Quay lại màn hình nhập ảnh & dán bài đọc"
              aria-label="Quay lại nhập ảnh & đề"
            >
              <X className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Nhập ảnh &amp; đề</span>
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="text-[13px] sm:text-[15px] font-extrabold text-slate-900 truncate tracking-tight">
                {testName || (testMode === 'full_test' ? 'IELTS Reading · Full Test Review' : `IELTS Reading · Passage ${passageNumber}`)}
              </h1>
              <div className="flex items-center gap-2 text-[11px] sm:text-xs">
                <button
                  type="button"
                  onClick={() => setIsAnswerSheetOpen(true)}
                  className="text-slate-600 hover:text-blue-700 font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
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

          {/* Right Controls: Bank count, Save CTA, Font Size Aa, Flag */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {sharedWordBanks.length > 0 && (
              <span className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                {sharedWordBanks.length} bảng từ đã lưu
              </span>
            )}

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
              title="Thay đổi cỡ chữ bài đọc (Nhỏ / Vừa / Lớn)"
              aria-label="Thay đổi cỡ chữ bài đọc"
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
              onClick={() => setMobilePane('passage')}
              className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                mobilePane === 'passage' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Bài đọc (P{activePassageRef})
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

      {/* ==================== SPLIT PANES (LEFT PASSAGE | RIGHT QUESTION) ==================== */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 bg-white">
        {/* LEFT PANE: READING PASSAGE */}
        <section
          ref={leftScrollRef}
          aria-label="Nội dung bài đọc Reading Passage"
          className={`lg:col-span-6 h-full overflow-y-auto border-r border-slate-200 bg-white px-5 sm:px-8 py-6 ${
            mobilePane === 'passage' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="max-w-2xl mx-auto space-y-5">
            {/* Passage Top Bar */}
            <div className="flex items-start justify-between gap-3 flex-wrap pb-3 border-b border-slate-100">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Passage {activePassageRef}
                  {testTopic ? ` · ${testTopic}` : ''}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                  {locatedPassage.title || `Reading Passage ${activePassageRef}`}
                </h2>
                {locatedPassage.subtitle && (
                  <p className="text-sm font-bold text-slate-700 mt-1">
                    {locatedPassage.subtitle}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsEditingPassageInline((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>{isEditingPassageInline ? 'Xong bài đọc' : 'Sửa bài đọc'}</span>
              </button>
            </div>

            {isEditingPassageInline ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600">
                  Chỉnh sửa trực tiếp nội dung <strong>Passage {activePassageRef}</strong> — hệ thống tự đồng bộ để định vị dẫn chứng:
                </p>
                <textarea
                  value={activePassageText}
                  onChange={(e) => handleLeftPassageChange(e.target.value)}
                  rows={18}
                  placeholder={`Dán nội dung Passage ${activePassageRef} vào đây...`}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none p-3.5 text-sm text-slate-800 leading-relaxed"
                />
              </div>
            ) : locatedPassage.paragraphs.length > 0 ? (
              <article className={`space-y-4 text-slate-800 ${passageFontSizeClass}`}>
                {locatedPassage.paragraphs.map((para) => (
                  <p
                    key={para.id}
                    data-paragraph-id={para.id}
                    className={`rounded-xl transition-colors ${
                      para.isMatched ? 'bg-amber-50/55 px-3 py-2 -mx-3 ring-1 ring-amber-200/80' : ''
                    }`}
                  >
                    {para.label && (
                      <span className="font-mono font-extrabold text-slate-900 mr-2">
                        {para.label}
                      </span>
                    )}
                    {para.segments.map((seg, sIdx) => {
                      if (seg.isEvidence && seg.isKeyword) {
                        return (
                          <mark
                            key={sIdx}
                            className="bg-emerald-200/80 text-slate-950 font-semibold rounded px-0.5"
                          >
                            {seg.text}
                          </mark>
                        );
                      }
                      if (seg.isEvidence) {
                        return (
                          <mark
                            key={sIdx}
                            className="bg-amber-200/70 text-slate-950 rounded px-0.5"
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
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
                <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800">
                    Chưa có nội dung văn bản Passage {activePassageRef}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Dán bài đọc để bật tính năng định vị đáp án trực tiếp trong đoạn văn, hoặc xem trích dẫn câu hỏi ở khung bên phải.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setIsEditingPassageInline(true)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Dán bài đọc ngay tại đây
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

        {/* RIGHT PANE: ACTIVE QUESTION & 4-STEP EXAMINER STUDIO */}
        <section
          ref={rightScrollRef}
          aria-label="Câu hỏi đang sửa và phân tích chi tiết"
          className={`lg:col-span-6 h-full overflow-y-auto bg-slate-50/50 px-4 sm:px-7 py-5 ${
            mobilePane === 'question' ? 'block' : 'hidden lg:block'
          }`}
        >
          {!activeQuestion ? (
            <div className="max-w-xl mx-auto mt-10 bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-bold text-slate-800">Chưa có câu hỏi nào trong phiên sửa đề này.</p>
              <div className="flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={onAddQuestion}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
              {/* Top Sub-Tabs (Giải thích | Từ vựng) + Action Strip */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div
                  role="tablist"
                  aria-label="Chế độ xem câu hỏi"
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
                      Từ vựng
                      {(activeQuestion.aiAnalysis?.vocabulary?.length || 0) > 0
                        ? ` (${activeQuestion.aiAnalysis?.vocabulary?.length})`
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
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    title="AI phân tích lại 4 bước câu hỏi này"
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

              {/* Format Header Row (Question num badge + Format dropdown + Paraphrase level) */}
              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 font-mono tabular-nums whitespace-nowrap">
                    Question {activeQuestion.num}
                  </span>

                  <select
                    value={normalizeQuestionType(activeQuestion.type)}
                    onChange={(e) =>
                      onUpdateQuestion({
                        ...activeQuestion,
                        type: e.target.value,
                      })
                    }
                    aria-label="Dạng câu hỏi"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    {QUESTION_TYPES.map((qt) => (
                      <option key={qt.code} value={qt.code}>
                        {qt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-xs font-semibold text-slate-500 flex items-center gap-2 whitespace-nowrap">
                  <span>Paraphrase Cấp {activeQuestion.aiAnalysis?.paraphraseLevel || 2}</span>
                  {activeQuestion.markedForReview && (
                    <span className="text-amber-700 font-bold">· Đang đánh dấu cờ</span>
                  )}
                </div>
              </div>

              {/* Rebuilt Interactive Question Card + Inline Editor */}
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
                        <label className="font-bold text-slate-700 block mb-1">Passage</label>
                        <select
                          value={activePassageRef}
                          onChange={(e) =>
                            onUpdateQuestion({
                              ...activeQuestion,
                              passageRef: Number(e.target.value) as 1 | 2 | 3,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-900"
                        >
                          <option value={1}>Passage 1</option>
                          <option value={2}>Passage 2</option>
                          <option value={3}>Passage 3</option>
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
                      <label className="font-bold text-slate-700 block mb-1">Nội dung câu hỏi</label>
                      <textarea
                        rows={3}
                        value={activeQuestion.qText}
                        onChange={(e) =>
                          onUpdateQuestion({ ...activeQuestion, qText: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Trích dẫn dẫn chứng trong bài đọc
                      </label>
                      <textarea
                        rows={2}
                        value={activeQuestion.pText}
                        onChange={(e) =>
                          onUpdateQuestion({ ...activeQuestion, pText: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-800 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-amber-800 block mb-1">Từ khóa câu hỏi (kwQ)</label>
                        <input
                          type="text"
                          value={activeQuestion.kwQ}
                          onChange={(e) =>
                            onUpdateQuestion({ ...activeQuestion, kwQ: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-emerald-800 block mb-1">Từ khóa bài đọc (kwP)</label>
                        <input
                          type="text"
                          value={activeQuestion.kwP}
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
                        onClick={() => {
                          if (
                            areOptionsValidForQuestionType(
                              activeQuestion.type,
                              activeQuestion.options,
                              activeQuestion.qText
                            )
                          ) {
                            onUpdateQuestion({
                              ...activeQuestion,
                              userAns: resolveAnswerWithWordBank(
                                activeQuestion.userAns,
                                activeQuestion.options
                              ),
                              correctAns: resolveAnswerWithWordBank(
                                activeQuestion.correctAns,
                                activeQuestion.options
                              ),
                            });
                          }
                          setIsEditingQuestionInline(false);
                        }}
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

                {/* Original Cropped Screenshot Strip */}
                {activeQuestion.images && activeQuestion.images.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-2.5 overflow-x-auto">
                    <span className="text-[11px] font-bold text-slate-500 shrink-0">
                      Ảnh câu hỏi gốc:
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

              {/* ==================== RIGHT TAB: GIẢI THÍCH (PARAPHRASE + 4 STEPS) ==================== */}
              {rightTab === 'explanation' ? (
                <div className="space-y-4">
                  {/* Linear / Evidence Toggle Row matching screenshot */}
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

                  {/* Paraphrasing | So sánh cụm từ Block (matching image_6616317c.png) */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                      <div className="flex items-center gap-2 font-bold text-slate-900">
                        <span className="text-blue-600 font-mono">≡</span>
                        <span>Paraphrasing</span>
                        <span className="text-slate-300">|</span>
                        <span className="text-slate-500 font-medium">So sánh cụm từ</span>
                      </div>
                      {locatedPassage.matchedParagraphId && locateEvidence && (
                        <button
                          type="button"
                          onClick={() => {
                            const container = leftScrollRef.current;
                            const el = container?.querySelector(
                              `[data-paragraph-id="${locatedPassage.matchedParagraphId}"]`
                            ) as HTMLElement | null;
                            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
                          className="text-xs font-bold text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Cuộn tới dẫn chứng ↗
                        </button>
                      )}
                    </div>

                    {/* Question text with highlighted key tokens */}
                    <div className="text-[13.5px] text-slate-800 leading-relaxed">
                      <span className="font-bold text-slate-900 mr-1.5">Question:</span>
                      {splitTextHighlightSegments(
                        sanitizeBlankPlaceholder(activeQuestion.qText),
                        kwQText
                      ).map((seg, i) =>
                        seg.highlightIndex !== null ? (
                          <mark
                            key={i}
                            className={
                              KEYWORD_HIGHLIGHT_STYLES[seg.highlightIndex % KEYWORD_HIGHLIGHT_STYLES.length]
                            }
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={i}>{seg.text}</span>
                        )
                      )}
                    </div>

                    {/* Side-by-side Phrase Pairs */}
                    {paraphrasePairs.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="text-xs font-bold text-slate-700">
                          So sánh cụm từ bên câu hỏi và bài đọc, ta có:
                        </div>
                        <div className="flex flex-wrap gap-2.5">
                          {paraphrasePairs.map((pair, pIdx) => (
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

                    {/* Original Passage Quote */}
                    {evidenceQuote && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-[13px] text-slate-700 leading-relaxed">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Trích dẫn bài đọc gốc
                        </div>
                        <p className="italic text-slate-800">"{evidenceQuote}"</p>
                      </div>
                    )}
                  </div>

                  {/* Full 4-Step Interactive Examiner Cards + Debate + Error Taxonomy v8.0 */}
                  <QuestionFourStepCard
                    key={activeQuestion.id}
                    variant="embedded"
                    question={activeQuestion}
                    index={activeIndex}
                    totalQuestions={questions.length}
                    onUpdate={onUpdateQuestion}
                    onDelete={onDeleteQuestion}
                    onMove={() => {}}
                    onCopy={onCopyQuestion}
                    passageText={activePassageText}
                    testName={testName}
                    isAutoEnriching={enrichingQuestionIds.includes(activeQuestion.id)}
                    externalAnalyzing={isReAnalyzingActive}
                    externalAnalyzeError={reAnalyzeError}
                  />
                </div>
              ) : (
                /* ==================== RIGHT TAB: TỪ VỰNG & PARAPHRASE ==================== */
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Kho từ vựng &amp; Paraphrase — Câu {activeQuestion.num}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Tổng hợp từ học thuật then chốt và cụm đồng nghĩa giúp nhận diện bẫy.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleReAnalyzeActive}
                        disabled={isReAnalyzingActive}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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

                    {Array.isArray(activeQuestion.aiAnalysis?.vocabulary) &&
                    activeQuestion.aiAnalysis!.vocabulary!.length > 0 ? (
                      <div className="space-y-2.5">
                        {activeQuestion.aiAnalysis!.vocabulary!.map((v, idx) => (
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
                          Bấm "Cập nhật từ vựng bằng AI" ở trên để trích xuất ngay các từ vựng và cụm đồng nghĩa chuẩn từ đoạn văn.
                        </p>
                      </div>
                    )}

                    {paraphrasePairs.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          Cặp từ khóa đối ứng (Câu hỏi ↔ Bài đọc)
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {paraphrasePairs.map((pair, idx) => (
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
            Passage {activePassageRef}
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

        {/* Center Passage Tabs + Clickable Question Circles */}
        <nav
          aria-label="Điều hướng từng câu hỏi"
          className="flex-1 min-w-0 flex items-center justify-start sm:justify-center gap-1.5 sm:gap-2 overflow-x-auto py-1 px-0.5"
        >
          {navigatorSummary.passagesPresent.map((pNum) => {
            const pItems = navigatorSummary.itemsByPassage[pNum] || [];
            const isCurrentPassage = pNum === activePassageRef;
            return (
              <div key={pNum} className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectPassageInNav(pNum)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    isCurrentPassage
                      ? 'border-2 border-blue-600 bg-blue-50/70 text-blue-800'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                  }`}
                >
                  {isCurrentPassage ? `PASSAGE ${pNum}` : `P${pNum}`}
                </button>

                {isCurrentPassage && (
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
                              ? 'bg-slate-900 text-white ring-2 ring-blue-600 ring-offset-2'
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
          {activePassageItems.length === 0 && orderedQuestions.length === 0 && (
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
            aria-label="Bảng tổng hợp Answer Sheet"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[82vh] flex flex-col shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Answer Sheet · Tổng hợp câu sai ({orderedQuestions.length})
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
                            ? 'bg-blue-50 border-blue-300'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-bold tabular-nums shrink-0">
                            Câu {item.displayNum}
                          </span>
                          <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                            P{item.passageRef} · {normalizeQuestionType(qObj?.type)}
                          </span>
                          {item.errorCodes.length > 0 && (
                            <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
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
