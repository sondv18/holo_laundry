// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Cài đặt > Sao lưu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO: phần riêng của từng ngành chỉ là hàm dailyOrderSheets() bên dưới
// (đơn là gì, cột nào). Phần còn lại (lịch xuất, tên file, giữ 5 bản, tải về) giữ nguyên.
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { JOB_STATUS_LABELS, PAY_METHOD_LABELS, dayOf, type JobDto, type PayMethod } from '@laundry/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { backupOptions } from '../core/backup.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { jobDto } from './jobs.ts';
import { getShop } from './shop.ts';

/** Số file Excel giữ lại. */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const SETTING = 'backupOrdersExcel';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;

type ColType = 'text' | 'money' | 'int' | 'num' | 'datetime';
export interface Sheet {
  title: string;
  columns: { key: string; header: string; type?: ColType }[];
  rows: Record<string, unknown>[];
}

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>(SETTING, true);
}

export function setOrdersExcelEnabled(ctx: AppContext, actor: Actor, enabled: boolean): void {
  requirePerm(actor, 'settings.manage');
  ctx.db.tx(() => {
    ctx.setSetting(SETTING, enabled);
    ctx.audit(actor, 'settings.orders_excel', 'settings', SETTING, { enabled });
  });
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupOptions(ctx.opts.dataDir).dir, 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const tzOf = (ctx: AppContext) => getShop(ctx).timezone || undefined;

/** Ngày (yyyy-mm-dd) cách hôm nay `back` ngày; hôm nay theo múi giờ của tiệm, lùi ngày trên lịch (không lệch giờ mùa hè). */
function dayBefore(ctx: AppContext, back: number): string {
  const [y, m, d] = dayOf(ctx.now(), tzOf(ctx)).split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - back)).toISOString().slice(0, 10);
}

const kindLabel: Record<string, string> = { deposit: 'Đặt cọc', payment: 'Thu tiền', refund: 'Hoàn tiền', compensation: 'Bồi thường' };

/**
 * PHẦN RIÊNG TỪNG APP: các trang tính cho đơn của một ngày (theo cột ngày làm việc của chứng từ).
 * HOLO Laundry: Đơn giặt nhận hoặc trả trong ngày (mỗi đơn một dòng, cả đơn đã hủy kèm lý do; tiền tính như màn chi tiết đơn)
 * + Dịch vụ của các đơn đó + Thu tiền trong ngày (cọc, thu, hoàn, bồi thường của mọi đơn).
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const ids = ctx.db.all<Row>('SELECT id FROM jobs WHERE day = ? OR delivered_day = ? ORDER BY created_at', day, day).map((r) => r.id as string);
  const jobs = ids.map((id) => jobDto(ctx, id));
  const pays = ctx.db.all<Row>(
    `SELECT p.*, j.code, c.name AS customer_name, u.full_name AS staff FROM job_payments p JOIN jobs j ON j.id = p.job_id
     JOIN customers c ON c.id = j.customer_id LEFT JOIN users u ON u.id = p.created_by
     WHERE p.day = ? ORDER BY p.created_at`,
    day,
  );
  const methods = (j: JobDto) => [...new Set(j.payments.filter((p) => p.kind !== 'compensation').map((p) => PAY_METHOD_LABELS[p.method] ?? p.method))].join(', ');
  return [
    {
      title: 'Đơn giặt',
      columns: [
        { key: 'code', header: 'Mã đơn' },
        { key: 'at', header: 'Giờ nhận', type: 'datetime' },
        { key: 'delivered', header: 'Giờ trả', type: 'datetime' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'phone', header: 'Điện thoại' },
        { key: 'summary', header: 'Dịch vụ' },
        { key: 'pieces', header: 'Số món', type: 'int' },
        { key: 'express', header: 'Giặt nhanh' },
        { key: 'delivery', header: 'Giao nhận' },
        { key: 'subtotal', header: 'Tiền dịch vụ', type: 'money' },
        { key: 'expressFee', header: 'Phụ thu nhanh', type: 'money' },
        { key: 'storageFee', header: 'Phí lưu', type: 'money' },
        { key: 'discount', header: 'Giảm giá', type: 'money' },
        { key: 'due', header: 'Tổng tiền', type: 'money' },
        { key: 'paid', header: 'Đã thu', type: 'money' },
        { key: 'balance', header: 'Còn lại', type: 'money' },
        { key: 'methods', header: 'Hình thức' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: jobs.map((j) => ({
        code: j.code,
        at: j.createdAt,
        delivered: j.deliveredAt,
        status: JOB_STATUS_LABELS[j.status] ?? j.status,
        customer: j.customerName,
        phone: j.customerPhone,
        summary: j.summary,
        pieces: j.pieces,
        express: j.express ? 'Có' : '',
        delivery: j.deliveryMode === 'home' ? `Giao tận nhà${j.deliveryAddress ? `: ${j.deliveryAddress}` : ''}` : 'Khách tự lấy',
        subtotal: j.subtotal,
        expressFee: j.expressFee,
        storageFee: j.storageFee,
        discount: j.discount,
        due: j.due,
        paid: j.paid,
        balance: j.balance,
        methods: methods(j),
        note: [j.status === 'cancelled' && j.cancelReason ? `Lý do hủy: ${j.cancelReason}` : '', j.discountReason ? `Giảm giá: ${j.discountReason}` : '', j.note].filter(Boolean).join(' · '),
      })),
    },
    {
      title: 'Dịch vụ',
      columns: [
        { key: 'code', header: 'Mã đơn' },
        { key: 'name', header: 'Dịch vụ' },
        { key: 'kg', header: 'Số kg tính tiền', type: 'num' },
        { key: 'qty', header: 'Số món / lần', type: 'int' },
        { key: 'price', header: 'Đơn giá', type: 'money' },
        { key: 'amount', header: 'Thành tiền', type: 'money' },
        { key: 'status', header: 'Trạng thái' },
      ],
      rows: jobs.flatMap((j) =>
        j.lines.map((l) => ({
          code: j.code,
          name: l.name,
          kg: l.kind === 'kg' ? l.billedQty / 1000 : null,
          qty: l.kind === 'kg' ? null : l.qty,
          price: l.price,
          amount: l.amount,
          status: JOB_STATUS_LABELS[j.status] ?? j.status,
        })),
      ),
    },
    {
      title: 'Thu tiền',
      columns: [
        { key: 'code', header: 'Mã đơn' },
        { key: 'at', header: 'Giờ', type: 'datetime' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'kind', header: 'Loại' },
        { key: 'method', header: 'Hình thức' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'staff', header: 'Người thu' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: pays.map((r) => ({
        code: r.code,
        at: r.created_at,
        customer: r.customer_name,
        kind: kindLabel[r.kind] ?? r.kind,
        method: PAY_METHOD_LABELS[r.method as PayMethod] ?? r.method,
        amount: r.kind === 'refund' || r.kind === 'compensation' ? -r.amount : r.amount,
        staff: r.staff ?? '',
        note: r.note,
      })),
    },
  ];
}

/** Ngày giờ theo múi giờ tiệm, dạng Date có các thành phần UTC = giờ đồng hồ của tiệm (Excel không có múi giờ). */
function wallDate(ms: number, tz?: string): Date {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')));
}

