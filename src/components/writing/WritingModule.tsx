import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { UserProfile } from '../../types';
import { WritingAiFeedback, WritingTaskId, WritingTest, countWritingWords } from '../../writingTypes';
import { useAuth } from '../../context/AuthContext';
import { useUserData } from '../../context/UserDataContext';
import { compressImage } from '../../utils/imageCompressor';
import { parseApiResponse } from '../../utils/geminiResilience';
import { ConfirmModal } from '../ConfirmModal';
import { WritingWorkspace, WritingQuickCheck } from './WritingWorkspace';
import { WritingHomeView } from './WritingHomeView';
import { WritingListView } from './WritingListView';
import { WritingEstimatorView } from './WritingEstimatorView';
import { WritingRoadmapView } from './WritingRoadmapView';
import { WritingFeedbackView } from './WritingFeedbackView';

interface Props {
  activeTab?: string;
  setActiveTab?: (tab: string) => void;
  profile?: UserProfile | null;
}

interface WorkspaceSnapshot {
  editingId: string | null;
  name: string;
  date: string;
  task: WritingTaskId;
  task1Prompt: string;
  task1Images: string[];
  task1Essay: string;
  task2Prompt: string;
  task2Essay: string;
}

const today = () => new Date().toISOString().slice(0, 10);

const defaultSnapshot = (): WorkspaceSnapshot => ({
  editingId: null,
  name: '',
  date: today(),
  task: 'task1',
  task1Prompt: '',
  task1Images: [],
  task1Essay: '',
  task2Prompt: '',
  task2Essay: '',
});

function readSnapshot(key: string): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultSnapshot();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaultSnapshot();
    return {
      editingId: typeof parsed.editingId === 'string' ? parsed.editingId : null,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      date: typeof parsed.date === 'string' && parsed.date ? parsed.date : today(),
      task: parsed.task === 'task2' ? 'task2' : 'task1',
      task1Prompt: typeof parsed.task1Prompt === 'string' ? parsed.task1Prompt : '',
      task1Images: Array.isArray(parsed.task1Images)
        ? parsed.task1Images.filter((item: unknown) => typeof item === 'string')
        : [],
      task1Essay: typeof parsed.task1Essay === 'string' ? parsed.task1Essay : '',
      task2Prompt: typeof parsed.task2Prompt === 'string' ? parsed.task2Prompt : '',
      task2Essay: typeof parsed.task2Essay === 'string' ? parsed.task2Essay : '',
    };
  } catch {
    return defaultSnapshot();
  }
}

