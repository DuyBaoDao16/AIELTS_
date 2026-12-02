import React, { useState, useEffect, useRef } from 'react';
import {
  ListeningTest,
  ListeningQuestion,
  ListeningDifficulty,
  calculateListeningBand,
} from '../../listeningTypes';
import { UserProfile } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useUserData } from '../../context/UserDataContext';
import { ListeningQuestionCard } from './ListeningQuestionCard';
import { ListeningSplitReviewWorkspace } from './ListeningSplitReviewWorkspace';
import { ListeningLibraryView } from './ListeningLibraryView';
import { ListeningFlashcardsView } from './ListeningFlashcardsView';
import { ListeningAnalyticsView } from './ListeningAnalyticsView';
import { ListeningMindsetDrillsView } from './ListeningMindsetDrillsView';
import { ListeningTranscriptEditor } from './ListeningTranscriptEditor';
import { ConfirmModal } from '../ConfirmModal';
import { compressImage } from '../../utils/imageCompressor';
import {
  needsDeepListeningEnrichment,
  hasEnrichableListeningContext,
  resolveListeningSectionTranscript,
  resolveListeningPartFullTranscript,
  combineListeningTranscripts,
  splitCombinedListeningTranscript,
  mergeEnrichedListeningAnalysis,
  getCanonicalListeningErrorCodes,
  getCanonicalListeningDetectedTraps,
} from '../../utils/listeningAnalysisUtils';
import {
  Headphones,
  Plus,
  Save,
  Sparkles,
  Search,
  Layers,
  Edit,
  Trash2,
  CheckCircle2,
  UploadCloud,
  Image as ImageIcon,
  Loader2,
  X,
  Maximize2,
  Calendar,
  Tag,
  AlertCircle,
  RotateCcw,
  Copy,
  Lightbulb,
} from 'lucide-react';
import {
  chunkArray,
  formatFriendlyGeminiError,
  isTransientGeminiError,
  parseApiResponse,
  sleepMs,
} from '../../utils/geminiResilience';


interface Props {
  activeTab?: string;
  setActiveTab?: (tab: any) => void;
  profile?: UserProfile | null;
}

