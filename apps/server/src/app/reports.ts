// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo theo khoảng ngày (ngày, tuần, tháng) và xuất Excel cho báo cáo, bảng tiền công.
import ExcelJS from 'exceljs';
import { INCIDENT_KIND_LABELS, JOB_STATUS_LABELS, PAY_METHODS, PAY_METHOD_LABELS, dateTimeOf, dayOf, fmtKg, translate, type IncidentKind, type JobListItemDto, type Lang, type PayMethod, type ReportDto } from '@laundry/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { payroll } from './payroll.ts';
import { statusCounts } from './jobs.ts';
import { getShop } from './shop.ts';

export function report(ctx: AppContext, actor: Actor, from: string, to: string): ReportDto {
  requirePerm(actor, 'report.view');
  const q = (sql: string, ...p: (string | number)[]) => ctx.db.all<Row>(sql, ...p);
  const one = (sql: string, ...p: (string | number)[]) => ctx.db.get<Row>(sql, ...p)!;
  // Doanh thu ghi nhận ngày trả hết đồ
  const done = "j.status = 'delivered' AND j.delivered_day >= ? AND j.delivered_day <= ?";
  const tot = one(
    `SELECT COUNT(*) AS n, COALESCE(SUM(j.due),0) AS revenue, COALESCE(SUM(j.discount),0) AS discount, COALESCE(SUM(j.storage_fee),0) AS storage
     FROM jobs j WHERE ${done}`,
    from,
    to,
  );
  const lines = one(
    `SELECT COALESCE(SUM(CASE WHEN l.kind = 'kg' THEN l.amount - l.discount_share ELSE 0 END),0) AS kg,
      COALESCE(SUM(CASE WHEN l.kind = 'item' THEN l.amount - l.discount_share ELSE 0 END),0) AS item,
      COALESCE(SUM(CASE WHEN l.kind = 'fee' THEN l.amount - l.discount_share ELSE 0 END),0) AS fee,
      COALESCE(SUM(l.commission),0) AS commission
     FROM job_lines l JOIN jobs j ON j.id = l.job_id WHERE ${done}`,
    from,
    to,
  );
  // Phụ thu nhanh = tiền phải trả − (dòng sau giảm giá) − phí lưu; giảm giá chỉ phân bổ trên dòng
  const expressFees = Math.max(0, tot.revenue - lines.kg - lines.item - lines.fee - tot.storage);
  const received = one('SELECT COUNT(*) AS n FROM jobs WHERE day >= ? AND day <= ?', from, to).n as number;
  const recv = one(
    `SELECT COALESCE((SELECT SUM(l.qty) FROM job_lines l JOIN jobs j ON j.id = l.job_id WHERE l.kind = 'kg' AND j.day >= ? AND j.day <= ? AND j.status <> 'cancelled'),0) AS g,
      COALESCE((SELECT SUM(i.pieces) FROM job_items i JOIN jobs j ON j.id = i.job_id WHERE j.day >= ? AND j.day <= ? AND j.status <> 'cancelled'),0) AS pcs`,
    from,
    to,
    from,
    to,
  );
  const cancelled = one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'cancelled' AND day >= ? AND day <= ?", from, to).n as number;
  const refunds = one("SELECT COALESCE(SUM(amount),0) AS s FROM job_payments WHERE kind = 'refund' AND day >= ? AND day <= ?", from, to).s as number;
  // Chỉ hoàn tiền lập SAU khi trả đồ mới giảm lãi: tiền thừa và cọc trả lại khi hủy (không có client_key) chưa từng là doanh thu
  const lateRefunds = one(
    "SELECT COALESCE(SUM(p.amount),0) AS s FROM job_payments p JOIN jobs j ON j.id = p.job_id WHERE p.kind = 'refund' AND p.client_key IS NOT NULL AND j.status = 'delivered' AND p.created_at >= j.delivered_at AND p.day >= ? AND p.day <= ?",
    from,
    to,
  ).s as number;
  const compensation = one("SELECT COALESCE(SUM(amount),0) AS s FROM job_payments WHERE kind = 'compensation' AND day >= ? AND day <= ?", from, to).s as number;
  const suppliesCost = one("SELECT COALESCE(SUM(-qty * unit_cost),0) AS s FROM stock_moves WHERE kind = 'use' AND day >= ? AND day <= ?", from, to).s as number;
  const byMethod = Object.fromEntries(PAY_METHODS.map((m) => [m, 0])) as Record<PayMethod, number>;
  for (const r of q("SELECT method, SUM(CASE WHEN kind IN ('refund','compensation') THEN -amount ELSE amount END) AS s FROM job_payments WHERE day >= ? AND day <= ? GROUP BY method", from, to))
    byMethod[r.method as PayMethod] = r.s;
  const days = new Map<string, { day: string; received: number; delivered: number; revenue: number; kgG: number }>();
  const dayRow = (d: string) => days.get(d) ?? days.set(d, { day: d, received: 0, delivered: 0, revenue: 0, kgG: 0 }).get(d)!;
  for (const r of q('SELECT day, COUNT(*) AS n FROM jobs WHERE day >= ? AND day <= ? GROUP BY day', from, to)) dayRow(r.day).received = r.n;
  for (const r of q("SELECT j.day, SUM(l.qty) AS g FROM job_lines l JOIN jobs j ON j.id = l.job_id WHERE l.kind = 'kg' AND j.day >= ? AND j.day <= ? AND j.status <> 'cancelled' GROUP BY j.day", from, to))
    dayRow(r.day).kgG = r.g;
  for (const r of q(`SELECT j.delivered_day AS day, COUNT(*) AS n, SUM(j.due) AS rev FROM jobs j WHERE ${done} GROUP BY j.delivered_day`, from, to)) {
    dayRow(r.day).delivered = r.n;
    dayRow(r.day).revenue = r.rev;
  }
  const pay = payroll(ctx, actor, from, to);
  const byTech = pay.rows
    .filter((r) => r.jobs || r.revenue)
    .map((r) => ({ staffId: r.staffId, name: r.name, jobs: r.jobs, revenue: r.revenue, commission: r.commission }))
    .sort((a, b) => b.revenue - a.revenue);
  const byService = q(
    `SELECT l.name, l.kind, SUM(l.qty) AS qty, SUM(l.amount - l.discount_share) AS amount FROM job_lines l JOIN jobs j ON j.id = l.job_id
     WHERE ${done} GROUP BY l.name, l.kind ORDER BY amount DESC LIMIT 30`,
    from,
    to,
  ).map((r) => ({ name: r.name as string, kind: r.kind as string, unit: r.kind === 'kg' ? 'g' : '', qty: r.qty as number, amount: r.amount as number }));
  const avg = one(`SELECT AVG(j.ready_at - j.created_at) AS ms FROM jobs j WHERE ${done} AND j.ready_at IS NOT NULL`, from, to).ms as number | null;
  // Đúng hẹn: lần cuối vào Chờ trả không trễ hơn giờ hẹn
  const ontime = one(
    `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN (SELECT MAX(e.created_at) FROM job_events e WHERE e.job_id = j.id AND e.to_status = 'ready' AND e.kind IN ('status','rewash')) <= j.promised_at THEN 1 ELSE 0 END),0) AS ok
     FROM jobs j WHERE ${done} AND j.promised_at IS NOT NULL`,
    from,
    to,
  );
  const rewashes = one("SELECT COUNT(*) AS n FROM job_events e JOIN jobs j ON j.id = e.job_id WHERE e.kind = 'rewash' AND e.created_at >= ? AND e.created_at < ?", ...msRange(from, to)).n as number;
  const incidents = q(
    `SELECT kind, COUNT(*) AS n, COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END),0) AS amount FROM job_incidents
     WHERE created_at >= ? AND created_at < ? GROUP BY kind ORDER BY n DESC`,
    ...msRange(from, to),
  ).map((r) => ({ kind: r.kind as string, count: r.n as number, amount: r.amount as number }));
  const machines = q(
    `SELECT m.id, m.name, m.capacity_kg, COUNT(b.id) AS n, COALESCE(SUM(b.load_g),0) AS g, AVG(CAST(b.load_g AS REAL) / (m.capacity_kg * 1000)) AS pct
     FROM machines m LEFT JOIN batches b ON b.machine_id = m.id AND b.started_at >= ? AND b.started_at < ? GROUP BY m.id ORDER BY m.name`,
    ...msRange(from, to),
  ).map((r) => ({ id: r.id as string, name: r.name as string, batches: r.n as number, loadG: r.g as number, avgLoadPct: r.n ? Math.round((r.pct as number) * 1000) / 10 : null }));
  const lowStock = q('SELECT id, name, stock, min_stock, unit FROM supplies WHERE active = 1 AND stock <= min_stock ORDER BY stock - min_stock, name LIMIT 30').map((r) => ({
    id: r.id as string,
    name: r.name as string,
    stock: r.stock as number,
    minStock: r.min_stock as number,
    unit: r.unit as string,
  }));
  const { overdue, abandoned, incidents: _i, ...wip } = statusCounts(ctx);
  void _i;
  const debtNow = one(
    `SELECT COALESCE(SUM(j.due - COALESCE((SELECT SUM(CASE WHEN p.kind = 'refund' THEN -p.amount WHEN p.kind = 'compensation' THEN 0 ELSE p.amount END) FROM job_payments p WHERE p.job_id = j.id),0)),0) AS s
     FROM jobs j WHERE j.status = 'delivered' AND j.due > COALESCE((SELECT SUM(CASE WHEN p.kind = 'refund' THEN -p.amount WHEN p.kind = 'compensation' THEN 0 ELSE p.amount END) FROM job_payments p WHERE p.job_id = j.id),0)`,
  ).s as number;
  const cash = q('SELECT kind, category, SUM(amount) AS amount FROM cash_entries WHERE deleted_at IS NULL AND day >= ? AND day <= ? GROUP BY kind, category ORDER BY kind, amount DESC', from, to).map((r) => ({
    kind: r.kind as 'in' | 'out',
    category: r.category as string,
    amount: r.amount as number,
  }));
  const cashIn = cash.filter((c) => c.kind === 'in').reduce((a, c) => a + c.amount, 0);
  const cashOut = cash.filter((c) => c.kind === 'out').reduce((a, c) => a + c.amount, 0);
  const newCustomers = one('SELECT COUNT(*) AS n FROM customers c WHERE (SELECT MIN(j.day) FROM jobs j WHERE j.customer_id = c.id) BETWEEN ? AND ?', from, to).n as number;
  const grossProfit = tot.revenue - suppliesCost - lateRefunds - compensation;
  return {
    from,
    to,
    received,
    delivered: tot.n,
    cancelled,
    receivedKgG: recv.g,
    receivedPieces: recv.pcs,
    revenue: tot.revenue,
    kgRevenue: lines.kg,
    itemRevenue: lines.item,
    feeRevenue: lines.fee,
    expressFees,
    storageFees: tot.storage,
    discount: tot.discount,
    suppliesCost,
    compensation,
    refunds,
    grossProfit,
    byMethod,
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byTech,
    byService,
    avgTurnaroundHours: avg ? Math.round(avg / 360_000) / 10 : 0,
    onTimeRate: ontime.n ? Math.round((ontime.ok * 1000) / ontime.n) / 10 : null,
    rewashes,
    incidents,
    machines,
    lowStock,
    wip,
    overdueNow: overdue,
    abandonedNow: abandoned,
    debtNow,
    cash,
    cashIn,
    cashOut,
    commission: pay.total.commission,
    profit: grossProfit + cashIn - cashOut,
    newCustomers,
  };

  /** Khoảng mili-giây của các ngày from..to theo múi giờ tiệm (xấp xỉ: tìm mốc đầu ngày bằng dayOf). */
  function msRange(f: string, t: string): [number, number] {
    const tz = getShop(ctx).timezone || undefined;
    const start = (d: string) => {
      let ms = Date.parse(`${d}T00:00:00Z`) - 14 * 3_600_000;
      while (dayOf(ms, tz) < d) ms += 900_000;
      return ms;
    };
    const next = new Date(Date.parse(`${t}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    return [start(f), start(next)];
  }
}

// ---------- Excel
const MONEY = '#,##0';

function sheet(wb: ExcelJS.Workbook, name: string, title: string, head: string[], rows: (string | number)[][], moneyCols: number[]) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const h = ws.addRow(head);
  h.font = { bold: true };
  h.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  });
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => {
    c.width = i === 0 ? 24 : 15;
    if (moneyCols.includes(i)) c.numFmt = MONEY;
  });
  return ws;
}

export async function reportXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const r = report(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const shop = getShop(ctx).name;
  const range = `${shop} · ${from} → ${to}`;
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Tổng quan'),
    `${tr('Báo cáo')} ${range}`,
    [tr('Chỉ tiêu'), tr('Giá trị')],
    [
      [tr('Đơn nhận'), r.received],
      [tr('Cân nhận (kg)'), Math.round(r.receivedKgG / 100) / 10],
      [tr('Số món nhận'), r.receivedPieces],
      [tr('Đơn đã trả'), r.delivered],
      [tr('Đơn đã hủy'), r.cancelled],
      [tr('Doanh thu'), r.revenue],
      [tr('Tiền theo kg'), r.kgRevenue],
      [tr('Tiền theo món'), r.itemRevenue],
      [tr('Phụ phí'), r.feeRevenue],
      [tr('Phụ thu giặt nhanh'), r.expressFees],
      [tr('Phí lưu kho'), r.storageFees],
      [tr('Giảm giá'), r.discount],
      [tr('Hóa chất đã dùng'), r.suppliesCost],
      [tr('Bồi thường'), r.compensation],
      [tr('Hoàn tiền'), r.refunds],
      [tr('Lãi gộp'), r.grossProfit],
      ...PAY_METHODS.map((m) => [tr(PAY_METHOD_LABELS[m]), r.byMethod[m]] as [string, number]),
      [tr('Thu khác'), r.cashIn],
      [tr('Chi'), r.cashOut],
      [tr('Lãi lỗ'), r.profit],
      [tr('Hoa hồng nhân viên'), r.commission],
      [tr('Thời gian làm trung bình (giờ)'), r.avgTurnaroundHours],
      [tr('Tỉ lệ đúng hẹn (%)'), r.onTimeRate ?? ''],
      [tr('Lần giặt lại'), r.rewashes],
      [tr('Công nợ hiện tại'), r.debtNow],
      [tr('Khách mới'), r.newCustomers],
    ],
    [1],
  );
  sheet(wb, tr('Theo ngày'), range, [tr('Ngày'), tr('Đơn nhận'), tr('Cân nhận (kg)'), tr('Đơn đã trả'), tr('Doanh thu')], r.byDay.map((d) => [d.day, d.received, Math.round(d.kgG / 100) / 10, d.delivered, d.revenue]), [4]);
  sheet(wb, tr('Theo nhân viên'), range, [tr('Nhân viên'), tr('Đơn đã trả'), tr('Doanh thu'), tr('Hoa hồng')], r.byTech.map((s) => [s.name, s.jobs, s.revenue, s.commission]), [2, 3]);
  sheet(
    wb,
    tr('Dịch vụ'),
    range,
    [tr('Dịch vụ'), tr('Số lượng'), tr('Doanh thu')],
    r.byService.map((s) => [s.name, s.kind === 'kg' ? fmtKg(s.qty, lang) : s.qty, s.amount]),
    [2],
  );
  sheet(wb, tr('Máy giặt'), range, [tr('Máy'), tr('Số mẻ'), tr('Tổng cân (kg)'), tr('Tải trung bình (%)')], r.machines.map((m) => [m.name, m.batches, Math.round(m.loadG / 100) / 10, m.avgLoadPct ?? '']), []);
  sheet(wb, tr('Sự cố'), range, [tr('Loại'), tr('Số lần'), tr('Bồi thường')], r.incidents.map((x) => [tr(INCIDENT_KIND_LABELS[x.kind as IncidentKind] ?? x.kind), x.count, x.amount]), [2]);
  sheet(wb, tr('Tồn thấp'), range, [tr('Hóa chất'), tr('Tồn'), tr('Tồn tối thiểu')], r.lowStock.map((s) => [s.name, s.stock, s.minStock]), []);
  sheet(wb, tr('Thu chi'), range, [tr('Nhóm'), tr('Loại'), tr('Số tiền')], r.cash.map((c) => [c.category, tr(c.kind === 'in' ? 'Thu' : 'Chi'), c.amount]), [2]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Danh sách đơn theo bộ lọc (xuất Excel). */
export async function jobsXlsx(ctx: AppContext, actor: Actor, list: JobListItemDto[], lang: Lang): Promise<Buffer> {
  requirePerm(actor, 'job.view');
  const tr = (s: string) => translate(lang, s);
  const tz = getShop(ctx).timezone || undefined;
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Đơn giặt'),
    `${tr('Đơn giặt')} ${getShop(ctx).name}`,
    [tr('Mã đơn'), tr('Ngày nhận'), tr('Khách'), tr('Số điện thoại'), tr('Dịch vụ'), tr('Số món'), tr('Giặt nhanh'), tr('Nhân viên'), tr('Trạng thái'), tr('Hẹn trả'), tr('Phải trả'), tr('Đã trả'), tr('Còn nợ')],
    list.map((j) => [
      j.code,
      dayOf(j.createdAt, tz),
      j.customerName,
      j.customerPhone,
      j.summary,
      j.pieces,
      j.express ? tr('Có') : '',
      j.techName,
      tr(JOB_STATUS_LABELS[j.status]),
      j.promisedAt ? dateTimeOf(j.promisedAt, tz) : '',
      j.due,
      j.paid,
      j.debt,
    ]),
    [10, 11, 12],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function payrollXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const p = payroll(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const head = [tr('Nhân viên'), tr('Đơn đã trả'), tr('Doanh thu'), tr('Hoa hồng'), tr('Thưởng'), tr('Lương cứng'), tr('Phạt'), tr('Tạm ứng'), tr('Còn nhận')];
  const line = (n: string, r: Omit<(typeof p.rows)[number], 'staffId' | 'name'>) => [n, r.jobs, r.revenue, r.commission, r.bonus, r.salary, r.penalty, r.advance, r.net];
  const ws = sheet(wb, tr('Tiền công'), `${tr('Bảng tiền công')} ${getShop(ctx).name} · ${from} → ${to}`, head, [...p.rows.map((r) => line(r.name, r)), line(tr('Tổng'), p.total)], [2, 3, 4, 5, 6, 7, 8]);
  ws.lastRow!.font = { bold: true };
  sheet(
    wb,
    tr('Khoản điều chỉnh'),
    `${from} → ${to}`,
    [tr('Ngày'), tr('Nhân viên'), tr('Loại'), tr('Số tiền'), tr('Ghi chú')],
    p.items.map((i) => [i.day, i.staffName, tr({ bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' }[i.kind]), i.amount, i.note]),
    [3],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
