// SPDX-License-Identifier: GPL-3.0-or-later
// ĐƠN GIẶT nhiều trạng thái (docs/02-dac-ta.md mục 2): nhận đồ (cân kg / đếm món, tem từng túi) → giặt → sấy → là →
// kiểm tra → đóng gói → chờ trả → trả từng phần / trả hết. Sự cố thất lạc, hư hỏng và bồi thường có duyệt.
// Mọi thay đổi ghi job_events (BR-09). Bảng tên "jobs" giữ theo khuôn HOLO Repair: một job là một đơn giặt.
import type { z } from 'zod';
import {
  JOB_FLOW,
  JOB_STATUS_LABELS,
  OPEN_STATUSES,
  WORK_STATUSES,
  billedGrams,
  compensationCapOf,
  expressFeeOf,
  fitOpeningHours,
  fmtKg,
  isFinal,
  isRewash,
  jobDue,
  lineAmount,
  lineCommission,
  partialRequired,
  roleCan,
  splitDiscount,
  storageDaysOf,
  type AssignInput,
  type DeliverInput,
  type DiscountInput,
  type IncidentDecideInput,
  type IncidentDto,
  type IncidentInput,
  type ItemAddInput,
  type JobCancelInput,
  type JobCreateInput,
  type JobCreateResultDto,
  type JobDto,
  type JobEditInput,
  type JobEventKind,
  type JobItemDto,
  type JobListItemDto,
  type JobListQuery,
  type JobStatus,
  type JobStatusInput,
  type LineInput,
  type LinesEditInput,
  type NoteInput,
  type NotifyInput,
  type PaymentInput,
  type PhotoInput,
  type RefundInput,
  type ShopDto,
} from '@laundry/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MAX_PHOTOS = 12;
const MAX_PHOTO_BYTES = 1_500_000;

// ---------- tiện ích
export function loadJob(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM jobs WHERE id = ?', id);
  if (!r) throw notFound('Đơn');
  return r;
}

/** BR-08: người dùng thao tác trên trạng thái cũ (máy khác vừa đổi) thì báo xung đột, không ghi đè. */
function expectStatus(job: Row, from: JobStatus): void {
  if (job.status !== from) throw conflict('STALE', `Đơn đang ở trạng thái ${JOB_STATUS_LABELS[job.status as JobStatus]}, tải lại để xem`);
}
function assertNotFinal(job: Row): void {
  if (job.status === 'delivered') throw conflict('DELIVERED', 'Đơn đã trả đồ, điều chỉnh bằng chứng từ hoàn tiền');
  if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
}

export function jobEvent(ctx: AppContext, actor: Actor, jobId: string, kind: JobEventKind, from: string | null, to: string | null, note = '', meta?: unknown): void {
  ctx.db.run(
    'INSERT INTO job_events(id, job_id, kind, from_status, to_status, note, meta_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    jobId,
    kind,
    from,
    to,
    note,
    meta === undefined ? null : JSON.stringify(meta),
    actor.userId,
    ctx.now(),
  );
}

export function setStatus(ctx: AppContext, actor: Actor, job: Row, to: JobStatus, kind: JobEventKind, note = '', meta?: unknown): void {
  const now = ctx.now();
  // Vào Chờ trả: bắt đầu tính ngày lưu (BR-12), xóa dấu đã báo khách; rời Chờ trả: bỏ mốc đồ xong
  const readyAt = to === 'ready' ? now : job.status === 'ready' ? null : job.ready_at;
  const notified = to === 'ready' || job.status === 'ready' ? null : job.notified_at;
  ctx.db.run('UPDATE jobs SET status = ?, status_at = ?, ready_at = ?, notified_at = ?, updated_by = ?, updated_at = ? WHERE id = ?', to, now, readyAt, notified, actor.userId, now, job.id);
  jobEvent(ctx, actor, job.id, kind, job.status, to, note, meta);
  job.status = to;
  job.ready_at = readyAt;
}

function sums(ctx: AppContext, jobId: string) {
  const s = ctx.db.get<Row>(
    `SELECT
      COALESCE((SELECT SUM(amount) FROM job_lines WHERE job_id = ?), 0) AS subtotal,
      COALESCE((SELECT SUM(amount) FROM job_lines WHERE job_id = ? AND kind <> 'fee'), 0) AS service,
      COALESCE((SELECT SUM(CASE WHEN kind = 'refund' THEN -amount WHEN kind = 'compensation' THEN 0 ELSE amount END) FROM job_payments WHERE job_id = ?), 0) AS paid`,
    jobId,
    jobId,
    jobId,
  )!;
  return { subtotal: s.subtotal as number, service: s.service as number, paid: s.paid as number };
}

/** Tiền của đơn lúc này: đã trả hết thì lấy số đã chốt, còn mở thì tính lại (phí lưu tăng theo ngày) (BR-12). */
function moneyOf(ctx: AppContext, job: Row, shop: ShopDto, s = sums(ctx, job.id as string)) {
  const expressFee = expressFeeOf(s.service, job.express_pct as number);
  const live = job.status === 'ready';
  const storageDays = live ? storageDaysOf(job.ready_at, ctx.now(), shop.storageGraceDays) : 0;
  const storageFee = job.status === 'delivered' ? (job.storage_fee as number) : storageDays * shop.storageFeePerDay;
  const due = job.status === 'delivered' ? (job.due as number) : job.status === 'cancelled' ? 0 : jobDue(s.subtotal, expressFee, storageFee, job.discount as number);
  return { ...s, expressFee, storageFee, storageDays, due, balance: due - s.paid };
}

function techStaff(ctx: AppContext, id: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
  if (!s) throw notFound('Nhân viên');
  if (!s.is_tech || !s.active) throw badRequest(`${s.name} không phải nhân viên giặt đang làm`);
  return s;
}

