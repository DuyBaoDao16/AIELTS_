import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  addDoc,
  doc,
  updateDoc,
  increment,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from 'firebase/firestore';
import { CommunityInsightPost } from '../types';
import { sanitizeForFirestore } from '../utils/firestoreData';
import {
  Globe,
  Sparkles,
  ThumbsUp,
  Share2,
  Plus,
  Search,
  Filter,
  CheckCircle,
  Tag,
  BookOpen,
  MessageSquare,
  Bot,
  Lightbulb,
  ArrowRight,
  Loader2,
  X,
} from 'lucide-react';

const SEED_COMMUNITY_POSTS: Omit<CommunityInsightPost, 'id'>[] = [
  {
    authorId: 'system_curated_1',
    authorName: 'Trưởng ban Khảo thí 8.5',
    title: 'Cách bẻ khóa bẫy E1 (Trùng từ khóa máy móc) ở Passage 3',
    content: 'Khi gặp một từ vựng khó hoặc thuật ngữ hiếm trong câu hỏi xuất hiện y hệt trong bài đọc, hãy cẩn thận 90% đó là bẫy distractor. Tác giả thường thêm các từ phủ định ngầm (refute, dispute, barely, scarcely) ở 2 từ trước đó. Luôn khoanh tròn động từ chính thay vì chỉ nhìn danh từ.',
    tags: ['E1', 'TFNG', 'Passage 3', 'Bẫy từ khóa'],
    questionType: 'TFNG',
    targetErrorCode: 'E1',
    upvotes: 42,
    isVerified: true,
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    authorId: 'system_curated_2',
    authorName: 'IELTS Scholar 8.0',
    title: 'Quy tắc 3 giây phân biệt FALSE vs NOT GIVEN không bao giờ nhầm',
    content: 'Để chọn FALSE: Bạn phải tìm được thông tin mâu thuẫn trực tiếp (A nói lên, bài nói xuống). Nếu bạn thấy câu khẳng định của đề thi có vẻ hợp lý nhưng trong bài KHÔNG CÓ BẤT KỲ CÂU NÀO XÁC NHẬN HOẶC BÁC BỎ nó -> Dứt khoát là NOT GIVEN. Tuyệt đối không dùng logic ngoài đời để suy diễn!',
    tags: ['E7', 'TFNG', 'YNNG', 'False vs Not Given'],
    questionType: 'TFNG',
    targetErrorCode: 'E7',
    upvotes: 68,
    isVerified: true,
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
  },
  {
    authorId: 'system_curated_3',
    authorName: 'Cambridge Specialist',
    title: 'Chiến thuật Matching Headings: Đừng chỉ đọc câu đầu câu cuối',
    content: 'Cambridge từ Cam 15 trở đi rất hay đặt câu chủ đề (Topic sentence) ở giữa đoạn văn sau các liên từ đối lập (However, Yet, In reality). Cách xử lý: Đọc lướt cả đoạn để nắm mục đích tổng quát (General Purpose), sau đó so sánh heading nào bao quát toàn bộ, loại ngay heading chỉ nói về 1 ví dụ nhỏ (bẫy E5).',
    tags: ['E5', 'E10', 'MatchingHeading', 'Cam 15-19'],
    questionType: 'MatchingHeading',
    targetErrorCode: 'E5',
    upvotes: 55,
    isVerified: true,
    createdAt: new Date(Date.now() - 86400000 * 7).toISOString(),
  },
];

