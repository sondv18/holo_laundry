// SPDX-License-Identifier: GPL-3.0-or-later
// Tạo dữ liệu mẫu cho máy thử (KHÔNG dùng cho tiệm thật): tài khoản, nhân viên, bảng giá giặt, máy giặt, hóa chất,
// mẻ giặt và các đơn ở đủ trạng thái (trả từng phần, công nợ, sự cố chờ duyệt, hủy). Máy chủ phải đang chạy và chưa thiết lập lần đầu.
//   node scripts/demo.mjs http://127.0.0.1:48110 <file-ghi-tai-khoan>
// Mật khẩu sinh ngẫu nhiên, chỉ ghi vào file chỉ định (không in ra màn hình); LD_DEMO_OWNER_PASSWORD đặt sẵn mật khẩu chủ tiệm khi thử.
import fs from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const [base = 'http://127.0.0.1:48110', outFile] = process.argv.slice(2);
if (!outFile) {
  console.error('Cách dùng: node scripts/demo.mjs <địa chỉ máy chủ> <file ghi tài khoản>');
  process.exit(1);
}
const pw = () => randomBytes(9).toString('base64url');
const key = () => randomUUID();

class Client {
  cookie = '';
  csrf = '';
  async login(username, password) {
    const r = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
    if (!r.ok) throw new Error(`login ${username}: ${r.status} ${await r.text()}`);
    this.cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
    this.csrf = (await r.json()).csrfToken;
    return this;
  }
  async ok(method, url, body) {
    const r = await fetch(`${base}/api/v1${url}`, {
      method,
      headers: { cookie: this.cookie, 'x-csrf-token': this.csrf, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${await r.text()}`);
    return r.json();
  }
}

const st = await (await fetch(`${base}/api/v1/setup/status`)).json();
if (st.setup) {
  console.error('Máy chủ đã thiết lập rồi; dữ liệu mẫu chỉ chạy trên thư mục dữ liệu trống.');
  process.exit(1);
}
const acc = { owner: process.env.LD_DEMO_OWNER_PASSWORD || pw(), quanly: pw(), thungan: pw(), nv_hoa: pw(), nv_tuan: pw() };
let r = await fetch(`${base}/api/v1/setup`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ fullName: 'Chủ tiệm', username: 'owner', password: acc.owner, acceptTerms: true }),
});
if (!r.ok) throw new Error(`setup ${r.status} ${await r.text()}`);
fs.writeFileSync(outFile, `Tài khoản dữ liệu mẫu HOLO Laundry (${base}) - chỉ dùng thử\n` + Object.entries(acc).map(([u, p]) => `${u}\t${p}`).join('\n') + '\n');

const owner = await new Client().login('owner', acc.owner);
await owner.ok('PUT', '/shop', {
  name: 'Giặt Là Sạch Thơm',
  address: '25 Nguyễn Trãi, Q.5, TP.HCM',
  phone: '0909 252 525',
  timezone: 'Asia/Ho_Chi_Minh',
  expressPct: 50,
  storageGraceDays: 30,
  storageFeePerDay: 5000,
  compensationMultiple: 10,
  compensationCap: 1_000_000,
});
const users = {};
for (const [u, fullName, role] of [
  ['quanly', 'Trần Quản Lý', 'manager'],
  ['thungan', 'Lê Thu Ngân', 'cashier'],
  ['nv_hoa', 'Nguyễn Thị Hoa', 'washer'],
  ['nv_tuan', 'Phạm Tuấn', 'washer'],
])
  users[u] = (await owner.ok('POST', '/users', { username: u, fullName, role, password: acc[u] })).id;
const staff = {
  hoa: (await owner.ok('POST', '/staff', { name: 'Hoa', phone: '0901000001', userId: users.nv_hoa, isTech: true })).id,
  tuan: (await owner.ok('POST', '/staff', { name: 'Tuấn', phone: '0901000002', userId: users.nv_tuan, isTech: true })).id,
};
await owner.ok('POST', '/staff', { name: 'Thu Ngân', userId: users.thungan, isTech: false });

const svc = {};
for (const [k, name, groupName, kind, unit, price, minWeightG, turnaroundHours, commissionKind, commissionValue] of [
  ['giatsay', 'Giặt sấy gấp', 'Giặt thường', 'wash_dry', 'kg', 25000, 3000, 24, 'percent', 10],
  ['giatsayla', 'Giặt sấy là', 'Giặt thường', 'wash_dry', 'kg', 35000, 3000, 36, 'percent', 10],
  ['vest', 'Giặt khô vest', 'Giặt khô', 'dry_clean', 'item', 80000, 0, 72, 'fixed', 5000],
  ['aodai', 'Giặt khô áo dài', 'Giặt khô', 'dry_clean', 'item', 60000, 0, 72, 'fixed', 4000],
  ['chan', 'Giặt chăn bông', 'Chăn màn', 'wash_dry', 'item', 70000, 0, 48, 'percent', 8],
  ['rem', 'Giặt rèm (kg)', 'Chăn màn', 'wash_dry', 'kg', 30000, 2000, 48, 'percent', 8],
  ['giay', 'Vệ sinh giày', 'Giày', 'other', 'item', 50000, 0, 48, 'fixed', 10000],
  ['la', 'Là hơi', 'Là', 'iron', 'item', 10000, 0, 12, 'percent', 10],
  ['tay', 'Tẩy vết bẩn', 'Tẩy', 'stain', 'item', 30000, 0, 48, 'percent', 10],
])
  svc[k] = (await owner.ok('POST', '/services', { name, groupName, kind, unit, price, minWeightG, turnaroundHours, commissionKind, commissionValue })).id;

const mc = {
  g1: (await owner.ok('POST', '/machines', { name: 'Máy giặt 1', kind: 'wash_dry', capacityKg: 12 })).id,
  g2: (await owner.ok('POST', '/machines', { name: 'Máy giặt 2', kind: 'wash_dry', capacityKg: 18 })).id,
  kho: (await owner.ok('POST', '/machines', { name: 'Máy giặt khô', kind: 'dry_clean', capacityKg: 8 })).id,
};
const sup = {};
for (const [k, sku, name, unit, minStock, qty, unitCost] of [
  ['bot', 'BG01', 'Bột giặt', 'g', 3000, 20000, 40],
  ['xa', 'NX01', 'Nước xả', 'ml', 2000, 10000, 30],
  ['tay', 'TY01', 'Chất tẩy oxy', 'ml', 1000, 1500, 120],
  ['dungmoi', 'DM01', 'Dung môi giặt khô', 'ml', 5000, 4000, 90],
  ['tui', 'TU01', 'Túi nilon đóng gói', 'cái', 100, 500, 800],
]) {
  sup[k] = (await owner.ok('POST', '/supplies', { sku, name, unit, minStock })).id;
  await owner.ok('POST', '/stock/in', { clientKey: key(), supplyId: sup[k], qty, unitCost, supplier: 'Đại lý hóa chất Minh Phát' });
}

const quanly = await new Client().login('quanly', acc.quanly);
const thungan = await new Client().login('thungan', acc.thungan);
const hoa = await new Client().login('nv_hoa', acc.nv_hoa);

let phone = 9000;
const nextPhone = () => `09123${String(++phone).padStart(5, '0')}`;
/** Tạo đơn (thu ngân nhận, quản lý phân việc): lines [svcKey, qty], items [lineIndex, kind, description, pieces, weightG, extra]. */
const order = async (name, lines, items, extra = {}) => {
  const j = (
    await thungan.ok('POST', '/jobs', {
      clientKey: key(),
      customerName: name,
      customerPhone: extra.phone ?? nextPhone(),
      lines: lines.map(([k, qty]) => ({ kind: k === 'fee' ? 'fee' : ['giatsay', 'giatsayla', 'rem'].includes(k) ? 'kg' : 'item', serviceId: k === 'fee' ? null : svc[k], qty, ...(k === 'fee' ? { name: 'Giao tận nhà', price: 20000 } : {}) })),
      items: items.map(([lineIndex, kind, description, pieces, weightG, more = {}]) => ({ lineIndex, kind, description, pieces, weightG, ...more })),
      ...Object.fromEntries(Object.entries(extra).filter(([k]) => !['phone', 'tech'].includes(k))),
    })
  ).job;
  // Thu ngân nhận đồ, quản lý phân nhân viên phụ trách
  await quanly.ok('POST', `/jobs/${j.id}/assign`, { techStaffId: extra.tech ?? staff.hoa });
  return j;
};
const step = async (j, ...tos) => {
  let cur = (await hoa.ok('GET', `/jobs/${j.id}`)).status;
  for (const to of tos) {
    await hoa.ok('POST', `/jobs/${j.id}/status`, { from: cur, to, ...(to === 'washing' && (cur === 'checking' || cur === 'ready') ? { note: 'Còn vết ố, giặt lại' } : {}) });
    cur = to;
  }
};
const toReady = (j) => step(j, 'washing', 'drying', 'ironing', 'checking', 'packing', 'ready');

// 1. Mới nhận
const j1 = await order('Chị Lan', [['giatsay', 4200]], [[0, 'bag', 'Túi quần áo màu', 15, 4200]], { deposit: { method: 'cash', amount: 50000 } });
await order('Anh Minh', [['vest', 2], ['la', 3]], [
  [0, 'piece', 'Vest đen', 1, 900, { material: 'Len', color: 'Đen' }],
  [0, 'piece', 'Vest xám', 1, 900, { stains: 'Cà phê ở tay áo', condition: 'Sứt 1 cúc' }],
  [1, 'bag', 'Sơ mi trắng', 3, 600, { color: 'Trắng' }],
], { express: true, tech: staff.tuan });
// 2. Đang trong mẻ giặt (mẻ chạy trên Máy giặt 2, đã ghi hóa chất)
const j3 = await order('Cô Hạnh', [['giatsayla', 5600]], [[0, 'bag', 'Túi đồ trắng', 18, 5600, { color: 'Trắng' }]]);
const j4 = await order('Chú Bảy', [['chan', 1], ['rem', 3500]], [
  [0, 'piece', 'Chăn bông 2m', 1, 3000, { condition: 'Vỏ chăn sờn mép' }],
  [1, 'bag', 'Rèm phòng khách', 4, 3500],
], { deliveryMode: 'home', deliveryAddress: '12 Lê Hồng Phong, Q.10' });
const cand = await hoa.ok('GET', '/batches/candidates');
const b1 = await hoa.ok('POST', '/batches', { clientKey: key(), kind: 'wash_dry', machineId: mc.g2, itemIds: cand.filter((c) => [j3.id, j4.id].includes(c.jobId)).map((c) => c.id), note: 'Nước ấm' });
await hoa.ok('POST', `/batches/${b1.id}/supplies`, { clientKey: key(), supplyId: sup.bot, qty: 450 });
await hoa.ok('POST', `/batches/${b1.id}/supplies`, { clientKey: key(), supplyId: sup.xa, qty: 300 });
// 3. Đã qua mẻ (mẻ xong), đang kiểm tra / đóng gói / chờ trả
const j5 = await order('Chị Thu', [['giatsay', 3100]], [[0, 'bag', 'Túi đồ thể thao', 10, 3100]]);
const j6 = await order('Anh Dũng', [['giatsayla', 6800], ['tay', 1]], [
  [0, 'bag', 'Túi quần áo', 20, 6000],
  [1, 'piece', 'Áo phông trắng', 1, 200, { stains: 'Mực bút bi' }],
], { deposit: { method: 'transfer', amount: 100000 } });
const j7 = await order('Bà Tư', [['aodai', 2]], [
  [0, 'piece', 'Áo dài lụa đỏ', 1, 400, { material: 'Lụa' }],
  [0, 'piece', 'Áo dài xanh', 1, 400, { material: 'Lụa' }],
], { tech: staff.tuan });
const c2 = await hoa.ok('GET', '/batches/candidates');
const b2 = await hoa.ok('POST', '/batches', { clientKey: key(), kind: 'wash_dry', machineId: mc.g1, itemIds: c2.filter((c) => [j5.id, j6.id].includes(c.jobId)).map((c) => c.id) });
await hoa.ok('POST', `/batches/${b2.id}/supplies`, { clientKey: key(), supplyId: sup.bot, qty: 600 });
await hoa.ok('POST', `/batches/${b2.id}/supplies`, { clientKey: key(), supplyId: sup.tay, qty: 80 });
await hoa.ok('POST', `/batches/${b2.id}/finish`);
const b3 = await hoa.ok('POST', '/batches', { clientKey: key(), kind: 'dry_clean', machineId: mc.kho, itemIds: c2.filter((c) => c.jobId === j7.id).map((c) => c.id) });
await hoa.ok('POST', `/batches/${b3.id}/supplies`, { clientKey: key(), supplyId: sup.dungmoi, qty: 700 });
await hoa.ok('POST', `/batches/${b3.id}/finish`);
await step(j5, 'drying', 'checking');
await step(j6, 'drying', 'ironing', 'checking', 'packing', 'ready');
await thungan.ok('POST', `/jobs/${j6.id}/notify`, { channel: 'zalo' });
await step(j7, 'drying', 'ironing', 'checking', 'washing', 'drying', 'ironing', 'checking', 'packing', 'ready');

// 4. Trả từng phần: khách lấy túi trước, giày để lại
const j8 = await order('Chị Mai', [['giatsay', 3800], ['giay', 2]], [
  [0, 'bag', 'Túi quần áo', 12, 3800],
  [1, 'piece', 'Giày thể thao trắng', 1, 700],
  [1, 'piece', 'Giày vải', 1, 500],
]);
await toReady(j8);
let d8 = await thungan.ok('GET', `/jobs/${j8.id}`);
const bag8 = d8.items[0];
const need = Math.ceil((d8.due * bag8.pieces) / d8.pieces);
await thungan.ok('POST', `/jobs/${j8.id}/deliver`, { clientKey: key(), from: 'ready', itemIds: [bag8.id], countedPieces: bag8.pieces, payments: [{ method: 'cash', amount: need }], receiverName: 'Chị Mai' });

// 5. Đã trả hết, có đơn trả đủ và đơn ghi nợ
for (const [name, lines, items, debt] of [
  ['Anh Khoa', [['giatsay', 2500]], [[0, 'bag', 'Túi nhỏ', 6, 2500]], false],
  ['Chị Ngọc', [['vest', 1], ['la', 5]], [[0, 'piece', 'Vest be', 1, 900], [1, 'bag', 'Quần tây', 5, 1200]], false],
  ['Công ty Hòa Bình', [['giatsayla', 9000], ['fee', 1]], [[0, 'bag', 'Đồng phục nhân viên', 30, 9000]], true],
]) {
  const j = await order(name, lines, items, debt ? { deliveryMode: 'home', deliveryAddress: '88 Hùng Vương, Q.5' } : {});
  await toReady(j);
  const d = await thungan.ok('GET', `/jobs/${j.id}`);
  const all = d.items.filter((i) => i.state === 'in_shop');
  const cnt = all.reduce((a, i) => a + i.pieces, 0);
  const client = debt ? quanly : thungan;
  await client.ok('POST', `/jobs/${j.id}/deliver`, {
    clientKey: key(),
    from: 'ready',
    itemIds: all.map((i) => i.id),
    countedPieces: cnt,
    payments: [{ method: debt ? 'transfer' : 'cash', amount: debt ? 150000 : d.balance }],
    allowDebt: debt,
    receiverName: debt ? 'Chị Hương (lễ tân)' : name,
    note: debt ? 'Công ty thanh toán cuối tháng' : '',
  });
}

// 6. Sự cố chờ duyệt: vest bị phai màu khi giặt khô
const j9 = await order('Anh Phong', [['vest', 1]], [[0, 'piece', 'Vest xanh navy', 1, 900, { material: 'Len' }]], { tech: staff.tuan });
await step(j9, 'washing', 'drying', 'checking');
const d9 = await thungan.ok('GET', `/jobs/${j9.id}`);
await hoa.ok('POST', `/jobs/${j9.id}/incidents`, { itemId: d9.items[0].id, kind: 'damaged', description: 'Phai màu một mảng ở vai sau khi giặt khô', amount: 300000 });

// 7. Hủy: khách đổi ý trước khi giặt
const j10 = await order('Chị Yến', [['chan', 2]], [[0, 'piece', 'Chăn lông vũ', 1, 2500], [0, 'piece', 'Chăn mỏng', 1, 1500]], { deposit: { method: 'cash', amount: 50000 } });
await quanly.ok('POST', `/jobs/${j10.id}/cancel`, { reason: 'Khách đổi ý, lấy lại đồ', refundMethod: 'cash' });

void j1;
console.log(`Đã tạo dữ liệu mẫu. Tài khoản ghi ở ${outFile}`);
