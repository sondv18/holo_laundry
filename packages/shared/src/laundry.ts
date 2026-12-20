// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ tiệm giặt là: bảng giá, nhân viên, máy giặt, hóa chất, ĐƠN GIẶT nhiều trạng thái, tem món, mẻ giặt,
// sự cố và bồi thường (docs/02-dac-ta.md). Tiền là số nguyên đồng, cân nặng là số nguyên gam, thời gian là mili-giây UTC.
// Trong mã nguồn "job" là một đơn giặt (bảng jobs), giữ tên của khuôn HOLO Repair.
import { z } from 'zod';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const id = z.string().min(1).max(64);
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);
const clientKey = z.string().min(8).max(64);

// ---------- bảng giá dịch vụ và hoa hồng nhân viên
export const COMMISSION_KINDS = ['percent', 'fixed'] as const;
export type CommissionKind = (typeof COMMISSION_KINDS)[number];

/** Loại dịch vụ: dùng để phân mẻ giặt theo loại (BR-14). */
export const SERVICE_KINDS = ['wash_dry', 'dry_clean', 'iron', 'stain', 'other'] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];
export const SERVICE_KIND_LABELS: Record<ServiceKind, string> = {
  wash_dry: 'Giặt sấy',
  dry_clean: 'Giặt khô',
  iron: 'Là (ủi)',
  stain: 'Tẩy vết',
  other: 'Khác',
};
/** Đơn vị tính: theo cân (giá mỗi kg) hoặc theo món (giá mỗi món) (BR-04). */
export const SERVICE_UNITS = ['kg', 'item'] as const;
export type ServiceUnit = (typeof SERVICE_UNITS)[number];
export const SERVICE_UNIT_LABELS: Record<ServiceUnit, string> = { kg: 'Theo kg', item: 'Theo món' };