export const CommunityInsightsView: React.FC = () => {
  const { user, profile } = useAuth();
  const [posts, setPosts] = useState<CommunityInsightPost[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [isPosting, setIsPosting] = useState(false);

  // Form state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('TFNG, E1');
  const [newType, setNewType] = useState('TFNG');
  const [newErrorCode, setNewErrorCode] = useState('E1');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // RAG Demo Interactive Sandbox state
  const [ragSampleQuestion, setRagSampleQuestion] = useState('Do the following statements agree with the information given in Reading Passage 1?');
  const [ragSampleAnswer, setRagSampleAnswer] = useState('FALSE (Thực tế là NOT GIVEN)');
  const [ragSelectedTrap, setRagSelectedTrap] = useState('E7');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragResult, setRagResult] = useState<any | null>(null);

  // Realtime subscription to Firestore
  useEffect(() => {
    const colRef = collection(db, 'community_insights');
    const q = query(colRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          // If Firestore collection is empty, display curated starter posts
          const initial = SEED_COMMUNITY_POSTS.map((p, idx) => ({
            ...p,
            id: `seed_${idx}`,
          }));
          setPosts(initial);
        } else {
          const list: CommunityInsightPost[] = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as any),
          }));
          setPosts(list);
        }
      },
      (err) => {
        console.warn('Firestore community listener fallback to seed:', err);
        const initial = SEED_COMMUNITY_POSTS.map((p, idx) => ({
          ...p,
          id: `seed_${idx}`,
        }));
        setPosts(initial);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleUpvote = async (post: CommunityInsightPost) => {
    if (!user) {
      alert('Vui lòng đăng nhập để bình chọn bài học kinh nghiệm.');
      return;
    }

    // Check if seed post
    if (post.id.startsWith('seed_')) {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, upvotes: p.upvotes + 1 } : p))
      );
      return;
    }

    try {
      const postRef = doc(db, 'community_insights', post.id);
      const hasUpvoted = post.upvotedBy?.includes(user.uid);

      if (hasUpvoted) {
        await updateDoc(postRef, {
          upvotes: increment(-1),
          upvotedBy: arrayRemove(user.uid),
        });
      } else {
        await updateDoc(postRef, {
          upvotes: increment(1),
          upvotedBy: arrayUnion(user.uid),
        });
      }
    } catch (e: any) {
      console.error('Error upvoting:', e);
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      alert('Vui lòng đăng nhập để chia sẻ kinh nghiệm.');
      return;
    }

    if (!newTitle.trim() || !newContent.trim()) {
      alert('Vui lòng nhập đầy đủ Tiêu đề và Nội dung bài học.');
      return;
    }

    try {
      setIsSubmitting(true);
      const tagList = newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await addDoc(
        collection(db, 'community_insights'),
        sanitizeForFirestore({
          authorId: user.uid,
          authorName: profile?.displayName || user.email?.split('@')[0] || 'IELTS Candidate',
          title: newTitle.trim(),
          content: newContent.trim(),
          tags: tagList,
          questionType: newType,
          targetErrorCode: newErrorCode,
          upvotes: 1,
          upvotedBy: [user.uid],
          isVerified: false,
          createdAt: new Date().toISOString(),
        })
      );

      setNewTitle('');
      setNewContent('');
      setIsPosting(false);
      alert('Đã chia sẻ bài học thành công! AI RAG sẽ tự động học hỏi kinh nghiệm này.');
    } catch (err: any) {
      alert('Lỗi khi chia sẻ: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Run RAG demo
  const handleTestRAG = async () => {
    setRagLoading(true);
    setRagResult(null);

    try {
      // Find relevant community posts matching current trap & type
      const relevantTips = posts.filter(
        (p) =>
          p.targetErrorCode === ragSelectedTrap ||
          p.tags?.some((t) => t.toUpperCase() === ragSelectedTrap.toUpperCase())
      );

      const res = await fetch('/api/rag-diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passageSnippet:
            'A recent survey suggests that more than 60% of consumers prefer eco-friendly packaging. However, critics argue that the manufacturing footprint often offsets these environmental benefits.',
          questionText: ragSampleQuestion,
          questionType: 'TFNG',
          userAnswer: ragSampleAnswer,
          correctAnswer: 'NOT GIVEN',
          errorCode: ragSelectedTrap,
          userNotes: 'Mình thấy bài có nhắc tới critics và consumer nên nghĩ là có mâu thuẫn.',
          communityInsights: relevantTips,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setRagResult({
          data: data.data,
          source: data.source,
          matchedTips: relevantTips.slice(0, 2),
        });
      } else {
        alert('Lỗi: ' + (data.error || 'Không thể chạy chẩn đoán RAG'));
      }
    } catch (err: any) {
      alert('Lỗi kết nối: ' + err.message);
    } finally {
      setRagLoading(false);
    }
  };

  // Filtered posts
  const filteredPosts = posts.filter((p) => {
    const matchSearch =
      !searchQuery ||
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.tags?.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchType = selectedType === 'all' || p.questionType === selectedType;
    const matchTag = selectedTag === 'all' || p.tags?.includes(selectedTag);

    return matchSearch && matchType && matchTag;
  });

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold mb-3">
            <Globe className="w-3.5 h-3.5" />
            Community Knowledge Hub & Continuous Learning via RAG
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Kho Tri Thức Thực Chiến & AI Học Hỏi Tự Động
          </h2>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Mỗi bài chia sẻ kinh nghiệm vượt bẫy của bạn không chỉ giúp ích cho cộng đồng mà còn được Gemini AI trích xuất ngữ nghĩa (Retrieval-Augmented Generation) để làm giàu bộ nhớ, giúp AI chẩn đoán thông minh hơn cho tất cả học viên.
          </p>
        </div>
      </div>

      {/* RAG Sandbox Interactive Banner */}
      <div className="bg-white rounded-2xl border border-indigo-100 p-5 shadow-xs">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Trải nghiệm Thử Nghiệm: AI RAG Tự Động Rút Trích Tri Thức Cộng Đồng
              </h3>
              <p className="text-xs text-slate-500">
                Xem cách Gemini đọc các bài chia sẻ điểm cao bên dưới để đưa ra phản xạ 3 giây cho câu hỏi này.
              </p>
            </div>
          </div>

          <button
            onClick={handleTestRAG}
            disabled={ragLoading}
            className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition disabled:opacity-50"
          >
            {ragLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
            {ragLoading ? 'Đang trích xuất RAG...' : 'Chạy thử chẩn đoán RAG'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mã bẫy mục tiêu:</label>
            <select
              value={ragSelectedTrap}
              onChange={(e) => setRagSelectedTrap(e.target.value)}
              className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50 font-bold text-indigo-700"
            >
              <option value="E1">E1: Bắt từ khóa máy móc</option>
              <option value="E7">E7: Suy luận quá xa (Over-inference / Not Given)</option>
              <option value="E5">E5: Nhầm định nghĩa vs Ví dụ</option>
              <option value="E3">E3: Sai chủ thể / Đối tượng</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Câu hỏi mẫu thử nghiệm:</label>
            <input
              type="text"
              value={ragSampleQuestion}
              onChange={(e) => setRagSampleQuestion(e.target.value)}
              className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50"
            />
          </div>
        </div>

        {/* RAG Output Result */}
        {ragResult && (
          <div className="mt-4 p-4 rounded-xl bg-slate-900 text-white space-y-3 animate-in fade-in duration-200">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-800">
              <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5" />
                Kết quả chẩn đoán từ RAG (Mô hình: Gemini 2.5 Flash + Tri thức Cộng đồng)
              </span>
              <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono">
                Source: {ragResult.source}
              </span>
            </div>

            {ragResult.matchedTips && ragResult.matchedTips.length > 0 && (
              <div className="p-2.5 rounded-lg bg-indigo-950/60 border border-indigo-800/40 text-xs text-indigo-200">
                <span className="font-bold text-indigo-300 flex items-center gap-1 mb-1">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                  Tri thức cộng đồng được nạp vào AI:
                </span>
                {ragResult.matchedTips.map((tip: any, i: number) => (
                  <p key={i} className="text-[11px] text-slate-300">
                    • <strong>{tip.title}</strong>: "{tip.content.slice(0, 120)}..."
                  </p>
                ))}
              </div>
            )}

            <div className="text-xs space-y-2">
              <p>
                <strong className="text-amber-400">Cơ chế bẫy:</strong> {ragResult.data?.trapMechanism}
              </p>
              <p className="text-slate-300 leading-relaxed">
                <strong className="text-emerald-400">Giải thích 4 bước:</strong>{' '}
                {ragResult.data?.detailedExplanation}
              </p>
              <div className="p-2.5 rounded-lg bg-slate-800 border border-slate-700 text-amber-300 font-medium">
                ⚡ <strong>Khẩu quyết 3 giây:</strong> {ragResult.data?.tacticalAction}
              </div>
              {ragResult.data?.communityTip && (
                <p className="text-indigo-300 text-[11px]">
                  💡 <strong>Đúc kết cộng đồng:</strong> {ragResult.data?.communityTip}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Control bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm kiếm bài học, mã lỗi (E1, TFNG...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl w-64 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Type Filter */}
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="text-xs px-3 py-1.5 border border-slate-200 rounded-xl bg-white focus:outline-none"
          >
            <option value="all">Tất cả dạng bài</option>
            <option value="TFNG">True / False / Not Given</option>
            <option value="MatchingHeading">Matching Headings</option>
            <option value="MCQ1">Multiple Choice</option>
            <option value="Summary">Summary Completion</option>
          </select>
        </div>

        <button
          onClick={() => setIsPosting(true)}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition"
        >
          <Plus className="w-4 h-4" /> Chia sẻ bài học của bạn
        </button>
      </div>

      {/* Post Modal */}
      {isPosting && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 relative animate-in fade-in zoom-in-95">
            <button
              onClick={() => setIsPosting(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-full"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-4">
              <h3 className="text-lg font-bold text-slate-900">Chia sẻ Kinh nghiệm Bắt Bẫy Thực Chiến</h3>
              <p className="text-xs text-slate-500">
                Bài viết của bạn sẽ được hiển thị công khai và được AI RAG sử dụng làm tài liệu tham khảo.
              </p>
            </div>

            <form onSubmit={handleCreatePost} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tiêu đề bài học</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Cách xử lý đoạn văn chứa 2 quan điểm trái chiều"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dạng bài</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="TFNG">True / False / Not Given</option>
                    <option value="MatchingHeading">Matching Headings</option>
                    <option value="MCQ1">Multiple Choice</option>
                    <option value="Summary">Summary Completion</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã bẫy liên quan</label>
                  <input
                    type="text"
                    placeholder="E1, E7, E13..."
                    value={newErrorCode}
                    onChange={(e) => setNewErrorCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono uppercase focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nội dung bài học & Cách giải quyết</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Kinh nghiệm cụ thể khi làm đề Cambridge, dấu hiệu nhận biết bẫy, khẩu quyết phản xạ..."
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Thẻ phân loại (ngăn cách bằng dấu phẩy)</label>
                <input
                  type="text"
                  placeholder="TFNG, Cam 18, Paraphrase, Bẫy đảo ngữ"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsPosting(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Đang đăng...' : 'Đăng bài chia sẻ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Posts Feed */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredPosts.map((post) => (
          <div
            key={post.id}
            className="p-5 rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 transition shadow-2xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center justify-center">
                    {post.authorName.charAt(0)}
                  </div>
                  <span className="text-xs font-bold text-slate-800">{post.authorName}</span>
                  {post.isVerified && (
                    <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle className="w-3 h-3 text-emerald-600" /> Đã kiểm chứng
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 font-mono">
                  {new Date(post.createdAt).toLocaleDateString('vi-VN')}
                </span>
              </div>

              <h4 className="text-sm font-bold text-slate-900 mb-1.5 leading-snug">{post.title}</h4>
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line mb-3">
                {post.content}
              </p>

              {/* Tags */}
              <div className="flex flex-wrap gap-1.5 mb-3">
                {post.tags?.map((t, idx) => (
                  <span
                    key={idx}
                    className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span className="text-[11px] font-mono text-indigo-600 font-semibold">
                Mã bẫy: {post.targetErrorCode || 'Tất cả'}
              </span>

              <button
                onClick={() => handleUpvote(post)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  post.upvotedBy?.includes(user?.uid || '')
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                <span>{post.upvotes} hữu ích</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
