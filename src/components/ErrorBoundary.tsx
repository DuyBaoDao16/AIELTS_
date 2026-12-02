import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyHint =
        'Kết nối dữ liệu đang tạm gián đoạn. Vui lòng tải lại trang để tiếp tục.';
      if (this.state.errorMessage.includes('Quota exceeded')) {
        friendlyHint =
          'Hệ thống lưu trữ đã chạm giới hạn truy cập miễn phí trong ngày. Hạn mức sẽ tự khôi phục vào ngày mai.';
      } else if (this.state.errorMessage.includes('insufficient permissions')) {
        friendlyHint =
          'Phiên đăng nhập hiện tại không hợp lệ hoặc đã hết hạn. Vui lòng đăng xuất và đăng nhập lại.';
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-7 shadow-xs space-y-5">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Không thể tải dữ liệu</h2>
                <p className="text-xs text-slate-500">Vui lòng thử tải lại trang</p>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">{friendlyHint}</p>

            <details className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600">
              <summary className="font-semibold cursor-pointer text-slate-700">Chi tiết lỗi</summary>
              <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[11px] text-rose-700">
                {this.state.errorMessage}
              </pre>
            </details>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tải lại trang</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
