// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { billedGrams, compensationCapOf, countWords, expressFeeOf, fmtKg, jobDue, lineAmount, movingAverageCost, normalizeSearch, partialRequired, roleCan, splitDiscount, storageDaysOf, translate } from './index.ts';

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

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
