// SPDX-License-Identifier: GPL-3.0-or-later
// Nhận đồ (BR-01 đến BR-07): khách, dịch vụ theo kg (cân) hoặc theo món, phụ phí, tem từng túi/món
// (số món, cân, chất liệu, màu, vết bẩn, tình trạng), giặt nhanh, giao tận nhà, hẹn trả, cọc, ảnh.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Camera, Plus, Trash2, Zap } from 'lucide-react';
import {
  DELIVERY_MODE_LABELS,
  DELIVERY_MODES,
  ITEM_KIND_LABELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  billedGrams,
  expressFeeOf,
  lineAmount,
  type CustomerDto,
  type DeliveryMode,
  type ItemKind,
  type JobCreateResultDto,
  type PayMethod,
  fitOpeningHours,
  type ServiceDto,
  type ShopDto,
  type StaffDto,
} from '@laundry/shared';
import { api } from '../lib/api.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { fmtVnd, fromLocal, toLocal } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { printJob } from '../lib/print.ts';
import { shrinkImage } from '../lib/image.ts';
import { Button, Card, Field, Input, PageHeader, Select, Switch, cx } from '../components/ui.tsx';
import { kg } from '../components/JobBits.tsx';

// Gợi ý bấm nhanh; chỉ gọi t() lúc vẽ để đổi ngôn ngữ là đổi theo
const stains = () => [t('Ố vàng'), t('Dầu mỡ'), t('Cà phê'), t('Mực'), t('Máu'), t('Son'), t('Mốc'), t('Bùn đất')];
const conditions = () => [t('Rách'), t('Sờn'), t('Mất cúc'), t('Hỏng khóa'), t('Phai màu'), t('Xù lông'), t('Thủng'), t('Bung chỉ')];
const materials = () => [t('Cotton'), t('Len'), t('Lụa'), t('Da'), t('Jean'), t('Kaki'), t('Lông vũ'), t('Nỉ')];

interface Line {
  key: string;
  kind: 'kg' | 'item' | 'fee';
  serviceId: string | null;
  name: string;
  qty: number;
  price: number | null;
}
interface Item {
  key: string;
  kind: ItemKind;
  lineKey: string | null;
  description: string;
  pieces: number;
  weightG: number;
  material: string;
  color: string;
  stains: string;
  condition: string;
}

let seq = 0;
const k = () => `k${++seq}`;