/** BR-02: mã đơn theo ngày của tiệm GL-yyMMdd-NNN. */
function nextCode(ctx: AppContext, day: string): string {
  const prefix = `GL-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  const last = ctx.db.get<Row>('SELECT code FROM jobs WHERE code LIKE ? ORDER BY code DESC LIMIT 1', prefix + '%');
  const n = last ? Number(String(last.code).slice(prefix.length)) + 1 : 1;
  return prefix + String(n).padStart(3, '0');
}
const tagOf = (code: string, seq: number) => `${code}-${String(seq).padStart(2, '0')}`;

const PAID_SQL = (alias: string) =>
  `COALESCE((SELECT SUM(CASE WHEN p.kind = 'refund' THEN -p.amount WHEN p.kind = 'compensation' THEN 0 ELSE p.amount END) FROM job_payments p WHERE p.job_id = ${alias}.id), 0)`;
const LIST_SQL = `SELECT j.*, c.name AS c_name, c.phone AS c_phone, s.name AS tech_name,
  COALESCE((SELECT SUM(amount) FROM job_lines l WHERE l.job_id = j.id), 0) AS subtotal,
  COALESCE((SELECT SUM(amount) FROM job_lines l WHERE l.job_id = j.id AND l.kind <> 'fee'), 0) AS service,
  (SELECT GROUP_CONCAT(l.kind || '|' || l.qty || '|' || l.name, char(30)) FROM job_lines l WHERE l.job_id = j.id) AS line_sum,
  COALESCE((SELECT SUM(pieces) FROM job_items i WHERE i.job_id = j.id AND i.state <> 'lost'), 0) AS pieces,
  COALESCE((SELECT SUM(pieces) FROM job_items i WHERE i.job_id = j.id AND i.state = 'delivered'), 0) AS delivered_pieces,
  (SELECT COUNT(*) FROM job_incidents x WHERE x.job_id = j.id AND x.status = 'pending') AS open_incidents,
  ${PAID_SQL('j')} AS paid_sum
  FROM jobs j JOIN customers c ON c.id = j.customer_id LEFT JOIN staff s ON s.id = j.tech_staff_id`;

function summaryOf(lineSum: string | null): string {
  if (!lineSum) return '';
  return lineSum
    .split('\u001e')
    .map((x) => {
      const [kind, qty, ...name] = x.split('|');
      const n = name.join('|');
      return kind === 'kg' ? `${n} ${fmtKg(Number(qty))}` : kind === 'item' ? `${n} ×${qty}` : n;
    })
    .join(' · ');
}

function listItem(ctx: AppContext, r: Row, shop: ShopDto): JobListItemDto {
  const now = ctx.now();
  const m = moneyOf(ctx, r, shop, { subtotal: r.subtotal, service: r.service, paid: r.paid_sum });
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    customerName: r.c_name,
    customerPhone: r.c_phone,
    summary: summaryOf(r.line_sum),
    express: !!r.express,
    deliveryMode: r.delivery_mode,
    pieces: r.pieces,
    deliveredPieces: r.delivered_pieces,
    techStaffId: r.tech_staff_id ?? null,
    techName: r.tech_name ?? '',
    promisedAt: r.promised_at ?? null,
    overdue: !!r.promised_at && r.promised_at < now && WORK_STATUSES.includes(r.status),
    abandoned: m.storageDays > 0,
    due: m.due,
    paid: r.paid_sum,
    debt: r.status === 'delivered' ? Math.max(0, m.due - r.paid_sum) : 0,
    openIncidents: r.open_incidents,
    createdAt: r.created_at,
    statusAt: r.status_at,
    readyAt: r.ready_at ?? null,
    deliveredAt: r.delivered_at ?? null,
  };
}

function userNames(ctx: AppContext): Map<string, string> {
  return new Map(ctx.db.all<Row>('SELECT id, full_name FROM users').map((u) => [u.id as string, u.full_name as string]));
}

/** Giá trị dịch vụ quy cho một món: căn cứ giới hạn bồi thường (BR-23). */
function itemValue(ctx: AppContext, job: Row, item: Row): number {
  if (item.line_id) {
    const l = ctx.db.get<Row>('SELECT * FROM job_lines WHERE id = ?', item.line_id);
    if (l) {
      if (l.kind === 'item') return Math.round((l.price as number) * ((item.pieces as number) || 1));
      const p = ctx.db.get<Row>('SELECT COALESCE(SUM(pieces), 0) AS n FROM job_items WHERE line_id = ?', l.id)!.n as number;
      return p ? Math.round(((l.amount as number) * (item.pieces as number)) / p) : (l.amount as number);
    }
  }
  const s = sums(ctx, job.id);
  const total = ctx.db.get<Row>('SELECT COALESCE(SUM(pieces), 0) AS n FROM job_items WHERE job_id = ?', job.id)!.n as number;
  return total ? Math.round((s.service * (item.pieces as number)) / total) : s.service;
}
function capOf(ctx: AppContext, job: Row, item: Row, shop: ShopDto): number {
  return compensationCapOf(itemValue(ctx, job, item), shop.compensationMultiple, shop.compensationCap);
}

export function jobDto(ctx: AppContext, id: string): JobDto {
  const r = ctx.db.get<Row>(`${LIST_SQL} WHERE j.id = ?`, id);
  if (!r) throw notFound('Đơn');
  const shop = getShop(ctx);
  const base = listItem(ctx, r, shop);
  const m = moneyOf(ctx, r, shop, { subtotal: r.subtotal, service: r.service, paid: r.paid_sum });
  const users = userNames(ctx);
  const who = (u: string | null) => (u ? (users.get(u) ?? null) : null);
  const lines = ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ? ORDER BY sort, created_at', id);
  const lineNames = new Map(lines.map((l) => [l.id as string, l.name as string]));
  const batches = ctx.db.all<Row>('SELECT bi.item_id, b.id, b.code, b.status FROM batch_items bi JOIN batches b ON b.id = bi.batch_id WHERE bi.job_id = ? ORDER BY b.started_at', id);
  const items: JobItemDto[] = ctx.db.all<Row>('SELECT * FROM job_items WHERE job_id = ? ORDER BY seq', id).map((i) => ({
    id: i.id,
    seq: i.seq,
    tag: i.tag,
    kind: i.kind,
    lineId: i.line_id ?? null,
    lineName: i.line_id ? (lineNames.get(i.line_id) ?? '') : '',
    description: i.description,
    pieces: i.pieces,
    weightG: i.weight_g,
    material: i.material,
    color: i.color,
    stains: i.stains,
    condition: i.condition,
    state: i.state,
    deliveredAt: i.delivered_at ?? null,
    batches: batches.filter((b) => b.item_id === i.id).map((b) => ({ id: b.id, code: b.code, status: b.status })),
    compensationCap: capOf(ctx, r, i, shop),
  }));
  const tags = new Map(items.map((i) => [i.id, i.tag]));
  return {
    ...base,
    day: r.day,
    customerId: r.customer_id,
    deliveryAddress: r.delivery_address,
    note: r.note,
    expressPct: r.express_pct,
    subtotal: m.subtotal,
    expressFee: m.expressFee,
    storageFee: m.storageFee,
    storageDays: m.storageDays,
    discount: r.discount,
    discountReason: r.discount_reason,
    balance: m.balance,
    rewashCount: r.rewash_count,
    notifiedAt: r.notified_at ?? null,
    receiverName: r.receiver_name,
    receiverPhone: r.receiver_phone,
    cancelReason: r.cancel_reason ?? null,
    createdBy: who(r.created_by),
    lines: lines.map((l) => ({
      id: l.id,
      kind: l.kind,
      serviceId: l.service_id ?? null,
      serviceKind: l.service_kind ?? null,
      name: l.name,
      qty: l.qty,
      billedQty: l.billed_qty,
      price: l.price,
      amount: l.amount,
      commission: l.commission,
    })),
    items,
    payments: ctx.db.all<Row>('SELECT * FROM job_payments WHERE job_id = ? ORDER BY created_at', id).map((p) => ({
      id: p.id,
      kind: p.kind,
      method: p.method,
      amount: p.amount,
      note: p.note,
      day: p.day,
      by: who(p.created_by),
      at: p.created_at,
    })),
    incidents: ctx.db.all<Row>('SELECT * FROM job_incidents WHERE job_id = ? ORDER BY created_at', id).map(
      (x): IncidentDto => ({
        id: x.id,
        itemId: x.item_id,
        itemTag: tags.get(x.item_id) ?? '',
        kind: x.kind,
        description: x.description,
        amount: x.amount,
        cap: x.cap,
        status: x.status,
        decisionNote: x.decision_note,
        by: who(x.created_by),
        at: x.created_at,
        decidedBy: who(x.decided_by),
        decidedAt: x.decided_at ?? null,
      }),
    ),
    events: ctx.db.all<Row>('SELECT * FROM job_events WHERE job_id = ? ORDER BY created_at, id', id).map((e) => ({
      id: e.id,
      kind: e.kind,
      fromStatus: e.from_status ?? null,
      toStatus: e.to_status ?? null,
      note: e.note,
      by: who(e.created_by),
      at: e.created_at,
    })),
    photos: ctx.db.all<Row>('SELECT id, kind, caption, created_at FROM job_photos WHERE job_id = ? ORDER BY created_at', id).map((p) => ({ id: p.id, kind: p.kind, caption: p.caption, at: p.created_at })),
  };
}

export function getJob(ctx: AppContext, actor: Actor, id: string): JobDto {
  requirePerm(actor, 'job.view');
  return jobDto(ctx, id);
}

// ---------- danh sách, tìm kiếm, lọc
export function listJobs(ctx: AppContext, actor: Actor, q: z.infer<typeof JobListQuery>): JobListItemDto[] {
  requirePerm(actor, 'job.view');
  const shop = getShop(ctx);
  const where: string[] = [];
  const params: (string | number)[] = [];
  const open = OPEN_STATUSES.map((s) => `'${s}'`).join(',');
  const work = WORK_STATUSES.map((s) => `'${s}'`).join(',');
  const now = ctx.now();
  switch (q.filter) {
    case 'open':
      where.push(`j.status IN (${open})`);
      break;
    case 'mine': {
      const me = ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId);
      where.push(`j.status IN (${open})`, 'j.tech_staff_id = ?');
      params.push((me?.id as string) ?? '-');
      break;
    }
    case 'overdue':
      where.push(`j.status IN (${work})`, 'j.promised_at IS NOT NULL', 'j.promised_at < ?');
      params.push(now);
      break;
    case 'ready':
      where.push("j.status = 'ready'");
      break;
    case 'abandoned':
      where.push("j.status = 'ready'", 'j.ready_at < ?');
      params.push(now - shop.storageGraceDays * DAY_MS);
      break;
    case 'debt':
      where.push("j.status = 'delivered'", `j.due > ${PAID_SQL('j')}`);
      break;
    case 'incident':
      where.push("EXISTS (SELECT 1 FROM job_incidents x WHERE x.job_id = j.id AND x.status = 'pending')");
      break;
    case 'done':
      where.push("j.status = 'delivered'");
      break;
    case 'cancelled':
      where.push("j.status = 'cancelled'");
      break;
    default:
      break;
  }
  if (q.status) {
    where.push('j.status = ?');
    params.push(q.status);
  }
  if (q.tech) {
    where.push('j.tech_staff_id = ?');
    params.push(q.tech);
  }
  if (q.from) {
    where.push('j.day >= ?');
    params.push(q.from);
  }
  if (q.to) {
    where.push('j.day <= ?');
    params.push(q.to);
  }
  const s = q.q.trim();
  if (s) {
    const digits = s.replace(/\D/g, '');
    const like = `%${s}%`;
    // Tìm theo mã đơn, mã tem (quét tem túi), tên khách, mô tả món
    const parts = [
      'j.code LIKE ? COLLATE NOCASE',
      'c.name LIKE ? COLLATE NOCASE',
      'EXISTS (SELECT 1 FROM job_items i WHERE i.job_id = j.id AND (i.tag LIKE ? COLLATE NOCASE OR i.description LIKE ? COLLATE NOCASE))',
    ];
    params.push(like, like, like, like);
    if (digits.length >= 3) {
      parts.push('c.phone LIKE ?');
      params.push(`%${digits}%`);
    }
    where.push(`(${parts.join(' OR ')})`);
  }
  const sql = `${LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY j.created_at DESC LIMIT ?`;
  return ctx.db.all<Row>(sql, ...params, q.limit).map((r) => listItem(ctx, r, shop));
}

/** Số đơn theo trạng thái (bảng việc, tổng quan). */
export function statusCounts(ctx: AppContext): Record<JobStatus, number> & { overdue: number; abandoned: number; incidents: number } {
  const out: Record<string, number> = {};
  for (const r of ctx.db.all<Row>('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status')) out[r.status] = r.n;
  const work = WORK_STATUSES.map((s) => `'${s}'`).join(',');
  const now = ctx.now();
  const overdue = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM jobs WHERE status IN (${work}) AND promised_at IS NOT NULL AND promised_at < ?`, now)!.n as number;
  const abandoned = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM jobs WHERE status = 'ready' AND ready_at < ?", now - getShop(ctx).storageGraceDays * DAY_MS)!.n as number;
  const incidents = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM job_incidents WHERE status = 'pending'")!.n as number;
  return { received: 0, washing: 0, drying: 0, ironing: 0, checking: 0, packing: 0, ready: 0, delivered: 0, cancelled: 0, ...out, overdue, abandoned, incidents } as Record<JobStatus, number> & {
    overdue: number;
    abandoned: number;
    incidents: number;
  };
}