async function sheetsToXlsx(sheets: Sheet[], tz?: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HOLO Laundry';
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.slice(0, 31));
    ws.addRow(s.columns.map((c) => c.header));
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows)
      ws.addRow(
        s.columns.map((c) => {
          const v = r[c.key];
          if (v === null || v === undefined) return '';
          if (c.type === 'datetime') return typeof v === 'number' ? wallDate(v, tz) : '';
          return v;
        }),
      );
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.type === 'money' ? 14 : c.type === 'datetime' ? 18 : Math.max(10, c.header.length + 2);
      if (c.type === 'money' || c.type === 'int') col.numFmt = '#,##0';
      if (c.type === 'num') col.numFmt = '#,##0.###';
      if (c.type === 'datetime') col.numFmt = 'hh:mm dd/mm/yyyy';
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày yyyy-mm-dd (ghi đè nếu đã có). Ngày không có đơn thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = `DonHang_${day}.xlsx`;
  const buf = await sheetsToXlsx(sheets, tzOf(ctx));
  const dir = ordersExcelDir(ctx);
  const tmp = path.join(dir, `${name}.tmp`);
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, path.join(dir, name));
  prune(dir);
  return name;
}

/**
 * Gọi định kỳ (cùng nhịp sao lưu hằng ngày). Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Ngày hôm nay chưa xuất vì còn đang làm việc.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const yesterday = dayBefore(ctx, 1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = dayBefore(ctx, back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

/** Kiểm tra mỗi giờ (lần đầu sau 1 phút). */
export function scheduleDailyOrdersExcel(ctx: AppContext, log: (msg: string, err?: unknown) => void): NodeJS.Timeout {
  const tick = () => {
    runDailyOrdersExcel(ctx).then(
      (files) => files.length && log(`orders excel ok: ${files.join(', ')}`),
      (e) => log('daily orders excel failed', e),
    );
  };
  setTimeout(tick, 60_000).unref();
  const t = setInterval(tick, 3600_000);
  t.unref();
  return t;
}

export function listOrdersExcel(ctx: AppContext, actor: Actor) {
  requirePerm(actor, 'settings.manage');
  const dir = ordersExcelDir(ctx);
  const items = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
  return { enabled: ordersExcelEnabled(ctx), keep: ORDERS_EXCEL_KEEP, items };
}

export function readOrdersExcel(ctx: AppContext, actor: Actor, name: string): Buffer {
  requirePerm(actor, 'settings.manage');
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
