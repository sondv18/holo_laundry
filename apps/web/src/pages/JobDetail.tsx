// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết một đơn giặt: khách, dịch vụ và tiền, tem từng túi/món (mẻ đã qua, sự cố), ảnh, lịch sử;
// nút thao tác theo trạng thái và quyền: giặt → sấy → là → kiểm tra → đóng gói → chờ trả → trả từng phần / trả hết.
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Camera, Copy, Printer, Tag } from 'lucide-react';
import {
  DELIVERY_MODE_LABELS,
  DELIVERY_MODES,
  INCIDENT_KIND_LABELS,
  INCIDENT_KINDS,
  INCIDENT_STATUS_LABELS,
  ITEM_KIND_LABELS,
  ITEM_STATE_LABELS,
  JOB_STATUS_LABELS,
  NOTIFY_CHANNEL_LABELS,
  NOTIFY_CHANNELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  isFinal,
  partialRequired,
  type DeliveryMode,
  type IncidentDto,
  type IncidentKind,
  type ItemKind,
  type JobDto,
  type JobEventKind,
  type JobItemDto,
  type JobStatus,
  type NotifyChannel,
  type PayMethod,
  type ServiceDto,
  type ShopDto,
  type StaffDto,
} from '@laundry/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd, fromLocal, toLocal } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { printJob } from '../lib/print.ts';
import { shrinkImage } from '../lib/image.ts';
import { QrImage } from '../components/QrImage.tsx';
import { ExpressMark, StatusBadge, kg } from '../components/JobBits.tsx';
import { Badge, Button, Card, Field, Input, Loading, Modal, Select, Textarea, cx } from '../components/ui.tsx';

const EVENT_LABELS: Record<JobEventKind, string> = {
  create: 'Nhận đồ',
  status: 'Đổi trạng thái',
  rewash: 'Giặt lại',
  assign: 'Phân nhân viên',
  lines: 'Sửa dịch vụ',
  item: 'Thêm tem',
  discount: 'Giảm giá',
  batch: 'Mẻ giặt',
  notify: 'Báo khách',
  payment: 'Thu tiền',
  refund: 'Hoàn tiền',
  deliver: 'Trả đồ',
  cancel: 'Hủy đơn',
  edit: 'Sửa thông tin',
  note: 'Ghi chú',
  photo: 'Thêm ảnh',
  incident: 'Sự cố',
};

type Dialog = 'deliver' | 'cancel' | 'refund' | 'pay' | 'edit' | 'lines' | 'item' | 'discount' | 'notify' | 'rewash' | null;