export default function JobNew() {
  const nav = useNavigate();
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const [key] = useState(newKey);
  const [f, setF] = useState({
    customerId: null as string | null,
    customerName: '',
    customerPhone: '',
    express: false,
    deliveryMode: 'pickup' as DeliveryMode,
    deliveryAddress: '',
    note: '',
    promisedAt: null as number | null,
    techStaffId: '',
  });
  const [lines, setLines] = useState<Line[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [deposit, setDeposit] = useState<{ method: PayMethod; amount: number }>({ method: 'cash', amount: 0 });
  const [photos, setPhotos] = useState<string[]>([]);
  const [print, setPrint] = useState<boolean | null>(null);
  const { busy, run } = useAct([['jobs'], ['job-counts'], ['customers']]);
  const found = useQuery({
    queryKey: ['customers', f.customerPhone],
    queryFn: () => api.get<CustomerDto[]>(`/customers?q=${encodeURIComponent(f.customerPhone)}`),
    enabled: can('customer.manage') && f.customerPhone.replace(/\D/g, '').length >= 4 && !f.customerId,
  });
  const svcs = (services.data ?? []).filter((s) => s.active);
  const svcOf = (id: string | null) => svcs.find((s) => s.id === id) ?? services.data?.find((s) => s.id === id);
  const amountOf = (l: Line) => {
    const sv = svcOf(l.serviceId);
    const price = l.price ?? sv?.price ?? 0;
    const billed = l.kind === 'kg' ? billedGrams(l.qty, sv?.minWeightG ?? 0) : l.qty;
    return lineAmount(l.kind, price, billed);
  };
  const subtotal = lines.reduce((a, l) => a + amountOf(l), 0);
  const service = lines.filter((l) => l.kind !== 'fee').reduce((a, l) => a + amountOf(l), 0);
  const expressFee = f.express ? expressFeeOf(service, shop.data?.expressPct ?? 0) : 0;
  const total = subtotal + expressFee;
  const pieces = items.reduce((a, i) => a + i.pieces, 0);

  const addService = (sv: ServiceDto) => {
    const lk = k();
    const qty = sv.unit === 'kg' ? Math.max(sv.minWeightG, 1000) : 1;
    setLines([...lines, { key: lk, kind: sv.unit, serviceId: sv.id, name: '', qty, price: null }]);
    // Tự thêm tem: theo kg là một túi, theo món là một món
    setItems([...items, blankItem(sv.unit === 'kg' ? 'bag' : 'piece', lk, sv.unit === 'kg' ? qty : 0, sv.name)]);
  };
  const blankItem = (kind: ItemKind, lineKey: string | null, weightG = 0, description = ''): Item => ({
    key: k(),
    kind,
    lineKey,
    description,
    pieces: 1,
    weightG,
    material: '',
    color: '',
    stains: '',
    condition: '',
  });
  const setLine = (key: string, p: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const setItem = (key: string, p: Partial<Item>) => setItems(items.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const toggle = (it: Item, field: 'stains' | 'condition' | 'material', v: string) => {
    const list = it[field] ? it[field].split(', ').filter(Boolean) : [];
    const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
    setItem(it.key, { [field]: next.join(', ') });
  };

  const autoPrint = print ?? shop.data?.autoPrint ?? false;
  const valid = (f.customerName.trim() || f.customerPhone.trim()) && lines.length > 0 && items.length > 0 && lines.every((l) => l.kind !== 'fee' || (l.name.trim() && l.price !== null));
  const save = async () => {
    const lineIndex = (lk: string | null) => {
      const i = lines.findIndex((l) => l.key === lk);
      return i >= 0 && lines[i]!.kind !== 'fee' ? i : null;
    };
    const r = await run('save', () =>
      api.post<JobCreateResultDto>('/jobs', {
        clientKey: key,
        ...f,
        techStaffId: f.techStaffId || null,
        lines: lines.map((l) => ({ kind: l.kind, serviceId: l.serviceId, name: l.name, qty: l.qty, ...(l.price !== null ? { price: l.price } : {}) })),
        items: items.map((i) => ({ ...i, key: undefined, lineKey: undefined, lineIndex: lineIndex(i.lineKey) })),
        deposit: deposit.amount > 0 ? deposit : null,
      }),
    );
    if (!r) return;
    for (const w of r.warnings) toast(tMsg(w), 'info');
    for (const p of photos) await api.post(`/jobs/${r.job.id}/photos`, { kind: 'intake', dataUrl: p }).catch(() => toast(t('Một ảnh chưa lưu được, thêm lại ở chi tiết đơn'), 'error'));
    toast(t('Đã nhận đơn {code}', { code: r.job.code }));
    if (autoPrint) void printJob(r.job.id, 'receipt').then(() => printJob(r.job.id, 'tags'));
    nav(`/jobs/${r.job.id}`, { replace: true });
  };
  const addPhotos = async (files: FileList | null) => {
    const out: string[] = [];
    for (const file of [...(files ?? [])].slice(0, 12 - photos.length)) out.push(await shrinkImage(file));
    setPhotos([...photos, ...out]);
  };
  const techs = (staff.data ?? []).filter((s) => s.isTech && s.active);
  const quick = (hours: number) => {
    const d = new Date(Date.now() + hours * 3_600_000);
    if (hours >= 24) d.setHours(17, 0, 0, 0);
    const s = shop.data;
    setF({ ...f, promisedAt: s ? fitOpeningHours(d.getTime(), s.openTime, s.closeTime) : d.getTime() });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Nhận đồ')}
        subtitle={t('Cân hoặc đếm từng món, ghi vết bẩn và tình trạng lúc nhận để tránh tranh chấp khi trả.')}
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoPrint} onChange={(e) => setPrint(e.target.checked)} /> {t('In phiếu')}
            </label>
            <Button data-tour="intake-save" onClick={() => void save()} loading={busy === 'save'} disabled={!valid}>
              {t('Lưu đơn')}
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card tour="intake-customer" title={t('Khách hàng')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Số điện thoại')}>
              <Input
                value={f.customerPhone}
                onChange={(e) => setF({ ...f, customerPhone: e.target.value, customerId: null })}
                inputMode="tel"
                autoFocus
              />
            </Field>
            <Field label={t('Tên khách')}>
              <Input value={f.customerName} onChange={(e) => setF({ ...f, customerName: e.target.value, customerId: null })} />
            </Field>
          </div>
          {found.data && found.data.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {found.data.slice(0, 4).map((c) => (
                <li key={c.id}>
                  <button className="flex w-full gap-2 px-3 py-1.5 text-left hover:bg-slate-50" onClick={() => setF({ ...f, customerId: c.id, customerName: c.name, customerPhone: c.phone })}>
                    <span className="flex-1 font-medium">{c.name || t('(chưa có tên)')}</span>
                    <span className="text-slate-500">
                      {c.phone} · {t('{n} lần', { n: c.visits })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {f.customerId && <p className="mt-2 text-xs text-emerald-700">{t('Khách cũ: đơn gắn vào hồ sơ có sẵn.')}</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={t('Nhận đồ')}>
              <Select value={f.deliveryMode} onChange={(e) => setF({ ...f, deliveryMode: e.target.value as DeliveryMode })}>
                {DELIVERY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(DELIVERY_MODE_LABELS[m])}
                  </option>
                ))}
              </Select>
            </Field>
            {f.deliveryMode === 'home' && (
              <Field label={t('Địa chỉ giao')}>
                <Input value={f.deliveryAddress} onChange={(e) => setF({ ...f, deliveryAddress: e.target.value })} />
              </Field>
            )}
          </div>
        </Card>

        <Card tour="intake-services" title={t('Dịch vụ')} actions={<span className="text-sm text-slate-500">{t('Bấm dịch vụ để thêm')}</span>}>
          <div className="flex flex-wrap gap-1.5">
            {svcs.map((sv) => (
              <Button key={sv.id} size="sm" variant="outline" onClick={() => addService(sv)}>
                {sv.name} · {fmtVnd(sv.price)}/{sv.unit === 'kg' ? 'kg' : t('món')}
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={() => setLines([...lines, { key: k(), kind: 'fee', serviceId: null, name: '', qty: 1, price: null }])}>
              <Plus size={14} /> {t('Phụ phí')}
            </Button>
          </div>
          {!svcs.length && services.data && <p className="mt-2 text-sm text-amber-700">{t('Chưa có bảng giá. Chủ tiệm thêm dịch vụ ở Cài đặt → Bảng giá.')}</p>}
          {lines.length > 0 && (
            <table className="mt-3 w-full text-sm">
              <tbody>
                {lines.map((l) => {
                  const sv = svcOf(l.serviceId);
                  const billed = l.kind === 'kg' && sv ? billedGrams(l.qty, sv.minWeightG) : l.qty;
                  return (
                    <tr key={l.key} className="border-t border-slate-100 align-top">
                      <td className="py-1.5 pr-2">
                        {l.kind === 'fee' ? (
                          <Input value={l.name} placeholder={t('Giao tận nhà, tẩy thêm…')} onChange={(e) => setLine(l.key, { name: e.target.value })} />
                        ) : (
                          <div className="pt-1.5 font-medium">{sv?.name}</div>
                        )}
                        {l.kind === 'kg' && billed > l.qty && <div className="text-xs text-amber-700">{t('Tính tối thiểu {w}', { w: kg(billed) })}</div>}
                      </td>
                      <td className="w-32 py-1.5 pr-2">
                        {l.kind === 'kg' ? (
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              min={0.1}
                              step={0.1}
                              value={l.qty / 1000 || ''}
                              onChange={(e) => setLine(l.key, { qty: Math.max(1, Math.round(Number(e.target.value) * 1000) || 1) })}
                            />
                            <span className="text-xs text-slate-500">kg</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <Input type="number" min={1} value={l.qty} onChange={(e) => setLine(l.key, { qty: Math.max(1, Math.round(Number(e.target.value)) || 1) })} />
                            <span className="text-xs text-slate-500">{l.kind === 'item' ? t('món') : t('lần')}</span>
                          </div>
                        )}
                      </td>
                      <td className="w-32 py-1.5 pr-2">
                        {l.kind === 'fee' || can('job.price') ? (
                          <Input
                            type="number"
                            min={0}
                            step={1000}
                            value={l.price ?? sv?.price ?? ''}
                            onChange={(e) => setLine(l.key, { price: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })}
                            title={t('Đơn giá')}
                          />
                        ) : (
                          <div className="pt-1.5 text-right text-slate-500">{fmtVnd(sv?.price ?? 0)}</div>
                        )}
                      </td>
                      <td className="w-28 py-1.5 pt-3 text-right font-medium">{fmtVnd(amountOf(l))}</td>
                      <td className="w-8 py-1.5 pl-1">
                        <button
                          className="mt-1.5 text-slate-400 hover:text-red-600"
                          onClick={() => {
                            setLines(lines.filter((x) => x.key !== l.key));
                            setItems(items.map((i) => (i.lineKey === l.key ? { ...i, lineKey: null } : i)));
                          }}
                          aria-label={t('Bỏ')}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
            <div className="flex items-center gap-3">
              <Switch checked={f.express} onChange={(v) => setF({ ...f, express: v })} label={t('Giặt nhanh (+{p}%)', { p: shop.data?.expressPct ?? 0 })} />
              <span className="font-medium text-slate-700">{t('Giặt nhanh (+{p}%)', { p: shop.data?.expressPct ?? 0 })}</span>
              {f.express && <Zap size={16} className="text-amber-600" />}
            </div>
            <Row label={t('Tiền dịch vụ')} value={fmtVnd(subtotal)} />
            {expressFee > 0 && <Row label={t('Phụ thu giặt nhanh')} value={fmtVnd(expressFee)} />}
            <Row label={t('Tổng')} value={fmtVnd(total)} bold />
          </div>
        </Card>

        <Card
          tour="intake-items"
          className="xl:col-span-2"
          title={t('Túi, món ({n} tem, {p} món)', { n: items.length, p: pieces })}
          actions={
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setItems([...items, blankItem('bag', lines.find((l) => l.kind === 'kg')?.key ?? null)])}>
                <Plus size={14} /> {t('Túi')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setItems([...items, blankItem('piece', lines.find((l) => l.kind === 'item')?.key ?? null)])}>
                <Plus size={14} /> {t('Món lẻ')}
              </Button>
            </div>
          }
        >
          {!items.length && <p className="text-sm text-slate-500">{t('Mỗi túi hoặc món lẻ (vest, chăn, giày) là một tem riêng. Đếm số món trong túi để đối chiếu khi trả.')}</p>}
          <div className="space-y-3">
            {items.map((it, idx) => (
              <div key={it.key} className="rounded-lg border border-slate-200 p-3">
                <div className="grid gap-2 sm:grid-cols-6">
                  <Field label={`#${idx + 1}`}>
                    <Select value={it.kind} onChange={(e) => setItem(it.key, { kind: e.target.value as ItemKind })}>
                      {(['bag', 'piece'] as const).map((x) => (
                        <option key={x} value={x}>
                          {t(ITEM_KIND_LABELS[x])}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t('Mô tả')} className="sm:col-span-2">
                    <Input value={it.description} placeholder={t('Áo sơ mi trắng, chăn bông…')} onChange={(e) => setItem(it.key, { description: e.target.value })} />
                  </Field>
                  <Field label={t('Dịch vụ')}>
                    <Select value={it.lineKey ?? ''} onChange={(e) => setItem(it.key, { lineKey: e.target.value || null })}>
                      <option value="">—</option>
                      {lines
                        .filter((l) => l.kind !== 'fee')
                        .map((l) => (
                          <option key={l.key} value={l.key}>
                            {svcOf(l.serviceId)?.name}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  <Field label={t('Số món')}>
                    <Input type="number" min={1} value={it.pieces} onChange={(e) => setItem(it.key, { pieces: Math.max(1, Math.round(Number(e.target.value)) || 1) })} />
                  </Field>
                  <Field label={t('Cân (kg)')}>
                    <div className="flex gap-1">
                      <Input type="number" min={0} step={0.1} value={it.weightG / 1000 || ''} onChange={(e) => setItem(it.key, { weightG: Math.max(0, Math.round(Number(e.target.value) * 1000) || 0) })} />
                      <button className="text-slate-400 hover:text-red-600" onClick={() => setItems(items.filter((x) => x.key !== it.key))} aria-label={t('Bỏ')}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </Field>
                </div>
                <div className="mt-2 grid gap-2 lg:grid-cols-4">
                  <Field label={t('Chất liệu')}>
                    <Chips list={materials()} value={it.material} onToggle={(v) => toggle(it, 'material', v)} />
                  </Field>
                  <Field label={t('Màu')}>
                    <Input value={it.color} placeholder={t('Trắng, đen, màu…')} onChange={(e) => setItem(it.key, { color: e.target.value })} />
                  </Field>
                  <Field label={t('Vết bẩn')}>
                    <Chips list={stains()} value={it.stains} onToggle={(v) => toggle(it, 'stains', v)} />
                  </Field>
                  <Field label={t('Tình trạng')}>
                    <Chips list={conditions()} value={it.condition} onToggle={(v) => toggle(it, 'condition', v)} />
                  </Field>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card tour="intake-promise" title={t('Hẹn trả, cọc')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Hẹn trả')} hint={t('Bỏ trống: tự tính theo thời gian làm của dịch vụ')}>
              <Input type="datetime-local" value={toLocal(f.promisedAt)} onChange={(e) => setF({ ...f, promisedAt: fromLocal(e.target.value) })} />
              <div className="mt-1 flex gap-1">
                {[
                  [4, t('4 giờ')],
                  [24, t('Mai')],
                  [48, t('2 ngày')],
                  [72, t('3 ngày')],
                ].map(([h, l]) => (
                  <Button key={h} size="xs" variant="outline" onClick={() => quick(h as number)}>
                    {l}
                  </Button>
                ))}
              </div>
            </Field>
            {can('job.assign') && (
              <Field label={t('Nhân viên phụ trách')}>
                <Select value={f.techStaffId} onChange={(e) => setF({ ...f, techStaffId: e.target.value })}>
                  <option value="">{t('Phân sau')}</option>
                  {techs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {can('job.deliver') && (
              <Field label={t('Đặt cọc')}>
                <div className="flex gap-2">
                  <Input type="number" min={0} step={10000} value={deposit.amount || ''} onChange={(e) => setDeposit({ ...deposit, amount: Math.max(0, Number(e.target.value) || 0) })} />
                  <Select className="w-36" value={deposit.method} onChange={(e) => setDeposit({ ...deposit, method: e.target.value as PayMethod })}>
                    {PAY_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(PAY_METHOD_LABELS[m])}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
            )}
            <Field label={t('Ghi chú')}>
              <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t('Không sấy, giặt tay, gấp riêng…')} />
            </Field>
          </div>
        </Card>

        <Card tour="intake-photos" title={t('Ảnh tình trạng')}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm text-slate-500">{t('Chụp vết bẩn, chỗ rách, nhãn mác trước khi giặt.')}</span>
            {photos.length < 12 && (
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
                <Camera size={14} /> {t('Chụp, chọn ảnh')}
                <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void addPhotos(e.target.files)} />
              </label>
            )}
          </div>
          {photos.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {photos.map((p, i) => (
                <button key={i} className="aspect-square overflow-hidden rounded-lg border border-slate-200" onClick={() => setPhotos(photos.filter((_, x) => x !== i))} title={t('Bấm để bỏ ảnh')}>
                  <img src={p} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={cx('flex justify-between', bold && 'text-base font-semibold')}>
      <span className="text-slate-600">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function Chips({ list, value, onToggle }: { list: string[]; value: string; onToggle: (v: string) => void }) {
  const on = new Set(value.split(', ').filter(Boolean));
  return (
    <div className="flex flex-wrap gap-1">
      {list.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onToggle(c)}
          className={cx('rounded-full border px-2 py-0.5 text-xs font-medium', on.has(c) ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-400')}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
