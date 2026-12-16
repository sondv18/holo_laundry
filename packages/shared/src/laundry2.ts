// SPDX-License-Identifier: GPL-3.0-or-later
// Khách hàng, thu chi, tiền công, báo cáo (docs/02-dac-ta.md mục 2.7–2.8). Tiền là số nguyên đồng.
import { z } from 'zod';
import { COMMISSION_KINDS, type CommissionKind, type JobStatus, type PayMethod, PAY_METHODS } from './laundry.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');

// ---------- khách hàng
export const CustomerInput = z.object({
  name: str(80).default(''),
  phone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  note: str(500).default(''),
});
export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  note: string;
  /** Số đơn giặt (không tính đơn hủy) và tổng tiền các đơn đã trả đồ. */
  visits: number;
  spent: number;
  lastVisitAt: number | null;
  createdAt: number;
}

// ---------- hoa hồng riêng theo nhân viên (TC-01)
export const StaffRatesInput = z.object({
  rates: z.array(z.object({ serviceId: z.string().min(1).max(64), kind: z.enum(COMMISSION_KINDS), value: money })).max(500),
});
export interface StaffRateDto {
  serviceId: string;
  kind: CommissionKind;
  value: number;
}

// ---------- thu chi
export const CASH_KINDS = ['in', 'out'] as const;
export type CashKind = (typeof CASH_KINDS)[number];
/** Nhóm gợi ý; người dùng gõ nhóm khác được. */
export const CASH_CATEGORIES: Record<CashKind, string[]> = {
  in: ['Bán túi giặt, móc', 'Thu khác'],
  out: ['Mặt bằng', 'Điện nước', 'Ga, củi sấy', 'Sửa máy giặt', 'Dụng cụ', 'Lương', 'Tạm ứng', 'Nộp ngân hàng', 'Chi khác'],
};
export const CashEntryInput = z.object({
  kind: z.enum(CASH_KINDS),
  category: str(60).min(1, 'Chọn nhóm thu chi'),
  amount: money.min(1, 'Nhập số tiền'),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
  day: day.optional(),
});
export interface CashEntryDto {
  id: string;
  day: string;
  kind: CashKind;
  category: string;
  amount: number;
  method: PayMethod;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export const CashCountInput = z.object({ day, counted: money, note: str(300).default('') });
export interface CashBookDto {
  day: string;
  /** Tồn đầu ngày = số kiểm két gần nhất trước ngày này (0 nếu chưa kiểm lần nào). */
  opening: number;
  openingFrom: string | null;
  /** Tiền mặt thu của đơn giặt (cọc, thu khi trả) trừ tiền mặt hoàn lại và bồi thường. */
  ticketCash: number;
  cashIn: number;
  cashOut: number;
  expected: number;
  count: { counted: number; expected: number; diff: number; note: string; by: string | null; at: number } | null;
  entries: CashEntryDto[];
  /** Ngoài tiền mặt: chuyển khoản, thẻ của đơn trong ngày (để đối chiếu sao kê). */
  ticketTransfer: number;
  ticketCard: number;
}

// ---------- tiền công
export const PAYROLL_KINDS = ['bonus', 'penalty', 'advance', 'salary'] as const;
export type PayrollKind = (typeof PAYROLL_KINDS)[number];
export const PAYROLL_KIND_LABELS: Record<PayrollKind, string> = { bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' };
/** Lương cứng mỗi tháng của nhân viên, áp dụng từ ngày `from`. Bảng tiền công chia theo số ngày của kỳ trong tháng. */
export const StaffSalaryInput = z.object({ amount: money, from: day });
export interface StaffSalaryDto {
  /** Mức đang áp dụng hôm nay (0 = không có lương cứng). */
  amount: number;
  history: { from: string; amount: number; by: string | null }[];
}

export const PayrollItemInput = z.object({
  staffId: z.string().min(1).max(64),
  day,
  kind: z.enum(PAYROLL_KINDS),
  amount: money.min(1, 'Nhập số tiền'),
  note: str(300).default(''),
});
export interface PayrollItemDto {
  id: string;
  staffId: string;
  staffName: string;
  day: string;
  kind: PayrollKind;
  amount: number;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export interface PayrollRowDto {
  staffId: string;
  name: string;
  /** Số đơn đã trả đồ mà nhân viên phụ trách. */
  jobs: number;
  /** Doanh thu các đơn nhân viên phụ trách, sau giảm giá. */
  revenue: number;
  commission: number;
  bonus: number;
  penalty: number;
  advance: number;
  salary: number;
  /** Còn nhận = hoa hồng + thưởng + lương cứng − phạt − tạm ứng. */
  net: number;
}
export interface PayrollDto {
  from: string;
  to: string;
  rows: PayrollRowDto[];
  total: Omit<PayrollRowDto, 'staffId' | 'name'>;
  items: PayrollItemDto[];
  /** Kỳ đã chốt giao với khoảng đang xem. */
  closed: PayrollPeriodDto[];
}
export const PeriodInput = z.object({ from: day, to: day }).refine((p) => p.from <= p.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export const ReopenInput = z.object({ reason: str(300).min(1, 'Nhập lý do mở chốt') });
export interface PayrollPeriodDto {
  id: string;
  from: string;
  to: string;
  status: 'closed' | 'reopened';
  closedBy: string | null;
  closedAt: number;
  reopenedBy: string | null;
  reopenedAt: number | null;
  reopenReason: string | null;
}

export function payrollNet(r: Pick<PayrollRowDto, 'commission' | 'bonus' | 'salary' | 'penalty' | 'advance'>): number {
  return r.commission + r.bonus + r.salary - r.penalty - r.advance;
}

// ---------- báo cáo (BR-26)
export interface ReportDto {
  from: string;
  to: string;
  /** Đơn nhận trong kỳ, đơn trả xong trong kỳ, đơn hủy trong kỳ. */
  received: number;
  delivered: number;
  cancelled: number;
  /** Cân và số món của đơn nhận trong kỳ. */
  receivedKgG: number;
  receivedPieces: number;
  /** Doanh thu = tiền phải trả của đơn trả xong trong kỳ (sau giảm giá). */
  revenue: number;
  kgRevenue: number;
  itemRevenue: number;
  feeRevenue: number;
  expressFees: number;
  storageFees: number;
  discount: number;
  /** Giá vốn hóa chất dùng cho mẻ trong kỳ. */
  suppliesCost: number;
  compensation: number;
  refunds: number;
  grossProfit: number;
  byMethod: Record<PayMethod, number>;
  byDay: { day: string; received: number; delivered: number; revenue: number; kgG: number }[];
  byTech: { staffId: string; name: string; jobs: number; revenue: number; commission: number }[];
  byService: { name: string; kind: string; unit: string; qty: number; amount: number }[];
  /** Thời gian làm trung bình, giờ: từ nhận đồ đến Chờ trả. */
  avgTurnaroundHours: number;
  onTimeRate: number | null;
  rewashes: number;
  incidents: { kind: string; count: number; amount: number }[];
  /** Mẻ giặt theo máy: số mẻ, tổng cân, tải trung bình so với công suất (%). */
  machines: { id: string; name: string; batches: number; loadG: number; avgLoadPct: number | null }[];
  lowStock: { id: string; name: string; stock: number; minStock: number; unit: string }[];
  wip: Record<JobStatus, number>;
  /** Đơn đang trễ hẹn, đơn quá hạn lưu, tổng công nợ đang có (tại thời điểm xem). */
  overdueNow: number;
  abandonedNow: number;
  debtNow: number;
  cash: { kind: CashKind; category: string; amount: number }[];
  cashIn: number;
  cashOut: number;
  commission: number;
  /** Lãi lỗ đơn giản = lãi gộp + thu khác − chi. */
  profit: number;
  newCustomers: number;
}