export const ListeningModule: React.FC<Props> = ({
  activeTab: externalActiveTab,
  setActiveTab: externalSetActiveTab,
  profile,
}) => {
  const { user } = useAuth();
  const { listeningTests, setListeningTests, saveCloudDraft, loadCloudDraft, clearCloudDraft } = useUserData();
  const LISTENING_DRAFT_KEY = user
    ? `listeningDraftV3_${user.uid}`
    : 'listeningDraftV3_guest';

  // Dữ liệu Listening của riêng tài khoản hiện tại (Firebase theo uid).
  const tests = listeningTests;
  const setTests = setListeningTests;

  const [localActiveTab, setLocalActiveTab] = useState<
    'input' | 'list' | 'library' | 'analytics' | 'flashcards' | 'roadmap'
  >('input');

  const activeTab = (externalActiveTab as any) || localActiveTab;
  const setActiveTab = (tab: any) => {
    if (externalSetActiveTab) {
      externalSetActiveTab(tab);
    } else {
      setLocalActiveTab(tab);
    }
  };

  // Form State
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testName, setTestName] = useState('');
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10));
  const [sectionMode, setSectionMode] = useState<'full_test' | 'section'>('full_test');
  const [sectionNumber, setSectionNumber] = useState<1 | 2 | 3 | 4>(1);
  const [testDifficulty, setTestDifficulty] = useState<ListeningDifficulty>('cambridge_standard');
  const [correctCount, setCorrectCount] = useState<number | ''>('');
  const [totalCount, setTotalCount] = useState<number | ''>(40);
  const [bandScore, setBandScore] = useState<string>('');
  const [topic, setTopic] = useState('');
  const [transcript, setTranscript] = useState('');
  const [transcripts, setTranscripts] = useState<{ s1: string; s2: string; s3: string; s4: string }>({
    s1: '',
    s2: '',
    s3: '',
    s4: '',
  });
  const [audioNote, setAudioNote] = useState('');
  const [testLesson, setTestLesson] = useState('');
  const [questions, setQuestions] = useState<ListeningQuestion[]>([]);
  const [listeningSubView, setListeningSubView] = useState<'setup' | 'review'>('setup');
  const [questionPartFilter, setQuestionPartFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [draftBannerTime, setDraftBannerTime] = useState<string | null>(null);
  const draftTimerRef = useRef<any>(null);

  // Batch auto-enrichment state (identical architecture to Reading)
  const [enrichingQuestionIds, setEnrichingQuestionIds] = useState<string[]>([]);
  const enrichingInFlightRef = useRef<Set<string>>(new Set());
  const enrichedAttemptCountRef = useRef<Record<string, number>>({});

  // Multi-image upload & OCR Scan State
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [isCompressingImages, setIsCompressingImages] = useState(false);
  const [isScanningAll, setIsScanningAll] = useState(false);
  const [scanProgressPct, setScanProgressPct] = useState<number>(0);
  const [scanStatusText, setScanStatusText] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [activeImgModal, setActiveImgModal] = useState<string | null>(null);

  // Confirm Modal (no window.confirm)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // List filters
  const [listSearch, setListSearch] = useState('');
  const [listFilterMode, setListFilterMode] = useState('');
  const [listFilterScore, setListFilterScore] = useState('');
  const [listSortBy, setListSortBy] = useState('date-desc');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Check draft on mount (local) + cloud when signed in
  useEffect(() => {
    try {
      const draft = localStorage.getItem(LISTENING_DRAFT_KEY);
      if (draft) {
        const parsed = JSON.parse(draft);
        if (parsed && parsed._savedAt && (parsed.testName || (parsed.questions && parsed.questions.length > 0))) {
          setDraftBannerTime(new Date(parsed._savedAt).toLocaleTimeString('vi-VN'));
        }
      }
    } catch {}
  }, [LISTENING_DRAFT_KEY]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    loadCloudDraft('listening')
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

  // Auto calculate Band
  useEffect(() => {
    if (typeof correctCount === 'number' && typeof totalCount === 'number' && totalCount > 0) {
      setBandScore(calculateListeningBand(correctCount, totalCount));
    }
  }, [correctCount, totalCount]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  const triggerAutoDraft = () => {
    setHasUnsaved(true);
    clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      const draftObj = {
        _savedAt: Date.now(),
        editingTestId,
        testName,
        testDate,
        sectionMode,
        sectionNumber,
        testDifficulty,
        correctCount,
        totalCount,
        bandScore,
        topic,
        transcript,
        transcripts,
        audioNote,
        testLesson,
        uploadedImages,
        questions,
      };
      try {
        localStorage.setItem(LISTENING_DRAFT_KEY, JSON.stringify(draftObj));
      } catch {
        // localStorage có thể bị chặn/đầy; cloud draft vẫn là nguồn chính.
      }
      if (user) {
        void saveCloudDraft('listening', draftObj).catch(() => {});
      }
    }, 1200);
  };

  // Automatically batch-enrich Listening questions missing pre-emptive counter-arguments or using old fallback prose
  useEffect(() => {
    if (activeTab !== 'input' || isScanningAll || questions.length === 0) {
      return;
    }

    const candidates = questions.filter((q) => {
      if (q.collapsed) return false;
      if (enrichingInFlightRef.current.has(q.id)) return false;
      if ((enrichedAttemptCountRef.current[q.id] || 0) >= 2) return false;
      if (!needsDeepListeningEnrichment(q)) return false;
      const resolvedT = resolveListeningSectionTranscript(q, transcript, sectionMode, transcripts);
      return hasEnrichableListeningContext(q, resolvedT);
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
        const res = await fetch('/api/gemini/enrich-listening-questions-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questions: candidates.map((q) => ({
              id: q.id,
              num: q.num,
              sectionRef: q.sectionRef || sectionNumber || 1,
              type: q.type,
              qText: q.qText || '',
              transcript: q.transcript || resolveListeningSectionTranscript(q, transcript, sectionMode, transcripts),
              userAns: q.userAns,
              correctAns: q.correctAns,
              customErrorNote: q.customErrorNote || '',
              errorCodes: getCanonicalListeningErrorCodes(q),
              detectedTraps: getCanonicalListeningDetectedTraps(q),
              debateSummary: q.debateSummary,
              debateHistory: q.debateHistory,
              images: q.images && q.images.length > 0 ? q.images : uploadedImages.slice(0, 2),
            })),
            transcript: sectionMode === 'full_test' ? combineListeningTranscripts(transcripts) || transcript : transcript,
            transcripts: sectionMode === 'full_test' ? transcripts : undefined,
            testMode: sectionMode,
            testName,
          }),
        });

        const json = await res.json();
        if (json.success && Array.isArray(json.data?.enrichedQuestions)) {
          const resultMap = new Map<string, any>();
          for (const item of json.data.enrichedQuestions) {
            if (item && item.ok && item.data) {
              resultMap.set(item.id, item.data);
            }
          }

          if (resultMap.size > 0) {
            setQuestions((prev) =>
              prev.map((q) => {
                const payload = resultMap.get(q.id);
                return payload ? mergeEnrichedListeningAnalysis(q, payload) : q;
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
                      return payload ? mergeEnrichedListeningAnalysis(q, payload) : q;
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
        console.warn('Auto batch listening enrichment failed:', err);
      } finally {
        batchIds.forEach((id) => enrichingInFlightRef.current.delete(id));
        setEnrichingQuestionIds((prev) => prev.filter((id) => !batchIds.includes(id)));
      }
    };

    runBatchEnrich();
  }, [activeTab, isScanningAll, questions, sectionMode, sectionNumber, transcript, transcripts, testName, editingTestId]);

  const handleRestoreDraft = async () => {
    try {
      let parsed: any = null;
      if (user) {
        parsed = await loadCloudDraft('listening');
      }
      if (!parsed) {
        const draft = localStorage.getItem(LISTENING_DRAFT_KEY);
        parsed = draft ? JSON.parse(draft) : null;
      }
      if (parsed) {
        setEditingTestId(parsed.editingTestId || null);
        setTestName(parsed.testName || '');
        setTestDate(parsed.testDate || new Date().toISOString().slice(0, 10));
        setSectionMode(parsed.sectionMode || 'full_test');
        setSectionNumber(parsed.sectionNumber || 1);
        setTestDifficulty(parsed.testDifficulty || 'cambridge_standard');
        setCorrectCount(parsed.correctCount !== undefined ? parsed.correctCount : '');
        setTotalCount(parsed.totalCount !== undefined ? parsed.totalCount : 40);
        setBandScore(parsed.bandScore || '');
        setTopic(parsed.topic || '');
        setTranscript(parsed.transcript || '');
        setTranscripts(parsed.transcripts || { s1: '', s2: '', s3: '', s4: '' });
        setAudioNote(parsed.audioNote || '');
        setTestLesson(parsed.testLesson || '');
        setUploadedImages(parsed.uploadedImages || []);
        setQuestions(parsed.questions || []);
        setDraftBannerTime(null);
        setHasUnsaved(true);
        showToast('Đã khôi phục bản nháp.');
      }
    } catch {
      showToast('Không thể khôi phục bản nháp');
    }
  };

  const handleDiscardDraft = () => {
    localStorage.removeItem(LISTENING_DRAFT_KEY);
    if (user) {
      void clearCloudDraft('listening').catch(() => {});
    }
    setDraftBannerTime(null);
  };

  // Image Upload Handling with client compression
  const handleAddImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsCompressingImages(true);
    try {
      const newImgs: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          const compressed = await compressImage(file, 1600, 0.82);
          newImgs.push(compressed);
        }
      }
      setUploadedImages((prev) => [...prev, ...newImgs]);
      triggerAutoDraft();
      showToast(`Đã thêm và nén ${newImgs.length} ảnh bài nghe.`);
    } catch (err) {
      console.error('Failed to compress images:', err);
      showToast('Lỗi khi nén ảnh');
    } finally {
      setIsCompressingImages(false);
    }
  };

  // Global paste handler for images (Ctrl + V)
  const handlePasteImages = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      setIsCompressingImages(true);
      try {
        const newImgs: string[] = [];
        for (const f of imageFiles) {
          const c = await compressImage(f, 1600, 0.82);
          newImgs.push(c);
        }
        setUploadedImages((prev) => [...prev, ...newImgs]);
        showToast(`Đã dán ${newImgs.length} ảnh! Bấm "⚡ Quét & Phân Tích Bằng AI" để trích xuất.`);
        triggerAutoDraft();
      } finally {
        setIsCompressingImages(false);
      }
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setUploadedImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    triggerAutoDraft();
  };

  // AI Batch Scan & Extraction
  const hasAnyTranscript =
    sectionMode === 'full_test'
      ? Boolean(
          transcripts.s1.trim() ||
            transcripts.s2.trim() ||
            transcripts.s3.trim() ||
            transcripts.s4.trim() ||
            transcript.trim()
        )
      : Boolean(transcript.trim());

  const handleBatchScanAll = async () => {
    if (uploadedImages.length === 0 && !hasAnyTranscript) {
      setScanError('Vui lòng tải lên ít nhất một ảnh đề/phiếu làm bài hoặc dán Transcript trước khi quét!');
      return;
    }
    setIsScanningAll(true);
    setScanError(null);
    setScanProgressPct(20);
    setScanStatusText('Đang nén ảnh & chuẩn bị gửi sang Gemini AI...');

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

    try {
      const combinedTranscript =
        sectionMode === 'full_test' ? combineListeningTranscripts(transcripts) || transcript.trim() : transcript.trim();

      const validImages = uploadedImages.filter(
        (img): img is string => typeof img === 'string' && img.startsWith('data:image/')
      );
      const extractedAll: ListeningQuestion[] = [];
      let firstError: string | null = null;
      let failedPartsCount = 0;

      if (validImages.length > 0) {
        const chunks = chunkArray(validImages, 2);
        setScanProgressPct(30);
        setScanStatusText(`Đang quét ${validImages.length} ảnh (${chunks.length} lượt tuần tự)...`);

        for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
          const chunk = chunks[chunkIdx];
          if (chunkIdx > 0) {
            await sleepMs(350);
          }
          try {
            const compressedChunk = await compressBatch(chunk);
            if (compressedChunk.length === 0) continue;

            const callListeningExtract = async (imgsToSend: string[]) => {
              const res = await fetch('/api/gemini/batch-extract-listening-questions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  images: imgsToSend,
                  transcript: combinedTranscript,
                  transcripts: sectionMode === 'full_test' ? transcripts : undefined,
                  testMode: sectionMode,
                  sectionNumber,
                  testName,
                }),
              });
              const data = await parseApiResponse(res);
              return { res, data };
            };

            const { res, data } = await callListeningExtract(compressedChunk);
            if (data.success && Array.isArray(data.data?.extractedQuestions)) {
              data.data.extractedQuestions.forEach((q: ListeningQuestion, i: number) => {
                extractedAll.push({
                  ...q,
                  id: `lis-q-${Date.now()}-${chunkIdx}-${i}-${Math.random().toString(36).slice(2, 6)}`,
                });
              });
            } else {
              const errMsg = formatFriendlyGeminiError(data.error, `Lỗi HTTP ${res.status}`);
              const shouldRescueIndividually =
                compressedChunk.length > 0 &&
                (res.status === 503 ||
                  res.status === 429 ||
                  res.status >= 500 ||
                  isTransientGeminiError(data.error || errMsg));

              if (shouldRescueIndividually) {
                setScanStatusText(
                  `AI đang bận ở lượt ${chunkIdx + 1}/${chunks.length} — đợi 3 giây rồi tự tách từng ảnh để cứu dữ liệu...`
                );
                await sleepMs(3200);
                let chunkRescueFailed = false;
                for (let sIdx = 0; sIdx < compressedChunk.length; sIdx++) {
                  if (sIdx > 0) await sleepMs(400);
                  try {
                    const singleRes = await callListeningExtract([compressedChunk[sIdx]]);
                    if (
                      singleRes.data.success &&
                      Array.isArray(singleRes.data.data?.extractedQuestions)
                    ) {
                      singleRes.data.data.extractedQuestions.forEach(
                        (q: ListeningQuestion, i: number) => {
                          extractedAll.push({
                            ...q,
                            id: `lis-q-${Date.now()}-${chunkIdx}-${sIdx}-${i}-${Math.random().toString(36).slice(2, 6)}`,
                          });
                        }
                      );
                    } else {
                      chunkRescueFailed = true;
                      if (!firstError) {
                        firstError = formatFriendlyGeminiError(
                          singleRes.data.error,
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
            const completed = chunkIdx + 1;
            const pct = Math.min(95, 30 + Math.round((completed / chunks.length) * 65));
            setScanProgressPct(pct);
            setScanStatusText(`Đã quét ${completed}/${chunks.length} lượt ảnh — trích xuất ${extractedAll.length} câu...`);
          }
        }
      } else {
        setScanProgressPct(55);
        setScanStatusText('AI đang đọc transcript, bóc tách câu hỏi & Cú Lừa Examiner...');
        const res = await fetch('/api/gemini/batch-extract-listening-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: [],
            transcript: combinedTranscript,
            transcripts: sectionMode === 'full_test' ? transcripts : undefined,
            testMode: sectionMode,
            sectionNumber,
            testName,
          }),
        });
        const data = await parseApiResponse(res);
        if (!data.success) {
          throw new Error(formatFriendlyGeminiError(data.error, 'Quét thất bại'));
        }
        const extracted = data.data?.extractedQuestions || [];
        extractedAll.push(...extracted);
      }

      if (extractedAll.length > 0) {
        setQuestions((prev) => {
          const map = new Map<string, ListeningQuestion>();
          prev.forEach((q) => {
            const key = `${q.sectionRef || 1}:${String(q.num || '').trim() || q.id}`;
            map.set(key, q);
          });
          extractedAll.forEach((q) => {
            const key = `${q.sectionRef || 1}:${String(q.num || '').trim() || q.id}`;
            map.set(key, q);
          });
          return Array.from(map.values()).sort(
            (a, b) => (parseInt(a.num, 10) || 999) - (parseInt(b.num, 10) || 999)
          );
        });
        triggerAutoDraft();
        setListeningSubView('review');

        if (failedPartsCount > 0 && firstError) {
          setScanError(
            `Đã lưu ${extractedAll.length} câu nghe, nhưng còn ${failedPartsCount} lượt ảnh chưa quét xong: ${firstError}`
          );
        } else {
          setScanError(null);
          showToast(`⚡ Đã quét và phân tích sâu thành công ${extractedAll.length} câu hỏi nghe!`);
        }
      } else {
        setScanError(
          firstError || 'Không tìm thấy câu hỏi nghe nào trong ảnh. Hãy thử ảnh rõ nét hơn hoặc dán transcript.'
        );
      }
    } catch (err: any) {
      setScanError(formatFriendlyGeminiError(err, 'Lỗi khi quét ảnh với AI'));
    } finally {
      setIsScanningAll(false);
      setScanProgressPct(100);
    }
  };

  // Add Question Manually
  const handleAddQuestion = () => {
    const nextNum =
      questions.length > 0
        ? String(parseInt(questions[questions.length - 1].num, 10) + 1 || questions.length + 1)
        : '1';
    let sRef: 1 | 2 | 3 | 4 = sectionMode === 'section' ? sectionNumber : 1;
    if (sectionMode === 'full_test') {
      const n = parseInt(nextNum, 10);
      if (!isNaN(n)) {
        if (n <= 10) sRef = 1;
        else if (n <= 20) sRef = 2;
        else if (n <= 30) sRef = 3;
        else sRef = 4;
      }
    }

    const newQ: ListeningQuestion = {
      id: 'lis-q-' + Date.now(),
      num: nextNum,
      sectionRef: sRef,
      type: 'FormNote',
      qText: '',
      userAns: '',
      correctAns: '',
      transcript: resolveListeningSectionTranscript(
        { num: nextNum, sectionRef: sRef } as ListeningQuestion,
        transcript,
        sectionMode,
        transcripts
      ),
      lesson: '',
      errorCodes: [],
      errors: {},
    };
    setQuestions([...questions, newQ]);
    triggerAutoDraft();
  };

  // Question CRUD Handlers
  const handleUpdateQuestion = (updated: ListeningQuestion) => {
    setQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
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

  const handleUpdateQuestionInTest = (testId: string, updatedQ: ListeningQuestion) => {
    setTests((prev) =>
      prev.map((t) =>
        t.id === testId
          ? {
              ...t,
              questions: (t.questions || []).map((q) => (q.id === updatedQ.id ? updatedQ : q)),
              updatedAt: new Date().toISOString(),
            }
          : t
      )
    );
    if (editingTestId === testId) {
      setQuestions((prev) => prev.map((q) => (q.id === updatedQ.id ? updatedQ : q)));
    }
  };

  const handleDeleteQuestionInTest = (testId: string, qId: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Xóa câu hỏi khỏi đề?',
      message: 'Câu hỏi nghe này cùng phần phân tích AI & tóm tắt tranh luận sẽ bị xóa khỏi đề.',
      confirmLabel: 'Xóa câu hỏi',
      danger: true,
      onConfirm: () => {
        setTests((prev) =>
          prev.map((t) =>
            t.id === testId
              ? {
                  ...t,
                  questions: (t.questions || []).filter((q) => q.id !== qId),
                  updatedAt: new Date().toISOString(),
                }
              : t
          )
        );
        if (editingTestId === testId) {
          setQuestions((prev) => prev.filter((q) => q.id !== qId));
        }
        showToast('Đã xóa câu hỏi khỏi đề.');
      },
    });
  };

  const handleDeleteQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    triggerAutoDraft();
    showToast('Đã xóa câu hỏi.');
  };

  const handleMoveQuestion = (id: string, dir: -1 | 1) => {
    const idx = questions.findIndex((q) => q.id === id);
    if (idx < 0) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const clone = [...questions];
    const [moved] = clone.splice(idx, 1);
    clone.splice(targetIdx, 0, moved);
    setQuestions(clone);
    triggerAutoDraft();
  };

  const handleCopyQuestion = (questionToCopy: ListeningQuestion) => {
    const copyQ: ListeningQuestion = {
      ...questionToCopy,
      id: 'lis-q-' + Date.now(),
      num: String((parseInt(questionToCopy.num, 10) || 0) + 1),
    };
    setQuestions([...questions, copyQ]);
    triggerAutoDraft();
    showToast('Đã nhân bản câu hỏi.');
  };

  // Save Test
  const handleSaveTest = () => {
    if (!testName.trim()) {
      showToast('⚠️ Vui lòng nhập tên đề thi nghe!');
      return;
    }

    const currentCorrect = typeof correctCount === 'number' ? correctCount : 0;
    const currentTotal = typeof totalCount === 'number' ? totalCount : 40;
    const finalBand = bandScore || calculateListeningBand(currentCorrect, currentTotal);
    const savedTranscript =
      sectionMode === 'full_test' ? combineListeningTranscripts(transcripts) || transcript : transcript;

    if (editingTestId) {
      setTests((prev) =>
        prev.map((t) =>
          t.id === editingTestId
            ? {
                ...t,
                name: testName,
                date: testDate,
                sectionMode,
                sectionNumber,
                difficulty: testDifficulty,
                correct: currentCorrect,
                total: currentTotal,
                bandScore: finalBand,
                topic,
                transcript: savedTranscript,
                transcripts: sectionMode === 'full_test' ? transcripts : undefined,
                audioNote,
                lesson: testLesson,
                images: uploadedImages,
                questions,
                updatedAt: new Date().toISOString(),
              }
            : t
        )
      );
      showToast('✅ Đã cập nhật đề thi nghe thành công!');
    } else {
      const newTest: ListeningTest = {
        id: 'lis-test-' + Date.now(),
        name: testName,
        date: testDate,
        sectionMode,
        sectionNumber,
        difficulty: testDifficulty,
        correct: currentCorrect,
        total: currentTotal,
        bandScore: finalBand,
        topic,
        transcript: savedTranscript,
        transcripts: sectionMode === 'full_test' ? transcripts : undefined,
        audioNote,
        lesson: testLesson,
        images: uploadedImages,
        questions,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setTests([newTest, ...tests]);
      showToast('✅ Đã lưu đề thi nghe mới vào hệ thống!');
    }

    setHasUnsaved(false);
    localStorage.removeItem(LISTENING_DRAFT_KEY);
    if (user) {
      void clearCloudDraft('listening').catch(() => {});
    }
    setDraftBannerTime(null);
    resetFormState();
    setActiveTab('list');
  };

  const resetFormState = () => {
    setEditingTestId(null);
    setTestName('');
    setTestDate(new Date().toISOString().slice(0, 10));
    setSectionMode('full_test');
    setSectionNumber(1);
    setTestDifficulty('cambridge_standard');
    setCorrectCount('');
    setTotalCount(40);
    setBandScore('');
    setTopic('');
    setTranscript('');
    setTranscripts({ s1: '', s2: '', s3: '', s4: '' });
    setAudioNote('');
    setTestLesson('');
    setUploadedImages([]);
    setQuestions([]);
    setQuestionPartFilter('all');
    setListeningSubView('setup');
    setHasUnsaved(false);
    localStorage.removeItem(LISTENING_DRAFT_KEY);
    setDraftBannerTime(null);
  };

  const handleResetForm = (confirmPrompt: boolean = false) => {
    if (confirmPrompt && hasUnsaved) {
      setConfirmModal({
        isOpen: true,
        title: 'Làm mới form nhập đề?',
        message: 'Những thay đổi chưa lưu trong đề nghe hiện tại sẽ bị xóa.',
        confirmLabel: 'Làm mới',
        danger: true,
        onConfirm: () => resetFormState(),
      });
      return;
    }
    resetFormState();
  };

  const handleEditTestFromList = (t: ListeningTest) => {
    setEditingTestId(t.id);
    setTestName(t.name);
    setTestDate(t.date);
    setSectionMode(t.sectionMode || 'full_test');
    setSectionNumber(t.sectionNumber || 1);
    setTestDifficulty(t.difficulty || 'cambridge_standard');
    setCorrectCount(t.correct);
    setTotalCount(t.total);
    setBandScore(t.bandScore);
    setTopic(t.topic || '');
    setTranscript(t.transcript || '');
    if (t.transcripts) {
      setTranscripts({
        s1: t.transcripts.s1 || '',
        s2: t.transcripts.s2 || '',
        s3: t.transcripts.s3 || '',
        s4: t.transcripts.s4 || '',
      });
    } else if (t.sectionMode === 'full_test' && t.transcript) {
      const autoSplit = splitCombinedListeningTranscript(t.transcript);
      setTranscripts(autoSplit || { s1: t.transcript, s2: '', s3: '', s4: '' });
    } else {
      setTranscripts({ s1: '', s2: '', s3: '', s4: '' });
    }
    setAudioNote(t.audioNote || '');
    setTestLesson(t.lesson || '');
    setUploadedImages(t.images || []);
    setQuestions(t.questions || []);
    setQuestionPartFilter('all');
    setHasUnsaved(false);
    setActiveTab('input');
    setListeningSubView((t.questions && t.questions.length > 0) ? 'review' : 'setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteTest = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Xóa đề thi Listening?',
      message: 'Toàn bộ câu hỏi sai, bản chẩn đoán AI và lịch sử tranh luận trong đề này sẽ bị xóa.',
      confirmLabel: 'Xóa đề thi',
      danger: true,
      onConfirm: () => {
        setTests((prev) => prev.filter((t) => t.id !== id));
        if (editingTestId === id) {
          resetFormState();
        }
        showToast('Đã xóa đề thi nghe.');
      },
    });
  };

  const getQuestionPart = (q: ListeningQuestion): 1 | 2 | 3 | 4 => {
    if (q.sectionRef && q.sectionRef >= 1 && q.sectionRef <= 4) return q.sectionRef;
    const n = parseInt(q.num, 10);
    if (!isNaN(n)) {
      if (n <= 10) return 1;
      if (n <= 20) return 2;
      if (n <= 30) return 3;
      return 4;
    }
    return 1;
  };

  const displayedQuestions =
    sectionMode === 'full_test' && questionPartFilter !== 'all'
      ? questions.filter((q) => getQuestionPart(q) === questionPartFilter)
      : questions;

  return (
    <div className="space-y-6">
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmLabel={confirmModal.confirmLabel}
        danger={confirmModal.danger}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Image Modal Preview */}
      {activeImgModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setActiveImgModal(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={activeImgModal}
              alt="Enlarged review"
              className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setActiveImgModal(null)}
              className="absolute -top-3 -right-3 p-2 rounded-full bg-slate-900 text-white hover:bg-slate-700 shadow-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* ================= TAB 1: CHIA ĐÔI SỬA TỪNG CÂU HOẶC FORM NHẬP & SỬA ĐỀ ================= */}
      {activeTab === 'input' && listeningSubView === 'review' ? (
        <ListeningSplitReviewWorkspace
          testName={testName}
          testDate={testDate}
          sectionMode={sectionMode}
          sectionNumber={sectionNumber}
          testDifficulty={testDifficulty}
          correctCount={correctCount}
          totalCount={totalCount}
          bandScore={bandScore}
          topic={topic}
          transcript={transcript}
          transcripts={transcripts}
          questions={questions}
          testImages={uploadedImages}
          editingTestId={editingTestId}
          enrichingQuestionIds={enrichingQuestionIds}
          onBackToSetup={() => setListeningSubView('setup')}
          onSaveTest={handleSaveTest}
          onUpdateQuestion={handleUpdateQuestion}
          onDeleteQuestion={handleDeleteQuestion}
          onAddQuestion={handleAddQuestion}
          onCopyQuestion={handleCopyQuestion}
          onUpdateTranscript={(txt) => {
            setTranscript(txt);
            triggerAutoDraft();
          }}
          onUpdateMultiTranscripts={(t) => {
            setTranscripts(t);
            triggerAutoDraft();
          }}
          onOpenImageModal={(img) => setActiveImgModal(img)}
        />
      ) : activeTab === 'input' && (
        <div className="ui-bento-grid space-y-5" onPaste={handlePasteImages}>
          {/* Editing Banner */}
          {editingTestId && (
            <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-2">
                <Edit className="w-5 h-5 text-amber-600 shrink-0" />
                <span className="text-xs sm:text-sm text-slate-800">
                  Đang ở chế độ <strong className="text-amber-800">SỬA ĐỀ LISTENING</strong>: {testName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveTest}
                  className="px-4 py-1.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-2xs cursor-pointer"
                >
                  💾 Cập Nhật
                </button>
                <button
                  type="button"
                  onClick={() => handleResetForm(true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
                >
                  ✕ Thoát
                </button>
              </div>
            </div>
          )}

          {/* Draft Recovery Banner */}
          {draftBannerTime && !editingTestId && (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-2 text-xs text-indigo-900">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>
                  Có bản nháp nghe chưa lưu tự động từ lúc <strong className="text-indigo-950">{draftBannerTime}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRestoreDraft}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer"
                >
                  ↻ Khôi Phục Nháp
                </button>
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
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
                <span>📌 Thông Tin Đề Thi Listening</span>
                <span className="text-xs font-normal text-slate-500">
                  ({sectionMode === 'full_test' ? 'Cả Đề 40 câu (Part 1–4)' : `Part ${sectionNumber} lẻ`})
                </span>
              </h2>

              <div className="dm-seg" role="group" aria-label="Loại đề">
                <button
                  type="button"
                  className={sectionMode === 'full_test' ? 'on' : ''}
                  onClick={() => {
                    setSectionMode('full_test');
                    setTotalCount(40);
                    triggerAutoDraft();
                  }}
                >
                  Cả Đề (40 câu)
                </button>
                <button
                  type="button"
                  className={sectionMode === 'section' ? 'on' : ''}
                  onClick={() => {
                    setSectionMode('section');
                    setTotalCount(10);
                    triggerAutoDraft();
                  }}
                >
                  Part Lẻ (P1 / P2 / P3 / P4)
                </button>
              </div>
            </div>

            {/* Form Fields Row 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              <div className="md:col-span-2">
                <label className="text-xs font-bold text-slate-700 block mb-1">Tên đề thi nghe *</label>
                <input
                  type="text"
                  value={testName}
                  onChange={(e) => {
                    setTestName(e.target.value);
                    triggerAutoDraft();
                  }}
                  placeholder="VD: Đề Nghe 01 - Section 1"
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

            {/* Form Fields Row 2 */}
            <div className="ui-metric-row grid grid-cols-2 sm:grid-cols-5 gap-3.5">
              {sectionMode === 'section' && (
                <div className="ui-field ui-field--passage">
                  <label className="text-xs font-bold text-blue-700 block mb-1">Phần (Part)</label>
                  <select
                    value={sectionNumber}
                    onChange={(e) => {
                      const val = Number(e.target.value) as 1 | 2 | 3 | 4;
                      setSectionNumber(val);
                      setTotalCount(10);
                      triggerAutoDraft();
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 font-semibold"
                  >
                    <option value={1}>Part 1 (Hội thoại đời sống)</option>
                    <option value={2}>Part 2 (Độc thoại hướng dẫn)</option>
                    <option value={3}>Part 3 (Thảo luận học thuật)</option>
                    <option value={4}>Part 4 (Bài giảng chuyên sâu)</option>
                  </select>
                </div>
              )}

              <div className="ui-field ui-field--difficulty">
                <label className="text-xs font-bold text-slate-700 block mb-1">Độ khó đề thi</label>
                <select
                  value={testDifficulty}
                  onChange={(e) => {
                    setTestDifficulty(e.target.value as ListeningDifficulty);
                    triggerAutoDraft();
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 font-semibold"
                >
                  <option value="cambridge_easy">Đề dễ (Cam 10–14)</option>
                  <option value="cambridge_standard">Đề chuẩn Cam (15–19)</option>
                  <option value="actual_test_hard">Đề thi thật khó (Actual Test)</option>
                  <option value="fast_accent_distractor">Tốc độ nhanh / Giọng lạ / Bẫy dày</option>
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
                    const v = e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0);
                    setCorrectCount(v);
                    triggerAutoDraft();
                  }}
                  placeholder={sectionMode === 'section' ? '8' : '34'}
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
                    const v = e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value, 10) || 1);
                    setTotalCount(v);
                    triggerAutoDraft();
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 text-center font-extrabold font-mono"
                />
              </div>

              <div className="ui-field ui-field--band col-span-2 sm:col-span-1">
                <label className="text-xs font-bold text-amber-700 block mb-1">Band ước tính</label>
                <div className="w-full bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-black text-amber-800 text-center font-mono">
                  {bandScore || '0.0'}
                </div>
              </div>
            </div>

          </div>

          {/* Dedicated 4-Part / Single-Part Transcript Editor (Parity with Reading PassageEditor) */}
          <ListeningTranscriptEditor
            mode={sectionMode}
            sectionNumber={sectionNumber}
            transcript={transcript}
            transcripts={transcripts}
            onChangeTranscript={(val) => {
              setTranscript(val);
              triggerAutoDraft();
            }}
            onChangeMultiTranscript={(val) => {
              setTranscripts(val);
              triggerAutoDraft();
            }}
          />

          {/* Multi-image Upload & OCR Scan Dropzone */}
          <div className="ui-scanner-card bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  Dán &amp; Tải Ảnh Bài Thi / Phiếu Đáp Án Listening (Nén Tự Động)
                </h3>
                <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                  Nhấn <strong className="text-blue-700 font-mono">Ctrl + V</strong> dán ảnh bài làm hoặc kéo thả nhiều ảnh cùng lúc. AI tự động trích xuất câu sai, tạo phản biện phủ đầu &amp; chẩn đoán tư duy theo 4 nhóm lỗi A · B · P · S!
                </p>
              </div>

              <label className="dm-btn cursor-pointer">
                <UploadCloud className="w-4 h-4" />
                <span>{isCompressingImages ? 'Đang nén...' : 'Chọn nhiều ảnh từ máy'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => { handleAddImageFiles(e.target.files); e.target.value = ''; }}
                  className="hidden"
                />
              </label>
            </div>

            <div
              tabIndex={0}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleAddImageFiles(e.dataTransfer.files); }}
              onClick={() => { const el = document.getElementById('lis-file-input'); if (el) el.click(); }}
              className="dm-drop"
              title="Bấm vào đây rồi nhấn Ctrl+V để dán ảnh"
            >
              <input
                id="lis-file-input"
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => { handleAddImageFiles(e.target.files); e.target.value = ''; }}
                className="hidden"
              />
              <ImageIcon className="w-10 h-10 mb-3 stroke-[1.5]" />
              <p className="text-sm sm:text-base font-bold max-w-md">
                Click vào đây rồi nhấn <span className="font-mono font-black">Ctrl + V</span> để dán ảnh đề / bài làm
              </p>
              <p className="text-sm mt-1.5 leading-relaxed">
                Hoặc kéo thả nhiều file ảnh vào đây (AI sẽ tự động nén nhẹ &amp; giữ độ sắc nét tối đa)
              </p>
            </div>

            {uploadedImages.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
                  <span>Ảnh bài nghe đã tải ({uploadedImages.length} ảnh):</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedImages([]);
                      triggerAutoDraft();
                    }}
                    className="text-rose-600 hover:underline cursor-pointer"
                  >
                    Xóa tất cả ảnh
                  </button>
                </div>

                <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-thin">
                  {uploadedImages.map((img, idx) => (
                    <div
                      key={idx}
                      className="relative shrink-0 w-24 h-24 rounded-xl border border-slate-200 overflow-hidden group shadow-2xs bg-slate-100"
                    >
                      <img src={img} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveImgModal(img)}
                          className="p-1 rounded bg-white/90 text-slate-800 hover:bg-white cursor-pointer"
                          title="Xem phóng to"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          className="p-1 rounded bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                          title="Xóa ảnh"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="absolute bottom-1 left-1 bg-black/60 text-white text-[10px] px-1 rounded font-mono">
                        #{idx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                {uploadedImages.length > 0
                  ? `Đã sẵn sàng quét ${uploadedImages.length} ảnh bài thi nghe.`
                  : 'Chưa có ảnh nào được tải lên (có thể dán Transcript rồi bấm Quét).'}
              </div>

              <button
                type="button"
                onClick={handleBatchScanAll}
                disabled={isScanningAll || (uploadedImages.length === 0 && !hasAnyTranscript)}
                className="dm-btn-primary px-6 py-3 rounded-2xl text-xs sm:text-sm font-extrabold bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
              >
                {isScanningAll ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{scanStatusText || 'Đang quét toàn bộ đề nghe...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>⚡ Quét & Phân Tích Tất Cả Bằng AI (4 Bước & Phủ Đầu)</span>
                  </>
                )}
              </button>
            </div>

            {isScanningAll && (
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2 animate-in fade-in duration-200">
                <div className="flex items-center justify-between text-xs font-bold text-indigo-950">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                    <span>{scanStatusText}</span>
                  </span>
                  <span className="font-mono">{scanProgressPct}%</span>
                </div>
                <div className="w-full h-2 bg-blue-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${scanProgressPct}%` }}
                  />
                </div>
              </div>
            )}

            {scanError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
                <span>⚠️ {scanError}</span>
                <button
                  type="button"
                  onClick={() => setScanError(null)}
                  className="text-rose-600 hover:underline font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            )}
          </div>

          {/* 4 Steps Pills Header (Parity with Reading) */}
          <div className="ui-steps-card flex items-center justify-center gap-2 flex-wrap pt-2">
            <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-emerald-700 border border-emerald-200 shadow-2xs">
              1. Giải thích đáp án đúng
            </span>
            <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-rose-700 border border-rose-200 shadow-2xs">
              2. Vạch trần bẫy & Phủ đầu phản biện
            </span>
            <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-blue-700 border border-blue-200 shadow-2xs">
              3. Hỏi đáp trực tiếp & Gợi ý lỗi A · B · P · S
            </span>
            <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-amber-700 border border-amber-200 shadow-2xs">
              4. Bài học vàng thực chiến
            </span>
          </div>

          {/* Questions + Step 5 side-by-side */}
          <div className="ui-step5-anchor -mt-1">
            <div id="questions-section" className="space-y-4 ui-step5-main">
            <div className="flex items-center justify-between gap-3 flex-wrap px-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Headphones className="w-5 h-5 text-blue-600" />
                  <span>Các Câu Sai Đã Phân Tích ({questions.length})</span>
                </span>
                {enrichingQuestionIds.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang tăng tốc phân tích phủ đầu {enrichingQuestionIds.length} câu...</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {questions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setListeningSubView('review')}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>Mở giao diện Chia Đôi ({questions.length} câu)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm Câu Mới Thủ Công</span>
                </button>
              </div>
            </div>

            {/* Part 1 / Part 2 / Part 3 / Part 4 Filter Pills (Parity with Reading Passages) */}
            {sectionMode === 'full_test' && questions.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex items-center gap-2 flex-wrap shadow-2xs">
                <span className="text-xs font-bold text-slate-600 px-2 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>Lọc theo Part:</span>
                </span>
                <button
                  type="button"
                  onClick={() => setQuestionPartFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    questionPartFilter === 'all'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Tất cả ({questions.length} câu)
                </button>
                {[1, 2, 3, 4].map((pNum) => {
                  const count = questions.filter((q) => getQuestionPart(q) === pNum).length;
                  const isActive = questionPartFilter === pNum;
                  return (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => setQuestionPartFilter(pNum as 1 | 2 | 3 | 4)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        isActive ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span>Part {pNum}</span>
                      <span className="text-[11px] opacity-80">
                        (Q{pNum === 1 ? '1–10' : pNum === 2 ? '11–20' : pNum === 3 ? '21–30' : '31–40'})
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

            {questions.length === 0 ? (
              <div className="bg-white border-2 border-dashed border-slate-200 rounded-3xl p-10 text-center space-y-3">
                <Headphones className="w-10 h-10 text-slate-300 mx-auto" />
                <h3 className="text-sm font-bold text-slate-700">Chưa có câu sai nào được phân tích</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Dán ảnh bài thi ở khung phía trên và nhấn <strong className="text-blue-600">"Quét & Phân Tích Bằng AI"</strong> để AI tự động trích xuất mọi câu sai, hoặc mở ngay đề mẫu Cam 18 để xem phân tích chuẩn 4 bước.
                </p>
                <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
                  <button
                    type="button"
                    onClick={handleAddQuestion}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm câu đầu tiên</span>
                  </button>
                  {tests.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleEditTestFromList(tests[0])}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>Mở đề "{tests[0].name}" ({tests[0].questions?.length || 0} câu)</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              displayedQuestions.map((q, idx) => (
                <ListeningQuestionCard
                  key={q.id}
                  question={q}
                  index={idx}
                  totalQuestions={displayedQuestions.length}
                  onUpdate={handleUpdateQuestion}
                  onDelete={handleDeleteQuestion}
                  onMove={handleMoveQuestion}
                  onCopy={handleCopyQuestion}
                  fullTranscript={resolveListeningPartFullTranscript(q, transcript, sectionMode, transcripts)}
                  testImages={uploadedImages}
                  testName={testName}
                  isAutoEnriching={enrichingQuestionIds.includes(q.id)}
                />
              ))
            )}
          </div>

          <div className="ui-actions-card ui-actions-card--step5 bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3 shadow-2xs">
            <div className="flex items-center gap-4 text-sm font-semibold text-slate-700 flex-wrap">
              <span>
                <strong className="text-blue-700 font-mono font-black">{questions.length}</strong> câu sai
              </span>
              <span>
                <strong className="text-rose-600 font-mono font-black">
                  {questions.reduce((s, q) => s + getCanonicalListeningErrorCodes(q).length, 0)}
                </strong>{' '}
                mã lỗi gắn kèm
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleResetForm(true)}
                className="dm-btn"
              >
                Làm mới Form
              </button>
              <button
                type="button"
                onClick={handleSaveTest}
                className="dm-btn dm-btn-primary"
              >
                <Save className="w-4 h-4" />
                <span>{editingTestId ? 'Cập Nhật Đề Này' : 'Lưu Đề Vào Hệ Thống'}</span>
              </button>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* ================= TAB 2: DANH SÁCH ĐỀ ================= */}
      {activeTab === 'list' && (() => {
        const filteredTests = tests
          .filter((t) => {
            if (listSearch.trim()) {
              const q = listSearch.toLowerCase();
              const combined = `${t.name} ${t.topic || ''} ${t.lesson || ''}`.toLowerCase();
              if (!combined.includes(q)) return false;
            }
            if (listFilterMode === 'full_test' && t.sectionMode !== 'full_test') return false;
            if (listFilterMode === 'section' && t.sectionMode !== 'section') return false;
            if (listFilterScore) {
              const pct = t.total > 0 ? (t.correct / t.total) * 100 : 0;
              if (listFilterScore === 'high' && pct < 75) return false;
              if (listFilterScore === 'mid' && (pct < 50 || pct >= 75)) return false;
              if (listFilterScore === 'low' && pct >= 50) return false;
            }
            return true;
          })
          .sort((a, b) => {
            if (listSortBy === 'date-asc') return a.date.localeCompare(b.date);
            if (listSortBy === 'score-desc') return (b.correct / (b.total || 1)) - (a.correct / (a.total || 1));
            if (listSortBy === 'score-asc') return (a.correct / (a.total || 1)) - (b.correct / (b.total || 1));
            if (listSortBy === 'updated-desc') return (b.updatedAt || b.date).localeCompare(a.updatedAt || a.date);
            return b.date.localeCompare(a.date);
          });
        const hasActiveListFilters = Boolean(listSearch.trim() || listFilterMode || listFilterScore);

        return (
          <div className="rd-list-page space-y-4">
            <div className="rd-toolbar-card">
              <div className="rd-toolbar-top">
                <div className="rd-search-box">
                  <Search className="w-4 h-4 rd-search-icon" />
                  <input
                    type="text"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="Tìm theo tên đề, chủ đề, bài học..."
                    className="rd-search-input"
                  />
                  {listSearch && (
                    <button type="button" onClick={() => setListSearch('')} className="rd-search-clear" title="Xóa tìm kiếm">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="rd-toolbar-actions">
                  <button
                    type="button"
                    onClick={() => { resetFormState(); setActiveTab('input'); }}
                    className="rd-btn-merge"
                    title="Thêm đề nghe mới"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm Đề Nghe Mới</span>
                  </button>
                </div>
              </div>

              <div className="rd-filter-row rd-filter-row--4">
                <select value={listFilterMode} onChange={(e) => setListFilterMode(e.target.value)} className="rd-filter-select">
                  <option value="">-- Tất cả loại đề --</option>
                  <option value="full_test">Chỉ đề 40 câu</option>
                  <option value="section">Chỉ Part lẻ</option>
                </select>
                <select value={listFilterScore} onChange={(e) => setListFilterScore(e.target.value)} className="rd-filter-select">
                  <option value="">-- Mức điểm --</option>
                  <option value="high">Trên 75%</option>
                  <option value="mid">50% – 75%</option>
                  <option value="low">Dưới 50%</option>
                </select>
                <select value={listSortBy} onChange={(e) => setListSortBy(e.target.value)} className="rd-filter-select">
                  <option value="date-desc">Mới nhất</option>
                  <option value="date-asc">Cũ nhất</option>
                  <option value="score-desc">Điểm cao nhất</option>
                  <option value="score-asc">Điểm thấp nhất</option>
                  <option value="updated-desc">Vừa cập nhật</option>
                </select>
                <div />
              </div>
            </div>

            <div className="rd-list-meta">
              <span>Hiển thị <strong>{filteredTests.length}</strong> / {tests.length} đề luyện tập</span>
              {hasActiveListFilters && (
                <button type="button" onClick={() => { setListSearch(''); setListFilterMode(''); setListFilterScore(''); }} className="rd-reset-filter">
                  <RotateCcw className="w-3 h-3" /><span>Xóa bộ lọc</span>
                </button>
              )}
            </div>

            {filteredTests.length === 0 ? (
              <div className="rd-empty-card">Không tìm thấy đề nào khớp bộ lọc.</div>
            ) : (
              <div className="rd-test-list">
                {filteredTests.map((t) => {
                  const pct = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
                  const isHigh = pct >= 75;
                  const wrongCount = (t.questions || []).length;
                  const toneClass = isHigh ? 'rd-test-card--high' : 'rd-test-card--mid';
                  return (
                    <div key={t.id} className={`rd-test-card ${toneClass}`}>
                      <div className="rd-test-main">
                        <div className="rd-test-info">
                          <div className="rd-test-head">
                            <h3 className="rd-test-title">{t.name}</h3>
                            <span className={`rd-mode-pill ${t.sectionMode === 'section' ? 'rd-mode-pill--passage' : 'rd-mode-pill--full'}`}>
                              {t.sectionMode === 'section' ? `Part ${t.sectionNumber || ''}` : 'Full Test 40Q'}
                            </span>
                          </div>
                          <div className="rd-test-submeta">
                            <span className="rd-meta-item"><Calendar className="w-3.5 h-3.5" /><span>{t.date}</span></span>
                            {t.topic && <span className="rd-meta-item rd-meta-item--topic"><Tag className="w-3.5 h-3.5" /><span>{t.topic}</span></span>}
                            <span className={`rd-meta-item ${wrongCount > 0 ? 'rd-meta-item--warn' : ''}`}><AlertCircle className="w-3.5 h-3.5" /><span>{wrongCount} câu sai đã ghi</span></span>
                          </div>
                        </div>

                        <div className="rd-test-right">
                          <div className="rd-score-box">
                            <div className="rd-score-val">
                              <span className="rd-score-num">{t.correct} / {t.total}</span>
                              <span className="rd-score-pct">({pct}%)</span>
                            </div>
                            <span className="rd-band-pill">Band {t.bandScore}</span>
                          </div>

                          <div className="rd-test-actions">
                            <button type="button" onClick={() => handleEditTestFromList(t)} className="rd-act-btn rd-act-btn--edit" title="Sửa đề này">
                              <Edit className="w-3.5 h-3.5" /><span>Sửa</span>
                            </button>
                            <button type="button" onClick={() => handleDeleteTest(t.id)} className="rd-act-btn rd-act-btn--del" title="Xóa đề này">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {t.lesson && (
                        <div className="rd-test-lesson">
                          <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                          <div><strong>Bài học:</strong> {t.lesson}</div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ================= TAB 3: THƯ VIỆN CÂU SAI ================= */}
      {activeTab === 'library' && (
        <ListeningLibraryView
          tests={tests}
          onDeleteQuestion={handleDeleteQuestionInTest}
          onEditTest={(testId) => {
            const target = tests.find((item) => item.id === testId);
            if (target) handleEditTestFromList(target);
          }}
        />
      )}

      {/* ================= TAB 4: THỐNG KÊ & BẪY ================= */}
      {(activeTab === 'analytics' || activeTab === 'estimator') && (
        <ListeningAnalyticsView tests={tests} profile={profile} />
      )}

      {/* ================= TAB 5: LỘ TRÌNH NƯỚC RÚT (AUDIO LAB) ================= */}
      {(activeTab === 'roadmap' || activeTab === 'mindset') && (
        <ListeningMindsetDrillsView tests={tests} profile={profile} />
      )}

      {/* ================= TAB 6: FLASHCARD ÔN TẬP ================= */}
      {(activeTab === 'flashcards' || activeTab === 'review') && (
        <ListeningFlashcardsView tests={tests} profile={profile} onUpdateQuestion={handleUpdateQuestionInTest} />
      )}
    </div>
  );
};