export default function JobDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobDto>(`/jobs/${id}`) });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const { busy, run } = useAct();
  const [dlg, setDlg] = useState<Dialog>(null);
  const [incidentItem, setIncidentItem] = useState<JobItemDto | null>(null);
  const [decide, setDecide] = useState<IncidentDto | null>(null);
  const [note, setNote] = useState('');
  if (q.isError) return <div className="p-6 text-slate-500">{t('Không tìm thấy đơn')}</div>;
  if (!q.data) return <Loading />;
  const j = q.data;
  const set = (r: JobDto | undefined) => r && qc.setQueryData(['job', id], r);
  const act = async (name: string, fn: () => Promise<JobDto>, ok?: string) => set(await run(name, fn, ok));
  const status = (to: JobStatus, extra: Record<string, unknown> = {}) =>
    act(to, () => api.post<JobDto>(`/jobs/${id}/status`, { from: j.status, to, ...extra }), t('Đã chuyển sang {s}', { s: t(JOB_STATUS_LABELS[to]) }));
  const techs = (staff.data ?? []).filter((s) => s.isTech && s.active);
  const open = !isFinal(j.status);
  const work = can('job.work');
  const st = j.status;
  const anyDelivered = j.items.some((i) => i.state === 'delivered');

  // Nút bước tiếp theo theo trạng thái (bảng chuyển ở docs/02-dac-ta.md mục 1)
  const next: ReactNode[] = [];
  const B = (k: string, label: string, onClick: () => void, variant: 'primary' | 'outline' = 'primary') => (
    <Button key={k} variant={variant} onClick={onClick} loading={busy === k}>
      {label}
    </Button>
  );
  if (work && st === 'received') {
    next.push(B('washing', t('Bắt đầu giặt'), () => void status('washing')));
    next.push(B('ironing', t('Chỉ là'), () => void status('ironing'), 'outline'));
    next.push(B('checking', t('Chuyển kiểm tra'), () => void status('checking'), 'outline'));
  }
  if (work && st === 'washing') next.push(B('drying', t('Giặt xong, sấy'), () => void status('drying')));
  if (work && st === 'drying') {
    next.push(B('ironing', t('Sấy xong, là'), () => void status('ironing')));
    next.push(B('checking', t('Không là, kiểm tra'), () => void status('checking'), 'outline'));
  }
  if (work && st === 'ironing') next.push(B('checking', t('Là xong, kiểm tra'), () => void status('checking')));
  if (work && st === 'checking') {
    next.push(B('packing', t('Đạt, đóng gói'), () => void status('packing')));
    next.push(B('ironing', t('Là lại'), () => void status('ironing'), 'outline'));
    next.push(B('rewash', t('Giặt lại'), () => setDlg('rewash'), 'outline'));
  }
  if (work && st === 'packing') next.push(B('ready', t('Đóng gói xong, chờ trả'), () => void status('ready')));
  if (st === 'ready') {
    if (can('job.deliver')) {
      next.push(B('deliver', t('Trả đồ'), () => setDlg('deliver')));
      next.push(B('notify', j.notifiedAt ? t('Báo khách lại') : t('Báo khách đồ xong'), () => setDlg('notify'), 'outline'));
    }
    if (work) next.push(B('rewash', t('Giặt lại'), () => setDlg('rewash'), 'outline'));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button className="mb-1 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800" onClick={() => nav(-1)}>
            <ArrowLeft size={14} /> {t('Đơn giặt')}
          </button>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-slate-900">
            {j.code} <StatusBadge status={j.status} partial={anyDelivered} />
            {j.express && <ExpressMark />}
            {j.overdue && <Badge color="red">{t('Trễ hẹn')}</Badge>}
            {j.abandoned && <Badge color="red">{t('Quá hạn lưu {n} ngày', { n: j.storageDays })}</Badge>}
            {j.debt > 0 && <Badge color="red">{t('Nợ {n}', { n: fmtVnd(j.debt) })}</Badge>}
          </h1>
          <div className="mt-1 text-sm text-slate-500">
            {j.customerName} {j.customerPhone} · {j.summary} · {t('Nhận lúc {at}', { at: fmtDateTime(j.createdAt) })}
            {j.createdBy && ` · ${j.createdBy}`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void printJob(j.id, 'receipt')}>
            <Printer size={14} /> {t('Phiếu nhận')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void printJob(j.id, 'tags')}>
            <Tag size={14} /> {t('In tem')}
          </Button>
          {anyDelivered && (
            <Button variant="outline" size="sm" onClick={() => void printJob(j.id, 'delivery')}>
              <Printer size={14} /> {t('Phiếu trả đồ')}
            </Button>
          )}
        </div>
      </div>

      {(next.length > 0 || open) && (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            {next}
            <span className="flex-1" />
            {open && can('job.deliver') && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('pay')}>
                {t('Thu tiền')}
              </Button>
            )}
            {open && can('job.price') && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('discount')}>
                {t('Giảm giá')}
              </Button>
            )}
            {open && can('job.create') && !anyDelivered && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('lines')}>
                {t('Sửa dịch vụ, cân lại')}
              </Button>
            )}
            {open && can('job.create') && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('item')}>
                {t('Thêm tem')}
              </Button>
            )}
            {open && can('job.create') && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('edit')}>
                {t('Sửa thông tin')}
              </Button>
            )}
            {open && can('job.cancel') && !anyDelivered && (
              <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDlg('cancel')}>
                {t('Hủy đơn')}
              </Button>
            )}
          </div>
        </Card>
      )}
      {j.status === 'delivered' && (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-600">{t('Đã trả hết đồ cho {name} lúc {at}', { name: j.receiverName, at: fmtDateTime(j.deliveredAt) })}</span>
            <span className="flex-1" />
            {can('job.deliver') && j.debt > 0 && (
              <Button size="sm" onClick={() => setDlg('pay')}>
                {t('Thu nợ')}
              </Button>
            )}
            {can('job.cancel') && j.paid > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('refund')}>
                {t('Hoàn tiền')}
              </Button>
            )}
          </div>
        </Card>
      )}
      {j.status === 'cancelled' && j.cancelReason && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {t('Đã hủy')}: {j.cancelReason}
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-4">
          <Card title={t('Khách và giao nhận')}>
            <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
              <Info
                k={t('Khách')}
                v={
                  <Link className="text-brand-700 hover:underline" to={`/customers?id=${j.customerId}`}>
                    {j.customerName || '—'} · {j.customerPhone}
                  </Link>
                }
              />
              <Info k={t('Nhận đồ')} v={t(DELIVERY_MODE_LABELS[j.deliveryMode])} />
              {j.deliveryMode === 'home' && <Info k={t('Địa chỉ giao')} v={j.deliveryAddress} />}
              <Info k={t('Hẹn trả')} v={j.promisedAt ? fmtDateTime(j.promisedAt) : '—'} />
              {j.note && <Info k={t('Ghi chú')} v={j.note} />}
              {j.readyAt && <Info k={t('Xong lúc')} v={fmtDateTime(j.readyAt)} />}
              {j.notifiedAt && <Info k={t('Đã báo khách')} v={fmtDateTime(j.notifiedAt)} />}
              {j.rewashCount > 0 && <Info k={t('Giặt lại')} v={t('{n} lần', { n: j.rewashCount })} />}
              <Info
                k={t('Nhân viên phụ trách')}
                v={
                  can('job.assign') && open ? (
                    <Select
                      className="h-8 max-w-56"
                      value={j.techStaffId ?? ''}
                      onChange={(e) => e.target.value && void act('assign', () => api.post<JobDto>(`/jobs/${id}/assign`, { techStaffId: e.target.value }), t('Đã phân nhân viên'))}
                    >
                      <option value="">{t('Chưa phân')}</option>
                      {techs.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    j.techName || '—'
                  )
                }
              />
            </dl>
          </Card>
          <Items job={j} onIncident={setIncidentItem} />
          {j.incidents.length > 0 && <Incidents job={j} onDecide={setDecide} />}
          <Photos job={j} onChange={set} />
        </div>

        <div className="space-y-4">
          <Money job={j} />
          <Card title={t('Lịch sử đơn')}>
            <ol className="space-y-2 text-sm">
              {[...j.events].reverse().map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-32 shrink-0 text-xs text-slate-500">{fmtDateTime(e.at)}</span>
                  <span className="min-w-0 flex-1">
                    <b className="font-semibold">{t(EVENT_LABELS[e.kind] ?? e.kind)}</b>
                    {e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus && (
                      <span className="text-slate-500">
                        {' '}
                        · {t(JOB_STATUS_LABELS[e.fromStatus])} → {t(JOB_STATUS_LABELS[e.toStatus])}
                      </span>
                    )}
                    {e.note && <span className="block text-slate-600">{e.note}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{e.by}</span>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex gap-2">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Thêm ghi chú (khách gọi, hẹn lại…)')} className="h-9" />
              <Button
                size="sm"
                disabled={!note.trim()}
                loading={busy === 'note'}
                onClick={async () => {
                  const r = await run('note', () => api.post<JobDto>(`/jobs/${id}/notes`, { note }));
                  if (r) {
                    set(r);
                    setNote('');
                  }
                }}
              >
                {t('Ghi')}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {dlg === 'deliver' && <DeliverDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'pay' && <PayDialog job={j} refund={false} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'refund' && <PayDialog job={j} refund onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'cancel' && <CancelDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'edit' && <EditDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'lines' && <LinesDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'item' && <ItemDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'discount' && <DiscountDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'notify' && <NotifyDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'rewash' && (
        <ReasonDialog
          title={t('Giặt lại')}
          hint={t('Đơn quay về Đang giặt và được đếm vào số lần giặt lại.')}
          onClose={() => setDlg(null)}
          onOk={async (reason) => {
            await status('washing', { note: reason });
            setDlg(null);
          }}
        />
      )}
      {incidentItem && <IncidentDialog job={j} item={incidentItem} onClose={() => setIncidentItem(null)} onDone={set} />}
      {decide && <DecideDialog job={j} incident={decide} onClose={() => setDecide(null)} onDone={set} />}
    </div>
  );
}

const Info = ({ k, v }: { k: string; v: ReactNode }) => (
  <>
    <dt className="text-slate-500">{k}</dt>
    <dd className="min-w-0 break-words">{v}</dd>
  </>
);

// ---------- tem từng túi / món
function Items({ job: j, onIncident }: { job: JobDto; onIncident: (i: JobItemDto) => void }) {
  return (
    <Card title={t('Túi, món ({n} tem, {p} món)', { n: j.items.length, p: j.pieces })}>
      <ul className="divide-y divide-slate-100 text-sm">
        {j.items.map((i) => (
          <li key={i.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold">{i.tag}</span>
              <Badge color={i.state === 'delivered' ? 'emerald' : i.state === 'lost' ? 'red' : 'slate'}>{t(ITEM_STATE_LABELS[i.state])}</Badge>
              <span className="text-slate-500">
                {t(ITEM_KIND_LABELS[i.kind])} · {t('{n} món', { n: i.pieces })}
                {i.weightG > 0 && ` · ${kg(i.weightG)}`}
              </span>
              <span className="flex-1" />
              {j.status !== 'cancelled' && i.state !== 'lost' && (
                <Button size="xs" variant="ghost" onClick={() => onIncident(i)}>
                  <AlertTriangle size={12} /> {t('Báo sự cố')}
                </Button>
              )}
            </div>
            <div className="mt-0.5 text-slate-700">
              {i.description || i.lineName || '—'}
              {i.lineName && i.description && <span className="text-slate-500"> · {i.lineName}</span>}
            </div>
            {(i.material || i.color || i.stains || i.condition) && (
              <div className="text-xs text-slate-500">{[i.material, i.color, i.stains && `${t('Vết bẩn')}: ${i.stains}`, i.condition && `${t('Tình trạng')}: ${i.condition}`].filter(Boolean).join(' · ')}</div>
            )}
            {i.batches.length > 0 && (
              <div className="text-xs text-slate-500">
                {t('Mẻ')}:{' '}
                {i.batches.map((b) => (
                  <Link key={b.id} to={`/batches?id=${b.id}`} className={cx('mr-1.5 hover:underline', b.status === 'running' ? 'font-semibold text-blue-700' : 'text-slate-600')}>
                    {b.code}
                  </Link>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Incidents({ job: j, onDecide }: { job: JobDto; onDecide: (x: IncidentDto) => void }) {
  const can = useApp((s) => s.can);
  return (
    <Card title={t('Sự cố, bồi thường')}>
      <ul className="divide-y divide-slate-100 text-sm">
        {j.incidents.map((x) => (
          <li key={x.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{x.itemTag}</span>
              <Badge color={x.kind === 'lost' ? 'red' : 'amber'}>{t(INCIDENT_KIND_LABELS[x.kind])}</Badge>
              <Badge color={x.status === 'pending' ? 'amber' : x.status === 'approved' ? 'emerald' : 'slate'}>{t(INCIDENT_STATUS_LABELS[x.status])}</Badge>
              <span className="flex-1" />
              <span className="font-semibold">{fmtVnd(x.amount)}</span>
              {x.status === 'pending' && can('incident.approve') && (
                <Button size="xs" onClick={() => onDecide(x)}>
                  {t('Xử lý')}
                </Button>
              )}
            </div>
            <div className="text-slate-700">{x.description}</div>
            <div className="text-xs text-slate-500">
              {x.by} · {fmtDateTime(x.at)} · {t('Tối đa {n}', { n: fmtVnd(x.cap) })}
              {x.decidedBy && ` · ${t('Xử lý')}: ${x.decidedBy}${x.decisionNote ? ` (${x.decisionNote})` : ''}`}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Money({ job: j }: { job: JobDto }) {
  return (
    <Card title={t('Dịch vụ và tiền')}>
      <table className="w-full text-sm">
        <tbody>
          {j.lines.map((l) => (
            <tr key={l.id} className="border-b border-slate-100">
              <td className="py-1.5 pr-2">{l.name}</td>
              <td className="py-1.5 pr-2 text-right text-slate-500 whitespace-nowrap">
                {l.kind === 'kg' ? (
                  <>
                    {kg(l.qty)}
                    {l.billedQty > l.qty && <span className="text-amber-700"> → {kg(l.billedQty)}</span>}
                  </>
                ) : (
                  `× ${l.qty}`
                )}{' '}
                × {fmtVnd(l.price)}
                {l.kind === 'kg' && '/kg'}
              </td>
              <td className="py-1.5 text-right font-medium">{fmtVnd(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 space-y-0.5 text-sm">
        {j.expressFee > 0 && <MRow k={t('Phụ thu giặt nhanh {p}%', { p: j.expressPct })} v={fmtVnd(j.expressFee)} />}
        {j.storageFee > 0 && <MRow k={t('Phí lưu kho')} v={fmtVnd(j.storageFee)} />}
        {j.discount > 0 && <MRow k={`${t('Giảm giá')}${j.discountReason ? ` (${j.discountReason})` : ''}`} v={`−${fmtVnd(j.discount)}`} />}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <Stat k={t('Phải trả')} v={fmtVnd(j.due)} strong />
        <Stat k={t('Đã thu')} v={fmtVnd(j.paid)} />
        <Stat k={j.balance >= 0 ? t('Còn lại') : t('Trả lại khách')} v={fmtVnd(Math.abs(j.balance))} strong />
      </div>
      {j.payments.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {j.payments.map((p) => (
            <li key={p.id} className="flex gap-3 py-1.5">
              <span className="w-32 text-xs text-slate-500">{fmtDateTime(p.at)}</span>
              <span className="flex-1">
                {p.kind === 'refund' ? t('Hoàn tiền') : p.kind === 'compensation' ? t('Bồi thường') : p.kind === 'deposit' ? t('Thu trước') : t('Thu khi trả đồ')} · {t(PAY_METHOD_LABELS[p.method])}
                {p.note && p.note !== 'Thu khi trả đồ' && <span className="text-slate-500"> · {p.note}</span>}
              </span>
              <span className={cx('font-semibold', (p.kind === 'refund' || p.kind === 'compensation') && 'text-red-600')}>
                {p.kind === 'refund' || p.kind === 'compensation' ? '−' : '+'}
                {fmtVnd(p.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
const MRow = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between">
    <span className="text-slate-600">{k}</span>
    <span>{v}</span>
  </div>
);
const Stat = ({ k, v, strong, hint }: { k: string; v: string; strong?: boolean; hint?: string }) => (
  <div className="rounded-lg bg-slate-50 p-2" title={hint}>
    <div className="text-xs text-slate-500">{k}</div>
    <div className={strong ? 'font-bold' : 'font-semibold'}>{v}</div>
  </div>
);

// ---------- ảnh
function Photos({ job: j, onChange }: { job: JobDto; onChange: (r: JobDto | undefined) => void }) {
  const { busy, run } = useAct();
  const [view, setView] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    for (const f of [...(files ?? [])]) {
      const dataUrl = await shrinkImage(f);
      onChange(await run('photo', () => api.post<JobDto>(`/jobs/${j.id}/photos`, { kind: j.status === 'received' ? 'intake' : j.status === 'delivered' ? 'delivery' : 'incident', dataUrl })));
    }
  };
  return (
    <Card
      title={t('Ảnh tình trạng')}
      actions={
        j.status !== 'cancelled' &&
        j.photos.length < 12 && (
          <label className={cx('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50', busy && 'opacity-50')}>
            <Camera size={14} /> {t('Thêm ảnh')}
            <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void add(e.target.files)} />
          </label>
        )
      }
    >
      {j.photos.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chụp vết bẩn, chỗ rách lúc nhận để tránh tranh chấp khi trả.')}</p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {j.photos.map((p) => (
            <button key={p.id} className="aspect-square overflow-hidden rounded-lg border border-slate-200" onClick={() => setView(p.id)}>
              <img src={`/api/v1/jobs/${j.id}/photos/${p.id}`} alt={p.caption} className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {view && (
        <Modal open wide onClose={() => setView(null)} title={t('Ảnh')}>
          <img src={`/api/v1/jobs/${j.id}/photos/${view}`} alt="" className="mx-auto max-h-[70vh]" />
        </Modal>
      )}
    </Card>
  );
}

// ---------- hộp thoại
interface DlgProps {
  job: JobDto;
  onClose: () => void;
  onDone: (r: JobDto | undefined) => void;
}
const Foot = ({ onClose, onOk, busy, label, disabled, danger }: { onClose: () => void; onOk: () => void; busy: boolean; label: string; disabled?: boolean; danger?: boolean }) => (
  <>
    <Button variant="ghost" onClick={onClose}>
      {t('Đóng')}
    </Button>
    <Button variant={danger ? 'danger' : 'primary'} onClick={onOk} loading={busy} disabled={disabled}>
      {label}
    </Button>
  </>
);
const MethodSelect = ({ value, onChange }: { value: PayMethod; onChange: (m: PayMethod) => void }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value as PayMethod)}>
    {PAY_METHODS.map((m) => (
      <option key={m} value={m}>
        {t(PAY_METHOD_LABELS[m])}
      </option>
    ))}
  </Select>
);
/** Chạy thao tác trong hộp thoại: xong thì cập nhật đơn và đóng. */
function useDlg(onDone: (r: JobDto | undefined) => void, onClose: () => void, keys?: string[][]) {
  const { busy, run } = useAct(keys);
  const go = async (fn: () => Promise<JobDto>, ok = t('Đã lưu')) => {
    const r = await run('x', fn, ok);
    if (r) {
      onDone(r);
      onClose();
    }
    return r;
  };
  return { busy: busy === 'x', go };
}

function ReasonDialog({ title, hint, onClose, onOk }: { title: string; hint?: string; onClose: () => void; onOk: (reason: string) => Promise<void> }) {
  const [r, setR] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <Foot
          onClose={onClose}
          busy={busy}
          label={t('Xác nhận')}
          disabled={!r.trim()}
          onOk={async () => {
            setBusy(true);
            await onOk(r.trim());
            setBusy(false);
          }}
        />
      }
    >
      {hint && <p className="mb-3 text-sm text-slate-600">{hint}</p>}
      <Field label={t('Lý do')}>
        <Input value={r} onChange={(e) => setR(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function PayLines({ value, onChange, total }: { value: { method: PayMethod; amount: number }[]; onChange: (v: { method: PayMethod; amount: number }[]) => void; total: number }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {PAY_METHODS.map((m) => (
          <Button key={m} size="sm" variant={value.length === 1 && value[0]!.method === m ? 'primary' : 'outline'} onClick={() => onChange([{ method: m, amount: value.length === 1 ? value[0]!.amount : total }])}>
            {t(PAY_METHOD_LABELS[m])}
          </Button>
        ))}
      </div>
      {value.map((p, k) => (
        <div key={k} className="flex items-center gap-2">
          <Select className="w-40" value={p.method} onChange={(e) => onChange(value.map((x, i) => (i === k ? { ...x, method: e.target.value as PayMethod } : x)))}>
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(PAY_METHOD_LABELS[m])}
              </option>
            ))}
          </Select>
          <Input type="number" min={0} step={1000} value={p.amount} onChange={(e) => onChange(value.map((x, i) => (i === k ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)))} />
        </div>
      ))}
      {value.length < 3 && (
        <button className="text-sm text-brand-700" onClick={() => onChange([...value, { method: 'transfer', amount: Math.max(0, total - value.reduce((a, x) => a + x.amount, 0)) }])}>
          {t('+ Chia nhiều cách trả')}
        </button>
      )}
    </div>
  );
}

/** BR-16, BR-19: chọn túi/món giao, đếm món, thu tiền (trả từng phần hoặc trả hết, có thể ghi nợ). */
function DeliverDialog({ job: j, onClose, onDone }: DlgProps) {
  const can = useApp((s) => s.can);
  const inShop = j.items.filter((i) => i.state === 'in_shop');
  const blocked = new Set(j.incidents.filter((x) => x.status === 'pending').map((x) => x.itemId));
  const [sel, setSel] = useState<Set<string>>(() => new Set(inShop.filter((i) => !blocked.has(i.id)).map((i) => i.id)));
  const [counted, setCounted] = useState<number | ''>('');
  const left = Math.max(0, j.balance);
  const [pays, setPays] = useState<{ method: PayMethod; amount: number }[]>(left ? [{ method: 'cash', amount: left }] : []);
  const [receiverName, setName] = useState(j.customerName);
  const [receiverPhone, setPhone] = useState(j.customerPhone);
  const [refundMethod, setRefund] = useState<PayMethod>('cash');
  const [debt, setDebt] = useState(false);
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, go } = useDlg(onDone, onClose, [['jobs'], ['job-counts'], ['cash'], ['payroll'], ['report']]);
  const chosen = inShop.filter((i) => sel.has(i.id));
  const expected = chosen.reduce((a, i) => a + i.pieces, 0);
  const final = chosen.length === inShop.length;
  const total = j.items.filter((i) => i.state !== 'lost').reduce((a, i) => a + i.pieces, 0);
  const after = j.items.filter((i) => i.state === 'delivered').reduce((a, i) => a + i.pieces, 0) + expected;
  const need = final ? left : Math.max(0, partialRequired(j.due, after, total) - j.paid);
  const transfer = pays.find((p) => p.method === 'transfer')?.amount ?? 0;
  const qr = useQuery({ queryKey: ['vietqr', transfer, j.code], queryFn: () => api.get<{ payload: string | null }>(`/vietqr?amount=${transfer}&code=${j.code}`), enabled: transfer > 0 });
  const paying = pays.reduce((a, p) => a + p.amount, 0);
  const moneyOk = final ? paying === left || (debt && paying <= left && !!note.trim()) : paying >= need && paying <= left;
  const save = () =>
    go(
      () =>
        api.post<JobDto>(`/jobs/${j.id}/deliver`, {
          clientKey: key,
          from: 'ready',
          itemIds: chosen.map((i) => i.id),
          countedPieces: counted === '' ? -1 : counted,
          payments: pays.filter((p) => p.amount > 0),
          refundMethod,
          allowDebt: debt,
          receiverName,
          receiverPhone,
          note,
        }),
      final ? t('Đã trả hết đồ') : t('Đã trả một phần'),
    ).then((r) => r && void printJob(r.id, 'delivery'));
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('Trả đồ {code}', { code: j.code })}
      footer={
        <Foot
          onClose={onClose}
          onOk={() => void save()}
          busy={busy}
          label={final ? t('Xác nhận trả hết') : t('Xác nhận trả một phần')}
          disabled={(!chosen.length && inShop.length > 0) || counted !== expected || !moneyOk || !receiverName.trim()}
        />
      }
    >
      <div className="space-y-3">
        <div>
          <div className="mb-1 text-sm font-medium text-slate-700">{t('Chọn túi, món giao cho khách')}</div>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
            {inShop.map((i) => (
              <li key={i.id}>
                <label className={cx('flex items-center gap-2 px-3 py-1.5', blocked.has(i.id) && 'opacity-50')}>
                  <input
                    type="checkbox"
                    disabled={blocked.has(i.id)}
                    checked={sel.has(i.id)}
                    onChange={(e) => {
                      const s = new Set(sel);
                      if (e.target.checked) s.add(i.id);
                      else s.delete(i.id);
                      setSel(s);
                    }}
                  />
                  <span className="font-mono">{i.tag}</span>
                  <span className="flex-1 truncate">{i.description || i.lineName}</span>
                  <span className="text-slate-500">{t('{n} món', { n: i.pieces })}</span>
                  {blocked.has(i.id) && <span className="text-xs text-red-600">{t('Sự cố chờ duyệt')}</span>}
                </label>
              </li>
            ))}
          </ul>
        </div>
        <Field label={t('Đếm số món thực trả (lúc nhận: {n} món)', { n: expected })} hint={counted !== '' && counted !== expected ? t('Không khớp: đếm lại hoặc báo sự cố thất lạc cho món thiếu') : undefined}>
          <Input type="number" min={0} value={counted} onChange={(e) => setCounted(e.target.value === '' ? '' : Math.max(0, Math.round(Number(e.target.value))))} className={cx(counted !== '' && counted !== expected && 'border-red-400')} />
        </Field>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <Stat k={t('Phải trả')} v={fmtVnd(j.due)} />
          <Stat k={t('Đã thu')} v={fmtVnd(j.paid)} />
          <Stat k={j.balance >= 0 ? t('Còn phải thu') : t('Trả lại khách')} v={fmtVnd(Math.abs(j.balance))} strong />
        </div>
        {!final && <p className="text-sm text-amber-700">{t('Trả một phần: cần thu tối thiểu {n} lần này.', { n: fmtVnd(need) })}</p>}
        {left > 0 && <PayLines value={pays} onChange={setPays} total={final ? left : need} />}
        {j.balance < 0 && final && (
          <Field label={t('Trả lại tiền thừa bằng')}>
            <MethodSelect value={refundMethod} onChange={setRefund} />
          </Field>
        )}
        {transfer > 0 && qr.data?.payload && (
          <div className="flex justify-center">
            <QrImage text={qr.data.payload} size={180} />
          </div>
        )}
        {final && left > 0 && can('job.price') && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={debt} onChange={(e) => setDebt(e.target.checked)} /> {t('Cho khách nợ phần còn lại (ghi công nợ)')}
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Người nhận đồ')}>
            <Input value={receiverName} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('Số điện thoại người nhận')}>
            <Input value={receiverPhone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label={debt ? t('Lý do cho nợ') : t('Ghi chú')} className="sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function PayDialog({ job: j, refund, onClose, onDone }: DlgProps & { refund: boolean }) {
  const [method, setMethod] = useState<PayMethod>('cash');
  const [amount, setAmount] = useState(refund ? 0 : Math.max(0, j.balance));
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, go } = useDlg(onDone, onClose, [['jobs'], ['cash'], ['report']]);
  const save = () =>
    go(() => (refund ? api.post<JobDto>(`/jobs/${j.id}/refund`, { clientKey: key, method, amount, reason: note }) : api.post<JobDto>(`/jobs/${j.id}/payments`, { clientKey: key, method, amount, note })));
  return (
    <Modal
      open
      onClose={onClose}
      title={refund ? t('Hoàn tiền cho khách') : j.status === 'delivered' ? t('Thu nợ') : t('Thu cọc, thu trước')}
      footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy} label={refund ? t('Hoàn tiền') : t('Thu tiền')} disabled={!amount || (refund && !note.trim())} danger={refund} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Hình thức')}>
          <MethodSelect value={method} onChange={setMethod} />
        </Field>
        <Field label={t('Số tiền')}>
          <Input type="number" min={0} step={1000} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} autoFocus />
        </Field>
        <Field label={refund ? t('Lý do hoàn tiền') : t('Ghi chú')} className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {refund && <p className="mt-2 text-xs text-slate-500">{t('Đơn đã trả đồ không sửa được nữa; hoàn tiền là chứng từ điều chỉnh liên kết với đơn.')}</p>}
    </Modal>
  );
}

function CancelDialog({ job: j, onClose, onDone }: DlgProps) {
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const { busy, go } = useDlg(onDone, onClose, [['jobs'], ['job-counts'], ['cash']]);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Hủy đơn {code}', { code: j.code })}
      footer={<Foot onClose={onClose} onOk={() => void go(() => api.post<JobDto>(`/jobs/${j.id}/cancel`, { reason, refundMethod: method }), t('Đã hủy đơn'))} busy={busy} label={t('Hủy đơn')} disabled={!reason.trim()} danger />}
    >
      <div className="space-y-3">
        {j.paid > 0 && (
          <Field label={t('Hoàn lại {n} đã thu bằng', { n: fmtVnd(j.paid) })}>
            <MethodSelect value={method} onChange={setMethod} />
          </Field>
        )}
        <Field label={t('Lý do hủy')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}

function EditDialog({ job: j, onClose, onDone }: DlgProps) {
  const [f, setF] = useState({
    customerName: j.customerName,
    customerPhone: j.customerPhone,
    deliveryMode: j.deliveryMode,
    deliveryAddress: j.deliveryAddress,
    note: j.note,
    promisedAt: j.promisedAt,
    reason: '',
  });
  const { busy, go } = useDlg(onDone, onClose);
  const S = (k: 'customerName' | 'customerPhone' | 'deliveryAddress' | 'note' | 'reason') => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Modal open wide onClose={onClose} title={t('Sửa thông tin đơn')} footer={<Foot onClose={onClose} onOk={() => void go(() => api.put<JobDto>(`/jobs/${j.id}`, f))} busy={busy} label={t('Lưu')} disabled={!f.reason.trim()} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên khách')}>
          <Input {...S('customerName')} />
        </Field>
        <Field label={t('Số điện thoại')}>
          <Input {...S('customerPhone')} />
        </Field>
        <Field label={t('Nhận đồ')}>
          <Select value={f.deliveryMode} onChange={(e) => setF({ ...f, deliveryMode: e.target.value as DeliveryMode })}>
            {DELIVERY_MODES.map((m) => (
              <option key={m} value={m}>
                {t(DELIVERY_MODE_LABELS[m])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Địa chỉ giao')}>
          <Input {...S('deliveryAddress')} />
        </Field>
        <Field label={t('Hẹn trả')}>
          <Input type="datetime-local" value={toLocal(f.promisedAt)} onChange={(e) => setF({ ...f, promisedAt: fromLocal(e.target.value) })} />
        </Field>
        <Field label={t('Ghi chú')}>
          <Input {...S('note')} />
        </Field>
        <Field label={t('Lý do sửa')} className="sm:col-span-2">
          <Input {...S('reason')} />
        </Field>
      </div>
    </Modal>
  );
}

/** BR-09: cân lại, đổi dịch vụ, thêm phụ phí trước khi trả món nào. */
function LinesDialog({ job: j, onClose, onDone }: DlgProps) {
  const can = useApp((s) => s.can);
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const [lines, setLines] = useState(() => j.lines.map((l) => ({ id: l.id as string | null, kind: l.kind, serviceId: l.serviceId, name: l.kind === 'fee' ? l.name : '', qty: l.qty, price: l.price as number | null })));
  const [reason, setReason] = useState('');
  const { busy, go } = useDlg(onDone, onClose);
  const svcs = (services.data ?? []).filter((s) => s.active);
  const set = (k: number, p: Partial<(typeof lines)[number]>) => setLines(lines.map((l, i) => (i === k ? { ...l, ...p } : l)));
  const save = () =>
    go(() =>
      api.put<JobDto>(`/jobs/${j.id}/lines`, {
        reason,
        lines: lines.map((l) => {
          const sv = svcs.find((s) => s.id === l.serviceId);
          const keepPrice = l.kind === 'fee' || (l.price !== null && (!sv || l.price !== sv.price) && can('job.price'));
          return { id: l.id, kind: l.kind, serviceId: l.serviceId, name: l.name, qty: l.qty, ...(keepPrice && l.price !== null ? { price: l.price } : {}) };
        }),
      }),
    );
  return (
    <Modal open wide onClose={onClose} title={t('Sửa dịch vụ, cân lại')} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy} label={t('Lưu')} disabled={!reason.trim() || !lines.length} />}>
      <div className="space-y-2">
        {lines.map((l, k) => (
          <div key={k} className="flex items-center gap-2">
            {l.kind === 'fee' ? (
              <Input className="flex-1" value={l.name} onChange={(e) => set(k, { name: e.target.value })} placeholder={t('Tên phụ phí')} />
            ) : (
              <Select className="flex-1" value={l.serviceId ?? ''} onChange={(e) => set(k, { serviceId: e.target.value, price: null })}>
                {svcs
                  .filter((s) => s.unit === l.kind)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
            )}
            <Input
              className="w-28"
              type="number"
              min={l.kind === 'kg' ? 0.1 : 1}
              step={l.kind === 'kg' ? 0.1 : 1}
              value={l.kind === 'kg' ? l.qty / 1000 : l.qty}
              onChange={(e) => set(k, { qty: Math.max(1, Math.round(Number(e.target.value) * (l.kind === 'kg' ? 1000 : 1)) || 1) })}
            />
            <span className="w-8 text-xs text-slate-500">{l.kind === 'kg' ? 'kg' : l.kind === 'item' ? t('món') : t('lần')}</span>
            {(l.kind === 'fee' || can('job.price')) && <Input className="w-28" type="number" min={0} step={1000} value={l.price ?? ''} onChange={(e) => set(k, { price: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} />}
            <Button size="xs" variant="ghost" onClick={() => setLines(lines.filter((_, i) => i !== k))}>
              ✕
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-1.5">
          {svcs.map((s) => (
            <Button key={s.id} size="xs" variant="outline" onClick={() => setLines([...lines, { id: null, kind: s.unit, serviceId: s.id, name: '', qty: s.unit === 'kg' ? 1000 : 1, price: null }])}>
              + {s.name}
            </Button>
          ))}
          <Button size="xs" variant="outline" onClick={() => setLines([...lines, { id: null, kind: 'fee', serviceId: null, name: '', qty: 1, price: 0 }])}>
            + {t('Phụ phí')}
          </Button>
        </div>
        <Field label={t('Lý do sửa')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Cân lại khi phân loại, khách thêm dịch vụ…')} />
        </Field>
      </div>
    </Modal>
  );
}

function ItemDialog({ job: j, onClose, onDone }: DlgProps) {
  const [f, setF] = useState({ kind: 'piece' as ItemKind, lineId: j.lines.find((l) => l.kind !== 'fee')?.id ?? '', description: '', pieces: 1, weightG: 0, material: '', color: '', stains: '', condition: '', reason: '' });
  const { busy, go } = useDlg(onDone, onClose);
  const S = (k: 'description' | 'material' | 'color' | 'stains' | 'condition' | 'reason') => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Modal open wide onClose={onClose} title={t('Thêm tem')} footer={<Foot onClose={onClose} onOk={() => void go(() => api.post<JobDto>(`/jobs/${j.id}/items`, { ...f, lineId: f.lineId || null }))} busy={busy} label={t('Thêm')} disabled={!f.reason.trim()} />}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Loại')}>
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ItemKind })}>
            {(['bag', 'piece'] as const).map((x) => (
              <option key={x} value={x}>
                {t(ITEM_KIND_LABELS[x])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Dịch vụ')}>
          <Select value={f.lineId} onChange={(e) => setF({ ...f, lineId: e.target.value })}>
            <option value="">—</option>
            {j.lines
              .filter((l) => l.kind !== 'fee')
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Số món')}>
          <Input type="number" min={1} value={f.pieces} onChange={(e) => setF({ ...f, pieces: Math.max(1, Math.round(Number(e.target.value)) || 1) })} />
        </Field>
        <Field label={t('Mô tả')} className="sm:col-span-2">
          <Input {...S('description')} />
        </Field>
        <Field label={t('Cân (kg)')}>
          <Input type="number" min={0} step={0.1} value={f.weightG / 1000 || ''} onChange={(e) => setF({ ...f, weightG: Math.max(0, Math.round(Number(e.target.value) * 1000) || 0) })} />
        </Field>
        <Field label={t('Chất liệu')}>
          <Input {...S('material')} />
        </Field>
        <Field label={t('Vết bẩn')}>
          <Input {...S('stains')} />
        </Field>
        <Field label={t('Tình trạng')}>
          <Input {...S('condition')} />
        </Field>
        <Field label={t('Lý do')} className="sm:col-span-3">
          <Input {...S('reason')} placeholder={t('Khách gửi thêm, tách túi…')} />
        </Field>
      </div>
    </Modal>
  );
}

function DiscountDialog({ job: j, onClose, onDone }: DlgProps) {
  const [discount, setDiscount] = useState(j.discount);
  const [reason, setReason] = useState(j.discountReason);
  const { busy, go } = useDlg(onDone, onClose);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Giảm giá')}
      footer={<Foot onClose={onClose} onOk={() => void go(() => api.post<JobDto>(`/jobs/${j.id}/discount`, { discount, reason }))} busy={busy} label={t('Lưu')} disabled={discount > 0 && !reason.trim()} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Số tiền giảm')}>
          <Input type="number" min={0} step={1000} value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} autoFocus />
        </Field>
        <Field label={t('Lý do')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** BR-13: báo khách đồ xong, có sẵn câu nhắn để sao chép. */
function NotifyDialog({ job: j, onClose, onDone }: DlgProps) {
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const [channel, setChannel] = useState<NotifyChannel>('zalo');
  const { busy, go } = useDlg(onDone, onClose);
  const msg = t('{shop}: đồ giặt của quý khách (đơn {code}, {n} món) đã xong. Số tiền còn lại {left}. Mời quý khách đến nhận, mang theo phiếu. Cảm ơn quý khách!', {
    shop: shop.data?.name ?? '',
    code: j.code,
    n: j.pieces - j.deliveredPieces,
    left: fmtVnd(Math.max(0, j.balance)),
  });
  return (
    <Modal open onClose={onClose} title={t('Báo khách đồ xong')} footer={<Foot onClose={onClose} onOk={() => void go(() => api.post<JobDto>(`/jobs/${j.id}/notify`, { channel }), t('Đã ghi báo khách'))} busy={busy} label={t('Đã báo')} />}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {NOTIFY_CHANNELS.map((c) => (
            <Button key={c} size="sm" variant={channel === c ? 'primary' : 'outline'} onClick={() => setChannel(c)}>
              {t(NOTIFY_CHANNEL_LABELS[c])}
            </Button>
          ))}
        </div>
        <Textarea rows={4} readOnly value={msg} />
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(msg)
              .then(() => toast(t('Đã chép câu nhắn')))
              .catch(() => toast(t('Không chép được, bôi đen để chép'), 'error'))
          }
        >
          <Copy size={14} /> {t('Chép câu nhắn')}
        </Button>
        <p className="text-xs text-slate-500">
          {j.customerName} · {j.customerPhone}
        </p>
      </div>
    </Modal>
  );
}

/** BR-23: ghi sự cố cho một túi/món, đề xuất bồi thường trong giới hạn. */
function IncidentDialog({ job: j, item, onClose, onDone }: DlgProps & { item: JobItemDto }) {
  const [kind, setKind] = useState<IncidentKind>('damaged');
  const [description, setDesc] = useState('');
  const [amount, setAmount] = useState(0);
  const { busy, go } = useDlg(onDone, onClose);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Báo sự cố {tag}', { tag: item.tag })}
      footer={
        <Foot
          onClose={onClose}
          onOk={() => void go(() => api.post<JobDto>(`/jobs/${j.id}/incidents`, { itemId: item.id, kind, description, amount }), t('Đã ghi sự cố, chờ duyệt'))}
          busy={busy}
          label={t('Ghi sự cố')}
          disabled={!description.trim() || amount > item.compensationCap}
        />
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {INCIDENT_KINDS.map((k) => (
            <Button key={k} size="sm" variant={kind === k ? 'primary' : 'outline'} onClick={() => setKind(k)}>
              {t(INCIDENT_KIND_LABELS[k])}
            </Button>
          ))}
        </div>
        <Field label={t('Mô tả')}>
          <Textarea rows={2} value={description} onChange={(e) => setDesc(e.target.value)} />
        </Field>
        <Field label={t('Đề xuất bồi thường')} hint={t('Tối đa {n} (theo Cài đặt). Quản lý duyệt mới chi.', { n: fmtVnd(item.compensationCap) })}>
          <Input type="number" min={0} step={10000} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} />
        </Field>
      </div>
    </Modal>
  );
}

function DecideDialog({ job: j, incident: x, onClose, onDone }: DlgProps & { incident: IncidentDto }) {
  const [amount, setAmount] = useState(x.amount);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, go } = useDlg(onDone, onClose, [['jobs'], ['job-counts'], ['cash'], ['report']]);
  const decide = (approve: boolean) => go(() => api.post<JobDto>(`/jobs/${j.id}/incidents/${x.id}/decide`, { clientKey: key, approve, amount, method, note }));
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Xử lý sự cố {tag}', { tag: x.itemTag })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button variant="outline" onClick={() => void decide(false)} loading={busy} disabled={!note.trim()}>
            {t('Từ chối')}
          </Button>
          <Button onClick={() => void decide(true)} loading={busy} disabled={amount > x.cap}>
            {t('Duyệt bồi thường')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm">
          <b>{t(INCIDENT_KIND_LABELS[x.kind])}</b>: {x.description}
        </p>
        {x.kind === 'lost' && <p className="text-sm text-amber-700">{t('Duyệt thất lạc: món chuyển sang Thất lạc, không tính khi đếm trả.')}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Số tiền bồi thường')} hint={t('Tối đa {n}', { n: fmtVnd(x.cap) })}>
            <Input type="number" min={0} step={10000} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} />
          </Field>
          <Field label={t('Chi bằng')}>
            <MethodSelect value={method} onChange={setMethod} />
          </Field>
          <Field label={t('Ghi chú (bắt buộc khi từ chối)')} className="sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
