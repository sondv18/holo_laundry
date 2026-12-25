// SPDX-License-Identifier: GPL-3.0-or-later
// Đơn giặt nhiều trạng thái (BR-01 đến BR-26), mẻ giặt, hóa chất, sự cố, tiền công (TC-). Tên test theo mã quy tắc ở docs/02-dac-ta.md.
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

let t: TestApp;
let owner: Client;
let manager: Client;
let cashier: Client;
let washer: Client;
let clock = 0;
const staff: Record<string, string> = {};
const svc: Record<string, string> = {};
const sup: Record<string, string> = {};
const mc: Record<string, string> = {};
const DAY = '2026-12-15';
const HOUR = 3_600_000;
const DAY_MS = 86_400_000;

const key = () => randomUUID();
/** Đơn chuẩn: giặt sấy 4,2 kg (105.000 đ) + giặt khô vest ×2 (160.000 đ) = 265.000 đ; 1 túi 12 món + 2 vest = 14 món. */
const stdBody = () => ({
  clientKey: key(),
  customerName: 'Chị Lan',
  customerPhone: '0901 234 567',
  lines: [
    { kind: 'kg', serviceId: svc.giatsay, qty: 4200 },
    { kind: 'item', serviceId: svc.vest, qty: 2 },
  ],
  items: [
    { kind: 'bag', lineIndex: 0, description: 'Túi quần áo màu', pieces: 12, weightG: 4200 },
    { kind: 'piece', lineIndex: 1, description: 'Vest đen', material: 'Len', color: 'Đen', pieces: 1, weightG: 900 },
    { kind: 'piece', lineIndex: 1, description: 'Vest xám', stains: 'Vết cà phê ở tay', condition: 'Sứt 1 cúc', pieces: 1, weightG: 900 },
  ],
});
const newJob = (c: Client, body: Record<string, unknown> = {}) => c.req('POST', '/jobs', { ...stdBody(), ...body });
const ok = async (p: Promise<{ statusCode: number; body: string; json: () => any }>) => {
  const r = await p;
  if (r.statusCode >= 300) throw new Error(`${r.statusCode} ${r.body}`);
  return r.json();
};
const code = async (p: Promise<{ statusCode: number }>) => (await p).statusCode;
const status = (c: Client, id: string, from: string, to: string, body: Record<string, unknown> = {}) => c.req('POST', `/jobs/${id}/status`, { from, to, ...body });
/** Đi trọn quy trình tới Chờ trả. */
const toReady = async (id: string) => {
  for (const [a, b] of [
    ['received', 'washing'],
    ['washing', 'drying'],
    ['drying', 'ironing'],
    ['ironing', 'checking'],
    ['checking', 'packing'],
    ['packing', 'ready'],
  ])
    await ok(status(washer, id, a!, b!));
};
const deliver = (c: Client, id: string, itemIds: string[], countedPieces: number, payments: { method: string; amount: number }[], extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${id}/deliver`, { clientKey: key(), from: 'ready', itemIds, countedPieces, payments, receiverName: 'Chị Lan', ...extra });
const deliverAll = async (c: Client, id: string, payments: { method: string; amount: number }[], extra: Record<string, unknown> = {}) => {
  const j = await owner.ok('GET', `/jobs/${id}`);
  const left = j.items.filter((i: any) => i.state === 'in_shop');
  return deliver(
    c,
    id,
    left.map((i: any) => i.id),
    left.reduce((a: number, i: any) => a + i.pieces, 0),
    payments,
    extra,
  );
};

beforeEach(async () => {
  clock = Date.UTC(2026, 11, 15, 2, 0, 0);
  t = await makeApp();
  (t.ctx.opts as { now?: () => number }).now = () => clock++;
  owner = await setupOwner(t.app);
  await owner.ok('PUT', '/shop', { name: 'Giặt Là Thử', timezone: 'Asia/Ho_Chi_Minh', expressPct: 50, storageGraceDays: 30, storageFeePerDay: 5000, compensationMultiple: 10, compensationCap: 1_000_000 });
  const users: Record<string, string> = {};
  for (const [u, role] of [
    ['quanly', 'manager'],
    ['thungan', 'cashier'],
    ['thoan', 'washer'],
  ] as const)
    users[u] = (await owner.ok('POST', '/users', { username: u, fullName: u, role, password: 'matkhau123' })).id;
  staff.An = (await owner.ok('POST', '/staff', { name: 'An', userId: users.thoan })).id;
  staff.Binh = (await owner.ok('POST', '/staff', { name: 'Bình' })).id;
  svc.giatsay = (await owner.ok('POST', '/services', { name: 'Giặt sấy', kind: 'wash_dry', unit: 'kg', price: 25000, minWeightG: 3000, turnaroundHours: 24, commissionKind: 'percent', commissionValue: 10 })).id;
  svc.vest = (await owner.ok('POST', '/services', { name: 'Giặt khô vest', kind: 'dry_clean', unit: 'item', price: 80000, turnaroundHours: 72, commissionKind: 'fixed', commissionValue: 5000 })).id;
  svc.chan = (await owner.ok('POST', '/services', { name: 'Giặt chăn', kind: 'wash_dry', unit: 'item', price: 60000, turnaroundHours: 48 })).id;
  sup.bot = (await owner.ok('POST', '/supplies', { name: 'Bột giặt', unit: 'g', minStock: 2000 })).id;
  await owner.ok('POST', '/stock/in', { clientKey: key(), supplyId: sup.bot, qty: 10000, unitCost: 40 });
  mc.m1 = (await owner.ok('POST', '/machines', { name: 'Máy giặt 1', kind: 'wash_dry', capacityKg: 10 })).id;
  manager = new Client(t.app);
  await manager.login('quanly', 'matkhau123');
  cashier = new Client(t.app);
  await cashier.login('thungan', 'matkhau123');
  washer = new Client(t.app);
  await washer.login('thoan', 'matkhau123');
});
afterEach(async () => {
  await t.app.close();
});

describe('nhận đồ', () => {
  it('BR-01 bắt buộc khách, ít nhất một dịch vụ và một túi/món; khách cũ nhận theo số điện thoại', async () => {
    expect(await code(newJob(cashier, { customerName: '', customerPhone: '' }))).toBe(422);
    expect(await code(newJob(cashier, { lines: [] }))).toBe(422);
    expect(await code(newJob(cashier, { items: [] }))).toBe(422);
    const a = (await ok(newJob(cashier))).job;
    const b = (await ok(newJob(cashier, { customerName: 'Lan' }))).job;
    expect(a.customerId).toBe(b.customerId);
    expect(a.customerPhone).toBe('0901234567');
    expect(a.status).toBe('received');
    expect(a).toMatchObject({ subtotal: 265000, due: 265000, pieces: 14 });
    expect(a.summary).toBe('Giặt sấy 4,2 kg · Giặt khô vest ×2');
  });

  it('BR-02 mã đơn theo ngày GL-yyMMdd-NNN, tem từng túi/món theo mã đơn', async () => {
    const a = (await ok(newJob(cashier))).job;
    const b = (await ok(newJob(cashier))).job;
    expect(a.code).toBe('GL-261215-001');
    expect(b.code).toBe('GL-261215-002');
    expect(a.items.map((i: any) => i.tag)).toEqual(['GL-261215-001-01', 'GL-261215-001-02', 'GL-261215-001-03']);
    // tìm theo mã tem (quét tem túi)
    const found = await cashier.ok('GET', '/jobs?filter=all&q=GL-261215-002-03');
    expect(found.map((x: any) => x.id)).toEqual([b.id]);
  });

  it('BR-03 gửi lại cùng clientKey không tạo đơn, không thu cọc hai lần', async () => {
    const body = { ...stdBody(), deposit: { method: 'cash', amount: 100000 } };
    const a = await ok(cashier.req('POST', '/jobs', body));
    const b = await ok(cashier.req('POST', '/jobs', body));
    expect(b.job.id).toBe(a.job.id);
    expect(b.job.payments.length).toBe(1);
    const pay = { clientKey: key(), method: 'cash', amount: 50000 };
    await ok(cashier.req('POST', `/jobs/${a.job.id}/payments`, pay));
    const j = await ok(cashier.req('POST', `/jobs/${a.job.id}/payments`, pay));
    expect(j.paid).toBe(150000);
  });

  it('BR-04 tính theo kg có cân tối thiểu, theo món; giá khác bảng giá cần quyền; phụ phí cần tên và giá', async () => {
    const j = (await ok(newJob(cashier, { lines: [{ kind: 'kg', serviceId: svc.giatsay, qty: 2300 }], items: [{ pieces: 5, lineIndex: 0 }] }))).job;
    expect(j.lines[0]).toMatchObject({ qty: 2300, billedQty: 3000, amount: 75000 });
    // sai đơn vị
    expect(await code(newJob(cashier, { lines: [{ kind: 'kg', serviceId: svc.vest, qty: 1000 }] }))).toBe(422);
    // sửa giá: thu ngân không được, quản lý được
    const cheap = { lines: [{ kind: 'item', serviceId: svc.vest, qty: 2, price: 70000 }], items: [{ pieces: 2, lineIndex: 0 }] };
    expect(await code(newJob(cashier, cheap))).toBe(403);
    expect((await ok(newJob(manager, cheap))).job.subtotal).toBe(140000);
    expect(await code(newJob(cashier, { lines: [{ kind: 'fee', qty: 1, price: 20000 }] }))).toBe(422);
    expect(await code(newJob(cashier, { lines: [{ kind: 'fee', name: 'Giao tận nhà', qty: 1 }] }))).toBe(422);
    // món không gắn với phụ phí
    expect(await code(newJob(cashier, { lines: [{ kind: 'fee', name: 'Giao tận nhà', qty: 1, price: 20000 }], items: [{ pieces: 1, lineIndex: 0 }] }))).toBe(422);
  });

  it('BR-05 ảnh tình trạng: đúng định dạng, tối đa 12 ảnh, xem lại được', async () => {
    const j = (await ok(newJob(cashier))).job;
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(await code(cashier.req('POST', `/jobs/${j.id}/photos`, { dataUrl: 'data:image/gif;base64,R0lGOD' }))).toBe(422);
    let last: any;
    for (let k = 0; k < 12; k++) last = await ok(cashier.req('POST', `/jobs/${j.id}/photos`, { dataUrl: png, caption: `Vết ${k}` }));
    expect(last.photos.length).toBe(12);
    expect(await code(cashier.req('POST', `/jobs/${j.id}/photos`, { dataUrl: png }))).toBe(422);
    const img = await washer.req('GET', `/jobs/${j.id}/photos/${last.photos[0].id}`);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
  });

  it('BR-06 giặt nhanh phụ thu % trên tiền dịch vụ (không tính phụ phí), hẹn trả gợi ý theo thời gian làm', async () => {
    const lines = [
      { kind: 'kg', serviceId: svc.giatsay, qty: 4000 },
      { kind: 'fee', name: 'Giao tận nhà', qty: 1, price: 20000 },
    ];
    const normal = (await ok(newJob(cashier, { lines, items: [{ pieces: 8, lineIndex: 0 }], deliveryMode: 'home', deliveryAddress: '12 Hai Bà Trưng' }))).job;
    expect(normal.promisedAt - normal.createdAt).toBeGreaterThanOrEqual(24 * HOUR - 10);
    const fast = (await ok(newJob(cashier, { lines, items: [{ pieces: 8, lineIndex: 0 }], express: true, deliveryMode: 'home', deliveryAddress: '12 Hai Bà Trưng' }))).job;
    expect(fast).toMatchObject({ express: true, expressPct: 50, subtotal: 120000, expressFee: 50000, due: 170000 });
    expect(fast.promisedAt - fast.createdAt).toBeLessThanOrEqual(12 * HOUR + 10);
    // đổi % trong Cài đặt không đổi đơn đã nhận
    await owner.ok('PUT', '/shop', { name: 'Giặt Là Thử', timezone: 'Asia/Ho_Chi_Minh', expressPct: 100 });
    expect((await owner.ok('GET', `/jobs/${fast.id}`)).expressFee).toBe(50000);
    // giao tận nhà phải có địa chỉ
    expect(await code(newJob(cashier, { deliveryMode: 'home' }))).toBe(422);
  });

  it('BR-06 hẹn trả tự tính không rơi vào giờ đóng cửa: dời sang giờ mở cửa kế tiếp', async () => {
    const lines = [{ kind: 'kg', serviceId: svc.giatsay, qty: 4000 }];
    const items = [{ pieces: 8, lineIndex: 0 }];
    await owner.ok('PUT', '/shop', { name: 'Giặt Là Thử', timezone: 'Asia/Ho_Chi_Minh', expressPct: 50, openTime: '07:00', closeTime: '21:00' });
    // nhận lúc 15:00 giờ VN, giặt nhanh 12 giờ → 03:00 sáng hôm sau → dời 07:00
    clock = Date.UTC(2026, 11, 15, 8, 0, 0);
    const fast = (await ok(newJob(cashier, { lines, items, express: true }))).job;
    expect(fast.promisedAt).toBe(Date.UTC(2026, 11, 16, 0, 0, 0));
    // khách tự chọn giờ thì giữ nguyên
    const own = (await ok(newJob(cashier, { lines, items, promisedAt: Date.UTC(2026, 11, 15, 20, 0, 0) }))).job;
    expect(own.promisedAt).toBe(Date.UTC(2026, 11, 15, 20, 0, 0));
    // khách hẹn 03:00 sáng (giờ VN): vẫn lưu theo ý khách nhưng cảnh báo ngoài giờ mở cửa
    const late = await ok(newJob(cashier, { lines, items, promisedAt: Date.UTC(2026, 11, 15, 20, 0, 0) }));
    expect(late.warnings).toContain('Giờ hẹn trả ngoài giờ mở cửa');
    const inHours = await ok(newJob(cashier, { lines, items, promisedAt: Date.UTC(2026, 11, 16, 3, 0, 0) }));
    expect(inHours.warnings ?? []).not.toContain('Giờ hẹn trả ngoài giờ mở cửa');
    // tiệm mở qua đêm 18:00–02:00: 03:00 → 18:00 cùng ngày
    await owner.ok('PUT', '/shop', { name: 'Giặt Là Thử', timezone: 'Asia/Ho_Chi_Minh', expressPct: 50, openTime: '18:00', closeTime: '02:00' });
    const night = (await ok(newJob(cashier, { lines, items, express: true }))).job;
    expect(night.promisedAt).toBe(Date.UTC(2026, 11, 16, 11, 0, 0));
    expect(await code(owner.req('PUT', '/shop', { name: 'X', openTime: '25:00' }))).toBe(422);
  });

  it('BR-07 mô tả từng món, đếm món lúc nhận; thêm tem sau phải có lý do', async () => {
    const j = (await ok(newJob(cashier))).job;
    expect(j.items[2]).toMatchObject({ kind: 'piece', stains: 'Vết cà phê ở tay', condition: 'Sứt 1 cúc', lineName: 'Giặt khô vest', pieces: 1 });
    expect(await code(cashier.req('POST', `/jobs/${j.id}/items`, { kind: 'piece', description: 'Cà vạt', pieces: 1 }))).toBe(422);
    const k = await ok(cashier.req('POST', `/jobs/${j.id}/items`, { kind: 'piece', description: 'Cà vạt', pieces: 1, reason: 'Khách gửi thêm' }));
    expect(k.items.length).toBe(4);
    expect(k.items[3].tag).toBe(`${j.code}-04`);
    expect(k.pieces).toBe(15);
    expect(k.events.at(-1)).toMatchObject({ kind: 'item' });
  });
});

describe('trạng thái', () => {
  it('BR-08 chỉ chuyển theo bảng, trạng thái cũ thì 409, đúng quyền', async () => {
    const j = (await ok(newJob(cashier))).job;
    expect(await code(status(washer, j.id, 'received', 'ready'))).toBe(422);
    expect(await code(status(cashier, j.id, 'received', 'washing'))).toBe(403);
    await ok(status(washer, j.id, 'received', 'washing'));
    expect(await code(status(washer, j.id, 'received', 'washing'))).toBe(409);
    // đồ chỉ là: đi thẳng Đã nhận → Đang là
    const k = (await ok(newJob(cashier))).job;
    expect((await ok(status(washer, k.id, 'received', 'ironing'))).status).toBe('ironing');
  });

  it('BR-09 sửa thông tin và dịch vụ bắt buộc lý do, lưu bản trước khi sửa', async () => {
    const j = (await ok(newJob(cashier))).job;
    expect(await code(cashier.req('PUT', `/jobs/${j.id}`, { customerName: 'Chị Lan', customerPhone: '0901234567', note: 'Gấp' }))).toBe(422);
    const e = await ok(cashier.req('PUT', `/jobs/${j.id}`, { customerName: 'Chị Lan', customerPhone: '0901234567', note: 'Gấp', reason: 'Khách dặn thêm' }));
    expect(e.note).toBe('Gấp');
    expect(e.events.at(-1)).toMatchObject({ kind: 'edit', note: 'Khách dặn thêm' });
    // cân lại: giữ dòng cũ (id) thì món vẫn gắn dịch vụ
    const lines = j.lines.map((l: any) => ({ id: l.id, kind: l.kind, serviceId: l.serviceId, qty: l.kind === 'kg' ? 5000 : l.qty }));
    expect(await code(cashier.req('PUT', `/jobs/${j.id}/lines`, { lines }))).toBe(422);
    const r = await ok(cashier.req('PUT', `/jobs/${j.id}/lines`, { lines, reason: 'Cân lại khi phân loại' }));
    expect(r.subtotal).toBe(125000 + 160000);
    expect(r.items[0].lineName).toBe('Giặt sấy');
    expect(r.events.at(-1)).toMatchObject({ kind: 'lines' });
    const audit = t.ctx.db.get<any>("SELECT meta_json FROM audit_log WHERE action = 'job.lines'");
    expect(JSON.parse(audit.meta_json).before[0]).toMatchObject({ qty: 4200, amount: 105000 });
  });

  it('BR-10 giặt lại bắt buộc lý do và được đếm', async () => {
    const j = (await ok(newJob(cashier))).job;
    await toReady(j.id);
    expect(await code(status(washer, j.id, 'ready', 'washing'))).toBe(422);
    const r = await ok(status(washer, j.id, 'ready', 'washing', { note: 'Còn vết ố cổ áo' }));
    expect(r).toMatchObject({ status: 'washing', rewashCount: 1, readyAt: null });
    expect(r.events.at(-1)).toMatchObject({ kind: 'rewash', note: 'Còn vết ố cổ áo' });
  });

  it('BR-11 trễ hẹn: chưa xong mà quá giờ hẹn', async () => {
    const j = (await ok(newJob(cashier, { promisedAt: clock + 2 * HOUR }))).job;
    expect(j.overdue).toBe(false);
    clock += 3 * HOUR;
    expect((await cashier.ok('GET', '/jobs?filter=overdue')).map((x: any) => x.id)).toEqual([j.id]);
    await toReady(j.id);
    expect((await cashier.ok('GET', '/jobs?filter=overdue')).length).toBe(0);
  });

  it('BR-12 quá hạn lưu: Chờ trả quá số ngày miễn phí thì vào danh sách đồ bỏ quên và tính phí lưu', async () => {
    const j = (await ok(newJob(cashier))).job;
    await toReady(j.id);
    clock += 30 * DAY_MS - 1000;
    expect((await cashier.ok('GET', '/jobs?filter=abandoned')).length).toBe(0);
    clock += 2 * DAY_MS;
    const list = await cashier.ok('GET', '/jobs?filter=abandoned');
    expect(list.map((x: any) => x.id)).toEqual([j.id]);
    const d = await cashier.ok('GET', `/jobs/${j.id}`);
    expect(d).toMatchObject({ storageDays: 2, storageFee: 10000, due: 275000 });
    expect((await cashier.ok('GET', '/jobs/counts')).abandoned).toBe(1);
    await owner.login('owner', 'owner12345');
    const done = await ok(deliverAll(cashier, j.id, [{ method: 'cash', amount: 275000 }]));
    expect(done).toMatchObject({ status: 'delivered', due: 275000, storageFee: 10000 });
  });

  it('BR-13 báo khách đồ xong chỉ khi Chờ trả, ghi kênh', async () => {
    const j = (await ok(newJob(cashier))).job;
    expect(await code(cashier.req('POST', `/jobs/${j.id}/notify`, { channel: 'zalo' }))).toBe(422);
    await toReady(j.id);
    const r = await ok(cashier.req('POST', `/jobs/${j.id}/notify`, { channel: 'zalo' }));
    expect(r.notifiedAt).toBeGreaterThan(0);
    expect(r.events.at(-1)).toMatchObject({ kind: 'notify' });
  });
});

describe('mẻ giặt, hóa chất', () => {
  it('BR-14 gộp túi của nhiều đơn vào một mẻ không mất liên kết; không vượt công suất; mỗi món một mẻ đang chạy', async () => {
    const a = (await ok(newJob(cashier))).job;
    const b = (await ok(newJob(cashier, { customerName: 'Anh Tùng', customerPhone: '0912000111' }))).job;
    const bagA = a.items[0].id;
    const bagB = b.items[0].id;
    const cand = await washer.ok('GET', '/batches/candidates');
    expect(cand.map((c: any) => c.id)).toEqual(expect.arrayContaining([bagA, bagB]));
    // 4,2 + 4,2 + 0,9 + 0,9 + 0,9 = 11,1 kg > 10 kg
    expect(await code(washer.req('POST', '/batches', { clientKey: key(), machineId: mc.m1, itemIds: [bagA, bagB, a.items[1].id, a.items[2].id, b.items[1].id] }))).toBe(422);
    expect(await code(cashier.req('POST', '/batches', { clientKey: key(), machineId: mc.m1, itemIds: [bagA] }))).toBe(403);
    const body = { clientKey: key(), kind: 'wash_dry', machineId: mc.m1, itemIds: [bagA, bagB] };
    const m = await ok(washer.req('POST', '/batches', body));
    expect(m.code).toBe('ME-261215-01');
    expect(m).toMatchObject({ loadG: 8400, pieces: 24, status: 'running' });
    expect(new Set(m.items.map((i: any) => i.jobCode))).toEqual(new Set([a.code, b.code]));
    expect((await ok(washer.req('POST', '/batches', body))).id).toBe(m.id);
    // đơn Đã nhận tự sang Đang giặt
    expect((await owner.ok('GET', `/jobs/${a.id}`)).status).toBe('washing');
    // máy bận, túi đang trong mẻ
    expect(await code(washer.req('POST', '/batches', { clientKey: key(), machineId: mc.m1, itemIds: [a.items[1].id] }))).toBe(409);
    expect(await code(washer.req('POST', '/batches', { clientKey: key(), itemIds: [bagA] }))).toBe(409);
    // chưa xong mẻ thì không đóng gói được
    await ok(status(washer, a.id, 'washing', 'drying'));
    await ok(status(washer, a.id, 'drying', 'checking'));
    expect(await code(status(washer, a.id, 'checking', 'packing'))).toBe(422);
    await ok(washer.req('POST', `/batches/${m.id}/finish`));
    await ok(status(washer, a.id, 'checking', 'packing'));
    const d = await owner.ok('GET', `/jobs/${a.id}`);
    expect(d.items[0].batches).toEqual([{ id: m.id, code: m.code, status: 'done' }]);
  });

  it('BR-15 hóa chất dùng cho mẻ trừ kho không âm, giá vốn bình quân gia quyền', async () => {
    const a = (await ok(newJob(cashier))).job;
    const m = await ok(washer.req('POST', '/batches', { clientKey: key(), machineId: mc.m1, itemIds: [a.items[0].id] }));
    await owner.ok('POST', '/stock/in', { clientKey: key(), supplyId: sup.bot, qty: 10000, unitCost: 60 });
    const s = (await owner.ok('GET', '/supplies')).find((x: any) => x.id === sup.bot);
    expect(s).toMatchObject({ stock: 20000, cost: 50 });
    expect((await washer.ok('GET', '/supplies'))[0].cost).toBe(0);
    const use = { clientKey: key(), supplyId: sup.bot, qty: 150 };
    await ok(washer.req('POST', `/batches/${m.id}/supplies`, use));
    const r = await ok(washer.req('POST', `/batches/${m.id}/supplies`, use));
    expect(r.supplies).toEqual([{ supplyId: sup.bot, name: 'Bột giặt', unit: 'g', qty: 150, cost: 7500 }]);
    expect(await code(washer.req('POST', `/batches/${m.id}/supplies`, { clientKey: key(), supplyId: sup.bot, qty: 999999 }))).toBe(409);
    expect(await code(washer.req('POST', '/stock/adjust', { supplyId: sup.bot, counted: 1, reason: 'x' }))).toBe(403);
    await owner.ok('POST', '/stock/adjust', { supplyId: sup.bot, counted: 19800, reason: 'Kiểm kê cuối tháng' });
    const moves = await owner.ok('GET', `/stock/moves?supply=${sup.bot}`);
    expect(moves.map((x: any) => x.kind)).toEqual(['adjust', 'use', 'in', 'in']);
  });
});

describe('trả đồ, tiền', () => {
  it('BR-16 đếm món lúc trả phải khớp; trả từng phần phải thu đủ phần tương ứng; trả hết thu đúng số còn lại; gửi lại không trả hai lần', async () => {
    const j = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 50000 } }))).job;
    await toReady(j.id);
    const [bag, v1, v2] = j.items;
    expect(await code(deliver(cashier, j.id, [bag.id], 11, []))).toBe(422);
    // trả túi 12/14 món: tối thiểu ceil(265000 × 12 / 14) = 227143 đ
    expect(await code(deliver(cashier, j.id, [bag.id], 12, [{ method: 'cash', amount: 100000 }]))).toBe(422);
    const body = { clientKey: key(), from: 'ready', itemIds: [bag.id], countedPieces: 12, payments: [{ method: 'transfer', amount: 177143 }], receiverName: 'Chị Lan' };
    const p = await ok(cashier.req('POST', `/jobs/${j.id}/deliver`, body));
    expect(p).toMatchObject({ status: 'ready', deliveredPieces: 12, paid: 227143 });
    expect((await ok(cashier.req('POST', `/jobs/${j.id}/deliver`, body))).paid).toBe(227143);
    // trả lại túi đã trả
    expect(await code(deliver(cashier, j.id, [bag.id], 12, []))).toBe(422);
    // trả hết: phải thu đúng 37857
    expect(await code(deliver(cashier, j.id, [v1.id, v2.id], 2, [{ method: 'cash', amount: 30000 }]))).toBe(422);
    expect(await code(deliver(cashier, j.id, [v1.id, v2.id], 2, [{ method: 'cash', amount: 40000 }]))).toBe(422);
    const d = await ok(deliver(cashier, j.id, [v1.id, v2.id], 2, [{ method: 'cash', amount: 37857 }]));
    expect(d).toMatchObject({ status: 'delivered', due: 265000, paid: 265000, balance: 0, deliveredPieces: 14 });
    expect(d.items.every((i: any) => i.state === 'delivered')).toBe(true);
  });

  it('BR-16 khách trả trước dư thì hoàn tiền thừa khi trả hết', async () => {
    const j = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 265000 } }))).job;
    await ok(manager.req('POST', `/jobs/${j.id}/discount`, { discount: 15000, reason: 'Khách quen' }));
    await toReady(j.id);
    const d = await ok(deliverAll(cashier, j.id, []));
    expect(d).toMatchObject({ due: 250000, paid: 250000 });
    expect(d.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 15000 });
  });

  it('BR-17 cọc không vượt tiền đơn; thu trước không vượt số phải trả', async () => {
    expect(await code(newJob(cashier, { deposit: { method: 'cash', amount: 300000 } }))).toBe(422);
    expect(await code(newJob(washer, { deposit: { method: 'cash', amount: 1000 } }))).toBe(403);
    const j = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 200000 } }))).job;
    expect(await code(cashier.req('POST', `/jobs/${j.id}/payments`, { clientKey: key(), method: 'cash', amount: 70000 }))).toBe(422);
    expect((await ok(cashier.req('POST', `/jobs/${j.id}/payments`, { clientKey: key(), method: 'cash', amount: 65000 }))).balance).toBe(0);
  });

  it('BR-18 đơn đã trả không sửa, không hủy; điều chỉnh bằng chứng từ hoàn tiền có quyền và lý do', async () => {
    const j = (await ok(newJob(cashier))).job;
    await toReady(j.id);
    await ok(deliverAll(cashier, j.id, [{ method: 'cash', amount: 265000 }]));
    expect(await code(cashier.req('PUT', `/jobs/${j.id}`, { customerName: 'X', reason: 'x' }))).toBe(409);
    expect(await code(manager.req('POST', `/jobs/${j.id}/cancel`, { reason: 'x' }))).toBe(409);
    expect(await code(cashier.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 10000, reason: 'Ủi chưa phẳng' }))).toBe(403);
    expect(await code(manager.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 300000, reason: 'x' }))).toBe(422);
    const r = await ok(manager.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 10000, reason: 'Ủi chưa phẳng' }));
    expect(r.paid).toBe(255000);
  });

  it('lãi gộp chỉ trừ tiền hoàn sau khi trả đồ, không trừ cọc trả lại, tiền thừa', async () => {
    const gross = async () => (await owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`)).grossProfit as number;
    const refund = (id: string, amount: number) => manager.req('POST', `/jobs/${id}/refund`, { clientKey: key(), method: 'cash', amount, reason: 'Trả lại khách' });
    // Hủy phiếu, trả lại cọc: chưa từng là doanh thu
    const a = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 200000 } }))).job;
    await ok(manager.req('POST', `/jobs/${a.id}/cancel`, { reason: 'Khách đổi ý', refundMethod: 'cash' }));
    expect(await gross()).toBe(0);
    // Hoàn bớt cọc trước khi trả đồ: không giảm lãi
    const b = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 200000 } }))).job;
    await ok(refund(b.id, 200000));
    expect(await gross()).toBe(0);
    // Tiền thừa trả lại khi xong: lãi bằng đúng tiền phải trả
    const x = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 265000 } }))).job;
    await ok(manager.req('POST', `/jobs/${x.id}/discount`, { discount: 15000, reason: 'Khách quen' }));
    await toReady(x.id);
    expect((await ok(deliverAll(cashier, x.id, []))).due).toBe(250000);
    const r = await owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r.grossProfit).toBe(250000 - r.suppliesCost);
    // Hoàn sau khi trả đồ: giảm đúng số tiền hoàn
    await toReady(b.id);
    await ok(deliverAll(cashier, b.id, [{ method: 'cash', amount: 265000 }]));
    const before = await gross();
    await ok(refund(b.id, 10000));
    expect(await gross()).toBe(before - 10000);
  });

  it('BR-19 trả hết đồ khi chưa thu đủ chỉ khi có quyền và lý do; ghi công nợ, thu nợ sau', async () => {
    const j = (await ok(newJob(cashier))).job;
    await toReady(j.id);
    expect(await code(deliverAll(cashier, j.id, [{ method: 'cash', amount: 65000 }]))).toBe(422);
    expect(await code(deliverAll(cashier, j.id, [{ method: 'cash', amount: 65000 }], { allowDebt: true, note: 'Khách quen' }))).toBe(403);
    expect(await code(deliverAll(manager, j.id, [{ method: 'cash', amount: 65000 }], { allowDebt: true }))).toBe(422);
    const d = await ok(deliverAll(manager, j.id, [{ method: 'cash', amount: 65000 }], { allowDebt: true, note: 'Khách quen, cuối tuần trả' }));
    expect(d).toMatchObject({ status: 'delivered', debt: 200000 });
    expect((await cashier.ok('GET', '/jobs?filter=debt')).map((x: any) => x.id)).toEqual([j.id]);
    expect(await code(cashier.req('POST', `/jobs/${j.id}/payments`, { clientKey: key(), method: 'cash', amount: 250000 }))).toBe(422);
    const p = await ok(cashier.req('POST', `/jobs/${j.id}/payments`, { clientKey: key(), method: 'transfer', amount: 200000 }));
    expect(p.debt).toBe(0);
    expect((await cashier.ok('GET', '/jobs?filter=debt')).length).toBe(0);
  });

  it('BR-20 hủy đơn cần quyền và lý do, hoàn tiền đã thu; không hủy khi đồ đang trong mẻ hoặc đã trả một phần', async () => {
    const j = (await ok(newJob(cashier, { deposit: { method: 'cash', amount: 100000 } }))).job;
    expect(await code(cashier.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi ý' }))).toBe(403);
    expect(await code(manager.req('POST', `/jobs/${j.id}/cancel`, {}))).toBe(422);
    const m = await ok(washer.req('POST', '/batches', { clientKey: key(), itemIds: [j.items[0].id] }));
    expect(await code(manager.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi ý' }))).toBe(422);
    await ok(washer.req('POST', `/batches/${m.id}/finish`));
    const c = await ok(manager.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi ý' }));
    expect(c).toMatchObject({ status: 'cancelled', paid: 0 });
    expect(c.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 100000 });

    const k = (await ok(newJob(cashier))).job;
    await toReady(k.id);
    await ok(deliver(cashier, k.id, [k.items[1].id], 1, [{ method: 'cash', amount: 18929 }]));
    expect(await code(manager.req('POST', `/jobs/${k.id}/cancel`, { reason: 'x' }))).toBe(409);
  });

  it('BR-21 giảm giá cần quyền sửa giá và lý do, không lớn hơn tiền đơn, ghi nhật ký', async () => {
    const j = (await ok(newJob(cashier))).job;
    expect(await code(cashier.req('POST', `/jobs/${j.id}/discount`, { discount: 10000, reason: 'Quen' }))).toBe(403);
    expect(await code(manager.req('POST', `/jobs/${j.id}/discount`, { discount: 10000 }))).toBe(422);
    expect(await code(manager.req('POST', `/jobs/${j.id}/discount`, { discount: 300000, reason: 'x' }))).toBe(422);
    const r = await ok(manager.req('POST', `/jobs/${j.id}/discount`, { discount: 15000, reason: 'Khách quen' }));
    expect(r).toMatchObject({ discount: 15000, due: 250000 });
    expect(t.ctx.db.get<any>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'job.discount'").n).toBe(1);
  });

  it('BR-22 TC-01 TC-02 hoa hồng nhân viên phụ trách: mức riêng ghi đè mức chung, chốt lúc trả hết', async () => {
    await owner.ok('PUT', `/staff/${staff.An}/rates`, { rates: [{ serviceId: svc.giatsay, kind: 'percent', value: 20 }] });
    const j = (await ok(newJob(cashier))).job;
    expect(await code(cashier.req('POST', `/jobs/${j.id}/assign`, { techStaffId: staff.An }))).toBe(403);
    await ok(manager.req('POST', `/jobs/${j.id}/assign`, { techStaffId: staff.An }));
    await toReady(j.id);
    const d = await ok(deliverAll(cashier, j.id, [{ method: 'cash', amount: 265000 }]));
    // giặt sấy 20% × 105000 = 21000; vest cố định 5000 × 2 = 10000
    expect(d.lines.map((l: any) => l.commission)).toEqual([21000, 10000]);
    await owner.ok('PUT', `/staff/${staff.An}/rates`, { rates: [] });
    const p = await owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An')).toMatchObject({ jobs: 1, revenue: 265000, commission: 31000 });
    const mine = await washer.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(mine.rows.map((r: any) => r.name)).toEqual(['An']);
  });
});

describe('sự cố, bồi thường', () => {
  it('BR-23 ghi sự cố cho từng món, bồi thường không vượt giới hạn (hệ số × giá dịch vụ của món, trần mỗi món)', async () => {
    const j = (await ok(newJob(cashier))).job;
    const vest = j.items[1];
    // vest 80000 × 10 = 800000; túi 105000 × 10 = 1.050.000 → trần 1.000.000
    expect(vest.compensationCap).toBe(800000);
    expect(j.items[0].compensationCap).toBe(1_000_000);
    expect(await code(washer.req('POST', `/jobs/${j.id}/incidents`, { itemId: vest.id, kind: 'damaged', description: 'Rách lót', amount: 900000 }))).toBe(422);
    const r = await ok(washer.req('POST', `/jobs/${j.id}/incidents`, { itemId: vest.id, kind: 'damaged', description: 'Rách lót', amount: 300000 }));
    expect(r.incidents[0]).toMatchObject({ status: 'pending', cap: 800000, itemTag: vest.tag });
    expect(r.openIncidents).toBe(1);
    expect(await code(washer.req('POST', `/jobs/${j.id}/incidents`, { itemId: vest.id, kind: 'other', description: 'x' }))).toBe(422);
    expect((await cashier.ok('GET', '/jobs?filter=incident')).length).toBe(1);
    // món có sự cố chờ duyệt thì chưa trả được
    await toReady(j.id);
    expect(await code(deliver(cashier, j.id, [vest.id], 1, [{ method: 'cash', amount: 265000 }]))).toBe(422);
  });

  it('BR-24 duyệt bồi thường có quyền, không tự duyệt; thất lạc thì món không tính khi đếm trả; tiền bồi thường ra sổ quỹ', async () => {
    const j = (await ok(newJob(cashier))).job;
    const v2 = j.items[2];
    const r = await ok(cashier.req('POST', `/jobs/${j.id}/incidents`, { itemId: v2.id, kind: 'lost', description: 'Không tìm thấy vest xám', amount: 500000 }));
    const inc = r.incidents[0].id;
    const dec = (body: Record<string, unknown>, c = manager) => c.req('POST', `/jobs/${j.id}/incidents/${inc}/decide`, { clientKey: key(), ...body });
    expect(await code(dec({ approve: true }, cashier))).toBe(403);
    expect(await code(dec({ approve: true, amount: 900000 }))).toBe(422);
    const a = await ok(dec({ approve: true, amount: 600000, method: 'cash', note: 'Thỏa thuận với khách' }));
    expect(a.incidents[0]).toMatchObject({ status: 'approved', amount: 600000 });
    expect(a.items[2].state).toBe('lost');
    expect(a.pieces).toBe(13);
    expect(a.payments.at(-1)).toMatchObject({ kind: 'compensation', amount: 600000 });
    expect(a.paid).toBe(0);
    expect(await code(dec({ approve: false, note: 'x' }))).toBe(409);
    const cash = await owner.ok('GET', `/cash?day=${DAY}`);
    expect(cash.ticketCash).toBe(-600000);
    // trả nốt: món thất lạc không phải đếm
    await toReady(j.id);
    const d = await ok(deliverAll(cashier, j.id, [{ method: 'cash', amount: 265000 }]));
    expect(d).toMatchObject({ status: 'delivered', deliveredPieces: 13 });
    // người ghi sự cố không tự duyệt
    const k = (await ok(newJob(cashier))).job;
    const r2 = await ok(manager.req('POST', `/jobs/${k.id}/incidents`, { itemId: k.items[1].id, kind: 'damaged', description: 'Phai màu', amount: 0 }));
    expect(await code(manager.req('POST', `/jobs/${k.id}/incidents/${r2.incidents[0].id}/decide`, { clientKey: key(), approve: true }))).toBe(403);
    expect(await code(owner.req('POST', `/jobs/${k.id}/incidents/${r2.incidents[0].id}/decide`, { clientKey: key(), approve: false }))).toBe(422);
    const rej = await ok(owner.req('POST', `/jobs/${k.id}/incidents/${r2.incidents[0].id}/decide`, { clientKey: key(), approve: false, note: 'Phai do chất liệu, đã báo khi nhận' }));
    expect(rej.incidents[0].status).toBe('rejected');
  });
});

describe('tiền công, chốt kỳ', () => {
  it('TC-06 BR-25 kỳ đã chốt: không trả đồ, không hoàn tiền vào ngày trong kỳ; mở chốt có lý do', async () => {
    const j = (await ok(newJob(cashier))).job;
    await toReady(j.id);
    await owner.ok('POST', '/payroll/periods', { from: '2026-12-01', to: '2026-12-31' });
    expect(await code(deliverAll(cashier, j.id, [{ method: 'cash', amount: 265000 }]))).toBe(409);
    const periods = await owner.ok('GET', '/payroll/periods');
    await owner.ok('POST', `/payroll/periods/${periods[0].id}/reopen`, { reason: 'Trả đồ cuối tháng' });
    await ok(deliverAll(cashier, j.id, [{ method: 'cash', amount: 265000 }]));
  });

  it('TC-04 TC-05 thưởng, phạt, tạm ứng vào bảng tiền công, xuất Excel', async () => {
    await owner.ok('POST', '/payroll/items', { staffId: staff.An, day: DAY, kind: 'bonus', amount: 50000 });
    await owner.ok('POST', '/payroll/items', { staffId: staff.An, day: DAY, kind: 'advance', amount: 20000 });
    const p = await owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An').net).toBe(30000);
    expect((await owner.req('GET', `/payroll/export?from=${DAY}&to=${DAY}`)).statusCode).toBe(200);
  });
});

describe('báo cáo', () => {
  it('BR-26 doanh thu kg/món, phụ thu, hóa chất, bồi thường, đúng hẹn, giặt lại, công suất máy, công nợ', async () => {
    const j = (await ok(newJob(cashier, { promisedAt: clock + 5 * HOUR, express: true }))).job;
    await ok(manager.req('POST', `/jobs/${j.id}/assign`, { techStaffId: staff.An }));
    const m = await ok(washer.req('POST', '/batches', { clientKey: key(), machineId: mc.m1, itemIds: [j.items[0].id] }));
    await ok(washer.req('POST', `/batches/${m.id}/supplies`, { clientKey: key(), supplyId: sup.bot, qty: 100 }));
    await ok(washer.req('POST', `/batches/${m.id}/finish`));
    clock += 2 * HOUR;
    for (const [a, b] of [
      ['washing', 'drying'],
      ['drying', 'checking'],
      ['checking', 'packing'],
      ['packing', 'ready'],
    ])
      await ok(status(washer, j.id, a!, b!));
    await ok(status(washer, j.id, 'ready', 'washing', { note: 'Còn vết bẩn' }));
    for (const [a, b] of [
      ['washing', 'drying'],
      ['drying', 'checking'],
      ['checking', 'packing'],
      ['packing', 'ready'],
    ])
      await ok(status(washer, j.id, a!, b!));
    // 265000 + phụ thu nhanh 50% = 397500
    await ok(deliverAll(cashier, j.id, [{ method: 'cash', amount: 397500 }]));
    const k = (await ok(newJob(cashier, { customerPhone: '0988777666', customerName: 'Anh Hùng' }))).job;
    const inc = await ok(cashier.req('POST', `/jobs/${k.id}/incidents`, { itemId: k.items[1].id, kind: 'damaged', description: 'Sờn cổ', amount: 100000 }));
    await ok(manager.req('POST', `/jobs/${k.id}/incidents/${inc.incidents[0].id}/decide`, { clientKey: key(), approve: true, method: 'transfer' }));
    await toReady(k.id);
    await ok(deliverAll(manager, k.id, [{ method: 'card', amount: 65000 }], { allowDebt: true, note: 'Trừ dần' }));
    const r = await owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r).toMatchObject({
      received: 2,
      delivered: 2,
      receivedKgG: 8400,
      receivedPieces: 28,
      revenue: 662500,
      kgRevenue: 210000,
      itemRevenue: 320000,
      expressFees: 132500,
      suppliesCost: 4000,
      compensation: 100000,
      grossProfit: 662500 - 4000 - 100000,
      rewashes: 1,
      onTimeRate: 100,
      debtNow: 200000,
    });
    expect(r.byMethod).toMatchObject({ cash: 397500, card: 65000, transfer: -100000 });
    expect(r.byTech[0]).toMatchObject({ name: 'An', jobs: 1 });
    expect(r.machines[0]).toMatchObject({ name: 'Máy giặt 1', batches: 1, loadG: 4200, avgLoadPct: 42 });
    expect(r.incidents[0]).toMatchObject({ kind: 'damaged', count: 1, amount: 100000 });
    expect((await owner.req('GET', `/reports/export?from=${DAY}&to=${DAY}`)).statusCode).toBe(200);
    expect((await owner.req('GET', '/jobs/export?filter=all')).statusCode).toBe(200);
  });
});