export const WritingModule: React.FC<Props> = ({ activeTab: externalActiveTab, setActiveTab: externalSetActiveTab, profile }) => {
  const { user } = useAuth();
  const { writingTests, setWritingTests } = useUserData();
  const DRAFT_KEY = user ? `writing_workspace_draft_${user.uid}` : 'writing_workspace_draft_guest';

  const activeTab = externalActiveTab || 'writing-input';
  const setActiveTab = (tab: string) => {
    if (externalSetActiveTab) externalSetActiveTab(tab);
  };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [date, setDate] = useState(today);
  const [task, setTask] = useState<WritingTaskId>('task1');
  const [task1Prompt, setTask1Prompt] = useState('');
  const [task1Images, setTask1Images] = useState<string[]>([]);
  const [task1Essay, setTask1Essay] = useState('');
  const [task2Prompt, setTask2Prompt] = useState('');
  const [task2Essay, setTask2Essay] = useState('');
  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const [quickCheck, setQuickCheck] = useState<WritingQuickCheck | null>(null);
  const [aiFeedback, setAiFeedback] = useState<WritingAiFeedback | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [gradingError, setGradingError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WritingTest | null>(null);
  const loadedDraftKeyRef = useRef('');

  useEffect(() => {
    const snapshot = readSnapshot(DRAFT_KEY);
    setEditingId(snapshot.editingId);
    setName(snapshot.name);
    setDate(snapshot.date);
    setTask(snapshot.task);
    setTask1Prompt(snapshot.task1Prompt);
    setTask1Images(snapshot.task1Images);
    setTask1Essay(snapshot.task1Essay);
    setTask2Prompt(snapshot.task2Prompt);
    setTask2Essay(snapshot.task2Essay);
    setQuickCheck(null);
    setAiFeedback(null);
    setGradingError(null);
    loadedDraftKeyRef.current = DRAFT_KEY;
  }, [DRAFT_KEY]);

  // Bản nháp trên thiết bị: giữ nội dung khi chuyển sang kỹ năng khác rồi quay lại.
  useEffect(() => {
    if (loadedDraftKeyRef.current !== DRAFT_KEY) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({
            editingId,
            name,
            date,
            task,
            task1Prompt,
            task1Images,
            task1Essay,
            task2Prompt,
            task2Essay,
          })
        );
      } catch {
        // Ảnh base64 có thể vượt dung lượng localStorage; bỏ qua, dữ liệu vẫn còn trong phiên.
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [DRAFT_KEY, editingId, name, date, task, task1Prompt, task1Images, task1Essay, task2Prompt, task2Essay]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const resetWorkspace = () => {
    const snapshot = defaultSnapshot();
    setEditingId(snapshot.editingId);
    setName(snapshot.name);
    setDate(snapshot.date);
    setTask(snapshot.task);
    setTask1Prompt(snapshot.task1Prompt);
    setTask1Images(snapshot.task1Images);
    setTask1Essay(snapshot.task1Essay);
    setTask2Prompt(snapshot.task2Prompt);
    setTask2Essay(snapshot.task2Essay);
    setQuickCheck(null);
    setAiFeedback(null);
    setGradingError(null);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage.
    }
  };

  const handleNew = () => {
    resetWorkspace();
    setActiveTab('writing-input');
    setToast('Đã tạo workspace Writing mới.');
  };

  const handleEdit = (test: WritingTest) => {
    setEditingId(test.id);
    setName(test.name);
    setDate(test.date);
    setTask(test.task1Prompt.trim() || test.task1Images.length > 0 || (test.task1Essay || '').trim() ? 'task1' : 'task2');
    setTask1Prompt(test.task1Prompt);
    setTask1Images(test.task1Images || []);
    setTask1Essay(test.task1Essay || '');
    setTask2Prompt(test.task2Prompt);
    setTask2Essay(test.task2Essay);
    setQuickCheck(null);
    setAiFeedback(test.aiFeedback || null);
    setGradingError(null);
    setActiveTab('writing-input');
  };

  const persistWorkspace = (isDraft: boolean): WritingTest | null => {
    const hasTask1 =
      task1Prompt.trim().length > 0 || task1Images.length > 0 || task1Essay.trim().length > 0;
    const hasTask2 = task2Prompt.trim().length > 0 || task2Essay.trim().length > 0;
    if (!hasTask1 && !hasTask2) {
      setToast('Hãy nhập đề hoặc bài viết trước khi lưu.');
      return null;
    }

    const now = new Date().toISOString();
    const existing = editingId ? writingTests.find((item) => item.id === editingId) : undefined;
    const id = existing?.id || `writing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const dateValue = date || today();
    const fallbackName = `Bài Writing ${dateValue}`;
    const finalName = name.trim() || fallbackName;

    const test: WritingTest = {
      id,
      name: finalName,
      date: dateValue,
      task1Prompt,
      task1Images,
      task1Essay,
      task2Prompt,
      task2Essay,
      band: existing?.band,
      feedback: existing?.feedback,
      aiFeedback: existing?.aiFeedback ?? null,
      isDraft,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    setWritingTests((prev) => [test, ...prev.filter((item) => item.id !== id)]);
    setEditingId(id);
    setName(finalName);
    return test;
  };

  const handleSave = (isDraft: boolean) => {
    const saved = persistWorkspace(isDraft);
    if (saved) setToast(isDraft ? 'Đã lưu bản nháp Writing.' : 'Đã lưu bài Writing.');
  };

  const buildFeedbackSummary = (feedback: WritingAiFeedback): string => {
    const lines = [`Overall Band ${feedback.overallBand.toFixed(1)}`];
    if (feedback.task1) lines.push(`Task 1 (Band ${feedback.task1.band.toFixed(1)}): ${feedback.task1.examinerSummary}`);
    if (feedback.task2) lines.push(`Task 2 (Band ${feedback.task2.band.toFixed(1)}): ${feedback.task2.examinerSummary}`);
    return lines.join('\n');
  };

  const handleGrade = async () => {
    const hasTask1 =
      task1Prompt.trim().length > 0 || task1Images.length > 0 || task1Essay.trim().length > 0;
    const hasTask2 = task2Prompt.trim().length > 0 || task2Essay.trim().length > 0;
    if (!hasTask1 && !hasTask2) {
      setToast('Hãy nhập đề hoặc bài viết trước khi chấm.');
      return;
    }
    if (countWritingWords(task1Essay) === 0 && countWritingWords(task2Essay) === 0) {
      setToast('Hãy nhập bài viết Task 1 hoặc Task 2 để AI chấm.');
      return;
    }

    const saved = persistWorkspace(false);
    if (!saved) return;
    const savedId = saved.id;

    setIsGrading(true);
    setGradingError(null);
    setQuickCheck({
      hasTask1,
      hasTask2,
      task1Images: task1Images.length,
      task1Words: countWritingWords(task1Essay),
      task2Words: countWritingWords(task2Essay),
    });

    try {
      const res = await fetch('/api/gemini/grade-writing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task1Prompt,
          task1Essay,
          task1Images,
          task2Prompt,
          task2Essay,
        }),
      });
      const json = await parseApiResponse(res);
      if (!json.success || !json.data) {
        throw new Error(json.error || 'Không thể chấm bài Writing. Vui lòng thử lại.');
      }

      const feedback = json.data as WritingAiFeedback;
      setAiFeedback(feedback);
      setWritingTests((prev) =>
        prev.map((item) =>
          item.id === savedId
            ? {
                ...item,
                band: feedback.overallBand,
                aiFeedback: feedback,
                feedback: buildFeedbackSummary(feedback),
                updatedAt: new Date().toISOString(),
              }
            : item
        )
      );
      setToast(
        json.partialError
          ? `Đã chấm xong một phần bài Writing. ${json.partialError}`
          : 'AI đã chấm xong bài Writing.'
      );
    } catch (error: any) {
      const message = error?.message || 'Lỗi khi chấm bài Writing. Vui lòng thử lại.';
      setGradingError(message);
      setToast(message);
    } finally {
      setIsGrading(false);
    }
  };

  const addImages = async (files: FileList | File[] | null) => {
    if (!files) return;
    const images = Array.from(files).filter((file) => file.type.startsWith('image/'));
    if (images.length === 0) return;
    setIsProcessingImages(true);
    try {
      const compressed: string[] = [];
      for (const file of images) {
        compressed.push(await compressImage(file, 1400, 0.82));
      }
      setTask1Images((prev) => [...prev, ...compressed]);
    } catch {
      setToast('Không thể xử lý ảnh. Vui lòng thử lại với ảnh khác.');
    } finally {
      setIsProcessingImages(false);
    }
  };

  const handleDelete = (test: WritingTest) => setPendingDelete(test);

  const confirmDelete = () => {
    if (!pendingDelete) return;
    setWritingTests((prev) => prev.filter((item) => item.id !== pendingDelete.id));
    if (editingId === pendingDelete.id) resetWorkspace();
    setToast('Đã xóa bài Writing.');
    setPendingDelete(null);
  };

  if (activeTab === 'writing-home') {
    return (
      <>
        <WritingHomeView tests={writingTests} profile={profile} onGo={setActiveTab} />
        {toast && <WritingToast message={toast} onClose={() => setToast(null)} />}
      </>
    );
  }

  if (activeTab === 'writing-list') {
    return (
      <>
        <WritingListView
          tests={writingTests}
          onNew={handleNew}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
        <ConfirmModal
          isOpen={Boolean(pendingDelete)}
          title="Xóa bài Writing?"
          message={`Bài "${pendingDelete?.name || ''}" sẽ bị xóa khỏi danh sách. Thao tác này không thể hoàn tác.`}
          confirmLabel="Xóa bài"
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
        {toast && <WritingToast message={toast} onClose={() => setToast(null)} />}
      </>
    );
  }

  if (activeTab === 'writing-estimator') {
    return (
      <>
        <WritingEstimatorView
          tests={writingTests}
          profile={profile}
          onGoWorkspace={() => setActiveTab('writing-input')}
        />
        {toast && <WritingToast message={toast} onClose={() => setToast(null)} />}
      </>
    );
  }

  if (activeTab === 'writing-roadmap') {
    return (
      <>
        <WritingRoadmapView
          tests={writingTests}
          profile={profile}
          onGoWorkspace={() => setActiveTab('writing-input')}
        />
        {toast && <WritingToast message={toast} onClose={() => setToast(null)} />}
      </>
    );
  }

  return (
    <>
      <WritingWorkspace
        editingId={editingId}
        name={name}
        onNameChange={setName}
        date={date}
        onDateChange={setDate}
        task={task}
        onTaskChange={setTask}
        task1Prompt={task1Prompt}
        onTask1PromptChange={setTask1Prompt}
        task1Images={task1Images}
        onRemoveTask1Image={(index) => setTask1Images((prev) => prev.filter((_, i) => i !== index))}
        onClearTask1Images={() => setTask1Images([])}
        task1Essay={task1Essay}
        onTask1EssayChange={setTask1Essay}
        task2Prompt={task2Prompt}
        onTask2PromptChange={setTask2Prompt}
        task2Essay={task2Essay}
        onTask2EssayChange={setTask2Essay}
        isProcessingImages={isProcessingImages}
        onAddImages={addImages}
        onNew={handleNew}
        onSave={handleSave}
        onGrade={handleGrade}
        isGrading={isGrading}
        gradingError={gradingError}
        quickCheck={quickCheck}
        onDismissQuickCheck={() => setQuickCheck(null)}
        onOpenEstimator={() => setActiveTab('writing-estimator')}
      />
      {aiFeedback && (
        <WritingFeedbackView
          feedback={aiFeedback}
          onClose={() => setAiFeedback(null)}
          onRegrade={handleGrade}
          isGrading={isGrading}
        />
      )}
      {toast && <WritingToast message={toast} onClose={() => setToast(null)} />}
    </>
  );
};

const WritingToast: React.FC<{ message: string; onClose: () => void }> = ({ message, onClose }) => (
  <div className="fixed bottom-5 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-2xl">
    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
    <span>{message}</span>
    <button
      type="button"
      onClick={onClose}
      className="ml-1 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
      aria-label="Đóng thông báo"
    >
      <X className="h-3.5 w-3.5" />
    </button>
  </div>
);

export default WritingModule;
