import React from 'react';

type SkillMode = 'reading' | 'listening';

interface HomeViewProps {
  skill: SkillMode;
  tests: number;
  wrong: number;
  band: number | null;
  target: number;
  onGo: (tab: string) => void;
}

const ICON_PATHS = {
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  lib: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
  card: '<rect width="18" height="12" x="3" y="8" rx="2"/><path d="M6 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  road: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  go: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
};

const VIZ_PATHS = {
  list: '<rect x="0" y="4" width="120" height="14" rx="7" fill="currentColor" opacity=".18"/><rect x="0" y="26" width="92" height="14" rx="7" fill="currentColor" opacity=".12"/><rect x="0" y="48" width="104" height="14" rx="7" fill="currentColor" opacity=".18"/>',
  lib: '<g fill="currentColor"><rect x="0" y="6" width="28" height="56" rx="8" opacity=".16"/><rect x="36" y="18" width="28" height="44" rx="8" opacity=".24"/><rect x="72" y="0" width="28" height="62" rx="8" opacity=".12"/><circle cx="110" cy="52" r="8" opacity=".28"/></g>',
  card: '<g fill="currentColor"><rect x="14" y="2" width="84" height="54" rx="10" opacity=".14" transform="rotate(-8 56 29)"/><rect x="22" y="12" width="84" height="54" rx="10" opacity=".22" transform="rotate(5 64 39)"/></g>',
  chart: '<g fill="currentColor"><rect x="0" y="46" width="14" height="18" rx="4" opacity=".18"/><rect x="20" y="36" width="14" height="28" rx="4" opacity=".22"/><rect x="40" y="42" width="14" height="22" rx="4" opacity=".18"/><rect x="60" y="24" width="14" height="40" rx="4" opacity=".26"/><rect x="80" y="12" width="14" height="52" rx="4" opacity=".3"/><rect x="100" y="0" width="14" height="64" rx="4" opacity=".36"/></g>',
  road: '<path d="M4 56C30 56 30 20 58 20S92 52 116 12" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round" opacity=".5"/><circle cx="4" cy="56" r="5" fill="currentColor" opacity=".4"/><circle cx="58" cy="20" r="5" fill="currentColor" opacity=".5"/><circle cx="116" cy="12" r="6" fill="currentColor"/>',
};

const WAVE_PATHS = (() => {
  const paths: string[] = [];
  for (let i = 0; i < 7; i++) {
    const y = 70 + i * 34;
    const a = 14 + i * 3;
    let d = `M0 ${y}`;
    for (let k = 0; k < 16; k++) {
      d += (k ? ' T' : ` Q75 ${y - a} `) + (k ? 150 * (k + 1) : 150) + ' ' + y;
    }
    paths.push(d);
  }
  return paths;
})();

const HmIcon: React.FC<{ html: string; size?: number }> = ({ html, size = 20 }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="hm-i"
    dangerouslySetInnerHTML={{ __html: html }}
  />
);

/** Icon "Trang chủ" dùng cho thanh điều hướng, giống bản thiết kế v16. */
export const HomeNavIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    dangerouslySetInnerHTML={{
      __html: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1 1z"/>',
    }}
  />
);

