import React from 'react';
import { ArrowRight, BarChart3, CalendarClock, List, PenLine, Route, Sparkles, Target } from 'lucide-react';
import { UserProfile, formatExamDate, getTargetBand } from '../../types';
import { WritingTest } from '../../writingTypes';

interface Props {
  tests: WritingTest[];
  profile?: UserProfile | null;
  onGo: (tab: string) => void;
}

const cardChip = (text: string) => <span className="hm-chip">{text}</span>;

export const WritingHomeView: React.FC<Props> = ({ tests, profile, onGo }) => {
  const targetBand = getTargetBand(profile);
  const draftCount = tests.filter((test) => test.isDraft).length;
  const latestBand = tests.find((test) => typeof test.band === 'number')?.band;
  const examDateLabel = profile?.examDate ? formatExamDate(profile.examDate) : 'Lộ trình';

  return (
    <div className="hm-wrap">
      <section className="hm-hero hm-hero-writing">
        <div className="hm-hero-body">
          <span className="hm-kick">
            <PenLine className="h-3.5 w-3.5" />
            BẮT ĐẦU TỪ ĐÂY · WRITING
          </span>
          <h2 className="hm-h">Chấm bài Writing</h2>
          <p className="hm-p">
            Chuẩn bị Task 1 &amp; Task 2, lưu bài theo từng đề và dùng bảng tiêu chí để ước lượng band
            trước khi bước vào lộ trình luyện viết.
          </p>
          <div className="hm-actions">
            <button type="button" className="hm-btn" onClick={() => onGo('writing-input')}>
              <PenLine className="h-[18px] w-[18px]" />
              Chấm bài Writing
            </button>
            <button
              type="button"
              className="hm-btn hm-btn-ghost"
              onClick={() => onGo('writing-list')}
            >
              Xem đề đã lưu
            </button>
          </div>
        </div>
        <div className="hm-stats">
          <div>
            <b>{tests.length}</b>
            <span>Bài đã lưu</span>
          </div>
          <div>
            <b>{draftCount}</b>
            <span>Bản nháp</span>
          </div>
          <div>
            <b>{typeof latestBand === 'number' ? latestBand.toFixed(1) : '–'}</b>
            <span>Band gần nhất</span>
          </div>
        </div>
      </section>

      <div className="hm-grid">
        <button
          type="button"
          className="hm-card hm-list"
          style={{ '--c': '#2f5fe8' } as React.CSSProperties}
          onClick={() => onGo('writing-input')}
        >
          <span className="hm-top">
            <span className="hm-ico">
              <PenLine className="h-[22px] w-[22px]" />
            </span>
            {cardChip('Task 1 & Task 2')}
          </span>
          <b className="hm-t">Chấm bài Writing</b>
          <span className="hm-d">
            Nhập đề Task 1 + ảnh số liệu, đề Task 2 + bài viết. Lưu bài và kiểm tra nhanh độ đầy đủ trước
            khi chấm.
          </span>
          <span className="hm-cta">
            Mở workspace
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          className="hm-card hm-lib"
          style={{ '--c': '#0b8f64' } as React.CSSProperties}
          onClick={() => onGo('writing-list')}
        >
          <span className="hm-top">
            <span className="hm-ico">
              <List className="h-[21px] w-[21px]" />
            </span>
            {cardChip(`${tests.length} bài`)}
          </span>
          <b className="hm-t">Danh Sách Đề</b>
          <span className="hm-d">Xem lại mọi bài Writing đã lưu, lọc theo trạng thái và mở lại để sửa.</span>
          <span className="hm-cta">
            Xem danh sách
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          className="hm-card hm-est"
          style={{ '--c': '#d97706' } as React.CSSProperties}
          onClick={() => onGo('writing-estimator')}
        >
          <span className="hm-top">
            <span className="hm-ico">
              <BarChart3 className="h-[21px] w-[21px]" />
            </span>
            {cardChip(`Mục tiêu ${targetBand.toFixed(1)}`)}
          </span>
          <b className="hm-t">Ước Lượng Điểm</b>
          <span className="hm-d">Tự đánh giá 4 tiêu chí cho Task 1 và Task 2, quy đổi ra band tổng.</span>
          <span className="hm-cta">
            Ước lượng band
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          className="hm-card hm-fc"
          style={{ '--c': '#0891b2' } as React.CSSProperties}
          onClick={() => onGo('writing-roadmap')}
        >
          <span className="hm-top">
            <span className="hm-ico">
              <Route className="h-[21px] w-[21px]" />
            </span>
            {cardChip(examDateLabel)}
          </span>
          <b className="hm-t">Lộ Trình Writing</b>
          <span className="hm-d">Kế hoạch theo tuần cho Task 1, Task 2 và 4 tiêu chí chấm thi.</span>
          <span className="hm-cta">
            Xem lộ trình
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>

        <section className="hm-card hm-rd" style={{ '--c': '#7c3aed' } as React.CSSProperties}>
          <span className="hm-top">
            <span className="hm-ico">
              <Target className="h-[22px] w-[22px]" />
            </span>
            {cardChip(`Mục tiêu ${targetBand.toFixed(1)}`)}
          </span>
          <b className="hm-t">Mục tiêu &amp; tiến độ</b>
          <span className="hm-d">
            {tests.length === 0
              ? 'Chưa có bài Writing nào. Lưu bài đầu tiên để bắt đầu theo dõi tiến bộ.'
              : `Đã lưu ${tests.length} bài, trong đó ${draftCount} bản nháp. ${
                  typeof latestBand === 'number'
                    ? `Band gần nhất ${latestBand.toFixed(1)}.`
                    : 'Chưa có band chấm tự động.'
                }`}
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="hm-guide-link"
              onClick={() => onGo('writing-roadmap')}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Xem kế hoạch tuần
            </button>
            <button
              type="button"
              className="hm-guide-link"
              onClick={() => onGo('writing-estimator')}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ước lượng band
            </button>
          </div>
        </section>

        <section className="hm-card hm-guide">
          <b className="hm-t">Quy trình gợi ý</b>
          <span className="hm-d">Đi theo thứ tự này để mỗi bài viết đều có mục tiêu rõ ràng.</span>
          <ol>
            {[
              ['Chuẩn bị đề Task 1 & Task 2', 'writing-input'],
              ['Lưu bài và kiểm tra độ đầy đủ', 'writing-input'],
              ['Tự đánh giá 4 tiêu chí', 'writing-estimator'],
              ['Đi theo lộ trình từng tuần', 'writing-roadmap'],
            ].map(([label, tab], index) => (
              <li key={label}>
                <button type="button" onClick={() => onGo(tab)}>
                  <i>{index + 1}</i>
                  <span>{label}</span>
                  <ArrowRight className="h-[15px] w-[15px]" />
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};

export default WritingHomeView;