// ---------- tiếp nhận (BR-01 đến BR-07)
function resolveCustomer(ctx: AppContext, i: { customerId: string | null; customerName: string; customerPhone: string }): string {
  if (i.customerId) {
    if (!ctx.db.get('SELECT 1 FROM customers WHERE id = ?', i.customerId)) throw notFound('Khách hàng');
    return i.customerId;
  }
  if (!i.customerName && !i.customerPhone) throw badRequest('Nhập tên hoặc số điện thoại khách');
  if (i.customerPhone) {
    const ex = ctx.db.get<Row>('SELECT id, name FROM customers WHERE phone = ?', i.customerPhone);
    if (ex) {
      if (!ex.name && i.customerName) ctx.db.run('UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', i.customerName, ctx.now(), ex.id);
      return ex.id as string;
    }
  }
  const id = uuidv7();
  ctx.db.run('INSERT INTO customers(id, name, phone, note, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, i.customerName, i.customerPhone, '', ctx.now(), ctx.now());
  return id;
}

interface PricedLine {
  id: string | null;
  kind: 'kg' | 'item' | 'fee';
  serviceId: string | null;
  serviceKind: string | null;
  name: string;
  qty: number;
  billedQty: number;
  price: number;
  amount: number;
  turnaroundHours: number;
}

/** BR-04: tính tiền từng dòng theo bảng giá; giá khác bảng giá cần quyền sửa giá. */
function priceLines(ctx: AppContext, actor: Actor, lines: (z.infer<typeof LineInput> & { id?: string | null })[]): PricedLine[] {
  const canPrice = roleCan(actor.role, 'job.price');
  return lines.map((l) => {
    if (l.kind === 'fee') {
      if (!l.name) throw badRequest('Nhập tên phụ phí');
      if (l.price === undefined) throw badRequest(`Nhập giá cho ${l.name}`);
      return { id: l.id ?? null, kind: 'fee', serviceId: null, serviceKind: null, name: l.name, qty: l.qty, billedQty: l.qty, price: l.price, amount: l.price * l.qty, turnaroundHours: 0 };
    }
    if (!l.serviceId) throw badRequest('Chọn dịch vụ từ bảng giá');
    const sv = ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', l.serviceId);
    if (!sv) throw notFound('Dịch vụ');
    if (!sv.active) throw badRequest(`Dịch vụ ${sv.name} đã ngừng`);
    if (sv.unit !== l.kind) throw badRequest(`${sv.name} tính ${sv.unit === 'kg' ? 'theo kg' : 'theo món'}`);
    const price = l.price ?? (sv.price as number);
    if (price !== sv.price && !canPrice) throw forbidden('Bạn không có quyền sửa giá khác bảng giá');
    const billedQty = l.kind === 'kg' ? billedGrams(l.qty, sv.min_weight_g as number) : l.qty;
    return {
      id: l.id ?? null,
      kind: l.kind,
      serviceId: sv.id as string,
      serviceKind: sv.kind as string,
      name: l.name || (sv.name as string),
      qty: l.qty,
      billedQty,
      price,
      amount: lineAmount(l.kind, price, billedQty),
      turnaroundHours: sv.turnaround_hours as number,
    };
  });
}

function insertLine(ctx: AppContext, jobId: string, l: PricedLine, sort: number): string {
  const id = uuidv7();
  ctx.db.run(
    'INSERT INTO job_lines(id, job_id, kind, service_id, service_kind, name, qty, billed_qty, price, amount, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id,
    jobId,
    l.kind,
    l.serviceId,
    l.serviceKind,
    l.name,
    l.qty,
    l.billedQty,
    l.price,
    l.amount,
    sort,
    ctx.now(),
  );
  return id;
}

function insertItem(ctx: AppContext, jobId: string, code: string, seq: number, lineId: string | null, it: z.infer<typeof ItemAddInput> | Omit<z.infer<typeof ItemAddInput>, 'reason' | 'lineId'>): string {
  const id = uuidv7();
  ctx.db.run(
    `INSERT INTO job_items(id, job_id, seq, tag, kind, line_id, description, pieces, weight_g, material, color, stains, condition, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    jobId,
    seq,
    tagOf(code, seq),
    it.kind,
    lineId,
    it.description,
    it.pieces,
    it.weightG,
    it.material,
    it.color,
    it.stains,
    it.condition,
    ctx.now(),
  );
  return id;
}

export function createJob(ctx: AppContext, actor: Actor, i: z.infer<typeof JobCreateInput>): JobCreateResultDto {
  requirePerm(actor, 'job.create');
  // BR-03: bấm Lưu hai lần hoặc mạng gửi lại không tạo đơn thứ hai
  const dup = ctx.db.get<Row>('SELECT id FROM jobs WHERE client_key = ?', i.clientKey);
  if (dup) return { job: jobDto(ctx, dup.id), warnings: ['Đơn này đã được lưu trước đó'] };
  if (i.deposit && i.deposit.amount > 0) requirePerm(actor, 'job.deliver');
  if (i.techStaffId) {
    requirePerm(actor, 'job.assign');
    techStaff(ctx, i.techStaffId);
  }
  if (i.deliveryMode === 'home' && !i.deliveryAddress) throw badRequest('Nhập địa chỉ giao tận nhà');
  const priced = priceLines(ctx, actor, i.lines);
  for (const it of i.items) {
    if (it.lineIndex === null || it.lineIndex === undefined) continue;
    const l = priced[it.lineIndex];
    if (!l) throw badRequest('Món gắn với dịch vụ không có trong đơn');
    if (l.kind === 'fee') throw badRequest('Món phải gắn với dịch vụ giặt, không gắn với phụ phí');
  }
  const shop = getShop(ctx);
  const expressPct = i.express ? shop.expressPct : 0;
  const subtotal = priced.reduce((a, l) => a + l.amount, 0);
  const service = priced.filter((l) => l.kind !== 'fee').reduce((a, l) => a + l.amount, 0);
  const due = jobDue(subtotal, expressFeeOf(service, expressPct), 0, 0);
  if (i.deposit && i.deposit.amount > due) throw badRequest('Tiền cọc lớn hơn tiền đơn');
  const warnings: string[] = [];
  const now = ctx.now();
  // BR-06: không hẹn giờ thì gợi ý theo thời gian làm lâu nhất của các dịch vụ; giặt nhanh còn một nửa; rơi vào giờ đóng cửa thì dời sang giờ mở cửa kế tiếp
  let promisedAt = i.promisedAt;
  if (!promisedAt) {
    const h = Math.max(0, ...priced.map((l) => l.turnaroundHours));
    if (h > 0) promisedAt = fitOpeningHours(now + Math.ceil((i.express ? h / 2 : h) * HOUR_MS), shop.openTime, shop.closeTime, shop.timezone || undefined);
  }
  if (promisedAt && promisedAt < now) warnings.push('Giờ hẹn trả đã qua');
  else if (promisedAt && fitOpeningHours(promisedAt, shop.openTime, shop.closeTime, shop.timezone || undefined) !== promisedAt) warnings.push('Giờ hẹn trả ngoài giờ mở cửa');
  const id = uuidv7();
  ctx.db.tx(() => {
    const customerId = resolveCustomer(ctx, i);
    const day = shopDay(ctx, now);
    const code = nextCode(ctx, day);
    ctx.db.run(
      `INSERT INTO jobs(id, code, day, status, status_at, customer_id, express, express_pct, delivery_mode, delivery_address, note, promised_at, tech_staff_id,
        client_key, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,'received',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      code,
      day,
      now,
      customerId,
      i.express ? 1 : 0,
      expressPct,
      i.deliveryMode,
      i.deliveryAddress,
      i.note,
      promisedAt,
      i.techStaffId,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    const lineIds = priced.map((l, k) => insertLine(ctx, id, l, k));
    i.items.forEach((it, k) => insertItem(ctx, id, code, k + 1, it.lineIndex === null || it.lineIndex === undefined ? null : lineIds[it.lineIndex]!, it));
    const pieces = i.items.reduce((a, it) => a + it.pieces, 0);
    jobEvent(ctx, actor, id, 'create', null, 'received', `${i.items.length} tem, ${pieces} món`, { pieces, items: i.items.length, express: i.express });
    if (i.deposit && i.deposit.amount > 0) {
      ctx.db.run(
        "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,'deposit',?,?,?,?,?,?,?)",
        uuidv7(),
        id,
        i.deposit.method,
        i.deposit.amount,
        'Cọc khi nhận đồ',
        day,
        `${i.clientKey}:dep`,
        actor.userId,
        now,
      );
      jobEvent(ctx, actor, id, 'payment', null, null, 'Cọc khi nhận đồ', { amount: i.deposit.amount, method: i.deposit.method });
    }
    if (i.techStaffId) jobEvent(ctx, actor, id, 'assign', null, null, '', { techStaffId: i.techStaffId });
    ctx.audit(actor, 'job.create', 'job', id, { code, subtotal, pieces });
  });
  ctx.notify('jobs');
  return { job: jobDto(ctx, id), warnings };
}

/** Sửa thông tin đơn (chưa trả xong), bắt buộc lý do, lưu bản trước khi sửa (BR-09). */
export function updateJob(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobEditInput>): JobDto {
  requirePerm(actor, 'job.create');
  const job = loadJob(ctx, id);
  assertNotFinal(job);
  if (i.deliveryMode === 'home' && !i.deliveryAddress) throw badRequest('Nhập địa chỉ giao tận nhà');
  ctx.db.tx(() => {
    const customerId = resolveCustomer(ctx, i);
    const before = { customer_id: job.customer_id, delivery_mode: job.delivery_mode, delivery_address: job.delivery_address, note: job.note, promised_at: job.promised_at };
    ctx.db.run(
      'UPDATE jobs SET customer_id=?, delivery_mode=?, delivery_address=?, note=?, promised_at=?, updated_by=?, updated_at=? WHERE id=?',
      customerId,
      i.deliveryMode,
      i.deliveryAddress,
      i.note,
      i.promisedAt,
      actor.userId,
      ctx.now(),
      id,
    );
    jobEvent(ctx, actor, id, 'edit', null, null, i.reason, { before });
    ctx.audit(actor, 'job.update', 'job', id, { reason: i.reason, before });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

function assertNothingDelivered(ctx: AppContext, id: string): void {
  if (ctx.db.get("SELECT 1 FROM job_items WHERE job_id = ? AND state = 'delivered' LIMIT 1", id)) throw conflict('PARTLY_DELIVERED', 'Đơn đã trả một phần, không sửa dịch vụ được nữa');
}

/** BR-09: cân lại, đổi dịch vụ, thêm phụ phí khi chưa trả món nào; bắt buộc lý do, lưu dòng cũ. */
export function editLines(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof LinesEditInput>): JobDto {
  requirePerm(actor, 'job.create');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    assertNotFinal(job);
    assertNothingDelivered(ctx, id);
    const old = ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ?', id);
    const keep = new Set(i.lines.map((l) => l.id).filter(Boolean) as string[]);
    for (const k of keep) if (!old.some((o) => o.id === k)) throw notFound('Dòng dịch vụ');
    const priced = priceLines(ctx, actor, i.lines);
    const subtotal = priced.reduce((a, l) => a + l.amount, 0);
    if ((job.discount as number) > subtotal) throw badRequest('Giảm giá lớn hơn tiền đơn, bỏ giảm giá trước');
    for (const o of old.filter((o) => !keep.has(o.id))) {
      ctx.db.run('UPDATE job_items SET line_id = NULL WHERE line_id = ?', o.id);
      ctx.db.run('DELETE FROM job_lines WHERE id = ?', o.id);
    }
    priced.forEach((l, k) => {
      if (l.id) {
        const o = old.find((x) => x.id === l.id)!;
        if (o.kind !== l.kind) throw badRequest('Không đổi loại dòng; xóa dòng cũ và thêm dòng mới');
        ctx.db.run(
          'UPDATE job_lines SET service_id=?, service_kind=?, name=?, qty=?, billed_qty=?, price=?, amount=?, sort=? WHERE id=?',
          l.serviceId,
          l.serviceKind,
          l.name,
          l.qty,
          l.billedQty,
          l.price,
          l.amount,
          k,
          l.id,
        );
      } else insertLine(ctx, id, l, k);
    });
    const before = old.map((o) => ({ name: o.name, kind: o.kind, qty: o.qty, price: o.price, amount: o.amount }));
    jobEvent(ctx, actor, id, 'lines', null, null, `${i.reason}: ${old.reduce((a, o) => a + (o.amount as number), 0).toLocaleString('vi-VN')} → ${subtotal.toLocaleString('vi-VN')} đ`, { before });
    ctx.audit(actor, 'job.lines', 'job', id, { reason: i.reason, before, subtotal });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** Thêm tem (khách gửi thêm, tách túi) khi đơn chưa trả xong; ghi lý do (BR-07). */
export function addItem(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ItemAddInput>): JobDto {
  requirePerm(actor, 'job.create');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    assertNotFinal(job);
    if (i.lineId) {
      const l = ctx.db.get<Row>('SELECT kind FROM job_lines WHERE id = ? AND job_id = ?', i.lineId, id);
      if (!l) throw notFound('Dòng dịch vụ');
      if (l.kind === 'fee') throw badRequest('Món phải gắn với dịch vụ giặt, không gắn với phụ phí');
    }
    const seq = (ctx.db.get<Row>('SELECT COALESCE(MAX(seq), 0) AS n FROM job_items WHERE job_id = ?', id)!.n as number) + 1;
    insertItem(ctx, id, job.code, seq, i.lineId, i);
    jobEvent(ctx, actor, id, 'item', null, null, `${tagOf(job.code, seq)} (${i.pieces} món): ${i.reason}`, { pieces: i.pieces });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** BR-21: giảm giá cần quyền sửa giá và lý do, không lớn hơn tiền đơn. */
export function setDiscount(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof DiscountInput>): JobDto {
  requirePerm(actor, 'job.price');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    assertNotFinal(job);
    if (i.discount > 0 && !i.reason) throw badRequest('Nhập lý do giảm giá');
    const s = sums(ctx, id);
    if (i.discount > s.subtotal + expressFeeOf(s.service, job.express_pct)) throw badRequest('Giảm giá lớn hơn tiền đơn');
    ctx.db.run('UPDATE jobs SET discount = ?, discount_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?', i.discount, i.reason, actor.userId, ctx.now(), id);
    jobEvent(ctx, actor, id, 'discount', null, null, `${job.discount.toLocaleString('vi-VN')} → ${i.discount.toLocaleString('vi-VN')} đ: ${i.reason}`);
    ctx.audit(actor, 'job.discount', 'job', id, { before: job.discount, after: i.discount, reason: i.reason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- tiến độ (BR-08, BR-10)
export function changeStatus(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobStatusInput>): JobDto {
  requirePerm(actor, 'job.work');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    expectStatus(job, i.from);
    if (!JOB_FLOW[i.from].includes(i.to)) throw badRequest(`Không chuyển được từ ${JOB_STATUS_LABELS[i.from]} sang ${JOB_STATUS_LABELS[i.to]}`);
    const rewash = isRewash(i.from, i.to);
    if (rewash && !i.note) throw badRequest('Nhập lý do giặt lại');
    if (i.to === 'packing' || i.to === 'ready') {
      const running = ctx.db.get<Row>("SELECT b.code FROM batch_items bi JOIN batches b ON b.id = bi.batch_id WHERE bi.job_id = ? AND b.status = 'running' LIMIT 1", id);
      if (running) throw badRequest(`Còn đồ trong mẻ ${running.code} chưa xong`);
    }
    if (rewash) ctx.db.run('UPDATE jobs SET rewash_count = rewash_count + 1 WHERE id = ?', id);
    setStatus(ctx, actor, job, i.to, rewash ? 'rewash' : 'status', i.note);
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- phân nhân viên phụ trách (BR-22)
export function assign(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AssignInput>): JobDto {
  requirePerm(actor, 'job.assign');
  const s = techStaff(ctx, i.techStaffId);
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    assertNotFinal(job);
    if (job.tech_staff_id === i.techStaffId) return;
    ctx.db.run('UPDATE jobs SET tech_staff_id = ?, updated_by = ?, updated_at = ? WHERE id = ?', i.techStaffId, actor.userId, ctx.now(), id);
    jobEvent(ctx, actor, id, 'assign', null, null, i.note || (s.name as string), { from: job.tech_staff_id, to: i.techStaffId });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** BR-13: báo khách đồ đã xong (chỉ khi Chờ trả), ghi kênh và người báo. */
export function notifyCustomer(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof NotifyInput>): JobDto {
  requirePerm(actor, 'job.deliver');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    if (job.status !== 'ready') throw badRequest('Chỉ báo khách khi đồ đã xong (Chờ trả)');
    ctx.db.run('UPDATE jobs SET notified_at = ? WHERE id = ?', ctx.now(), id);
    jobEvent(ctx, actor, id, 'notify', null, null, i.note, { channel: i.channel });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- tiền (BR-16 đến BR-19)
export function addPayment(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PaymentInput>): JobDto {
  requirePerm(actor, 'job.deliver');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
    const m = moneyOf(ctx, job, getShop(ctx));
    // BR-17: không thu vượt số phải trả; BR-19: đơn đã trả đồ chỉ thu nốt công nợ
    if (i.amount > m.balance) throw badRequest(job.status === 'delivered' ? 'Đơn không còn nợ hoặc số tiền lớn hơn số nợ' : 'Tiền thu vượt số phải trả');
    const day = shopDay(ctx);
    ctx.db.run(
      'INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      job.status === 'delivered' ? 'payment' : 'deposit',
      i.method,
      i.amount,
      i.note || (job.status === 'delivered' ? 'Thu nợ' : 'Thu trước'),
      day,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    jobEvent(ctx, actor, id, 'payment', null, null, i.note || (job.status === 'delivered' ? 'Thu nợ' : 'Thu trước'), { amount: i.amount, method: i.method });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** Hoàn tiền: chứng từ điều chỉnh liên kết đơn, cả với đơn đã trả đồ (BR-18). */
export function refund(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof RefundInput>): JobDto {
  requirePerm(actor, 'job.cancel');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
    const day = shopDay(ctx);
    assertOpen(ctx, day);
    if (i.amount > sums(ctx, id).paid) throw badRequest('Số tiền hoàn lớn hơn số khách đã trả');
    insertPay(ctx, actor, id, 'refund', i.method, i.amount, i.reason, day, i.clientKey);
    ctx.audit(actor, 'job.refund', 'job', id, { amount: i.amount, reason: i.reason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

function insertPay(ctx: AppContext, actor: Actor, jobId: string, kind: string, method: string, amount: number, note: string, day: string, key: string | null): string {
  const pid = uuidv7();
  ctx.db.run(
    'INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    pid,
    jobId,
    kind,
    method,
    amount,
    note,
    day,
    key,
    actor.userId,
    ctx.now(),
  );
  jobEvent(ctx, actor, jobId, kind === 'compensation' ? 'incident' : kind === 'refund' ? 'refund' : 'payment', null, null, note, { amount, method, kind });
  return pid;
}

/**
 * BR-16: trả đồ chỉ từ Chờ trả, chọn túi/món giao, đếm số món phải khớp lúc nhận.
 * Trả từng phần: đã thu ≥ phần tiền tương ứng số món đã trả. Trả hết: thu đủ (hoặc ghi nợ có quyền, BR-19),
 * chốt phí lưu, giảm giá phân bổ, hoa hồng.
 */
export function deliver(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof DeliverInput>): JobDto {
  requirePerm(actor, 'job.deliver');
  if (ctx.db.get("SELECT 1 FROM job_events WHERE job_id = ? AND kind = 'deliver' AND json_extract(meta_json, '$.clientKey') = ?", id, i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    expectStatus(job, 'ready');
    const now = ctx.now();
    const day = shopDay(ctx, now);
    assertOpen(ctx, day);
    const all = ctx.db.all<Row>('SELECT * FROM job_items WHERE job_id = ? ORDER BY seq', id);
    const inShop = all.filter((x) => x.state === 'in_shop');
    const ids = [...new Set(i.itemIds)];
    if (!ids.length && inShop.length) throw badRequest('Chọn túi, món trả cho khách');
    const chosen = ids.map((x) => {
      const it = all.find((a) => a.id === x);
      if (!it) throw notFound('Túi, món');
      if (it.state !== 'in_shop') throw badRequest(`${it.tag} không còn ở tiệm`);
      return it;
    });
    for (const it of chosen)
      if (ctx.db.get("SELECT 1 FROM job_incidents WHERE item_id = ? AND status = 'pending'", it.id)) throw badRequest(`${it.tag} có sự cố chờ duyệt, xử lý trước khi trả`);
    const expected = chosen.reduce((a, x) => a + (x.pieces as number), 0);
    if (i.countedPieces !== expected) throw badRequest(`Đếm được ${i.countedPieces} món, lúc nhận ${expected} món: đếm lại hoặc ghi sự cố thất lạc`);
    const final = chosen.length === inShop.length;
    const shop = getShop(ctx);
    const m = moneyOf(ctx, job, shop);
    const paying = i.payments.reduce((a, p) => a + p.amount, 0);
    if (paying > Math.max(m.balance, 0)) throw badRequest(`Tiền thu lớn hơn số còn phải trả: ${Math.max(m.balance, 0).toLocaleString('vi-VN')} đ`);
    if (final) {
      if (paying !== Math.max(m.balance, 0)) {
        if (!i.allowDebt) throw badRequest(`Tiền thu phải bằng số còn phải trả: ${Math.max(m.balance, 0).toLocaleString('vi-VN')} đ`);
        requirePerm(actor, 'job.price');
        if (!i.note) throw badRequest('Nhập lý do cho khách nợ');
      }
    } else {
      const totalPieces = all.filter((x) => x.state !== 'lost').reduce((a, x) => a + (x.pieces as number), 0);
      const after = all.filter((x) => x.state === 'delivered').reduce((a, x) => a + (x.pieces as number), 0) + expected;
      const need = partialRequired(m.due, after, totalPieces);
      if (m.paid + paying < need) throw badRequest(`Trả ${after}/${totalPieces} món cần thu tối thiểu ${need.toLocaleString('vi-VN')} đ (đã thu ${m.paid.toLocaleString('vi-VN')} đ)`);
    }
    for (const p of i.payments.filter((x) => x.amount > 0))
      ctx.db.run(
        "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, created_by, created_at) VALUES (?,?,'payment',?,?,'Thu khi trả đồ',?,?,?)",
        uuidv7(),
        id,
        p.method,
        p.amount,
        day,
        actor.userId,
        now,
      );
    for (const it of chosen)
      ctx.db.run("UPDATE job_items SET state = 'delivered', returned_pieces = ?, delivered_at = ?, delivered_by = ? WHERE id = ?", it.pieces, now, actor.userId, it.id);
    const tags = chosen.map((x) => x.tag).join(', ');
    if (!final) {
      jobEvent(ctx, actor, id, 'deliver', 'ready', 'ready', `Trả một phần (${tags}) cho ${i.receiverName}`, { clientKey: i.clientKey, partial: true, pieces: expected, paid: paying });
      return;
    }
    if (m.balance < 0) insertPay(ctx, actor, id, 'refund', i.refundMethod, -m.balance, 'Trả lại tiền thừa khi trả đồ', day, null);
    // Chốt giảm giá phân bổ và hoa hồng từng dòng cho nhân viên phụ trách (BR-21, BR-22)
    const lines = ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ? ORDER BY sort', id);
    const shares = splitDiscount(
      lines.map((l) => l.amount as number),
      job.discount as number,
    );
    const sid = (job.tech_staff_id as string | null) ?? null;
    lines.forEach((l, k) => {
      let commission = 0;
      if (sid && l.kind !== 'fee' && l.service_id) {
        const rate =
          ctx.db.get<Row>('SELECT kind, value FROM staff_service_rates WHERE staff_id = ? AND service_id = ?', sid, l.service_id) ??
          ctx.db.get<Row>('SELECT commission_kind AS kind, commission_value AS value FROM services WHERE id = ?', l.service_id);
        const units = l.kind === 'kg' ? Math.ceil((l.billed_qty as number) / 1000) : (l.qty as number);
        if (rate) commission = lineCommission(rate.kind, rate.value, (l.amount as number) - shares[k]!, units);
      }
      ctx.db.run('UPDATE job_lines SET discount_share = ?, commission = ?, staff_id = ? WHERE id = ?', shares[k]!, commission, l.kind === 'fee' ? null : sid, l.id);
    });
    ctx.db.run(
      `UPDATE jobs SET status = 'delivered', status_at = ?, due = ?, storage_fee = ?, delivered_at = ?, delivered_day = ?, delivered_by = ?, receiver_name = ?, receiver_phone = ?,
       updated_by = ?, updated_at = ? WHERE id = ?`,
      now,
      m.due,
      m.storageFee,
      now,
      day,
      actor.userId,
      i.receiverName,
      i.receiverPhone,
      actor.userId,
      now,
      id,
    );
    const debt = m.balance - paying;
    jobEvent(ctx, actor, id, 'deliver', 'ready', 'delivered', i.note || `Người nhận: ${i.receiverName}`, { clientKey: i.clientKey, due: m.due, paid: m.paid + paying, debt: Math.max(debt, 0), tags });
    ctx.audit(actor, 'job.deliver', 'job', id, { due: m.due, debt: Math.max(debt, 0), reason: debt > 0 ? i.note : undefined });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** BR-20: hủy đơn trước khi trả món nào, không có đồ trong mẻ đang chạy; hoàn tiền đã thu. */
export function cancelJob(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobCancelInput>): JobDto {
  requirePerm(actor, 'job.cancel');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    assertNotFinal(job);
    assertNothingDelivered(ctx, id);
    const running = ctx.db.get<Row>("SELECT b.code FROM batch_items bi JOIN batches b ON b.id = bi.batch_id WHERE bi.job_id = ? AND b.status = 'running' LIMIT 1", id);
    if (running) throw badRequest(`Đồ đang trong mẻ ${running.code}, xong mẻ rồi mới hủy`);
    const paid = sums(ctx, id).paid;
    if (paid > 0) {
      const day = shopDay(ctx);
      assertOpen(ctx, day);
      insertPay(ctx, actor, id, 'refund', i.refundMethod, paid, `Hủy đơn: ${i.reason}`, day, null);
    }
    const now = ctx.now();
    ctx.db.run(
      "UPDATE jobs SET status = 'cancelled', status_at = ?, cancelled_by = ?, cancelled_at = ?, cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?",
      now,
      actor.userId,
      now,
      i.reason,
      actor.userId,
      now,
      id,
    );
    jobEvent(ctx, actor, id, 'cancel', job.status, 'cancelled', i.reason, { refunded: paid });
    ctx.audit(actor, 'job.cancel', 'job', id, { reason: i.reason, refunded: paid });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- sự cố, bồi thường (BR-23, BR-24)
export function reportIncident(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof IncidentInput>): JobDto {
  // Ai thấy đơn cũng ghi được sự cố; bồi thường phải người có quyền duyệt
  requirePerm(actor, 'job.view');
  ctx.db.tx(() => {
    const job = loadJob(ctx, id);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
    const item = ctx.db.get<Row>('SELECT * FROM job_items WHERE id = ? AND job_id = ?', i.itemId, id);
    if (!item) throw notFound('Túi, món');
    if (item.state === 'lost') throw badRequest(`${item.tag} đã ghi thất lạc`);
    if (ctx.db.get("SELECT 1 FROM job_incidents WHERE item_id = ? AND status = 'pending'", item.id)) throw badRequest(`${item.tag} đã có sự cố chờ duyệt`);
    const cap = capOf(ctx, job, item, getShop(ctx));
    if (i.amount > cap) throw badRequest(`Bồi thường tối đa ${cap.toLocaleString('vi-VN')} đ cho ${item.tag}`);
    ctx.db.run(
      'INSERT INTO job_incidents(id, job_id, item_id, kind, description, amount, cap, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      item.id,
      i.kind,
      i.description,
      i.amount,
      cap,
      actor.userId,
      ctx.now(),
    );
    jobEvent(ctx, actor, id, 'incident', null, null, `${item.tag}: ${i.description}`, { kind: i.kind, amount: i.amount });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

export function decideIncident(ctx: AppContext, actor: Actor, id: string, incidentId: string, i: z.infer<typeof IncidentDecideInput>): JobDto {
  requirePerm(actor, 'incident.approve');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const x = ctx.db.get<Row>('SELECT * FROM job_incidents WHERE id = ? AND job_id = ?', incidentId, id);
    if (!x) throw notFound('Sự cố');
    if (x.status !== 'pending') throw conflict('DECIDED', 'Sự cố đã được xử lý');
    // Người ghi sự cố không tự duyệt bồi thường (trừ chủ tiệm)
    if (x.created_by === actor.userId && actor.role !== 'owner') throw forbidden('Người ghi sự cố không tự duyệt bồi thường');
    const now = ctx.now();
    if (!i.approve) {
      if (!i.note) throw badRequest('Nhập lý do từ chối');
      ctx.db.run("UPDATE job_incidents SET status = 'rejected', decision_note = ?, decided_by = ?, decided_at = ? WHERE id = ?", i.note, actor.userId, now, x.id);
      jobEvent(ctx, actor, id, 'incident', null, null, `Từ chối bồi thường: ${i.note}`);
      ctx.audit(actor, 'incident.reject', 'job', id, { incidentId, note: i.note });
      return;
    }
    const amount = i.amount ?? (x.amount as number);
    if (amount > (x.cap as number)) throw badRequest(`Bồi thường tối đa ${x.cap.toLocaleString('vi-VN')} đ`);
    let paymentId: string | null = null;
    if (amount > 0) {
      const day = shopDay(ctx, now);
      assertOpen(ctx, day);
      paymentId = insertPay(ctx, actor, id, 'compensation', i.method, amount, `Bồi thường: ${x.description}`, day, i.clientKey);
    }
    if (x.kind === 'lost') ctx.db.run("UPDATE job_items SET state = 'lost' WHERE id = ?", x.item_id);
    ctx.db.run("UPDATE job_incidents SET status = 'approved', amount = ?, decision_note = ?, payment_id = ?, decided_by = ?, decided_at = ? WHERE id = ?", amount, i.note, paymentId, actor.userId, now, x.id);
    jobEvent(ctx, actor, id, 'incident', null, null, `Duyệt bồi thường ${amount.toLocaleString('vi-VN')} đ${i.note ? `: ${i.note}` : ''}`, { amount });
    ctx.audit(actor, 'incident.approve', 'job', id, { incidentId, amount });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

export function addNote(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof NoteInput>): JobDto {
  requirePerm(actor, 'job.view');
  loadJob(ctx, id);
  ctx.db.tx(() => jobEvent(ctx, actor, id, 'note', null, null, i.note));
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- ảnh tình trạng (BR-05)
export function addPhoto(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PhotoInput>): JobDto {
  requirePerm(actor, 'job.view');
  const job = loadJob(ctx, id);
  if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(i.dataUrl);
  if (!m) throw badRequest('Ảnh phải là JPEG, PNG hoặc WebP');
  const buf = Buffer.from(m[2]!, 'base64');
  if (buf.length > MAX_PHOTO_BYTES) throw badRequest('Ảnh quá lớn');
  const n = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM job_photos WHERE job_id = ?', id)!.n as number;
  if (n >= MAX_PHOTOS) throw badRequest(`Mỗi đơn tối đa ${MAX_PHOTOS} ảnh`);
  ctx.db.tx(() => {
    ctx.db.run('INSERT INTO job_photos(id, job_id, kind, mime, data, caption, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), id, i.kind, m[1]!, buf, i.caption, actor.userId, ctx.now());
    jobEvent(ctx, actor, id, 'photo', null, null, i.caption);
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

export function getPhoto(ctx: AppContext, actor: Actor, jobId: string, photoId: string): { mime: string; data: Buffer } {
  requirePerm(actor, 'job.view');
  const r = ctx.db.get<Row>('SELECT mime, data FROM job_photos WHERE id = ? AND job_id = ?', photoId, jobId);
  if (!r) throw notFound('Ảnh');
  return { mime: r.mime, data: Buffer.from(r.data as Uint8Array) };
}

/** Đơn của một khách (lịch sử gửi đồ). */
export function jobsOfCustomer(ctx: AppContext, customerId: string): JobListItemDto[] {
  const shop = getShop(ctx);
  return ctx.db.all<Row>(`${LIST_SQL} WHERE j.customer_id = ? ORDER BY j.created_at DESC LIMIT 100`, customerId).map((r) => listItem(ctx, r, shop));
}

export { isFinal };