export const HomeView: React.FC<HomeViewProps> = ({ skill, tests, wrong, band, target, onGo }) => {
  const isListening = skill === 'listening';
  const renderIcon = (name: keyof typeof ICON_PATHS, size = 22) => (
    <HmIcon html={ICON_PATHS[name]} size={size} />
  );

  const items = {
    list: {
      t: 'Danh Sách Đề',
      d: isListening
        ? 'Xem lại các đề Nghe đã lưu, lọc theo điểm và trạng thái.'
        : 'Mọi đề đã lưu cùng điểm số, ngày làm bài và bản nháp đang dở.',
      s: `${tests} đề đã lưu`,
      tab: 'list',
      k: 'list' as const,
      c: '#2f5fe8',
    },
    lib: {
      t: 'Thư Viện Câu Sai',
      d: 'Gom toàn bộ câu sai theo dạng bài và lỗi tư duy.',
      s: `${wrong} câu sai`,
      tab: 'library',
      k: 'lib' as const,
      c: '#e11d48',
    },
    fc: {
      t: 'Flashcard',
      d: 'Ôn lại câu sai bằng thẻ, lật để xem đáp án.',
      s: wrong > 0 ? `${wrong} thẻ sẵn sàng` : 'Chưa có thẻ',
      tab: isListening ? 'flashcards' : 'review',
      k: 'card' as const,
      c: '#d97706',
    },
    est: {
      t: isListening ? 'Thống Kê & Phân Tích' : 'Ước Lượng Điểm',
      d: isListening
        ? 'Xem điểm yếu từng Part và xu hướng tiến bộ.'
        : 'Quy đổi số câu đúng sang Band, xem còn thiếu bao nhiêu.',
      s: band ? `Band ${band.toFixed(1)}` : 'Chưa đủ dữ liệu',
      tab: isListening ? 'analytics' : 'estimator',
      k: 'chart' as const,
      c: '#0b8f64',
    },
    rd: {
      t: isListening ? 'Lộ Trình Audio Lab' : `Lộ Trình ${target.toFixed(1)}`,
      d: `Kế hoạch từng tuần để đi từ band hiện tại đến mục tiêu ${target.toFixed(1)}.`,
      s: `Mục tiêu ${target.toFixed(1)}`,
      tab: 'roadmap',
      k: 'road' as const,
      c: '#0891b2',
    },
  };

  const card = (key: keyof typeof items, cls: string) => {
    const o = items[key];
    return (
      <button
        key={key}
        type="button"
        className={`hm-card ${cls}`}
        style={{ '--c': o.c } as React.CSSProperties}
        onClick={() => onGo(o.tab)}
      >
        <span className="hm-top">
          <span className="hm-ico">{renderIcon(o.k)}</span>
          <span className="hm-chip">{o.s}</span>
        </span>
        <b className="hm-t">{o.t}</b>
        <span className="hm-d">{o.d}</span>
        <svg
          className="hm-viz"
          viewBox="0 0 120 64"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: VIZ_PATHS[o.k] }}
        />
        <span className="hm-cta">
          Mở phần này
          {renderIcon('go', 16)}
        </span>
      </button>
    );
  };

  const steps: Array<[string, string]> = [
    ['Quét & sửa đề', 'input'],
    ['Xem lại câu sai', 'library'],
    ['Ôn bằng flashcard', items.fc.tab],
    [isListening ? 'Xem thống kê' : 'Ước lượng Band', items.est.tab],
  ];

  return (
    <div className="hm-wrap">
      <section className={`hm-hero hm-hero-${skill}`}>
        <svg
          className="hm-waves"
          viewBox="0 0 2400 360"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {WAVE_PATHS.map((d, i) => (
            <path key={i} d={d} className={`hm-w hm-w${i % 3}`} style={{ opacity: 0.14 + i * 0.045 }} />
          ))}
        </svg>
        <div className="hm-hero-body">
          <span className="hm-kick">
            {renderIcon('flag', 14)}
            {isListening ? 'BẮT ĐẦU TỪ ĐÂY · LISTENING' : 'BẮT ĐẦU TỪ ĐÂY · READING'}
          </span>
          <h2 className="hm-h">{isListening ? 'Sửa & Quét Đề Nghe' : 'Sửa & Quét Đề'}</h2>
          <p className="hm-p">
            {isListening
              ? 'Dán transcript và ảnh câu sai, AI tự tách từng câu, gợi ý mã lỗi và bài học vàng để bạn sửa ngay.'
              : 'Dán bài đọc và ảnh câu sai, AI tự tách từng câu, vạch trần bẫy và gợi ý mã lỗi để bạn sửa ngay.'}
          </p>
          <div className="hm-actions">
            <button type="button" className="hm-btn" onClick={() => onGo('input')}>
              {renderIcon('scan', 18)}
              Bắt đầu quét đề
            </button>
            <button type="button" className="hm-btn hm-btn-ghost" onClick={() => onGo('list')}>
              Xem đề đã lưu
            </button>
          </div>
        </div>
        <div className="hm-stats">
          <div>
            <b>{tests}</b>
            <span>Đề đã lưu</span>
          </div>
          <div>
            <b>{wrong}</b>
            <span>Câu sai</span>
          </div>
          <div>
            <b>{band ? band.toFixed(1) : '–'}</b>
            <span>Band hiện tại</span>
          </div>
        </div>
      </section>

      <div className="hm-grid">
        {card('list', 'hm-list')}
        {card('lib', 'hm-lib')}
        {card('est', 'hm-est')}
        {card('fc', 'hm-fc')}
        {card('rd', 'hm-rd')}
        <section className="hm-card hm-guide">
          <b className="hm-t">Quy trình gợi ý</b>
          <span className="hm-d">Đi theo thứ tự này để mỗi đề đều biến thành điểm số.</span>
          <ol>
            {steps.map(([label, tab], i) => (
              <li key={i}>
                <button type="button" onClick={() => onGo(tab)}>
                  <i>{i + 1}</i>
                  <span>{label}</span>
                  {renderIcon('go', 15)}
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};

export default HomeView;
