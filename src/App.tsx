import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  IELTSTest,
  IELTSQuestion,
  QUESTION_TYPES,
  calculateAcademicReadingBand,
  TestDifficulty,
  getTargetBand,
} from './types';
import { calculateListeningBand } from './listeningTypes';
import { isFirebaseConfigured } from './firebase';
import { useAuth } from './context/AuthContext';
import { useUserData } from './context/UserDataContext';
import { AuthModal } from './components/AuthModal';
import { ProfileSettingsModal } from './components/ProfileSettingsModal';
import { HeaderCountdown } from './components/HeaderCountdown';
import { PassageEditor } from './components/PassageEditor';
import { QuestionFourStepCard } from './components/QuestionFourStepCard';
import { ReadingSplitReviewWorkspace } from './components/ReadingSplitReviewWorkspace';
import { MergePassagesModal } from './components/MergePassagesModal';
import { LibraryView } from './components/LibraryView';
import { BandEstimatorView } from './components/BandEstimatorView';
import { RoadmapView } from './components/RoadmapView';
import { ReviewFlashcardsView } from './components/ReviewFlashcardsView';
import { ConfirmModal } from './components/ConfirmModal';
import { CustomErrorCodeManager } from './components/CustomErrorCodeManager';
import { CommunityInsightsView } from './components/CommunityInsightsView';
import { compressImage } from './utils/imageCompressor';
import { ListeningModule } from './components/listening/ListeningModule';
import {
  needsDeepPreemptiveEnrichment,
  hasEnrichableContext,
  resolveQuestionPassageText,
  mergeEnrichedAnalysisIntoQuestion,
  ReadingPassageImagesBucket,
  getPassageRefFromQuestionNumber,
  resolveStrictQuestionPassageRef,
  getTotalPassageImagesCount,
  createPassageImageScanChunks,
  mergeExtractedQuestionsDeduplicated,
  filterWrongQuestionsOnly,
} from './utils/questionAnalysisUtils';
import {
  formatFriendlyGeminiError,
  isTransientGeminiError,
  parseApiResponse,
  sleepMs,
} from './utils/geminiResilience';
import {
  SharedWordBank,
  normalizeWordBankList,
  mergeWordBanks,
  applyWordBankToExtractedQuestion,
  splitGroupedMultiQuestionItem,
  isBogusLetterOnlyQuestionNumber,
  extractSharedWordBanksFromQuestions,
  filterPollutedWordBanksAgainstQuestions,
} from './utils/wordBankUtils';

import {
  Plus,
  Save,
  RotateCcw,
  Download,
  Upload,
  FileSpreadsheet,
  Trash2,
  Copy,
  Layers,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Edit,
  Clock,
  Search,
  Image as ImageIcon,
  UploadCloud,
  Loader2,
  X,
  Maximize2,
  Menu,
  BookOpen,
  Headphones,
  List,
  Library,
  Tags,
  Users,
  Route,
  Cloud,
} from 'lucide-react';

