import React, { useEffect, useState } from 'react';
import {
  X,
  Target,
  CalendarDays,
  Save,
  Loader2,
  UserRound,
  ShieldCheck,
  UploadCloud,
  Trash2,
  Database,
} from 'lucide-react';
import { hasLegacyLocalData, useAuth } from '../context/AuthContext';
import { UserProfile } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const BAND_OPTIONS = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];
export const ProfileSettingsModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const {
    user,
    profile,
    updateProfileSettings,
    importLegacyLocalData,
    clearImportedLegacyTests,
  } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [examDate, setExamDate] = useState('');
  const [targetBand, setTargetBand] = useState(8);
  const [saving, setSaving] = useState(false);
  const [dataBusy, setDataBusy] = useState(false);
  const [legacyAvailable, setLegacyAvailable] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !profile) return;
    setDisplayName(profile.displayName || '');
    setExamDate(profile.examDate || '');
    setTargetBand(profile.targetBand || 8);
    setLegacyAvailable(hasLegacyLocalData());
    setMessage(null);
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setMessage(null);
    try {
      const next: Partial<UserProfile> = {
        displayName: displayName.trim() || 'IELTS Candidate',
        examDate,
        targetBand,
        currentBand: profile?.currentBand,
      };
      await updateProfileSettings(next);
      setMessage('Đã lưu cài đặt cá nhân vào tài khoản của bạn.');
    } catch (err: any) {
      setMessage('Không thể lưu: ' + (err.message || 'Vui lòng thử lại'));
    } finally {
      setSaving(false);
    }
  };

  const handleImportLegacy = async () => {
    if (!window.confirm('Import dữ liệu localStorage cũ vào TÀI KHOẢN HIỆN TẠI? Tài khoản khác sẽ không bị ảnh hưởng.')) return;
    setDataBusy(true);
    setMessage(null);
    try {
      const result = await importLegacyLocalData();
      setLegacyAvailable(hasLegacyLocalData());
      if (result.reading + result.listening === 0) {
        setMessage('Không còn dữ liệu local nào để import.');
      } else {
        setMessage(
          `Đã import ${result.reading} đề Reading và ${result.listening} đề Listening vào tài khoản này. Dữ liệu gốc đã được xóa khỏi localStorage.`
        );
      }
    } catch (err: any) {
      setMessage('Không thể import: ' + (err.message || 'Vui lòng thử lại'));
    } finally {
      setDataBusy(false);
    }
  };

  const handleClearImported = async () => {
    if (!window.confirm('Xóa các đề từng được import/migrate trên tài khoản này? Đề do bạn tự tạo sẽ được giữ lại.')) return;
    setDataBusy(true);
    setMessage(null);
    try {
      const removed = await clearImportedLegacyTests();
      setMessage(
        removed > 0
          ? `Đã xóa ${removed} đề được import khỏi tài khoản này.`
          : 'Không có đề nào được import trên tài khoản này.'
      );
    } catch (err: any) {
      setMessage('Không thể xóa: ' + (err.message || 'Vui lòng thử lại'));
    } finally {
      setDataBusy(false);
    }
  };

  return (
    <div className="theme-modal fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="theme-modal-card bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto border border-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-1.5 rounded-full hover:bg-slate-100 transition"
          title="Đóng"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 to-emerald-500 text-white flex items-center justify-center shadow-md">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Mục Tiêu & Cài Đặt Cá Nhân</h2>
            <p className="text-xs text-slate-500">
              Áp dụng riêng cho tài khoản <strong className="text-slate-700">{user?.email}</strong>
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">Tên hiển thị</label>
            <div className="relative">
              <UserRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                placeholder="Tên của bạn"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Ngày thi dự kiến</label>
              <div className="relative">
                <CalendarDays className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Band mục tiêu chung</label>
              <select
                value={targetBand}
                onChange={(e) => setTargetBand(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
              >
                {BAND_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    Band {b.toFixed(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Mục tiêu, ngày thi, danh sách đề, thư viện câu sai, ước lượng điểm, lộ trình và flashcard
              đều được tính từ dữ liệu làm bài riêng của tài khoản này trên Firebase.
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-blue-600" />
              Dữ liệu làm bài của tài khoản
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed mb-3">
              Tài khoản mới luôn bắt đầu rỗng. Chỉ import dữ liệu cũ nếu bạn chắc chắn muốn chuyển
              đề đã làm ở chế độ local sang tài khoản đang đăng nhập.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleImportLegacy}
                disabled={dataBusy || !legacyAvailable}
                title={legacyAvailable ? 'Import đề cũ từ localStorage' : 'Không còn dữ liệu local để import'}
                className="px-3 py-2 rounded-xl text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 disabled:opacity-50"
              >
                {dataBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                Import dữ liệu cũ
              </button>
              <button
                type="button"
                onClick={handleClearImported}
                disabled={dataBusy}
                title="Xóa các đề từng được import/migrate, giữ đề do bạn tự tạo"
                className="px-3 py-2 rounded-xl text-[11px] font-bold bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 flex items-center gap-1.5 disabled:opacity-50"
              >
                {dataBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Xóa đề đã import nhầm
              </button>
            </div>
          </div>

          {message && (
            <div
              className={`text-xs p-3 rounded-xl border ${
                /^(Đã lưu|Đã import|Đã xóa|Không còn dữ liệu|Không có đề nào)/.test(message)
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {message}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Lưu mục tiêu
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