export const ServiceInput = z.object({
  name: str(120).min(1, 'Nhập tên dịch vụ'),
  groupName: str(60).default(''),
  kind: z.enum(SERVICE_KINDS).default('wash_dry'),
  unit: z.enum(SERVICE_UNITS).default('kg'),
  /** Giá mỗi kg (unit = kg) hoặc mỗi món (unit = item). */
  price: money,
  /** Cân tối thiểu tính tiền, gam (chỉ dịch vụ theo kg; 0 = không có) (BR-04). */
  minWeightG: z.number().int().min(0).max(100_000).default(0),
  /** Thời gian làm thường, giờ (gợi ý giờ hẹn trả). */
  turnaroundHours: z.number().int().min(0).max(720).default(24),
  /** Hoa hồng cho nhân viên phụ trách: phần trăm trên tiền sau giảm giá, hoặc số tiền cố định mỗi đơn vị (BR-22). */
  commissionKind: z.enum(COMMISSION_KINDS).default('percent'),
  commissionValue: money.default(0),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface ServiceDto extends z.infer<typeof ServiceInput> {
  id: string;
}

// ---------- nhân viên
export const StaffInput = z.object({
  name: str(80).min(1, 'Nhập tên nhân viên'),
  phone: str(30).default(''),
  /** Tài khoản đăng nhập của chính nhân viên (không bắt buộc): để thấy việc của mình, tiền công của mình. */
  userId: optId,
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
  /** Nhân viên giặt: được phân phụ trách đơn, có hoa hồng. Không phải: chỉ để tính lương cứng. */
  isTech: z.boolean().default(true),
});
export interface StaffDto extends z.infer<typeof StaffInput> {
  id: string;
}

// ---------- máy giặt, máy sấy
export const MachineInput = z.object({
  name: str(80).min(1, 'Nhập tên máy'),
  kind: z.enum(SERVICE_KINDS).default('wash_dry'),
  /** Công suất mỗi mẻ, kg (BR-14). */
  capacityKg: z.number().int().min(1).max(1000),
  active: z.boolean().default(true),
});
export interface MachineDto extends z.infer<typeof MachineInput> {
  id: string;
  /** Mẻ đang chạy trên máy (nếu có). */
  runningBatch: string | null;
}

// ---------- hóa chất, vật tư (bột giặt, nước xả, chất tẩy, túi, móc)
export const SupplyInput = z.object({
  sku: str(40).default(''),
  name: str(160).min(1, 'Nhập tên hóa chất, vật tư'),
  unit: str(20).default('ml'),
  minStock: z.number().int().min(0).max(100_000_000).default(0),
  active: z.boolean().default(true),
});
export interface SupplyDto extends z.infer<typeof SupplyInput> {
  id: string;
  stock: number;
  /** Giá vốn bình quân hiện tại cho một đơn vị (BR-15). */
  cost: number;
}
export const StockInInput = z.object({
  clientKey,
  supplyId: id,
  qty: z.number().int().min(1).max(100_000_000),
  unitCost: money,
  supplier: str(120).default(''),
  note: str(300).default(''),
});
export const StockAdjustInput = z.object({
  supplyId: id,
  /** Số lượng thực tế sau kiểm kê. */
  counted: z.number().int().min(0).max(100_000_000),
  reason: str(300).min(1, 'Nhập lý do điều chỉnh'),
});
export type StockMoveKind = 'in' | 'use' | 'adjust';
export interface StockMoveDto {
  id: string;
  supplyId: string;
  supplyName: string;
  kind: StockMoveKind;
  qty: number;
  unitCost: number;
  batchId: string | null;
  batchCode: string | null;
  note: string;
  by: string | null;
  at: number;
}

// ---------- đơn giặt
export const JOB_STATUSES = ['received', 'washing', 'drying', 'ironing', 'checking', 'packing', 'ready', 'delivered', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  received: 'Đã nhận',
  washing: 'Đang giặt',
  drying: 'Đang sấy',
  ironing: 'Đang là',
  checking: 'Kiểm tra',
  packing: 'Đóng gói',
  ready: 'Chờ trả',
  delivered: 'Đã trả',
  cancelled: 'Đã hủy',
};
export const JOB_STATUS_COLORS: Record<JobStatus, string> = {
  received: 'slate',
  washing: 'blue',
  drying: 'amber',
  ironing: 'violet',
  checking: 'teal',
  packing: 'blue',
  ready: 'emerald',
  delivered: 'slate',
  cancelled: 'red',
};
/** Đơn còn ở tiệm (chưa trả hết, chưa hủy). */
export const OPEN_STATUSES: JobStatus[] = ['received', 'washing', 'drying', 'ironing', 'checking', 'packing', 'ready'];
/** Đơn đang làm (trước Chờ trả): dùng cho trễ hẹn (BR-11). */
export const WORK_STATUSES: JobStatus[] = ['received', 'washing', 'drying', 'ironing', 'checking', 'packing'];
export const isFinal = (s: JobStatus) => s === 'delivered' || s === 'cancelled';

/**
 * Chuyển trạng thái bằng tay (BR-08). Đồ chỉ là thì đi thẳng Đã nhận → Đang là; đồ chỉ tẩy, kiểm thì → Kiểm tra.
 * Quay về Đang giặt từ Kiểm tra hoặc Chờ trả là GIẶT LẠI, bắt buộc lý do (BR-10).
 * Trả đồ → delivered; hủy → cancelled: thao tác riêng.
 */
export const JOB_FLOW: Record<JobStatus, JobStatus[]> = {
  received: ['washing', 'ironing', 'checking'],
  washing: ['drying'],
  drying: ['ironing', 'checking'],
  ironing: ['checking'],
  checking: ['packing', 'ironing', 'washing'],
  packing: ['ready'],
  ready: ['washing', 'checking'],
  delivered: [],
  cancelled: [],
};
/** Chuyển ngược về giặt: tính là giặt lại (BR-10). */
export const isRewash = (from: JobStatus, to: JobStatus) => to === 'washing' && (from === 'checking' || from === 'ready');

export const PAY_METHODS = ['cash', 'transfer', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };

export const NOTIFY_CHANNELS = ['phone', 'message', 'zalo'] as const;
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number];
export const NOTIFY_CHANNEL_LABELS: Record<NotifyChannel, string> = { phone: 'Gọi điện', message: 'Tin nhắn', zalo: 'Zalo' };

export const DELIVERY_MODES = ['pickup', 'home'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];
export const DELIVERY_MODE_LABELS: Record<DeliveryMode, string> = { pickup: 'Khách đến lấy', home: 'Giao tận nhà' };

/** Dòng tiền của đơn: theo kg (qty là gam), theo món (qty là số món), phụ phí tự nhập (qty là số lần). */
export const LINE_KINDS = ['kg', 'item', 'fee'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

export const LineInput = z.object({
  kind: z.enum(LINE_KINDS),
  serviceId: optId,
  /** Tên tự nhập: bắt buộc với phụ phí (giao tận nhà, tẩy thêm…). */
  name: str(160).default(''),
  /** Gam với dòng kg, số món với dòng món, số lần với phụ phí. */
  qty: z.number().int().min(1).max(1_000_000),
  /** Giá mỗi kg / mỗi món; bỏ trống = giá bảng giá. Khác bảng giá cần quyền sửa giá (BR-04). */
  price: money.optional(),
});

export const ITEM_KINDS = ['bag', 'piece'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const ITEM_KIND_LABELS: Record<ItemKind, string> = { bag: 'Túi', piece: 'Món' };
export type ItemState = 'in_shop' | 'delivered' | 'lost';
export const ITEM_STATE_LABELS: Record<ItemState, string> = { in_shop: 'Ở tiệm', delivered: 'Đã trả', lost: 'Thất lạc' };

/** Một tem: một túi đồ (nhiều món) hoặc một món lẻ (áo vest, chăn, giày) (BR-07). */
export const ItemInput = z.object({
  kind: z.enum(ITEM_KINDS).default('bag'),
  /** Dòng dịch vụ của món này (vị trí trong mảng lines). */
  lineIndex: z.number().int().min(0).max(59).nullish(),
  description: str(160).default(''),
  /** Số món trong túi (đếm lúc nhận); món lẻ là 1. */
  pieces: z.number().int().min(1).max(500).default(1),
  /** Cân của túi, gam (để xếp mẻ theo công suất máy). */
  weightG: z.number().int().min(0).max(100_000).default(0),
  material: str(80).default(''),
  color: str(60).default(''),
  stains: str(200).default(''),
  condition: str(300).default(''),
});

const promised = z.number().int().min(0).nullish().transform((v) => v || null);

export const JobCreateInput = z.object({
  /** Chống tạo trùng khi bấm hai lần hoặc mạng gửi lại (BR-03). */
  clientKey,
  customerId: optId,
  customerName: str(80).default(''),
  customerPhone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  lines: z.array(LineInput).min(1, 'Thêm ít nhất một dịch vụ').max(40),
  items: z.array(ItemInput).min(1, 'Thêm ít nhất một túi hoặc món').max(60),
  /** Giặt nhanh: phụ thu theo Cài đặt (BR-06). */
  express: z.boolean().default(false),
  deliveryMode: z.enum(DELIVERY_MODES).default('pickup'),
  deliveryAddress: str(300).default(''),
  note: str(500).default(''),
  promisedAt: promised,
  techStaffId: optId,
  /** Cọc lúc nhận đồ (không bắt buộc) (BR-17). */
  deposit: z.object({ method: z.enum(PAY_METHODS), amount: money }).nullish(),
});
export const JobEditInput = z.object({
  customerId: optId,
  customerName: str(80).default(''),
  customerPhone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  deliveryMode: z.enum(DELIVERY_MODES).default('pickup'),
  deliveryAddress: str(300).default(''),
  note: str(500).default(''),
  promisedAt: promised,
  reason: str(300).min(1, 'Nhập lý do sửa đơn'),
});
/** Sửa dòng dịch vụ (cân lại, thêm phụ phí…) khi chưa trả món nào; bắt buộc lý do (BR-09). */
export const LinesEditInput = z.object({
  lines: z.array(LineInput.extend({ id: optId })).min(1, 'Thêm ít nhất một dịch vụ').max(40),
  reason: str(300).min(1, 'Nhập lý do sửa dịch vụ'),
});
export const ItemAddInput = ItemInput.omit({ lineIndex: true }).extend({ lineId: optId, reason: str(300).min(1, 'Nhập lý do thêm món') });
export const DiscountInput = z.object({ discount: money, reason: str(300).default('') });
export const JobStatusInput = z.object({
  /** Trạng thái người dùng đang thấy: khác trạng thái thật thì báo xung đột (BR-08). */
  from: z.enum(JOB_STATUSES),
  to: z.enum(JOB_STATUSES),
  note: str(500).default(''),
});
export const AssignInput = z.object({ techStaffId: id, note: str(300).default('') });
export const NotifyInput = z.object({ channel: z.enum(NOTIFY_CHANNELS), note: str(300).default('') });
export const PaymentInput = z.object({ clientKey, method: z.enum(PAY_METHODS), amount: money.min(1, 'Nhập số tiền'), note: str(300).default('') });
export const RefundInput = z.object({ clientKey, method: z.enum(PAY_METHODS), amount: money.min(1, 'Nhập số tiền'), reason: str(300).min(1, 'Nhập lý do hoàn tiền') });
export const DeliverInput = z.object({
  clientKey,
  from: z.literal('ready'),
  /** Món / túi giao lần này (trả từng phần) (BR-16). */
  itemIds: z.array(id).max(60).default([]),
  /** Tổng số món đếm được lúc trả, phải khớp số món lúc nhận của các tem đã chọn. */
  countedPieces: z.number().int().min(0).max(30000),
  payments: z.array(z.object({ method: z.enum(PAY_METHODS), amount: money })).max(3).default([]),
  /** Khách trả trước nhiều hơn số phải trả: hoàn lại bằng hình thức này. */
  refundMethod: z.enum(PAY_METHODS).default('cash'),
  /** Trả hết đồ khi khách chưa trả đủ: ghi công nợ (quyền sửa giá, cần lý do) (BR-19). */
  allowDebt: z.boolean().default(false),
  receiverName: str(80).min(1, 'Nhập tên người nhận'),
  receiverPhone: str(20).default(''),
  note: str(300).default(''),
});
export const JobCancelInput = z.object({
  reason: str(300).min(1, 'Nhập lý do hủy đơn'),
  refundMethod: z.enum(PAY_METHODS).default('cash'),
});
export const NoteInput = z.object({ note: str(1000).min(1, 'Nhập ghi chú') });
export const PHOTO_KINDS = ['intake', 'incident', 'delivery'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const PhotoInput = z.object({
  kind: z.enum(PHOTO_KINDS).default('intake'),
  /** data:image/jpeg;base64,… đã thu nhỏ ở máy khách (BR-05). */
  dataUrl: z.string().max(2_200_000),
  caption: str(120).default(''),
});

// ---------- sự cố, bồi thường (BR-23, BR-24)
export const INCIDENT_KINDS = ['lost', 'damaged', 'other'] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];
export const INCIDENT_KIND_LABELS: Record<IncidentKind, string> = { lost: 'Thất lạc', damaged: 'Hư hỏng', other: 'Khác (phai màu, co rút…)' };
export type IncidentStatus = 'pending' | 'approved' | 'rejected';
export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' };
export const IncidentInput = z.object({
  itemId: id,
  kind: z.enum(INCIDENT_KINDS),
  description: str(500).min(1, 'Mô tả sự cố'),
  /** Số tiền đề xuất bồi thường, không vượt giới hạn (BR-23). */
  amount: money.default(0),
});
export const IncidentDecideInput = z.object({
  clientKey,
  approve: z.boolean(),
  /** Duyệt được sửa số tiền (vẫn trong giới hạn). */
  amount: money.optional(),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
});

// ---------- mẻ giặt (BR-14, BR-15)
export const BatchCreateInput = z.object({
  clientKey,
  kind: z.enum(SERVICE_KINDS).default('wash_dry'),
  machineId: optId,
  itemIds: z.array(id).min(1, 'Chọn túi, món cho mẻ').max(200),
  note: str(300).default(''),
});
export const BatchUseInput = z.object({ clientKey, supplyId: id, qty: z.number().int().min(1).max(1_000_000) });
export type BatchStatus = 'running' | 'done';
export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = { running: 'Đang chạy', done: 'Xong' };
export interface BatchDto {
  id: string;
  code: string;
  kind: ServiceKind;
  machineId: string | null;
  machineName: string;
  capacityKg: number | null;
  status: BatchStatus;
  note: string;
  loadG: number;
  pieces: number;
  items: { id: string; tag: string; jobId: string; jobCode: string; customerName: string; description: string; pieces: number; weightG: number }[];
  supplies: { supplyId: string; name: string; unit: string; qty: number; cost: number }[];
  startedAt: number;
  finishedAt: number | null;
  by: string | null;
}
/** Túi, món đang ở tiệm có thể xếp vào mẻ mới. */
export interface BatchCandidateDto {
  id: string;
  tag: string;
  jobId: string;
  jobCode: string;
  jobStatus: JobStatus;
  express: boolean;
  customerName: string;
  description: string;
  serviceKind: ServiceKind | null;
  pieces: number;
  weightG: number;
  promisedAt: number | null;
}

export const JOB_FILTERS = ['open', 'mine', 'overdue', 'ready', 'abandoned', 'debt', 'incident', 'done', 'cancelled', 'all'] as const;
export type JobFilter = (typeof JOB_FILTERS)[number];
export const JobListQuery = z.object({
  q: str(80).default(''),
  filter: z.enum(JOB_FILTERS).default('open'),
  status: z.enum(JOB_STATUSES).optional(),
  tech: z.string().max(64).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export interface JobLineDto {
  id: string;
  kind: LineKind;
  serviceId: string | null;
  serviceKind: ServiceKind | null;
  name: string;
  qty: number;
  /** Số tính tiền: gam sau cân tối thiểu (dòng kg), bằng qty với dòng khác. */
  billedQty: number;
  price: number;
  amount: number;
  commission: number;
}
export interface JobItemDto {
  id: string;
  seq: number;
  /** Mã tem in trên túi / món: mã đơn + số thứ tự. */
  tag: string;
  kind: ItemKind;
  lineId: string | null;
  lineName: string;
  description: string;
  pieces: number;
  weightG: number;
  material: string;
  color: string;
  stains: string;
  condition: string;
  state: ItemState;
  deliveredAt: number | null;
  /** Mẻ giặt đã qua (theo thứ tự), mẻ đang chạy nếu có. */
  batches: { id: string; code: string; status: BatchStatus }[];
  /** Giới hạn bồi thường của món (BR-23). */
  compensationCap: number;
}
export interface JobPaymentDto {
  id: string;
  kind: 'deposit' | 'payment' | 'refund' | 'compensation';
  method: PayMethod;
  amount: number;
  note: string;
  day: string;
  by: string | null;
  at: number;
}
export interface IncidentDto {
  id: string;
  itemId: string;
  itemTag: string;
  kind: IncidentKind;
  description: string;
  amount: number;
  cap: number;
  status: IncidentStatus;
  decisionNote: string;
  by: string | null;
  at: number;
  decidedBy: string | null;
  decidedAt: number | null;
}
export type JobEventKind =
  | 'create'
  | 'status'
  | 'rewash'
  | 'assign'
  | 'lines'
  | 'item'
  | 'discount'
  | 'batch'
  | 'notify'
  | 'payment'
  | 'refund'
  | 'deliver'
  | 'cancel'
  | 'edit'
  | 'note'
  | 'photo'
  | 'incident';
export interface JobEventDto {
  id: string;
  kind: JobEventKind;
  fromStatus: JobStatus | null;
  toStatus: JobStatus | null;
  note: string;
  by: string | null;
  at: number;
}
export interface JobListItemDto {
  id: string;
  code: string;
  status: JobStatus;
  customerName: string;
  customerPhone: string;
  /** Tóm tắt dịch vụ, ví dụ "Giặt sấy 4,2 kg · Giặt khô vest ×2". */
  summary: string;
  express: boolean;
  deliveryMode: DeliveryMode;
  pieces: number;
  deliveredPieces: number;
  techStaffId: string | null;
  techName: string;
  promisedAt: number | null;
  /** BR-11: quá hẹn mà đồ chưa xong. */
  overdue: boolean;
  /** BR-12: Chờ trả quá số ngày lưu miễn phí. */
  abandoned: boolean;
  due: number;
  paid: number;
  /** Còn nợ (đơn đã trả đồ mà chưa thu đủ) (BR-19). */
  debt: number;
  openIncidents: number;
  createdAt: number;
  statusAt: number;
  readyAt: number | null;
  deliveredAt: number | null;
}
export interface JobDto extends JobListItemDto {
  day: string;
  customerId: string;
  deliveryAddress: string;
  note: string;
  expressPct: number;
  subtotal: number;
  expressFee: number;
  storageFee: number;
  /** Số ngày quá hạn lưu (BR-12). */
  storageDays: number;
  discount: number;
  discountReason: string;
  balance: number;
  rewashCount: number;
  notifiedAt: number | null;
  receiverName: string;
  receiverPhone: string;
  cancelReason: string | null;
  createdBy: string | null;
  lines: JobLineDto[];
  items: JobItemDto[];
  payments: JobPaymentDto[];
  incidents: IncidentDto[];
  events: JobEventDto[];
  photos: { id: string; kind: PhotoKind; caption: string; at: number }[];
}
export interface JobCreateResultDto {
  job: JobDto;
  warnings: string[];
}

// ---------- công thức tiền (BR-04, BR-06, BR-12, BR-16)
/** Gam tính tiền của dòng kg: không dưới cân tối thiểu của dịch vụ. */
export function billedGrams(grams: number, minWeightG: number): number {
  return Math.max(grams, minWeightG);
}
/** Tiền một dòng: kg → làm tròn(giá/kg × gam / 1000); món, phụ phí → giá × số lượng. */
export function lineAmount(kind: LineKind, price: number, billedQty: number): number {
  return kind === 'kg' ? Math.round((price * billedQty) / 1000) : price * billedQty;
}
/** Phụ thu giặt nhanh: phần trăm trên tiền dịch vụ (không tính phụ phí). */
export function expressFeeOf(serviceAmount: number, pct: number): number {
  return Math.round((serviceAmount * pct) / 100);
}
/** Số ngày quá hạn lưu kể từ lúc đồ xong (BR-12). */
export function storageDaysOf(readyAt: number | null, now: number, graceDays: number): number {
  if (readyAt === null) return 0;
  return Math.max(0, Math.ceil((now - readyAt) / 86_400_000 - graceDays));
}
/** Tiền phải trả = dịch vụ + phụ phí + phụ thu nhanh + phí lưu − giảm giá. */
export function jobDue(subtotal: number, expressFee: number, storageFee: number, discount: number): number {
  return Math.max(0, subtotal + expressFee + storageFee - discount);
}
/** Trả từng phần: số tiền tối thiểu phải thu khi đã trả `delivered` trên tổng `total` món (BR-16). */
export function partialRequired(due: number, delivered: number, total: number): number {
  if (!total) return due;
  return Math.ceil((due * delivered) / total);
}
/** Giới hạn bồi thường một món (BR-23). */
export function compensationCapOf(itemValue: number, multiple: number, cap: number): number {
  return Math.min(itemValue * multiple, cap);
}
/** Hiển thị cân: 4200 → "4,2 kg". */
export function fmtKg(grams: number, lang: 'vi' | 'en' = 'vi'): string {
  const v = Math.round(grams / 100) / 10;
  return `${lang === 'en' ? String(v) : String(v).replace('.', ',')} kg`;
}

/** Ngày yyyy-mm-dd theo múi giờ (không phụ thuộc múi giờ của máy). */
export function dayOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** "07:30" → 450 phút trong ngày; sai dạng → null. */
export function minutesOfHHMM(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/**
 * Dời giờ hẹn trả vào giờ mở cửa (BR-06): đang mở thì giữ nguyên (tính cả phút đóng cửa),
 * đang đóng thì dời sang giờ mở cửa kế tiếp. Hỗ trợ tiệm mở qua đêm (đóng < mở, ví dụ 18:00–02:00).
 * Giờ mở = giờ đóng hoặc giờ sai dạng: coi như mở cả ngày.
 */
export function fitOpeningHours(ms: number, openTime: string, closeTime: string, timeZone?: string): number {
  const open = minutesOfHHMM(openTime);
  const close = minutesOfHHMM(closeTime);
  if (open === null || close === null || open === close) return ms;
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: timeZone || undefined, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms));
  const get = (k: string) => Number(p.find((x) => x.type === k)!.value);
  const now = get('hour') * 60 + get('minute');
  const isOpen = open < close ? now >= open && now <= close : now >= open || now <= close;
  if (isOpen) return ms;
  const wait = (open - now + 1440) % 1440;
  return ms - (ms % 60_000) + wait * 60_000;
}

/** "yyyy-mm-dd HH:MM" theo múi giờ (xuất Excel; không dùng toISOString vì là giờ UTC). */
export function dateTimeOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** Hoa hồng một dòng (BR-22): phần trăm trên tiền sau giảm giá, hoặc cố định mỗi đơn vị (kg tính theo kg làm tròn lên). */
export function lineCommission(kind: CommissionKind, value: number, amountAfterDiscount: number, units: number): number {
  return kind === 'percent' ? Math.round((amountAfterDiscount * Math.min(value, 100)) / 100) : value * units;
}

/** Chia giảm giá cho các dòng theo tỷ lệ tiền, tổng khớp từng đồng. */
export function splitDiscount(amounts: number[], discount: number): number[] {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (!total || !discount) return amounts.map(() => 0);
  const parts = amounts.map((a) => Math.floor((a * discount) / total));
  let rest = discount - parts.reduce((a, b) => a + b, 0);
  const order = amounts.map((a, i) => [a, i] as const).sort((x, y) => y[0] - x[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) {
    const i = order[k]![1];
    parts[i] = parts[i]! + 1;
  }
  return parts;
}

/** Giá vốn bình quân gia quyền sau khi nhập thêm (BR-15), làm tròn đồng. */
export function movingAverageCost(stock: number, cost: number, inQty: number, inCost: number): number {
  const base = Math.max(stock, 0);
  if (base + inQty <= 0) return inCost;
  return Math.round((base * cost + inQty * inCost) / (base + inQty));
}