export default function App() {
  const { user, profile, loading: authLoading, logout } = useAuth();
  const { readingTests, listeningTests, setReadingTests, saveCloudDraft, loadCloudDraft, clearCloudDraft } = useUserData();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const sideNavRef = useRef<HTMLElement>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('aielts_theme', theme);
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage.
    }
  }, [theme]);

  const toggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) {
      setNavOpen((v) => !v);
    } else {
      setSideCollapsed((v) => !v);
    }
  };

  // Dữ liệu Reading của riêng tài khoản hiện tại (đồng bộ Firebase theo uid).
  const tests = readingTests;
  const setTests = setReadingTests;

  // Bản nháp cũng được tách theo uid để không lẫn giữa các tài khoản.
  const DRAFT_KEY = user ? `ielts_reading_draft_v5_${user.uid}` : 'ielts_reading_draft_v5_guest';

  const [skillMode, setSkillMode] = useState<'reading' | 'listening'>('reading');
  const [activeTab, setActiveTab] = useState<
    'input' | 'list' | 'library' | 'estimator' | 'roadmap' | 'review' | 'custom_errors' | 'community' | 'analytics' | 'mindset' | 'flashcards'
  >('input');

  // Form State
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testName, setTestName] = useState('');
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10));
  const [testMode, setTestMode] = useState<'full_test' | 'passage'>('full_test');
  const [passageNumber, setPassageNumber] = useState<1 | 2 | 3>(1);
  const [testDifficulty, setTestDifficulty] = useState<TestDifficulty>('cambridge_standard');
  const [correctCount, setCorrectCount] = useState<number | ''>('');
  const [totalCount, setTotalCount] = useState<number | ''>(40);
  const [bandScore, setBandScore] = useState<string>('');
  const [testTopic, setTestTopic] = useState('');
  const [testLesson, setTestLesson] = useState('');
  const [passageText, setPassageText] = useState('');
  const [passages, setPassages] = useState<{ p1: string; p2: string; p3: string }>({ p1: '', p2: '', p3: '' });
  const [questionPassageFilter, setQuestionPassageFilter] = useState<'all' | 1 | 2 | 3>('all');
  const [isDraftFlag, setIsDraftFlag] = useState(false);
  const [currentQuestions, setCurrentQuestions] = useState<IELTSQuestion[]>([]);
  const [inputSubView, setInputSubView] = useState<'setup' | 'review'>('setup');
  const [collapsedQuestionIds, setCollapsedQuestionIds] = useState<Set<string>>(new Set());
  const allQuestionsCollapsed = currentQuestions.length > 0 && currentQuestions.every((q) => collapsedQuestionIds.has(q.id));
  const toggleQuestionCollapse = (id: string) => {
    setCollapsedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const collapseAllQuestions = () => setCollapsedQuestionIds(new Set(currentQuestions.map((q) => q.id)));
  const expandAllQuestions = () => setCollapsedQuestionIds(new Set());

  // Multi-image list: per-passage buckets in full_test mode + flat list in single-passage mode
  const [activeFullTestPassage, setActiveFullTestPassage] = useState<1 | 2 | 3>(1);
  const [passageImages, setPassageImages] = useState<ReadingPassageImagesBucket>({
    p1: [],
    p2: [],
    p3: [],
  });
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [sharedWordBanks, setSharedWordBanks] = useState<SharedWordBank[]>([]);
  const [isCompressingImages, setIsCompressingImages] = useState(false);
  const [isScanningAll, setIsScanningAll] = useState(false);
  const [scanStep, setScanStep] = useState<number>(0);
  const [scanProgressPct, setScanProgressPct] = useState<number>(0);
  const [scanStatusText, setScanStatusText] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [activeImgModal, setActiveImgModal] = useState<string | null>(null);

  const activePassageKey = `p${activeFullTestPassage}` as keyof ReadingPassageImagesBucket;
  const displayedImages = testMode === 'full_test' ? passageImages[activePassageKey] : uploadedImages;
  const totalFullTestImages = getTotalPassageImagesCount(passageImages);
  const totalQueuedImages = testMode === 'full_test' ? totalFullTestImages : uploadedImages.length;

  // Draft auto-save and unsaved state
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [draftBannerTime, setDraftBannerTime] = useState<string | null>(null);
  const draftTimerRef = useRef<any>(null);

  // Centralized parallel AI enrichment tracking (avoids per-card API storms)
  const [enrichingQuestionIds, setEnrichingQuestionIds] = useState<string[]>([]);
  const enrichingInFlightRef = useRef<Set<string>>(new Set());
  const enrichedAttemptCountRef = useRef<Record<string, number>>({});

  // Modals & Tools
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);
  const [clipboardQuestion, setClipboardQuestion] = useState<IELTSQuestion | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // Toast with Undo state
  const [toast, setToast] = useState<{
    id: string;
    msg: string;
    type: 'success' | 'warn' | 'error';
    undoAction?: () => void;
  } | null>(null);

  // List filters
  const [listSearch, setListSearch] = useState('');
  const [listFilterScore, setListFilterScore] = useState('');
  const [listFilterDraft, setListFilterDraft] = useState('');
  const [listFilterMode, setListFilterMode] = useState('');
  const [listSortBy, setListSortBy] = useState('date-desc');

  // Check saved draft on mount (local) + cloud draft when user signs in
  useEffect(() => {
    try {
      const draft = localStorage.getItem(DRAFT_KEY);
      if (draft) {
        const parsed = JSON.parse(draft);
        if (parsed && parsed._savedAt && (parsed.testName || (parsed.questions && parsed.questions.length > 0))) {
          setDraftBannerTime(new Date(parsed._savedAt).toLocaleTimeString('vi-VN'));
        }
      }
    } catch {}
  }, [DRAFT_KEY]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    loadCloudDraft('reading')
      .then((parsed) => {
        if (!active || !parsed) return;
        if (parsed._savedAt && (parsed.testName || (parsed.questions && parsed.questions.length > 0))) {
          setDraftBannerTime(new Date(parsed._savedAt).toLocaleTimeString('vi-VN'));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, loadCloudDraft]);

  // Auto calculate Band when correct or total change
  useEffect(() => {
    if (typeof correctCount === 'number' && typeof totalCount === 'number' && totalCount > 0) {
      const calc = calculateAcademicReadingBand(correctCount, totalCount);
      setBandScore(calc);
    }
  }, [correctCount, totalCount]);

  // Schedule auto-save draft to localStorage + Cloud
  const triggerAutoDraft = () => {
    setHasUnsaved(true);
    clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      const draftObj = {
        _savedAt: Date.now(),
        editingTestId,
        testName,
        testDate,
        testMode,
        passageNumber,
        activeFullTestPassage,
        testDifficulty,
        correctCount,
        totalCount,
        bandScore,
        testTopic,
        testLesson,
        passageText,
        passages,
        isDraftFlag,
        passageImages,
        uploadedImages,
        sharedWordBanks,
        questions: currentQuestions,
      };
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draftObj));
      } catch {
        // localStorage có thể đầy; cloud draft vẫn là nguồn chính.
      }
      if (user) {
        void saveCloudDraft('reading', draftObj).catch(() => {});
      }
    }, 1200);
  };

  // Automatically batch-enrich any visible questions missing pre-emptive counter-arguments or using old fallback text
  useEffect(() => {
    if (skillMode !== 'reading' || activeTab !== 'input' || isScanningAll || currentQuestions.length === 0) {
      return;
    }

    const candidates = currentQuestions.filter((q) => {
      if (q.collapsed) return false;
      if (enrichingInFlightRef.current.has(q.id)) return false;
      if ((enrichedAttemptCountRef.current[q.id] || 0) >= 2) return false;
      if (!needsDeepPreemptiveEnrichment(q)) return false;
      const qPassage = resolveQuestionPassageText(q, testMode, passageText, passages);
      return hasEnrichableContext(q, qPassage);
    });

    if (candidates.length === 0) return;

    const batchIds = candidates.map((q) => q.id);
    batchIds.forEach((id) => {
      enrichingInFlightRef.current.add(id);
      enrichedAttemptCountRef.current[id] = (enrichedAttemptCountRef.current[id] || 0) + 1;
    });
    setEnrichingQuestionIds((prev) => Array.from(new Set([...prev, ...batchIds])));

    const runBatchEnrich = async () => {
      try {
        const res = await fetch('/api/gemini/enrich-questions-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questions: candidates.map((q) => ({
              id: q.id,
              num: q.num,
              passageRef: q.passageRef,
              type: q.type,
              qText: q.qText,
              pText: q.pText,
              userAns: q.userAns,
              correctAns: q.correctAns,
              customErrorNote: q.customErrorNote || '',
              images:
                q.images && q.images.length > 0
                  ? q.images
                  : testMode === 'full_test'
                  ? (
                      passageImages[
                        `p${getPassageRefFromQuestionNumber(q.num, q.passageRef || 1)}` as keyof ReadingPassageImagesBucket
                      ] || []
                    ).slice(0, 2)
                  : uploadedImages.slice(0, 2),
              passageText: resolveQuestionPassageText(q, testMode, passageText, passages),
            })),
            passageText,
            passages: testMode === 'full_test' ? passages : undefined,
            testMode,
            testName,
          }),
        });

        const json = await parseApiResponse(res);
        if (json.success && Array.isArray(json.data?.enrichedQuestions)) {
          const resultMap = new Map<string, any>();
          for (const item of json.data.enrichedQuestions) {
            if (item && item.ok && item.data) {
              resultMap.set(item.id, item.data);
            }
          }

          if (resultMap.size > 0) {
            setCurrentQuestions((prev) =>
              prev.map((q) => {
                const payload = resultMap.get(q.id);
                return payload ? mergeEnrichedAnalysisIntoQuestion(q, payload) : q;
              })
            );
            if (editingTestId) {
              const targetTestId = editingTestId;
              setTests((prev) =>
                prev.map((t) => {
                  if (t.id !== targetTestId) return t;
                  return {
                    ...t,
                    questions: (t.questions || []).map((q) => {
                      const payload = resultMap.get(q.id);
                      return payload ? mergeEnrichedAnalysisIntoQuestion(q, payload) : q;
                    }),
                    updatedAt: new Date().toISOString(),
                  };
                })
              );
            }
            triggerAutoDraft();
          }
        }
      } catch (err) {
        console.warn('Auto batch enrichment failed:', err);
      } finally {
        batchIds.forEach((id) => enrichingInFlightRef.current.delete(id));
        setEnrichingQuestionIds((prev) => prev.filter((id) => !batchIds.includes(id)));
      }
    };

    runBatchEnrich();
  }, [skillMode, activeTab, isScanningAll, currentQuestions, testMode, passageText, passages, testName, editingTestId]);

  const showToast = (
    msg: string,
    type: 'success' | 'warn' | 'error' = 'success',
    undoAction?: () => void,
    duration = 7000
  ) => {
    const id = Date.now().toString();
    setToast({ id, msg, type, undoAction });
    setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, duration);
  };

  // Lỗi đồng bộ Firestore phải hiện ra cho user, không được âm thầm.
  useEffect(() => {
    const onSyncError = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail || 'Lỗi không xác định';
      showToast(`Không đồng bộ được với Firebase: ${detail}`, 'error', undefined, 12000);
    };
    window.addEventListener('aielts:firestore-error', onSyncError);
    return () => window.removeEventListener('aielts:firestore-error', onSyncError);
  }, []);

  // Restore draft (cloud first, local fallback)
  const handleRestoreDraft = async () => {
    try {
      let d: any = null;
      if (user) {
        d = await loadCloudDraft('reading');
      }
      if (!d) {
        const draft = localStorage.getItem(DRAFT_KEY);
        d = draft ? JSON.parse(draft) : null;
      }
      if (!d) return;
      setEditingTestId(d.editingTestId || null);
      setTestName(d.testName || '');
      setTestDate(d.testDate || new Date().toISOString().slice(0, 10));
      setTestMode(d.testMode || 'full_test');
      setPassageNumber(d.passageNumber || 1);
      setActiveFullTestPassage(d.activeFullTestPassage || 1);
      setTestDifficulty(d.testDifficulty || 'cambridge_standard');
      setCorrectCount(d.correctCount ?? '');
      setTotalCount(d.totalCount ?? 40);
      setBandScore(d.bandScore || '');
      setTestTopic(d.testTopic || '');
      setTestLesson(d.testLesson || '');
      setPassageText(d.passageText || '');
      setPassages(d.passages || { p1: '', p2: '', p3: '' });
      setIsDraftFlag(!!d.isDraftFlag);
      const restoredBucket: ReadingPassageImagesBucket = {
        p1: Array.isArray(d.passageImages?.p1) ? d.passageImages.p1 : [],
        p2: Array.isArray(d.passageImages?.p2) ? d.passageImages.p2 : [],
        p3: Array.isArray(d.passageImages?.p3) ? d.passageImages.p3 : [],
      };
      if (
        getTotalPassageImagesCount(restoredBucket) === 0 &&
        Array.isArray(d.uploadedImages) &&
        d.uploadedImages.length > 0 &&
        (d.testMode || 'full_test') === 'full_test'
      ) {
        restoredBucket.p1 = d.uploadedImages;
      }
      setPassageImages(restoredBucket);
      setUploadedImages(Array.isArray(d.uploadedImages) ? d.uploadedImages : []);
      const restoredQuestionsRaw: IELTSQuestion[] = Array.isArray(d.questions) ? d.questions : [];
      const restoredMode = d.testMode || 'full_test';
      const normalizedRestoredBanks = filterPollutedWordBanksAgainstQuestions(
        normalizeWordBankList(
          Array.isArray(d.sharedWordBanks) ? d.sharedWordBanks : [],
          d.activeFullTestPassage || 1,
          restoredMode === 'passage' ? d.passageNumber || 1 : undefined
        ),
        restoredQuestionsRaw
      );
      const healedRestoredQuestions = restoredQuestionsRaw.map((q, idx) =>
        applyWordBankToExtractedQuestion(q, normalizedRestoredBanks, idx)
      );
      setSharedWordBanks(
        normalizedRestoredBanks.length > 0
          ? normalizedRestoredBanks
          : extractSharedWordBanksFromQuestions(healedRestoredQuestions)
      );
      setCurrentQuestions(healedRestoredQuestions);
      setDraftBannerTime(null);
      setHasUnsaved(true);
      showToast('Đã khôi phục bản nháp.', 'success');
    } catch {
      showToast('Không thể đọc bản nháp.', 'error');
    }
  };

  const handleDiscardDraft = () => {
    localStorage.removeItem(DRAFT_KEY);
    if (user) {
      void clearCloudDraft('reading').catch(() => {});
    }
    setDraftBannerTime(null);
    showToast('Đã xóa bản nháp', 'warn');
  };

  const appendImagesToActiveBucket = (addedImgs: string[], targetPassageOverride?: 1 | 2 | 3) => {
    if (addedImgs.length === 0) return;
    if (testMode === 'full_test') {
      const targetPassage = targetPassageOverride ?? activeFullTestPassage;
      const targetKey = `p${targetPassage}` as keyof ReadingPassageImagesBucket;
      setPassageImages((prev) => ({
        ...prev,
        [targetKey]: [...prev[targetKey], ...addedImgs],
      }));
    } else {
      setUploadedImages((prev) => [...prev, ...addedImgs]);
    }
    triggerAutoDraft();
  };

  // Handle multi-image file selection with high-speed client compression
  const handleAddImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    const targetPassageSnapshot = activeFullTestPassage;
    setIsCompressingImages(true);
    const addedImgs: string[] = [];

    try {
      for (const file of fileArray) {
        if (file.type.startsWith('image/')) {
          const compressed = await compressImage(file, 1200, 0.78);
          addedImgs.push(compressed);
        }
      }
      if (addedImgs.length > 0) {
        appendImagesToActiveBucket(addedImgs, targetPassageSnapshot);
        showToast(
          testMode === 'full_test'
            ? `Đã thêm ${addedImgs.length} ảnh vào Passage ${targetPassageSnapshot}.`
            : `Đã thêm ${addedImgs.length} ảnh bài thi.`,
          'success'
        );
      }
    } catch (err: any) {
      showToast('Lỗi nén ảnh: ' + err.message, 'error');
    } finally {
      setIsCompressingImages(false);
    }
  };

  // Handle Ctrl+V paste of screenshots
  const handlePasteImages = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const filesToCompress: File[] = [];
    const targetPassageSnapshot = activeFullTestPassage;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) filesToCompress.push(file);
      }
    }

    if (filesToCompress.length === 0) return;
    e.preventDefault();
    setIsCompressingImages(true);
    const addedImgs: string[] = [];
    try {
      for (const file of filesToCompress) {
        try {
          const compressed = await compressImage(file, 1200, 0.78);
          addedImgs.push(compressed);
        } catch {}
      }
      if (addedImgs.length > 0) {
        appendImagesToActiveBucket(addedImgs, targetPassageSnapshot);
        showToast(
          testMode === 'full_test'
            ? `Đã dán ${addedImgs.length} ảnh vào Passage ${targetPassageSnapshot}!`
            : 'Đã dán ảnh thành công!',
          'success'
        );
      }
    } finally {
      setIsCompressingImages(false);
    }
  };

  // Unified 1-Click Scan & Process: scans ALL passage image buckets in small chunks so 10-30 images extract 100% of questions!
  const handleScanAndProcessAll = async () => {
    const effectiveFullBucket: ReadingPassageImagesBucket =
      testMode === 'full_test'
        ? getTotalPassageImagesCount(passageImages) > 0
          ? passageImages
          : { p1: uploadedImages, p2: [], p3: [] }
        : {
            p1: passageNumber === 1 ? uploadedImages : [],
            p2: passageNumber === 2 ? uploadedImages : [],
            p3: passageNumber === 3 ? uploadedImages : [],
          };

    const totalImagesToScan =
      testMode === 'full_test' ? getTotalPassageImagesCount(effectiveFullBucket) : uploadedImages.length;

    const hasAnyContent =
      totalImagesToScan > 0 ||
      passageText.trim() ||
      (testMode === 'full_test' && ((passages.p1 || '').trim() || (passages.p2 || '').trim() || (passages.p3 || '').trim()));

    if (!hasAnyContent) {
      showToast('Vui lòng dán/tải ít nhất 1 ảnh đề thi hoặc dán đoạn văn bài đọc.', 'warn');
      return;
    }

    setScanError(null);
    setIsScanningAll(true);
    setScanStep(1);
    setScanProgressPct(15);
    setScanStatusText(
      totalImagesToScan > 0
        ? `Đang chuẩn bị quét toàn bộ ${totalImagesToScan} ảnh qua các Passage...`
        : 'Đang chuẩn bị phân tích văn bản bài đọc...'
    );

    const mapExtractedItem = (
      item: any,
      idx: number,
      sourceImages: string[],
      targetPassageHint?: 1 | 2 | 3
    ): IELTSQuestion => {
      const s1 = (item.step1_correctExplanation || item.correctExplanation || item.step1 || item.explanation || '').trim();
      const s2 = (item.step2_distractorTrap || item.userMistakeExplanation || item.step2 || item.distractorTrap || '').trim();
      const s3Diag = (item.step3_cognitiveDiagnosis || item.cognitiveDiagnosis || item.step3 || item.diagnosis || '').trim();
      const s3Sug =
        Array.isArray(item.step3_suggestedErrors) && item.step3_suggestedErrors.length > 0
          ? item.step3_suggestedErrors
          : Array.isArray(item.suggestedErrors) && item.suggestedErrors.length > 0
          ? item.suggestedErrors
          : [];
      const primaryErr = item.primaryErrorCode || (s3Sug[0] ? s3Sug[0].code : 'E1');
      const s4 = (item.step4_actionableRule || item.lesson || item.step4 || item.actionableRule || '').trim();

      const errObj: Record<string, number> = {};
      if (primaryErr) errObj[primaryErr] = 1;
      if (Array.isArray(item.detectedErrorCodes)) {
        item.detectedErrorCodes.forEach((c: string) => {
          errObj[c] = 1;
        });
      }

      const qNum = String(item.num || item.questionNumber || item.no || idx + 1);
      const pRef = resolveStrictQuestionPassageRef(
        qNum,
        item.passageRef,
        testMode,
        passageNumber,
        targetPassageHint
      );

      let pairedImages: string[] = [];
      if (sourceImages.length > 0) {
        const rawImgIdx = Number(item.imageIndex);
        const safeImgIdx =
          Number.isInteger(rawImgIdx) && rawImgIdx >= 0 && rawImgIdx < sourceImages.length
            ? rawImgIdx
            : Math.min(idx, sourceImages.length - 1);
        pairedImages = [sourceImages[safeImgIdx]];
      }

      const cleanAnalysis = [s1, s2].filter(Boolean).join('\n\n');
      const cleanCounterArgs = Array.isArray(item.counterArguments) ? item.counterArguments : [];
      const itemOptions = Array.isArray(item.options) && item.options.length > 0 ? item.options : undefined;

      return {
        id: `q-scan-${Date.now()}-${pRef}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        num: qNum,
        passageRef: pRef,
        type: item.type || item.questionType || 'TFNG',
        qText: item.questionText || item.question || item.qText || '',
        pText: item.quote || item.pText || item.evidence || '',
        images: pairedImages,
        options: itemOptions,
        userAns: item.userAns || item.userAnswer || item.studentAnswer || item.studentAns || '',
        correctAns: item.correctAns || item.correctAnswer || item.key || item.answer || '',
        errors: errObj,
        kwQ: item.kwQ || item.questionKeywords || '',
        kwP: item.kwP || item.passageKeywords || '',
        analysis: cleanAnalysis,
        counterArguments: cleanCounterArgs,
        lesson: s4,
        aiAnalysis: {
          correctExplanation: s1,
          quote: item.quote || item.pText || '',
          userMistakeExplanation: s2,
          counterArguments: cleanCounterArgs,
          cognitiveDiagnosis: s3Diag,
          suggestedErrors: s3Sug,
          primaryErrorCode: primaryErr,
          paraphraseLevel: item.paraphraseLevel || 2,
          step1_correctExplanation: s1,
          step2_distractorTrap: s2,
          step3_cognitiveDiagnosis: s3Diag,
          step3_suggestedErrors: s3Sug,
          step4_actionableRule: s4,
          kwQ: item.kwQ,
          kwP: item.kwP,
          lesson: s4,
        },
        collapsed: false,
      };
    };

    try {
      const compressBatch = async (imgs: string[]): Promise<string[]> => {
        const out: string[] = [];
        for (const img of imgs) {
          if (typeof img !== 'string' || !img.startsWith('data:image/')) continue;
          if (img.length > 160000) {
            try {
              out.push(await compressImage(img, 1024, 0.72));
            } catch {
              out.push(img);
            }
          } else {
            out.push(img);
          }
        }
        return out;
      };

      let accumulatedWordBanks: SharedWordBank[] = [...sharedWordBanks];
      const extractedAll: IELTSQuestion[] = [];
      let detectedTitle = '';
      let firstError: string | null = null;
      let failedPartsCount = 0;

      const collectExtractedFromPayload = (
        json: any,
        sourceImages: string[],
        targetPassage: 1 | 2 | 3
      ): number => {
        if (!detectedTitle && json.data?.detectedPassageTitle) {
          detectedTitle = json.data.detectedPassageTitle;
        }
        if (Array.isArray(json.data?.sharedWordBanks) && json.data.sharedWordBanks.length > 0) {
          const normalizedIncoming = normalizeWordBankList(
            json.data.sharedWordBanks,
            targetPassage,
            testMode === 'passage' ? passageNumber : undefined
          );
          accumulatedWordBanks = mergeWordBanks(accumulatedWordBanks, normalizedIncoming);
        }
        const rawList = Array.isArray(json.data?.extractedQuestions)
          ? json.data.extractedQuestions
          : Array.isArray(json.data?.questions)
          ? json.data.questions
          : Array.isArray(json.data?.wrongQuestions)
          ? json.data.wrongQuestions
          : Array.isArray(json.data)
          ? json.data
          : [];
        const expandedRawList: any[] = [];
        for (const item of rawList) {
          const splitItems = splitGroupedMultiQuestionItem(item, accumulatedWordBanks);
          expandedRawList.push(...splitItems);
        }
        const preliminaryMapped = expandedRawList.map((item: any, localIdx: number) =>
          mapExtractedItem(item, localIdx, sourceImages, targetPassage)
        );
        accumulatedWordBanks = filterPollutedWordBanksAgainstQuestions(
          accumulatedWordBanks,
          [...extractedAll, ...preliminaryMapped]
        );
        preliminaryMapped.forEach((mapped: IELTSQuestion) => {
          extractedAll.push(
            applyWordBankToExtractedQuestion(mapped, accumulatedWordBanks, extractedAll.length)
          );
        });
        return expandedRawList.length;
      };

      if (totalImagesToScan > 0) {
        const compressedBucket: ReadingPassageImagesBucket = {
          p1: await compressBatch(effectiveFullBucket.p1),
          p2: await compressBatch(effectiveFullBucket.p2),
          p3: await compressBatch(effectiveFullBucket.p3),
        };

        const scanBucket: ReadingPassageImagesBucket = {
          p1: [...compressedBucket.p1],
          p2: [...compressedBucket.p2],
          p3: [...compressedBucket.p3],
        };

        const chunks = createPassageImageScanChunks(scanBucket, 2);
        const remainingCount = getTotalPassageImagesCount(scanBucket);
        setScanStep(2);
        setScanProgressPct(25);
        setScanStatusText(
          chunks.length === 1
            ? `Đang quét nhanh ${remainingCount} ảnh trong 1 lượt...`
            : `Đang quét ${remainingCount} ảnh (${chunks.length} lượt)...`
        );

        let completedCount = 0;
        const processSingleChunk = async (chunk: { targetPassage: 1 | 2 | 3; images: string[] }, myIdx: number) => {
          try {
            const imgsChunk = chunk.images;
            if (imgsChunk.length === 0) return;

            const callExtractChunk = async (imgsToSend: string[]) => {
              const res = await fetch('/api/gemini/batch-extract-questions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  images: imgsToSend,
                  passageText,
                  passages: testMode === 'full_test' ? passages : undefined,
                  testMode,
                  passageNumber,
                  targetPassage: chunk.targetPassage,
                  testName,
                  sharedWordBanks: accumulatedWordBanks,
                }),
              });
              const json = await parseApiResponse(res);
              return { res, json };
            };

            let { res, json } = await callExtractChunk(imgsChunk);

            if (!json.success && imgsChunk.length === 1 && (json.isNonJson || res.status === 503 || res.status === 429 || res.status >= 500 || isTransientGeminiError(json.error))) {
              await sleepMs(1200);
              const retrySingle = await callExtractChunk(imgsChunk);
              res = retrySingle.res;
              json = retrySingle.json;
            }

            if (json.success && json.data) {
              collectExtractedFromPayload(json, imgsChunk, chunk.targetPassage);
            } else {
              const errMsg = formatFriendlyGeminiError(json.error, `Lỗi HTTP ${res.status}`);
              const shouldRescueIndividually =
                imgsChunk.length > 1 &&
                (json.isNonJson ||
                  res.status === 503 ||
                  res.status === 429 ||
                  res.status === 413 ||
                  res.status >= 500 ||
                  isTransientGeminiError(json.error || errMsg));

              if (shouldRescueIndividually) {
                setScanStatusText(
                  `Lượt ${myIdx + 1}/${chunks.length} gặp gián đoạn tạm thời — tự tách từng ảnh để cứu dữ liệu...`
                );
                await sleepMs(1000);
                let chunkRescueFailed = false;
                for (let sIdx = 0; sIdx < imgsChunk.length; sIdx++) {
                  if (sIdx > 0) await sleepMs(250);
                  try {
                    const singleRes = await callExtractChunk([imgsChunk[sIdx]]);
                    if (singleRes.json.success && singleRes.json.data) {
                      collectExtractedFromPayload(singleRes.json, [imgsChunk[sIdx]], chunk.targetPassage);
                    } else {
                      chunkRescueFailed = true;
                      if (!firstError) {
                        firstError = formatFriendlyGeminiError(
                          singleRes.json.error,
                          `Lỗi HTTP ${singleRes.res.status}`
                        );
                      }
                    }
                  } catch (rescueErr: any) {
                    chunkRescueFailed = true;
                    if (!firstError) {
                      firstError = formatFriendlyGeminiError(rescueErr, 'Lỗi kết nối AI');
                    }
                  }
                }
                if (chunkRescueFailed) failedPartsCount++;
              } else {
                failedPartsCount++;
                if (!firstError) firstError = errMsg;
              }
            }
          } catch (chunkErr: any) {
            failedPartsCount++;
            if (!firstError) firstError = formatFriendlyGeminiError(chunkErr, 'Lỗi kết nối AI');
          } finally {
            completedCount += 1;
            if (completedCount >= Math.ceil(chunks.length * 0.5)) {
              setScanStep(3);
            }
            const pct = Math.min(95, 25 + Math.round((completedCount / chunks.length) * 70));
            setScanProgressPct(pct);
            setScanStatusText(
              accumulatedWordBanks.length > 0
                ? `Đã quét ${completedCount}/${chunks.length} lượt (đã lưu ${accumulatedWordBanks.length} bảng từ điền chữ cái) — được ${extractedAll.length} câu...`
                : `Đã quét ${completedCount}/${chunks.length} lượt ảnh — trích xuất được ${extractedAll.length} câu...`
            );
          }
        };

        const passageQueues: Array<Array<{ chunk: { targetPassage: 1 | 2 | 3; images: string[] }; idx: number }>> = [];
        for (const pNum of [1, 2, 3] as const) {
          const items = chunks
            .map((chunk, idx) => ({ chunk, idx }))
            .filter((entry) => entry.chunk.targetPassage === pNum);
          if (items.length > 0) passageQueues.push(items);
        }

        await Promise.all(
          passageQueues.map(async (queue) => {
            for (const entry of queue) {
              await processSingleChunk(entry.chunk, entry.idx);
            }
          })
        );
      } else {
        setScanStep(2);
        setScanProgressPct(60);
        setScanStatusText('AI đang phân tích bài đọc & bóc tách câu hỏi...');
        const res = await fetch('/api/gemini/batch-extract-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: [],
            passageText,
            passages: testMode === 'full_test' ? passages : undefined,
            testMode,
            passageNumber,
            targetPassage: testMode === 'full_test' ? activeFullTestPassage : passageNumber,
            testName,
            sharedWordBanks: accumulatedWordBanks,
          }),
        });
        const json = await parseApiResponse(res);
        if (json.success && json.data) {
          collectExtractedFromPayload(json, [], activeFullTestPassage);
        } else {
          failedPartsCount = 1;
          firstError = formatFriendlyGeminiError(json.error, 'AI không nhận diện được câu hỏi.');
        }
      }

      accumulatedWordBanks = filterPollutedWordBanksAgainstQuestions(accumulatedWordBanks, extractedAll);
      setSharedWordBanks(accumulatedWordBanks);

      if (extractedAll.length === 0) {
        const warnMsg =
          firstError ||
          'AI không nhận diện được câu hỏi nào trong các ảnh đã nạp. Hãy thử kiểm tra độ rõ của ảnh hoặc dán thêm văn bản bài đọc.';
        setScanError(warnMsg);
        showToast(warnMsg, 'warn');
        return;
      }

      setScanProgressPct(100);
      setScanStatusText('Hoàn tất trích xuất!');

      if (!testName && detectedTitle) {
        setTestName(detectedTitle);
      }

      const finalizedExtracted = filterWrongQuestionsOnly(
        extractedAll.map((q, idx) => applyWordBankToExtractedQuestion(q, accumulatedWordBanks, idx))
      );
      const dedupedExtracted = mergeExtractedQuestionsDeduplicated([], finalizedExtracted);

      const rescannedPassageRefs = new Set(
        dedupedExtracted.map((q) => getPassageRefFromQuestionNumber(q.num, q.passageRef || 1))
      );
      const finalizedExisting = currentQuestions
        .map((q, idx) => applyWordBankToExtractedQuestion(q, accumulatedWordBanks, idx))
        .filter((q) => {
          const pRef = getPassageRefFromQuestionNumber(q.num, q.passageRef || 1);
          if (rescannedPassageRefs.has(pRef) && isBogusLetterOnlyQuestionNumber(q.num)) {
            return false;
          }
          return true;
        });

      const mergedQuestions = mergeExtractedQuestionsDeduplicated(finalizedExisting, dedupedExtracted);
      setQuestionPassageFilter('all');
      setCurrentQuestions(mergedQuestions);
      triggerAutoDraft();

      if (failedPartsCount > 0 && firstError) {
        const partialWarn = `Đã lưu ${dedupedExtracted.length} câu trích xuất được, nhưng vẫn còn ${failedPartsCount} lượt ảnh chưa quét xong: ${firstError}`;
        setScanError(partialWarn);
        showToast(partialWarn, 'warn');
      } else {
        setScanError(null);
        showToast(
          `⚡ AI đã quét xong ${dedupedExtracted.length} câu sai từ toàn bộ ảnh (Tổng ${mergedQuestions.length} câu phân tích 4 bước)!`,
          'success'
        );
      }

      if (mergedQuestions.length > 0) {
        setInputSubView('review');
      }

      setTimeout(() => {
        document.getElementById('questions-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } catch (err: any) {
      const errorMsg = formatFriendlyGeminiError(err, 'Không thể kết nối đến máy chủ.');
      setScanError(errorMsg);
      showToast(errorMsg, 'error');
    } finally {
      setIsScanningAll(false);
      setScanStatusText('');
      setScanStep(0);
      setScanProgressPct(0);
    }
  };

  // Add question manually if needed
  const handleAddQuestion = () => {
    const newQ: IELTSQuestion = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      num: String(currentQuestions.length + 1),
      type: 'TFNG',
      qText: '',
      pText: '',
      images: [],
      userAns: '',
      correctAns: '',
      errors: {},
      kwQ: '',
      kwP: '',
      analysis: '',
      lesson: '',
      collapsed: false,
    };
    setCurrentQuestions([...currentQuestions, newQ]);
    triggerAutoDraft();
  };

  const handleUpdateQuestion = (updated: IELTSQuestion) => {
    setCurrentQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    if (editingTestId) {
      const targetId = editingTestId;
      setTests((prev) =>
        prev.map((t) =>
          t.id === targetId
            ? {
                ...t,
                questions: (t.questions || []).map((q) => (q.id === updated.id ? updated : q)),
                updatedAt: new Date().toISOString(),
              }
            : t
        )
      );
    }
    triggerAutoDraft();
  };

  const handleDeleteQuestion = (id: string) => {
    const targetIdx = currentQuestions.findIndex((q) => q.id === id);
    if (targetIdx === -1) return;
    const removedQ = currentQuestions[targetIdx];

    setConfirmModal({
      isOpen: true,
      title: 'Xóa câu hỏi',
      message: `Bạn có chắc chắn muốn xóa Câu ${removedQ.num} khỏi danh sách đang phân tích không?`,
      confirmLabel: 'Xóa câu này',
      danger: true,
      onConfirm: () => {
        const newQuestions = currentQuestions.filter((q) => q.id !== id);
        setCurrentQuestions(newQuestions);
        triggerAutoDraft();

        showToast(`Đã xóa Câu ${removedQ.num}`, 'warn', () => {
          newQuestions.splice(targetIdx, 0, removedQ);
          setCurrentQuestions([...newQuestions]);
          triggerAutoDraft();
        });
      },
    });
  };

  const handleMoveQuestion = (id: string, dir: -1 | 1) => {
    const idx = currentQuestions.findIndex((q) => q.id === id);
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= currentQuestions.length) return;
    const arr = [...currentQuestions];
    [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
    setCurrentQuestions(arr);
    triggerAutoDraft();
  };

  const handleCopyQuestion = (q: IELTSQuestion) => {
    setClipboardQuestion(q);
    showToast(`Đã sao chép Câu ${q.num}`, 'success');
  };

  const handlePasteQuestion = () => {
    if (!clipboardQuestion) {
      showToast('Chưa có câu nào được sao chép', 'warn');
      return;
    }
    const cloned: IELTSQuestion = {
      ...JSON.parse(JSON.stringify(clipboardQuestion)),
      id: `q-pasted-${Date.now()}`,
      num: String(currentQuestions.length + 1),
      collapsed: false,
    };
    setCurrentQuestions([...currentQuestions, cloned]);
    triggerAutoDraft();
    showToast(`Đã dán Câu ${cloned.num} vào đề`, 'success');
  };

  const handleResetForm = (confirmPrompt = true) => {
    const doReset = () => {
      setEditingTestId(null);
      setTestName('');
      setTestDate(new Date().toISOString().slice(0, 10));
      setTestMode('full_test');
      setPassageNumber(1);
      setActiveFullTestPassage(1);
      setTestDifficulty('cambridge_standard');
      setCorrectCount('');
      setTotalCount(40);
      setBandScore('');
      setTestTopic('');
      setTestLesson('');
      setPassageText('');
      setPassages({ p1: '', p2: '', p3: '' });
      setPassageImages({ p1: [], p2: [], p3: [] });
      setUploadedImages([]);
      setSharedWordBanks([]);
      setIsDraftFlag(false);
      setCurrentQuestions([]);
      setInputSubView('setup');
      enrichedAttemptCountRef.current = {};
      setHasUnsaved(false);
      showToast('Đã làm mới form soạn đề', 'warn');
    };

    if (confirmPrompt && hasUnsaved) {
      setConfirmModal({
        isOpen: true,
        title: 'Làm mới Form',
        message: 'Mọi thay đổi chưa lưu sẽ bị xóa. Bạn có chắc chắn muốn làm mới form không?',
        confirmLabel: 'Làm mới',
        danger: true,
        onConfirm: doReset,
      });
      return;
    }
    doReset();
  };

  const handleSaveTest = () => {
    const name = testName.trim();
    if (!name) {
      showToast('Vui lòng nhập Tên đề!', 'warn');
      return;
    }
    const total = typeof totalCount === 'number' ? totalCount : 0;
    if (total <= 0) {
      showToast('Vui lòng nhập Tổng số câu của đề!', 'warn');
      return;
    }
    const correct = typeof correctCount === 'number' ? correctCount : 0;

    const newTest: IELTSTest = {
      id: editingTestId || `test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      date: testDate,
      mode: testMode,
      passageNumber: testMode === 'passage' ? passageNumber : undefined,
      difficulty: testDifficulty,
      correct,
      total,
      band: bandScore || calculateAcademicReadingBand(correct, total),
      topic: testTopic.trim(),
      lesson: testLesson.trim(),
      passageText,
      passages: testMode === 'full_test' ? passages : undefined,
      passageImages: testMode === 'full_test' ? passageImages : undefined,
      uploadedImages: testMode === 'passage' ? uploadedImages : undefined,
      isDraft: isDraftFlag,
      questions: currentQuestions,
      createdAt: editingTestId
        ? tests.find((t) => t.id === editingTestId)?.createdAt || new Date().toISOString()
        : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (editingTestId) {
      setTests((prev) => prev.map((t) => (t.id === editingTestId ? newTest : t)));
      showToast(`Đã cập nhật đề "${newTest.name}"!`, 'success');
    } else {
      setTests((prev) => [newTest, ...prev]);
      showToast(`Đã lưu thành công đề "${newTest.name}"!`, 'success');
    }

    localStorage.removeItem(DRAFT_KEY);
    if (user) {
      void clearCloudDraft('reading').catch(() => {});
    }
    setDraftBannerTime(null);
    handleResetForm(false);
    setActiveTab('list');
  };

  const handleEditTest = (id: string) => {
    const target = tests.find((t) => t.id === id);
    if (!target) return;
    setEditingTestId(target.id);
    setTestName(target.name);
    setTestDate(target.date);
    const resolvedMode = target.mode || (target.total <= 14 ? 'passage' : 'full_test');
    setTestMode(resolvedMode);
    setPassageNumber(target.passageNumber || 1);
    setActiveFullTestPassage(1);
    setTestDifficulty(target.difficulty || 'cambridge_standard');
    setCorrectCount(target.correct);
    setTotalCount(target.total);
    setBandScore(target.band);
    setTestTopic(target.topic || '');
    setTestLesson(target.lesson || '');
    setPassageText(target.passageText || '');
    setPassages({
      p1: target.passages?.p1 || '',
      p2: target.passages?.p2 || '',
      p3: target.passages?.p3 || '',
    });
    setPassageImages({
      p1: Array.isArray(target.passageImages?.p1) ? target.passageImages.p1 : [],
      p2: Array.isArray(target.passageImages?.p2) ? target.passageImages.p2 : [],
      p3: Array.isArray(target.passageImages?.p3) ? target.passageImages.p3 : [],
    });
    setUploadedImages(Array.isArray(target.uploadedImages) ? target.uploadedImages : []);
    setIsDraftFlag(!!target.isDraft);
    enrichedAttemptCountRef.current = {};
    const clonedQuestions: IELTSQuestion[] = (target.questions || []).map((q) => ({
      ...JSON.parse(JSON.stringify(q)),
      collapsed: false,
    }));
    const rebuiltBanks = extractSharedWordBanksFromQuestions(clonedQuestions);
    const healedClonedQuestions = clonedQuestions.map((q, idx) =>
      applyWordBankToExtractedQuestion(q, rebuiltBanks, idx)
    );
    setSharedWordBanks(rebuiltBanks);
    setCurrentQuestions(healedClonedQuestions);
    setHasUnsaved(false);
    setActiveTab('input');
    setInputSubView(healedClonedQuestions.length > 0 ? 'review' : 'setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Đang sửa đề "${target.name}". Bấm "Cập nhật" khi xong.`, 'warn');
  };

  const handleDuplicateTest = (id: string) => {
    const target = tests.find((t) => t.id === id);
    if (!target) return;
    setEditingTestId(null);
    setTestName(`${target.name} (Bản sao)`);
    setTestDate(new Date().toISOString().slice(0, 10));
    setTestMode(target.mode || 'full_test');
    setPassageNumber(target.passageNumber || 1);
    setActiveFullTestPassage(1);
    setTestDifficulty(target.difficulty || 'cambridge_standard');
    setCorrectCount('');
    setTotalCount(target.total);
    setBandScore('');
    setTestTopic(target.topic || '');
    setTestLesson(target.lesson || '');
    setPassageText(target.passageText || '');
    setPassages({
      p1: target.passages?.p1 || '',
      p2: target.passages?.p2 || '',
      p3: target.passages?.p3 || '',
    });
    setPassageImages({ p1: [], p2: [], p3: [] });
    setUploadedImages([]);
    setIsDraftFlag(false);
    setCurrentQuestions(
      (target.questions || []).map((q) => ({
        ...JSON.parse(JSON.stringify(q)),
        id: `q-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        collapsed: false,
      }))
    );
    setHasUnsaved(true);
    setActiveTab('input');
    showToast('Đã nhân bản đề. Bạn có thể sửa và bấm Lưu Đề.', 'success');
  };

  const handleDeleteTest = (id: string) => {
    const targetIdx = tests.findIndex((t) => t.id === id);
    if (targetIdx === -1) return;
    const removedTest = tests[targetIdx];

    setConfirmModal({
      isOpen: true,
      title: 'Xác nhận xóa đề thi',
      message: `Bạn có chắc chắn muốn xóa đề "${removedTest.name}" không? Bạn vẫn có thể bấm "Hoàn tác" ở thông báo góc màn hình nếu xóa nhầm.`,
      confirmLabel: 'Xóa đề thi',
      danger: true,
      onConfirm: () => {
        const newTests = tests.filter((t) => t.id !== id);
        setTests(newTests);
        if (editingTestId === id) {
          handleResetForm(false);
        }
        showToast(`Đã xóa đề "${removedTest.name}"`, 'warn', () => {
          newTests.splice(targetIdx, 0, removedTest);
          setTests([...newTests]);
        });
      },
    });
  };

  const handleDeleteQuestionFromLibrary = (testId: string, qId: string) => {
    const t = tests.find((x) => x.id === testId);
    if (!t) return;
    const q = (t.questions || []).find((x) => x.id === qId);
    if (!q) return;
    const qIdx = (t.questions || []).findIndex((x) => x.id === qId);

    setConfirmModal({
      isOpen: true,
      title: 'Xác nhận xóa câu hỏi khỏi đề',
      message: `Bạn có chắc chắn muốn xóa Câu ${q.num} khỏi đề "${t.name}" không?`,
      confirmLabel: 'Xóa câu này',
      danger: true,
      onConfirm: () => {
        setTests((prev) =>
          prev.map((testItem) => {
            if (testItem.id === testId) {
              return {
                ...testItem,
                questions: (testItem.questions || []).filter((item) => item.id !== qId),
                updatedAt: new Date().toISOString(),
              };
            }
            return testItem;
          })
        );
        showToast(`Đã xóa Câu ${q.num} khỏi đề "${t.name}"`, 'warn', () => {
          setTests((prev) =>
            prev.map((testItem) => {
              if (testItem.id === testId) {
                const restoredList = [...(testItem.questions || [])];
                restoredList.splice(qIdx, 0, q);
                return {
                  ...testItem,
                  questions: restoredList,
                  updatedAt: new Date().toISOString(),
                };
              }
              return testItem;
            })
          );
        });
      },
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(tests, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IELTS-Reading-Review-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file sao lưu JSON!', 'success');
  };

  const handleExportCsv = () => {
    if (tests.length === 0) {
      showToast('Chưa có dữ liệu để xuất Excel', 'warn');
      return;
    }
    const rows = [
      ['Ngày', 'Tên đề', 'Loại đề', 'Điểm', 'Band', 'Độ khó', 'Câu', 'Dạng câu', 'Bạn chọn', 'Đáp án đúng', 'Mã lỗi', 'Từ khóa Q', 'Từ khóa P', 'Phân tích', 'Bài học'],
    ];

    tests.forEach((t) => {
      if (!t.questions || t.questions.length === 0) {
        rows.push([
          t.date,
          t.name,
          t.mode === 'passage' ? `Passage ${t.passageNumber || ''}` : 'Full Test',
          `${t.correct}/${t.total}`,
          t.band,
          t.difficulty,
          '', '', '', '', '', '', '', '', t.lesson || ''
        ]);
      } else {
        t.questions.forEach((q) => {
          rows.push([
            t.date,
            t.name,
            t.mode === 'passage' ? `Passage ${t.passageNumber || ''}` : 'Full Test',
            `${t.correct}/${t.total}`,
            t.band,
            t.difficulty,
            q.num,
            q.type,
            q.userAns || '',
            q.correctAns || '',
            Object.keys(q.errors || {}).join('; '),
            q.kwQ || '',
            q.kwP || '',
            (q.analysis || '').replace(/[\r\n]+/g, ' '),
            (q.lesson || '').replace(/[\r\n]+/g, ' '),
          ]);
        });
      }
    });

    const csvContent = rows
      .map((r) => r.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IELTS-Reading-Review-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tải file Excel CSV!', 'success');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        if (!Array.isArray(imported)) throw new Error('File không đúng định dạng');
        const existingIds = new Set(tests.map((t) => t.id));
        const newToAdd = imported.filter((t: any) => !existingIds.has(t.id));
        setTests([...newToAdd, ...tests]);
        showToast(`Đã nhập thành công ${newToAdd.length} đề!`, 'success');
      } catch (err: any) {
        showToast('Lỗi nhập file: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const readingWrongQuestions = tests.reduce((acc, t) => acc + (t.questions || []).length, 0);
  const listeningWrongQuestions = listeningTests.reduce((acc, t) => acc + (t.questions || []).length, 0);
  const totalWrongQuestions =
    skillMode === 'reading' ? readingWrongQuestions : listeningWrongQuestions;

  // Band hiển thị ở header được suy ra từ CHÍNH kết quả làm bài của tài khoản này.
  const readingBandFromResults = (() => {
    const scored = tests.filter((t) => !t.isDraft && t.total > 0);
    if (scored.length === 0) return null;
    const correct = scored.reduce((sum, t) => sum + t.correct, 0);
    const total = scored.reduce((sum, t) => sum + t.total, 0);
    return Number(calculateAcademicReadingBand(Math.round((correct / total) * 40), 40));
  })();

  const listeningBandFromResults = (() => {
    const scored = listeningTests.filter((t) => !t.isDraft && t.total > 0);
    if (scored.length === 0) return null;
    const correct = scored.reduce((sum, t) => sum + t.correct, 0);
    const total = scored.reduce((sum, t) => sum + t.total, 0);
    return Number(calculateListeningBand(Math.round((correct / total) * 40), 40));
  })();

  const sidebarGroups: Array<{
    label: string;
    items: Array<{
      tab: typeof activeTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      danger?: boolean;
    }>;
  }> =
    skillMode === 'reading'
      ? [
          {
            label: 'Luyện tập',
            items: [
              { tab: 'input', label: 'Sửa & Quét Đề', icon: Edit },
              { tab: 'list', label: 'Danh Sách Đề', icon: List, badge: tests.length },
            ],
          },
          {
            label: 'Ôn tập',
            items: [
              { tab: 'library', label: 'Thư Viện Câu Sai', icon: Library, badge: readingWrongQuestions, danger: true },
              { tab: 'custom_errors', label: 'Mã Lỗi Riêng', icon: Tags },
              { tab: 'review', label: 'Flashcard', icon: Layers },
            ],
          },
          {
            label: 'Cộng đồng và tiến độ',
            items: [
              { tab: 'community', label: 'Cộng Đồng RAG', icon: Users },
              { tab: 'estimator', label: 'Ước Lượng Điểm', icon: Sparkles },
              { tab: 'roadmap', label: `Lộ Trình ${getTargetBand(profile).toFixed(1)}`, icon: Route },
            ],
          },
        ]
      : [
          {
            label: 'Luyện tập',
            items: [
              { tab: 'input', label: 'Sửa & Quét Đề Nghe', icon: Headphones },
              { tab: 'list', label: 'Danh Sách Đề', icon: List, badge: listeningTests.length },
            ],
          },
          {
            label: 'Ôn tập',
            items: [
              { tab: 'library', label: 'Thư Viện Câu Sai', icon: Library, badge: listeningWrongQuestions, danger: true },
              { tab: 'custom_errors', label: 'Mã Lỗi Riêng', icon: Tags },
              { tab: 'flashcards', label: 'Flashcard', icon: Layers },
            ],
          },
          {
            label: 'Cộng đồng và tiến độ',
            items: [
              { tab: 'community', label: 'Cộng Đồng RAG', icon: Users },
              { tab: 'analytics', label: 'Thống Kê & Phân Tích', icon: Sparkles },
              { tab: 'roadmap', label: 'Lộ Trình Audio Lab', icon: Route },
            ],
          },
        ];

  // Di chuyển thanh highlight của sidebar theo mục đang active (giống bản mẫu).
  useLayoutEffect(() => {
    const updateIndicator = () => {
      const nav = sideNavRef.current;
      if (!nav) return;
      const active = nav.querySelector<HTMLButtonElement>('.dash-ni.on');
      const indicator = nav.querySelector<HTMLElement>('.dash-ind');
      if (!active || !indicator) return;
      indicator.style.opacity = '1';
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.transform = `translateY(${active.offsetTop}px)`;
    };
    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [activeTab, skillMode, sideCollapsed, navOpen]);

  const handleSidebarNav = (tab: typeof activeTab) => {
    setActiveTab(tab);
    setNavOpen(false);
  };

  const handleSkillSwitch = (skill: 'reading' | 'listening') => {
    if (skill !== skillMode) {
      setSkillMode(skill);
      setActiveTab('input');
    }
    setNavOpen(false);
  };

  const filteredTests = tests.filter((item) => {
    if (listSearch) {
      const q = listSearch.toLowerCase();
      const combined = `${item.name} ${item.topic} ${item.lesson}`.toLowerCase();
      if (!combined.includes(q)) return false;
    }
    if (listFilterScore) {
      const pct = item.total > 0 ? (item.correct / item.total) * 100 : 0;
      if (listFilterScore === 'low' && pct >= 50) return false;
      if (listFilterScore === 'mid' && (pct < 50 || pct > 75)) return false;
      if (listFilterScore === 'high' && pct <= 75) return false;
    }
    if (listFilterDraft === 'draft' && !item.isDraft) return false;
    if (listFilterDraft === 'completed' && item.isDraft) return false;
    if (listFilterMode && item.mode !== listFilterMode) return false;
    return true;
  });

  filteredTests.sort((a, b) => {
    switch (listSortBy) {
      case 'date-asc':
        return new Date(a.date).getTime() - new Date(b.date).getTime();
      case 'score-desc':
        return b.correct / b.total - a.correct / a.total;
      case 'score-asc':
        return a.correct / a.total - b.correct / b.total;
      case 'updated-desc':
        return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
      default:
        return new Date(b.date).getTime() - new Date(a.date).getTime();
    }
  });

  // ---------- Cổng đăng nhập: mọi dữ liệu chỉ tồn tại sau khi có uid ----------
  if (!isFirebaseConfigured) {
    return (
      <div className="theme-gate min-h-screen bg-slate-100 flex items-center justify-center p-5">
        <div className="theme-gate-card bg-white border border-amber-200 rounded-3xl shadow-sm p-8 max-w-lg w-full space-y-4">
          <h1 className="text-xl font-extrabold text-slate-900">⚙️ Cần cấu hình Firebase project mới</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Ứng dụng hiện yêu cầu đăng nhập để tách dữ liệu của từng tài khoản. Hãy sao chép file{' '}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-xs">.env.example</code> thành{' '}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-xs">.env.local</code> và điền
            thông tin config từ project Firebase mới của bạn (các biến{' '}
            <code className="font-mono text-xs">VITE_FIREBASE_*</code>), sau đó khởi động lại app.
          </p>
          <p className="text-xs text-slate-500">
            Sau khi cấu hình, hãy bật Email/Password và Google trong Firebase Authentication, rồi cập nhật
            Firestore Rules bằng nội dung file <code className="font-mono">firestore.rules</code>.
          </p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="theme-gate min-h-screen bg-slate-100 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-600">Đang tải hồ sơ cá nhân của bạn...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthModal isOpen onClose={() => {}} dismissible={false} />;
  }

  return (
    <div
      className={`dash-app${navOpen ? ' dash-nav-open' : ''}${sideCollapsed ? ' dash-side-collapsed' : ''}`}
    >
      {/* Sidebar */}
      <aside className="dash-side" aria-label="Menu chính">
        <div className="dash-brand">
          <Sparkles className="w-7 h-7 text-white" />
          <div className="dash-brand-txt">
            <b className="dash-wm">AIELTS</b>
            <small className="meta-in">Luyện tập cá nhân hóa</small>
          </div>
        </div>

        <div className="dash-skill" role="group" aria-label="Chuyển kỹ năng Reading hoặc Listening">
          <button
            type="button"
            className={skillMode === 'reading' ? 'on' : ''}
            onClick={() => handleSkillSwitch('reading')}
          >
            <BookOpen className="dash-ic" />
            <span>Reading</span>
          </button>
          <button
            type="button"
            className={skillMode === 'listening' ? 'on' : ''}
            onClick={() => handleSkillSwitch('listening')}
          >
            <Headphones className="dash-ic" />
            <span>Listening</span>
          </button>
        </div>

        <nav className="dash-nav" aria-label="Chức năng" ref={sideNavRef}>
          <i className="dash-ind" />
          {sidebarGroups.map((group) => (
            <React.Fragment key={group.label}>
              <p className="dash-gl">{group.label}</p>
              {group.items.map(({ tab, label, icon: Icon, badge, danger }) => (
                <button
                  key={tab}
                  type="button"
                  className={`dash-ni${activeTab === tab ? ' on' : ''}`}
                  onClick={() => handleSidebarNav(tab)}
                >
                  <Icon className="dash-ic" />
                  <span>{label}</span>
                  {typeof badge === 'number' && (
                    <em className={danger ? 'red' : ''}>{badge}</em>
                  )}
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>

        <button type="button" className="dash-sync" onClick={() => setIsSettingsOpen(true)}>
          <Cloud className="dash-ic" />
          <span>Cài đặt tài khoản</span>
        </button>
      </aside>

      <div className="dash-scrim" onClick={() => setNavOpen(false)} />

      <main className="dash-main">
        <HeaderCountdown
          activeTab={activeTab}
          setActiveTab={(tab: any) => setActiveTab(tab)}
          hasUnsaved={hasUnsaved}
          totalTests={tests.length}
          totalWrongQuestions={totalWrongQuestions}
          skillMode={skillMode}
          theme={theme}
          onChangeTheme={setTheme}
          profile={profile}
          currentBand={skillMode === 'reading' ? readingBandFromResults : listeningBandFromResults}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onLogout={logout}
          onToggleSidebar={toggleSidebar}
        />

        <div className="dash-stack">
          <section className="ui-view" data-view={activeTab}>
        {skillMode === 'listening' ? (
          <ListeningModule
            activeTab={activeTab as any}
            setActiveTab={(tab: any) => setActiveTab(tab)}
            profile={profile}
          />
        ) : (
          <>
            {/* ==================== TAB INPUT: CHIA ĐÔI SỬA TỪNG CÂU HOẶC THIẾT LẬP & QUÉT ĐỀ ==================== */}
            {activeTab === 'input' && inputSubView === 'review' ? (
              <ReadingSplitReviewWorkspace
                testName={testName}
                testDate={testDate}
                testMode={testMode}
                passageNumber={passageNumber}
                testDifficulty={testDifficulty}
                correctCount={correctCount}
                totalCount={totalCount}
                bandScore={bandScore}
                testTopic={testTopic}
                passageText={passageText}
                passages={passages}
                questions={currentQuestions}
                sharedWordBanks={sharedWordBanks}
                editingTestId={editingTestId}
                enrichingQuestionIds={enrichingQuestionIds}
                onBackToSetup={() => setInputSubView('setup')}
                onSaveTest={handleSaveTest}
                onUpdateQuestion={handleUpdateQuestion}
                onDeleteQuestion={handleDeleteQuestion}
                onAddQuestion={handleAddQuestion}
                onCopyQuestion={handleCopyQuestion}
                onUpdatePassageText={(txt) => {
                  setPassageText(txt);
                  triggerAutoDraft();
                }}
                onUpdateMultiPassages={(p) => {
                  setPassages(p);
                  triggerAutoDraft();
                }}
                onOpenImageModal={(img) => setActiveImgModal(img)}
              />
            ) : activeTab === 'input' && (
          <div className="ui-bento-grid space-y-5" onPaste={handlePasteImages}>
            {/* Editing Notification Banner */}
            {editingTestId && (
              <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2">
                  <Edit className="w-5 h-5 text-amber-600 shrink-0" />
                  <span className="text-xs sm:text-sm text-slate-800">
                    Đang ở chế độ <strong className="text-amber-800">SỬA ĐỀ</strong>: {testName}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSaveTest}
                    className="px-4 py-1.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-2xs"
                  >
                    💾 Cập Nhật
                  </button>
                  <button
                    onClick={() => handleResetForm(true)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300"
                  >
                    ✕ Thoát
                  </button>
                </div>
              </div>
            )}

            {/* Draft Recovery Banner */}
            {draftBannerTime && !editingTestId && (
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2 text-xs text-blue-900">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>
                    Có bản nháp chưa lưu tự động từ lúc <strong className="text-blue-950">{draftBannerTime}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRestoreDraft}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                  >
                    ↻ Khôi Phục Nháp
                  </button>
                  <button
                    onClick={handleDiscardDraft}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Bỏ qua
                  </button>
                </div>
              </div>
            )}

            {/* Test Metadata Box */}
            <div className="ui-form-card bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="ui-form-head flex items-center justify-between border-b border-slate-100 pb-3.5 flex-wrap gap-2">
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <span>📌 Thông Tin Đề Thi</span>
                  <span className="text-xs font-normal text-slate-500">
                    ({testMode === 'full_test' ? 'Đề hoàn chỉnh 40 câu' : `Passage ${passageNumber} lẻ`})
                  </span>
                </h2>

                <div className="dm-seg" role="group" aria-label="Loại đề">
                  <button
                    type="button"
                    className={testMode === 'full_test' ? 'on' : ''}
                    onClick={() => {
                      setTestMode('full_test');
                      setTotalCount(40);
                      triggerAutoDraft();
                    }}
                  >
                    Đề Cả Đề (40 câu)
                  </button>
                  <button
                    type="button"
                    className={testMode === 'passage' ? 'on' : ''}
                    onClick={() => {
                      setTestMode('passage');
                      setTotalCount(13);
                      triggerAutoDraft();
                    }}
                  >
                    Passage Lẻ (P1 / P2 / P3)
                  </button>
                </div>
              </div>

              {/* Form fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                <div className="md:col-span-2">
                  <label className="text-xs font-bold text-slate-700 block mb-1">Tên đề thi *</label>
                  <input
                    type="text"
                    value={testName}
                    onChange={(e) => {
                      setTestName(e.target.value);
                      triggerAutoDraft();
                    }}
                    placeholder="VD: Đề 01 - Passage 1"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Ngày làm bài</label>
                  <input
                    type="date"
                    value={testDate}
                    onChange={(e) => {
                      setTestDate(e.target.value);
                      triggerAutoDraft();
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
                  />
                </div>
              </div>

              {/* Row 2: Passage Number, Difficulty, Correct, Total, Band */}
              <div className="ui-metric-row grid grid-cols-2 sm:grid-cols-5 gap-3.5">
                {testMode === 'passage' && (
                  <div className="ui-field ui-field--passage">
                    <label className="text-xs font-bold text-blue-700 block mb-1">Phần (Passage)</label>
                    <select
                      value={passageNumber}
                      onChange={(e) => {
                        const val = Number(e.target.value) as 1 | 2 | 3;
                        setPassageNumber(val);
                        setTotalCount(val === 3 ? 14 : 13);
                        triggerAutoDraft();
                      }}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 font-semibold"
                    >
                      <option value={1}>Passage 1 (~13 câu)</option>
                      <option value={2}>Passage 2 (~13 câu)</option>
                      <option value={3}>Passage 3 (~14 câu)</option>
                    </select>
                  </div>
                )}

                <div className="ui-field ui-field--difficulty">
                  <label className="text-xs font-bold text-slate-700 block mb-1">Độ khó đề thi</label>
                  <select
                    value={testDifficulty}
                    onChange={(e) => {
                      setTestDifficulty(e.target.value as TestDifficulty);
                      triggerAutoDraft();
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 font-semibold"
                  >
                    <option value="easy">Đề dễ (Cam 10–14)</option>
                    <option value="cambridge_standard">Đề chuẩn Cam (15–19)</option>
                    <option value="actual_test_hard">Đề thi thật khó (Actual Test)</option>
                    <option value="brutal">Cực khó / Bẫy dày đặc</option>
                  </select>
                </div>

                <div className="ui-field ui-field--correct">
                  <label className="text-xs font-bold text-emerald-700 block mb-1">Số câu đúng</label>
                  <input
                    type="number"
                    min={0}
                    max={typeof totalCount === 'number' ? totalCount : 40}
                    value={correctCount}
                    onChange={(e) => {
                      const v = e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value) || 0);
                      setCorrectCount(v);
                      triggerAutoDraft();
                    }}
                    placeholder={testMode === 'passage' ? '10' : '33'}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-emerald-700 font-extrabold focus:outline-none focus:bg-white focus:border-emerald-500 text-center font-mono"
                  />
                </div>

                <div className="ui-field ui-field--total">
                  <label className="text-xs font-bold text-slate-700 block mb-1">Tổng số câu</label>
                  <input
                    type="number"
                    min={1}
                    value={totalCount}
                    onChange={(e) => {
                      const v = e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value) || 1);
                      setTotalCount(v);
                      triggerAutoDraft();
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 text-center font-extrabold font-mono"
                  />
                </div>

                <div className="ui-field ui-field--band col-span-2 sm:col-span-1">
                  <label className="text-xs font-bold text-amber-700 block mb-1">Band ước tính</label>
                  <input
                    type="text"
                    value={bandScore}
                    onChange={(e) => {
                      setBandScore(e.target.value);
                      triggerAutoDraft();
                    }}
                    placeholder="7.5"
                    className="dm-band w-full rounded-xl px-3.5 py-2 text-xs sm:text-sm font-black focus:outline-none text-center font-mono"
                  />
                </div>
              </div>

              {/* Row 3: Topic & General Lesson */}
              <div className="ui-info-row grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Chủ đề bài đọc</label>
                  <input
                    type="text"
                    value={testTopic}
                    onChange={(e) => {
                      setTestTopic(e.target.value);
                      triggerAutoDraft();
                    }}
                    placeholder="VD: Khảo cổ học, Lịch sử cao su, AI & Tương lai..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Bài học chung của đề</label>
                  <input
                    type="text"
                    value={testLesson}
                    onChange={(e) => {
                      setTestLesson(e.target.value);
                      triggerAutoDraft();
                    }}
                    placeholder="VD: Cẩn trọng bẫy E1 & E3 ở Passage 3..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Draft Status Checkbox */}
              <div className="ui-draft pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={isDraftFlag}
                    onChange={(e) => {
                      setIsDraftFlag(e.target.checked);
                      triggerAutoDraft();
                    }}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    🚧 Đánh dấu là <strong>ĐỀ DỞ DANG</strong> (Chưa ghi xong hết câu sai, cần quay lại bổ sung)
                  </span>
                </label>
              </div>
            </div>

            {/* Passage Text Component */}
            <PassageEditor
              mode={testMode}
              passageNumber={passageNumber}
              passageText={passageText}
              passages={passages}
              activePassage={activeFullTestPassage}
              onChangeActivePassage={(p) => setActiveFullTestPassage(p)}
              passageImageCounts={{
                p1: passageImages.p1.length,
                p2: passageImages.p2.length,
                p3: passageImages.p3.length,
              }}
              onChangePassageText={(txt) => {
                setPassageText(txt);
                triggerAutoDraft();
              }}
              onChangeMultiPassage={(newPassages) => {
                setPassages(newPassages);
                triggerAutoDraft();
              }}
              testName={testName}
            />

            {/* Integrated Multi-Image Upload & OCR Dropzone (Directly in-page!) */}
            <div className="ui-scanner-card bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                    <ImageIcon className="w-5 h-5 text-blue-600 shrink-0" />
                    <span>
                      {testMode === 'full_test'
                        ? `Ảnh Câu Sai — Passage ${activeFullTestPassage} (Q${
                            activeFullTestPassage === 1 ? '1–13' : activeFullTestPassage === 2 ? '14–26' : '27–40'
                          })`
                        : 'Ảnh Đề Thi & Bài Làm'}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {testMode === 'full_test'
                      ? 'Chọn Passage tương ứng để dán đúng ảnh. Hệ thống sẽ quét toàn bộ ảnh và tự phân loại theo số câu.'
                      : 'Kéo thả hoặc nhấn Ctrl + V để dán nhiều ảnh cùng lúc.'}
                  </p>
                </div>

                <label className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1.5 cursor-pointer transition-colors">
                  <UploadCloud className="w-4 h-4" />
                  <span>
                    {testMode === 'full_test' ? `Chọn ảnh cho Passage ${activeFullTestPassage}` : 'Chọn nhiều ảnh từ máy'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={(e) => {
                      handleAddImageFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {testMode === 'full_test' && (
                <div className="flex items-center justify-between gap-2 flex-wrap bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-slate-600">Khung ảnh đang mở:</span>
                    {[1, 2, 3].map((pNum) => {
                      const pKey = `p${pNum}` as keyof ReadingPassageImagesBucket;
                      const count = passageImages[pKey].length;
                      const isActive = activeFullTestPassage === pNum;
                      return (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => setActiveFullTestPassage(pNum as 1 | 2 | 3)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors duration-75 flex items-center gap-1.5 border cursor-pointer ${
                            isActive
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span>Passage {pNum}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-extrabold ${
                              isActive
                                ? 'bg-white/25 text-white'
                                : count > 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {count} ảnh
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[11px] font-mono font-bold text-blue-700">
                    Tổng 3 Passage: {totalFullTestImages} ảnh
                  </span>
                </div>
              )}

              {/* Big Dropzone */}
              <div
                tabIndex={0}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleAddImageFiles(e.dataTransfer.files);
                }}
                className="dm-drop"
                title="Bấm vào đây rồi nhấn Ctrl+V để dán ảnh chụp màn hình"
              >
                <ImageIcon className="w-8 h-8 text-blue-500 mb-2 stroke-[1.5]" />
                <p className="text-xs sm:text-sm font-bold text-slate-800">
                  {testMode === 'full_test' ? (
                    <>
                      Click vào đây rồi nhấn <span className="text-blue-600 font-mono font-black">Ctrl + V</span> để dán ảnh{' '}
                      <span className="text-blue-700">Passage {activeFullTestPassage}</span>
                    </>
                  ) : (
                    <>
                      Click vào đây rồi nhấn <span className="text-blue-600 font-mono font-black">Ctrl + V</span> để dán ảnh đề / bài làm
                    </>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {testMode === 'full_test'
                    ? displayedImages.length === 0
                      ? `Passage ${activeFullTestPassage} chưa có ảnh.`
                      : `Đang lưu ${displayedImages.length} ảnh cho Passage ${activeFullTestPassage}.`
                    : 'Hoặc kéo thả nhiều tệp ảnh vào đây'}
                </p>
              </div>

              {displayedImages.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-600 mb-2 font-medium flex-wrap gap-2">
                    <span>
                      {testMode === 'full_test'
                        ? `Đã nạp ${displayedImages.length} ảnh cho Passage ${activeFullTestPassage}:`
                        : `Đã nạp ${displayedImages.length} ảnh bài thi:`}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (testMode === 'full_test') {
                            setPassageImages((prev) => ({
                              ...prev,
                              [activePassageKey]: [],
                            }));
                          } else {
                            setUploadedImages([]);
                          }
                          triggerAutoDraft();
                        }}
                        className="text-rose-600 hover:underline font-semibold cursor-pointer"
                      >
                        {testMode === 'full_test' ? `Xóa ảnh Passage ${activeFullTestPassage}` : 'Xóa tất cả ảnh'}
                      </button>
                      {testMode === 'full_test' && totalFullTestImages > displayedImages.length && (
                        <button
                          type="button"
                          onClick={() => {
                            setPassageImages({ p1: [], p2: [], p3: [] });
                            setUploadedImages([]);
                            triggerAutoDraft();
                          }}
                          className="text-slate-500 hover:text-rose-600 hover:underline font-semibold cursor-pointer"
                        >
                          Xóa cả 3 Passage ({totalFullTestImages})
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin">
                    {displayedImages.map((img, i) => (
                      <div
                        key={i}
                        className="relative group w-32 h-24 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100 shadow-2xs"
                      >
                        <img src={img} alt={`Preview ${i + 1}`} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveImgModal(img)}
                            className="p-1 rounded bg-white text-slate-800 shadow"
                            title="Xem phóng to"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (testMode === 'full_test') {
                                setPassageImages((prev) => ({
                                  ...prev,
                                  [activePassageKey]: prev[activePassageKey].filter((_, idx) => idx !== i),
                                }));
                              } else {
                                setUploadedImages((prev) => prev.filter((_, idx) => idx !== i));
                              }
                              triggerAutoDraft();
                            }}
                            className="p-1 rounded bg-rose-600 text-white shadow hover:bg-rose-700"
                            title="Xóa ảnh này"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* BIG SCAN BUTTON */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleScanAndProcessAll}
                  disabled={
                    isScanningAll ||
                    isCompressingImages ||
                    (totalQueuedImages === 0 &&
                      !passageText.trim() &&
                      !(passages.p1 || passages.p2 || passages.p3))
                  }
                  className="dm-btn dm-btn-primary w-full py-4 px-6 text-base font-black"
                >
                  {isScanningAll ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>{scanStatusText || 'AI Đang Quét & Phân Tích Toàn Diện...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5 text-amber-300" />
                      <span>
                        {testMode === 'full_test'
                          ? `Quét & Phân tích đề thi (${totalQueuedImages} ảnh · P1:${passageImages.p1.length} P2:${passageImages.p2.length} P3:${passageImages.p3.length})`
                          : `Quét & Phân tích (${totalQueuedImages} ảnh)`}
                      </span>
                    </>
                  )}
                </button>

                {currentQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setInputSubView('review')}
                    className="mt-3 w-full py-2.5 px-5 rounded-xl text-xs sm:text-sm font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-2xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>Mở giao diện chia đôi để sửa từng câu ({currentQuestions.length})</span>
                  </button>
                )}
              </div>

              {/* Live Multi-Step Animated Progress Bar */}
              {isScanningAll && (
                <div className="bg-blue-50/90 border border-blue-200 rounded-2xl p-4 space-y-3 mt-3 animate-fade-in">
                  <div className="flex items-center justify-between text-xs font-bold text-blue-950">
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>{scanStatusText}</span>
                    </span>
                    <span className="font-mono text-blue-700 font-extrabold">{scanProgressPct}%</span>
                  </div>
                  <div className="w-full bg-blue-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${scanProgressPct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div
                      className={`p-2 rounded-xl border flex items-center gap-2 transition-colors ${
                        scanStep >= 1
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                          : 'bg-white border-slate-200 text-slate-500'
                      }`}
                    >
                      <span className="text-sm">{scanStep > 1 ? '✅' : '⚡'}</span>
                      <span>1. Nén ảnh & bài đọc</span>
                    </div>
                    <div
                      className={`p-2 rounded-xl border flex items-center gap-2 transition-colors ${
                        scanStep >= 2
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                          : scanStep === 1
                          ? 'bg-blue-100 border-blue-300 text-blue-900 font-bold animate-pulse'
                          : 'bg-white border-slate-200 text-slate-500'
                      }`}
                    >
                      <span className="text-sm">{scanStep > 2 ? '✅' : scanStep === 2 ? '⚡' : '○'}</span>
                      <span>2. AI đọc & đối chiếu key</span>
                    </div>
                    <div
                      className={`p-2 rounded-xl border flex items-center gap-2 transition-colors ${
                        scanStep >= 3
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                          : scanStep === 2
                          ? 'bg-blue-100 border-blue-300 text-blue-900 font-bold animate-pulse'
                          : 'bg-white border-slate-200 text-slate-500'
                      }`}
                    >
                      <span className="text-sm">{scanStep >= 3 ? '✅' : '○'}</span>
                      <span>3. Lập 4 bước & mã lỗi</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Scan Error or No Questions Warning Banner */}
              {scanError && (
                <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-rose-950 mt-3 shadow-2xs animate-fade-in">
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                    <div>
                      <p className="font-extrabold text-rose-950 text-sm">Chưa trích xuất được câu hỏi:</p>
                      <p className="text-rose-800 text-xs mt-0.5">{scanError}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleScanAndProcessAll}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Thử quét lại ngay</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setScanError(null)}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                      title="Đóng thông báo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Saved Per-Format Reference Tables Panel (Summary A-H, Headings i-x, Researchers A-F...) */}
            {sharedWordBanks.length > 0 && (
              <div
                data-testid="saved-word-banks-panel"
                className="bg-white border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-indigo-600 text-white">
                      📚 Ngữ liệu bảng đã lưu ({sharedWordBanks.length})
                    </span>
                    <span className="text-xs text-slate-600 font-medium">
                      Tự động lưu theo từng dạng bài &amp; khoảng câu để đối chiếu các câu chụp lẻ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSharedWordBanks([]);
                      triggerAutoDraft();
                    }}
                    className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Xóa bảng đã lưu
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {sharedWordBanks.map((bank, bIdx) => {
                    const typeMeta = QUESTION_TYPES.find((qt) => qt.code === bank.questionTypeHint);
                    return (
                      <div
                        key={bank.id || `${bank.passageRef}-${bIdx}`}
                        className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                              Passage {bank.passageRef}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                              {typeMeta ? typeMeta.name : bank.questionTypeHint || 'Summary Completion'}
                            </span>
                            {bank.questionRange && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-slate-900 text-white">
                                Questions {bank.questionRange}
                              </span>
                            )}
                            {bank.title && (
                              <span className="text-xs font-semibold text-slate-700">{bank.title}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSharedWordBanks((prev) => prev.filter((_, idx) => idx !== bIdx));
                              triggerAutoDraft();
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Xóa bảng này"
                            aria-label={`Xóa bảng ${bank.questionRange || bIdx + 1}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                          {bank.options.map((opt, oIdx) => (
                            <div
                              key={`${opt.label}-${oIdx}`}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs flex items-baseline gap-1.5 text-slate-800"
                            >
                              <span className="font-mono font-extrabold text-indigo-700 shrink-0">
                                {opt.label}
                              </span>
                              <span className="truncate" title={opt.text}>
                                {opt.text}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Visual 4 Steps Pills Header (Matching Image 2) */}
            <div className="ui-steps-card flex items-center justify-center gap-2 flex-wrap pt-2">
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-emerald-700 border border-emerald-200 shadow-2xs">1. Giải thích đáp án đúng trước</span>
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-rose-700 border border-rose-200 shadow-2xs">2. Vạch trần bẫy sai</span>
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-blue-700 border border-blue-200 shadow-2xs">3. Gợi ý mã lỗi Taxonomy v8.0</span>
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-amber-700 border border-amber-200 shadow-2xs">4. Bài học vàng 8.0</span>
            </div>

            {/* Questions Container with Passage Separation for Full Test */}
            <div id="questions-section" className="space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-3 flex-wrap px-1">
                <div className="flex items-center gap-2">
                  <span className="text-base font-extrabold text-slate-900">
                    🔍 Các Câu Sai Đã Phân Tích ({currentQuestions.length})
                  </span>
                  {typeof totalCount === 'number' && typeof correctCount === 'number' && (
                    <span className="text-xs text-slate-500 font-medium">
                      (Mục tiêu: {Math.max(0, totalCount - correctCount)} câu sai)
                    </span>
                  )}
                  {enrichingQuestionIds.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang tăng tốc phân tích phủ đầu {enrichingQuestionIds.length} câu...</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {currentQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setInputSubView('review')}
                      className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-slate-900 hover:bg-slate-800 text-white shadow-2xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>Mở giao diện chia đôi ({currentQuestions.length} câu)</span>
                    </button>
                  )}
                  {clipboardQuestion && (
                    <button
                      type="button"
                      onClick={handlePasteQuestion}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-blue-700 border border-slate-200 shadow-2xs flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Dán câu đã copy</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddQuestion}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5 text-blue-600" />
                    <span>+ Thêm câu thủ công</span>
                  </button>
                </div>
              </div>

              {/* In Full Test Mode: Dedicated Passage Filter / Segregation Tabs */}
              {testMode === 'full_test' && currentQuestions.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex items-center gap-2 flex-wrap shadow-2xs">
                  <span className="text-xs font-bold text-slate-600 px-2 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-blue-600" />
                    <span>Lọc hiển thị theo Passage:</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuestionPassageFilter('all')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      questionPassageFilter === 'all'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Tất cả ({currentQuestions.length} câu)
                  </button>

                  {[1, 2, 3].map((pNum) => {
                    const count = currentQuestions.filter((q) => {
                      const pref = q.passageRef || (parseInt(q.num) <= 13 ? 1 : parseInt(q.num) <= 26 ? 2 : 3);
                      return pref === pNum;
                    }).length;
                    const isActive = questionPassageFilter === pNum;

                    return (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => setQuestionPassageFilter(pNum as 1 | 2 | 3)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <span>Passage {pNum}</span>
                        <span className="text-[11px] opacity-80">
                          (Q{pNum === 1 ? '1–13' : pNum === 2 ? '14–26' : '27–40'})
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                            isActive ? 'bg-white/30 text-white' : count > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {count} sai
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQuestions.length === 0 ? (
                <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl p-12 text-center text-slate-400">
                  <p className="text-sm font-semibold text-slate-700 mb-1">
                    Chưa có câu sai nào được ghi nhận.
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Hãy kéo thả ảnh đề thi ở khung phía trên và bấm <strong>"⚡ BẮT ĐẦU QUÉT & PHÂN TÍCH"</strong> để AI tự động nhận diện và phân tích toàn bộ câu sai cho bạn!
                  </p>
                </div>
              ) : testMode === 'full_test' && questionPassageFilter === 'all' ? (
                // Grouped presentation when viewing All in Full Test
                <div className="space-y-6">
                  {[1, 2, 3].map((pNum) => {
                    const pQuestions = currentQuestions.filter((q) => {
                      const pref = q.passageRef || (parseInt(q.num) <= 13 ? 1 : parseInt(q.num) <= 26 ? 2 : 3);
                      return pref === pNum;
                    });

                    if (pQuestions.length === 0) return null;

                    return (
                      <div key={pNum} className="space-y-3">
                        <div className="flex items-center justify-between px-3 py-2 bg-slate-200/70 border border-slate-300 rounded-xl">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-sm text-slate-900">
                              {pNum === 1 ? '📘 PASSAGE 1' : pNum === 2 ? '🔮 PASSAGE 2' : '📙 PASSAGE 3'}
                            </span>
                            <span className="text-xs text-slate-600 font-medium">
                              (Câu {pNum === 1 ? '1 đến 13' : pNum === 2 ? '14 đến 26' : '27 đến 40'})
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white text-rose-700 border border-slate-200 shadow-2xs font-mono">
                            {pQuestions.length} câu sai
                          </span>
                        </div>

                        {pQuestions.map((q) => {
                          const originalIdx = currentQuestions.findIndex((item) => item.id === q.id);
                          return (
                            <QuestionFourStepCard
                              key={q.id}
                              question={q}
                              index={originalIdx}
                              totalQuestions={currentQuestions.length}
                              onUpdate={handleUpdateQuestion}
                              onDelete={handleDeleteQuestion}
                              onMove={handleMoveQuestion}
                              onCopy={handleCopyQuestion}
                              passageText={testMode === 'full_test' ? (passages[`p${q.passageRef || 1}` as keyof typeof passages] || passageText) : passageText}
                              testName={testName}
                              isAutoEnriching={enrichingQuestionIds.includes(q.id)}
                              isCollapsed={collapsedQuestionIds.has(q.id)}
                              onToggleCollapse={() => toggleQuestionCollapse(q.id)}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ) : (
                // Filtered or Single Passage mode
                currentQuestions
                  .filter((q) => {
                    if (testMode !== 'full_test' || questionPassageFilter === 'all') return true;
                    const pref = q.passageRef || (parseInt(q.num) <= 13 ? 1 : parseInt(q.num) <= 26 ? 2 : 3);
                    return pref === questionPassageFilter;
                  })
                  .map((q) => {
                    const originalIdx = currentQuestions.findIndex((item) => item.id === q.id);
                    return (
                      <QuestionFourStepCard
                        key={q.id}
                        question={q}
                        index={originalIdx}
                        totalQuestions={currentQuestions.length}
                        onUpdate={handleUpdateQuestion}
                        onDelete={handleDeleteQuestion}
                        onMove={handleMoveQuestion}
                        onCopy={handleCopyQuestion}
                        passageText={testMode === 'full_test' ? (passages[`p${q.passageRef || 1}` as keyof typeof passages] || passageText) : passageText}
                        testName={testName}
                        isAutoEnriching={enrichingQuestionIds.includes(q.id)}
                        isCollapsed={collapsedQuestionIds.has(q.id)}
                        onToggleCollapse={() => toggleQuestionCollapse(q.id)}
                      />
                    );
                  })
              )}
            </div>

            {/* Bottom Actions Bar */}
            <div className="ui-actions-card bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between flex-wrap gap-3 shadow-2xs">
              <div className="flex items-center gap-4 text-sm font-semibold text-slate-700">
                <span>
                  <strong className="text-blue-700 font-mono font-black">{currentQuestions.length}</strong> câu sai
                </span>
                <span>
                  <strong className="text-rose-600 font-mono font-black">
                    {currentQuestions.reduce((sum, q) => sum + Object.values(q.errors || {}).reduce((a, b) => a + b, 0), 0)}
                  </strong>{' '}
                  mã lỗi gắn kèm
                </span>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <button type="button" onClick={() => handleResetForm(true)} className="dm-btn">
                  Làm mới Form
                </button>
                <button type="button" onClick={handleSaveTest} className="dm-btn dm-btn-primary">
                  <Save className="w-4 h-4" />
                  <span>{editingTestId ? 'Cập Nhật Đề Này' : 'Lưu Đề Vào Hệ Thống'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'custom_errors' && <CustomErrorCodeManager />}
        {activeTab === 'community' && <CommunityInsightsView />}

        {/* ==================== TAB LIST ==================== */}
        {activeTab === 'list' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="🔍 Tìm theo tên đề, chủ đề, bài học..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 font-medium"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => setIsMergeModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5"
                    title="Gộp Passage 1, 2, 3 đã làm rải rác thành 1 đề 40 câu hoàn chỉnh"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Gộp Các Passage</span>
                  </button>

                  <button
                    onClick={handleExportJson}
                    className="px-2.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 flex items-center gap-1 shadow-2xs"
                    title="Xuất file sao lưu JSON"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>

                  <button
                    onClick={handleExportCsv}
                    className="px-2.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-emerald-700 border border-slate-200 flex items-center gap-1 shadow-2xs"
                    title="Xuất Excel CSV"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Excel</span>
                  </button>

                  <label className="px-2.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 flex items-center gap-1 shadow-2xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Nhập JSON</span>
                    <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Filters row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <select
                  value={listFilterMode}
                  onChange={(e) => setListFilterMode(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-700 font-medium"
                >
                  <option value="">-- Tất cả loại đề --</option>
                  <option value="full_test">Chỉ đề 40 câu</option>
                  <option value="passage">Chỉ passage lẻ</option>
                </select>

                <select
                  value={listFilterScore}
                  onChange={(e) => setListFilterScore(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-700 font-medium"
                >
                  <option value="">-- Mức điểm --</option>
                  <option value="high">Trên 75% (&gt;30 câu)</option>
                  <option value="mid">50% – 75%</option>
                  <option value="low">Dưới 50%</option>
                </select>

                <select
                  value={listFilterDraft}
                  onChange={(e) => setListFilterDraft(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-700 font-medium"
                >
                  <option value="">-- Trạng thái --</option>
                  <option value="draft">Chỉ đề dở dang 🚧</option>
                  <option value="completed">Đề đã hoàn thành ✅</option>
                </select>

                <select
                  value={listSortBy}
                  onChange={(e) => setListSortBy(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-700 font-medium"
                >
                  <option value="date-desc">Mới nhất</option>
                  <option value="date-asc">Cũ nhất</option>
                  <option value="score-desc">Điểm cao nhất</option>
                  <option value="score-asc">Điểm thấp nhất</option>
                  <option value="updated-desc">Vừa cập nhật</option>
                </select>
              </div>
            </div>

            {/* Tests Cards List */}
            {filteredTests.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400 text-sm">
                Không tìm thấy đề nào khớp bộ lọc.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTests.map((t) => {
                  const pct = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
                  const isHigh = pct >= 75;

                  return (
                    <div
                      key={t.id}
                      className={`bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 transition-all shadow-2xs ${
                        t.isDraft ? 'border-l-4 border-l-purple-500' : isHigh ? 'border-l-4 border-l-emerald-500' : 'border-l-4 border-l-amber-500'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-extrabold text-slate-900">{t.name}</h3>
                            {t.isDraft && (
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                🚧 DỞ DANG
                              </span>
                            )}
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                              {t.mode === 'passage' ? `Passage ${t.passageNumber || ''}` : 'Full Test 40Q'}
                            </span>
                          </div>

                          <div className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                            <span>📅 {t.date}</span>
                            {t.topic && <span>· 🏷️ {t.topic}</span>}
                            <span>· 🔍 {(t.questions || []).length} câu sai đã ghi</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="text-base font-extrabold text-slate-900 font-mono">
                              {t.correct} / {t.total}
                              <span className="text-xs font-normal text-slate-500 ml-1">({pct}%)</span>
                            </div>
                            <div className="text-xs font-bold text-amber-700 font-mono">Band {t.band}</div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEditTest(t.id);
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                              title="Sửa đề này"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDuplicateTest(t.id);
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs cursor-pointer"
                              title="Nhân bản đề"
                            >
                              Nhân bản
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTest(t.id);
                              }}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer transition-colors"
                              title="Xóa đề này"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {t.lesson && (
                        <div className="mt-3 text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                          <strong className="text-amber-800">💡 Bài học:</strong> {t.lesson}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'custom_errors' && <CustomErrorCodeManager />}
        {activeTab === 'community' && <CommunityInsightsView />}

        {/* ==================== TAB LIBRARY ==================== */}
        {activeTab === 'library' && (
          <LibraryView
            tests={tests}
            onEditTest={handleEditTest}
            onDeleteQuestion={handleDeleteQuestionFromLibrary}
          />
        )}

        {/* ==================== TAB ESTIMATOR ==================== */}
        {activeTab === 'estimator' && <BandEstimatorView tests={tests} profile={profile} />}

        {/* ==================== TAB ROADMAP ==================== */}
        {activeTab === 'roadmap' && <RoadmapView tests={tests} profile={profile} />}

        {/* ==================== TAB REVIEW ==================== */}
        {activeTab === 'review' && (
          <ReviewFlashcardsView
            tests={tests}
            profile={profile}
            onUpdateQuestion={(testId, updatedQ) => {
              setTests((prev) =>
                prev.map((t) => {
                  if (t.id === testId) {
                    return {
                      ...t,
                      questions: (t.questions || []).map((q) => (q.id === updatedQ.id ? updatedQ : q)),
                      updatedAt: new Date().toISOString(),
                    };
                  }
                  return t;
                })
              );
              showToast('Đã lưu nhận xét tinh chỉnh của HLV AI vào thẻ!', 'success');
            }}
          />
        )}
          </>
        )}
          </section>
        </div>
      </main>

      {/* Merge Passages Modal */}
      <MergePassagesModal
        isOpen={isMergeModalOpen}
        onClose={() => setIsMergeModalOpen(false)}
        tests={tests}
        onMergeSuccess={(mergedTest) => {
          setTests([mergedTest, ...tests]);
          showToast(`Đã gộp thành công đề "${mergedTest.name}"!`, 'success');
          setActiveTab('list');
        }}
      />

      {/* Image Modal Preview */}
      {activeImgModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setActiveImgModal(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={activeImgModal} alt="Enlarged" className="max-w-full max-h-[85vh] object-contain rounded-2xl" />
            <button
              onClick={() => setActiveImgModal(null)}
              className="absolute -top-3 -right-3 p-2 rounded-full bg-white text-slate-800 hover:bg-slate-100 shadow-xl"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification with Undo */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-in slide-in-from-bottom duration-200">
          <div
            className={`flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl text-xs sm:text-sm font-semibold border ${
              toast.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                : toast.type === 'warn'
                ? 'bg-amber-50 text-amber-900 border-amber-300'
                : 'bg-rose-50 text-rose-900 border-rose-300'
            }`}
          >
            <span>{toast.msg}</span>
            {toast.undoAction && (
              <button
                onClick={() => {
                  toast.undoAction?.();
                  setToast(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white text-blue-700 font-bold text-xs underline shadow-2xs"
              >
                Hoàn tác
              </button>
            )}
          </div>
        </div>
      )}

      {/* In-app Confirmation Modal */}
      {confirmModal && (
        <ConfirmModal
          isOpen={confirmModal.isOpen}
          title={confirmModal.title}
          message={confirmModal.message}
          confirmLabel={confirmModal.confirmLabel}
          cancelLabel={confirmModal.cancelLabel}
          danger={confirmModal.danger}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}

      {/* Cài đặt mục tiêu / ngày thi riêng cho tài khoản */}
      <ProfileSettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </div>
  );
}
