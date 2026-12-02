import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { CustomErrorDefinition } from '../types';
import {
  Tag,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Palette,
  Brain,
  Timer,
  BookOpen,
} from 'lucide-react';

const PRESET_COLORS = [
  '#ef4444', // Red
  '#f97316', // Orange
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
  '#6366f1', // Indigo
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#64748b', // Slate
];

interface Props {
  onSelectErrorCode?: (code: string) => void;
}

export const CustomErrorCodeManager: React.FC<Props> = ({ onSelectErrorCode }) => {
  const { user, customErrorCodes, addCustomErrorCode, deleteCustomErrorCode } = useAuth();
  const [isAdding, setIsAdding] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [isSubjective, setIsSubjective] = useState(false);
  const [selectedColor, setSelectedColor] = useState(PRESET_COLORS[0]);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!user) {
      setErrorMsg('Vui lòng đăng nhập để lưu trữ mã lỗi cá nhân trên Cloud Firestore.');
      return;
    }

    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !name.trim()) {
      setErrorMsg('Vui lòng nhập Mã viết tắt và Tên lỗi.');
      return;
    }

    if (customErrorCodes.some((c) => c.code === cleanCode)) {
      setErrorMsg(`Mã lỗi "${cleanCode}" đã tồn tại trong danh sách của bạn.`);
      return;
    }

    try {
      setIsSaving(true);
      await addCustomErrorCode({
        code: cleanCode,
        name: name.trim(),
        desc: desc.trim(),
        isSubjective,
        color: selectedColor,
      });

      setSuccessMsg(`Đã thêm mã lỗi "${cleanCode}" thành công! Mã này sẽ xuất hiện ngay trong bảng chọn câu sai.`);
      setCode('');
      setName('');
      setDesc('');
      setIsAdding(false);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg('Lỗi khi thêm mã lỗi: ' + (err.message || err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string, codeName: string) => {
    if (window.confirm(`Bạn có chắc muốn xóa mã lỗi cá nhân [${codeName}]?`)) {
      try {
        await deleteCustomErrorCode(id);
      } catch (err: any) {
        alert('Lỗi khi xóa mã: ' + err.message);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner Intro */}
      <div className="bg-gradient-to-r from-indigo-900 via-slate-900 to-purple-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-semibold mb-3">
            <Tag className="w-3.5 h-3.5" />
            Cá Nhân Hóa Bảng Mã Lỗi (Sub-collection)
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Bộ Mã Bẫy Riêng Của Bạn
          </h2>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Mỗi thí sinh có một "điểm mù" tâm lý và tư duy khác nhau (ví dụ: bối rối khi gặp bài Passage 3 dài 1000 từ, vội vã 5 phút cuối, hoặc thói quen dịch từng từ thay vì đọc cụm).
            Hệ thống cho phép bạn tạo các mã bẫy riêng và lưu thẳng vào Firestore, tự động tích hợp vào trình sửa đề.
          </p>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 shadow-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 shadow-xs">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-600" />
              Mã Lỗi Đang Kích Hoạt ({customErrorCodes.length} mã cá nhân)
            </h3>
            <p className="text-xs text-slate-500">
              Các mã này tự động nối tiếp với bộ chuẩn E1–E12 khi bạn sửa bài thi.
            </p>
          </div>

          <button
            onClick={() => setIsAdding(!isAdding)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            {isAdding ? 'Đóng bảng thêm' : 'Tạo mã lỗi mới'}
          </button>
        </div>

        {/* Add Form */}
        {isAdding && (
          <form onSubmit={handleSubmit} className="mt-6 p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <h4 className="text-xs font-bold uppercase text-slate-700 tracking-wider flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-indigo-600" />
              Định nghĩa mã bẫy mới
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mã viết tắt (VD: E13, TIME1, VOCAB2)
                </label>
                <input
                  type="text"
                  required
                  placeholder="E13"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-xs font-mono font-bold uppercase border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên bẫy / Tên hiện tượng sai
                </label>
                <input
                  type="text"
                  required
                  placeholder="Mất tập trung vì đoạn quá dài và nhiều số liệu"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dấu hiệu nhận biết & Biện pháp tự nhắc nhở
              </label>
              <textarea
                placeholder="Khi thấy bài có nhiều tên khoa học Latin, mắt hay đảo nhanh dẫn đến bỏ sót chi tiết then chốt..."
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200/60">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600 font-medium">Màu sắc:</span>
                <div className="flex items-center gap-1.5">
                  {PRESET_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setSelectedColor(col)}
                      style={{ backgroundColor: col }}
                      className={`w-5 h-5 rounded-full border-2 transition ${
                        selectedColor === col ? 'scale-125 border-slate-900 shadow-sm' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isSubjective}
                  onChange={(e) => setIsSubjective(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span>Lỗi tâm lý / Quản lý thời gian (Chủ quan)</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-sm disabled:opacity-50"
                >
                  {isSaving ? 'Đang lưu...' : 'Lưu vào Firestore'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* List of Custom Codes */}
        <div className="mt-6">
          {!user ? (
            <div className="text-center py-8 px-4 rounded-2xl bg-amber-50/60 border border-amber-200/70 text-amber-800 text-xs">
              <AlertCircle className="w-6 h-6 mx-auto mb-2 text-amber-600" />
              <p className="font-semibold">Chưa đăng nhập tài khoản Cloud.</p>
              <p className="text-amber-700 mt-1">
                Hãy nhấn nút "Đăng nhập" ở thanh Header để kích hoạt lưu trữ đám mây và tạo các mã lỗi cá nhân.
              </p>
            </div>
          ) : customErrorCodes.length === 0 ? (
            <div className="text-center py-10 px-4 rounded-2xl border-2 border-dashed border-slate-200 text-slate-500 text-xs">
              <Tag className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-60" />
              <p className="font-semibold text-slate-700">Bạn chưa tạo mã lỗi cá nhân nào.</p>
              <p className="text-slate-400 mt-1 max-w-md mx-auto">
                Bên cạnh 12 mã chuẩn E1–E12 của Cambridge, bạn có thể tự tạo mã ví dụ "E13: Đọc lướt bỏ qua từ phủ định" hoặc "M1: Mệt mỏi 15 phút cuối".
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {customErrorCodes.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition shadow-2xs flex items-start justify-between gap-3 group"
                >
                  <div className="flex items-start gap-3">
                    <span
                      style={{ backgroundColor: item.color }}
                      className="px-2.5 py-1 rounded-lg text-xs font-mono font-black text-white shrink-0 shadow-xs"
                    >
                      {item.code}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-slate-900">{item.name}</h4>
                        {item.isSubjective ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-purple-50 text-purple-700 font-medium border border-purple-200">
                            Tâm lý
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-50 text-blue-700 font-medium border border-blue-200">
                            Kỹ năng
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        {item.desc || 'Không có mô tả chi tiết'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {onSelectErrorCode && (
                      <button
                        onClick={() => onSelectErrorCode(item.code)}
                        className="p-1.5 text-xs text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                        title="Chọn mã này"
                      >
                        Chọn
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(item.id, item.code)}
                      className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition"
                      title="Xóa mã lỗi này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
