// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { billedGrams, dateTimeOf, dayOf, compensationCapOf, countWords, expressFeeOf, fitOpeningHours, fmtKg, jobDue, lineAmount, movingAverageCost, normalizeSearch, partialRequired, roleCan, splitDiscount, storageDaysOf, translate } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Thay màn hình, pin zin')).toBe(5);
  });

  it('quyền theo vai trò (đặc tả mục 9)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'job.cancel')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('cashier', 'job.create')).toBe(true);
    expect(roleCan('cashier', 'job.work')).toBe(false);
    expect(roleCan('washer', 'job.deliver')).toBe(false);
    expect(roleCan('washer', 'supply.use')).toBe(true);
    expect(roleCan('washer', 'stock.manage')).toBe(false);
    expect(roleCan('cashier', 'incident.approve')).toBe(false);
    expect(roleCan('manager', 'incident.approve')).toBe(true);
  });

  it('BR-04 tính theo kg có cân tối thiểu; BR-06 phụ thu nhanh; BR-12 ngày lưu; BR-16 trả từng phần; BR-23 giới hạn bồi thường', () => {
    expect(billedGrams(2300, 3000)).toBe(3000);
    expect(billedGrams(4200, 3000)).toBe(4200);
    expect(lineAmount('kg', 25000, 4250)).toBe(106250);
    expect(lineAmount('kg', 25000, 4333)).toBe(108325);
    expect(lineAmount('item', 80000, 2)).toBe(160000);
    expect(expressFeeOf(105000, 50)).toBe(52500);
    expect(storageDaysOf(null, 10, 30)).toBe(0);
    expect(storageDaysOf(0, 30 * 86_400_000, 30)).toBe(0);
    expect(storageDaysOf(0, 30 * 86_400_000 + 1, 30)).toBe(1);
    expect(partialRequired(100001, 1, 3)).toBe(33334);
    expect(compensationCapOf(80000, 10, 1_000_000)).toBe(800000);
    expect(compensationCapOf(200000, 10, 1_000_000)).toBe(1_000_000);
    expect(fmtKg(4250)).toBe('4,3 kg');
  });

  it('BR-16 tiền phải trả; BR-15 giá vốn bình quân; chia giảm giá khớp từng đồng', () => {
    expect(jobDue(100000, 50000, 0, 0)).toBe(150000);
    expect(jobDue(100000, 0, 20000, 30000)).toBe(90000);
    expect(movingAverageCost(10, 100000, 10, 120000)).toBe(110000);
    expect(movingAverageCost(0, 0, 5, 90000)).toBe(90000);
    const s = splitDiscount([100000, 50000, 1], 10001);
    expect(s.reduce((a, b) => a + b, 0)).toBe(10001);
  });

  it('BR-06 hẹn trả dời vào giờ mở cửa (múi giờ của tiệm, kể cả mở qua đêm)', () => {
    const TZ = 'Asia/Ho_Chi_Minh';
    // giờ Việt Nam = UTC+7
    const vn = (d: number, h: number, m = 0, s = 0) => Date.UTC(2026, 11, d, h - 7, m, s);
    // tiệm 07:00–21:00
    expect(fitOpeningHours(vn(16, 10, 15), '07:00', '21:00', TZ)).toBe(vn(16, 10, 15));
    expect(fitOpeningHours(vn(16, 7), '07:00', '21:00', TZ)).toBe(vn(16, 7));
    expect(fitOpeningHours(vn(16, 21, 0, 30), '07:00', '21:00', TZ)).toBe(vn(16, 21, 0, 30));
    expect(fitOpeningHours(vn(16, 3, 0, 12), '07:00', '21:00', TZ)).toBe(vn(16, 7));
    expect(fitOpeningHours(vn(16, 6, 59), '07:00', '21:00', TZ)).toBe(vn(16, 7));
    expect(fitOpeningHours(vn(16, 21, 1), '07:00', '21:00', TZ)).toBe(vn(17, 7));
    expect(fitOpeningHours(vn(16, 23, 45), '07:00', '21:00', TZ)).toBe(vn(17, 7));
    // qua nửa đêm sang ngày mới, qua cuối tháng và cuối năm
    expect(fitOpeningHours(vn(31, 22, 30), '07:30', '20:00', TZ)).toBe(Date.UTC(2027, 0, 1, 0, 30));
    // tiệm mở qua đêm 18:00–02:00
    expect(fitOpeningHours(vn(16, 23), '18:00', '02:00', TZ)).toBe(vn(16, 23));
    expect(fitOpeningHours(vn(16, 1, 30), '18:00', '02:00', TZ)).toBe(vn(16, 1, 30));
    expect(fitOpeningHours(vn(16, 3), '18:00', '02:00', TZ)).toBe(vn(16, 18));
    expect(fitOpeningHours(vn(16, 17, 59), '18:00', '02:00', TZ)).toBe(vn(16, 18));
    // mở cả ngày hoặc giờ sai dạng: giữ nguyên
    expect(fitOpeningHours(vn(16, 3), '00:00', '00:00', TZ)).toBe(vn(16, 3));
    expect(fitOpeningHours(vn(16, 3), '', '21:00', TZ)).toBe(vn(16, 3));
    // múi giờ khác: 03:00 UTC ở tiệm theo giờ UTC
    expect(fitOpeningHours(Date.UTC(2026, 11, 16, 3), '07:00', '21:00', 'UTC')).toBe(Date.UTC(2026, 11, 16, 7));
  });

  it('ngày giờ xuất Excel theo múi giờ của tiệm, không theo UTC', () => {
    // 23:30 ngày 19/12 giờ UTC = 06:30 sáng 20/12 giờ Việt Nam
    const ms = Date.UTC(2026, 11, 19, 23, 30);
    expect(dayOf(ms, 'Asia/Ho_Chi_Minh')).toBe('2026-12-20');
    expect(dateTimeOf(ms, 'Asia/Ho_Chi_Minh')).toBe('2026-12-20 06:30');
    expect(dateTimeOf(ms, 'UTC')).toBe('2026-12-19 23:30');
    expect(dateTimeOf(Date.UTC(2026, 11, 19, 17, 0), 'Asia/Ho_Chi_Minh')).toBe('2026-12-20 00:00');
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
