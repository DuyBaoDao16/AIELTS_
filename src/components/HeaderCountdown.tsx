import React, { useEffect, useState } from 'react';
import { Menu, Sun, Moon, Flame, Settings, LogOut } from 'lucide-react';
import { UserProfile, formatExamDate, getRequiredCorrectForBand, getTargetBand } from '../types';

interface Props {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  hasUnsaved: boolean;
  totalTests: number;
  totalWrongQuestions: number;
  skillMode?: 'reading' | 'listening';
  /** Giao diện sáng/tối, đồng bộ với <html data-theme>. */
  theme: 'light' | 'dark';
  onChangeTheme?: (theme: 'light' | 'dark') => void;
  profile?: UserProfile | null;
  /** Band được tính từ kết quả làm bài thực tế của tài khoản (nếu có). */
  currentBand?: number | null;
  onOpenSettings?: () => void;
  onLogout?: () => void | Promise<void>;
  onToggleSidebar?: () => void;
}

const READING_TABS: Record<string, string> = {
  input: 'Sửa & Quét Đề',
  list: 'Danh Sách Đề',
  library: 'Thư Viện Câu Sai',
  custom_errors: 'Mã Lỗi Riêng',
  review: 'Flashcard Ôn Tập',
  community: 'Cộng Đồng & Tiến Độ',
  estimator: 'Ước Lượng Điểm',
  roadmap: 'Lộ Trình Nước Rút',
};

const LISTENING_TABS: Record<string, string> = {
  input: 'Sửa & Quét Đề Nghe',
  list: 'Danh Sách Đề Nghe',
  library: 'Thư Viện Câu Sai',
  analytics: 'Thống Kê & Phân Tích Bẫy',
  roadmap: 'Lộ Trình Audio Lab',
  mindset: 'Luyện Tư Duy Nghe',
  flashcards: 'Flashcard Nghe',
  custom_errors: 'Mã Lỗi Riêng',
  community: 'Cộng Đồng & Tiến Độ',
};

export const HeaderCountdown: React.FC<Props> = ({
  activeTab,
  skillMode = 'reading',
  theme,
  onChangeTheme,
  profile,
  currentBand,
  onOpenSettings,
  onLogout,
  onToggleSidebar,
}) => {
  const examDate = profile?.examDate || '';
  const targetBand = getTargetBand(profile);
  const measuredBand = typeof currentBand === 'number' && currentBand > 0 ? currentBand : null;
  const declaredBand =
    typeof profile?.currentBand === 'number' && profile.currentBand > 0 ? profile.currentBand : null;
  const baselineBand = measuredBand ?? declaredBand;
  const requiredCorrect = getRequiredCorrectForBand(targetBand);
  const targetDate = examDate ? new Date(`${examDate.slice(0, 10)}T08:00:00`) : null;

  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0 });

  useEffect(() => {
    const calculateTime = () => {
      if (!targetDate || Number.isNaN(targetDate.getTime())) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0 });
        return;
      }
      const diff = targetDate.getTime() - Date.now();
      if (diff > 0) {
        setTimeLeft({
          days: Math.floor(diff / 86_400_000),
          hours: Math.floor((diff / 3_600_000) % 24),
          minutes: Math.floor((diff / 60_000) % 60),
        });
      } else {
        setTimeLeft({ days: 0, hours: 0, minutes: 0 });
      }
    };
    calculateTime();
    const interval = setInterval(calculateTime, 60_000);
    return () => clearInterval(interval);
  }, [examDate]);

  const labels = skillMode === 'reading' ? READING_TABS : LISTENING_TABS;
  const title = labels[activeTab] || (skillMode === 'reading' ? 'Sửa & Quét Đề' : 'Sửa & Quét Đề Nghe');
  const subtitle =
    skillMode === 'reading'
      ? 'Chẩn đoán bẫy · Mã lỗi riêng · Ước lượng Band · Lộ trình cá nhân'
      : 'Phản biện phủ đầu · Audio Lab · Lộ trình cá nhân';
  const displayName = profile?.displayName || profile?.email?.split('@')[0] || 'Học viên';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'A';

  return (
    <header className="dash-mh">
      <button
        type="button"
        className="dash-burger"
        onClick={onToggleSidebar}
        aria-label="Hiện menu"
        title="Hiện / ẩn menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      <div className="t">
        <h1 className="meta-in">{title}</h1>
        <p className="meta-in">{subtitle}</p>
      </div>

      <div className="dash-ctrl min">
        <div className="dash-cbody">
          <div className="dash-cg dash-goal-card">
            <div>
              <small>Mục tiêu cá nhân</small>
              <div className="dash-g2">
                <b>
                  {baselineBand ? baselineBand.toFixed(1) : '?'} → {targetBand ? targetBand.toFixed(1) : '?'}
                </b>
                <span>
                  {examDate
                    ? timeLeft.days > 0
                      ? `${timeLeft.days} ngày · ${formatExamDate(examDate)}`
                      : 'Đã đến ngày thi'
                    : 'Chưa đặt ngày thi'}
                </span>
              </div>
            </div>
            {onOpenSettings && (
              <button
                type="button"
                className="dash-ib"
                onClick={onOpenSettings}
                title="Cài đặt mục tiêu & ngày thi"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="dash-tg" role="group" aria-label="Chế độ giao diện">
            <button
              type="button"
              className={theme === 'light' ? 'on' : ''}
              onClick={() => onChangeTheme?.('light')}
              aria-label="Chế độ sáng"
              aria-pressed={theme === 'light'}
              title="Chế độ sáng"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              className={theme === 'dark' ? 'on' : ''}
              onClick={() => onChangeTheme?.('dark')}
              aria-label="Chế độ tối"
              aria-pressed={theme === 'dark'}
              title="Chế độ tối"
            >
              <Moon className="w-4 h-4" />
            </button>
          </div>

          <div className="dash-ur">
            <div className="dash-ui">
              <b title={profile?.email}>{displayName}</b>
              <small>
                <Flame className="w-3 h-3 text-amber-500" />
                Mục tiêu ≥ {requiredCorrect}/40
              </small>
            </div>
            {onLogout && (
              <button
                type="button"
                className="dash-ib"
                onClick={() => Promise.resolve(onLogout()).catch(() => {})}
                title="Đăng xuất"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        <span className="dash-av">{initial}</span>
      </div>
    </header>
  );
};
