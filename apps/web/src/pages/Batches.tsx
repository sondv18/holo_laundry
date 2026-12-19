// SPDX-License-Identifier: GPL-3.0-or-later
// Mẻ giặt (BR-14, BR-15): xếp túi/món của nhiều đơn vào một mẻ theo loại và máy (không vượt công suất),
// mỗi món vẫn giữ liên kết với đơn của nó; ghi hóa chất dùng cho mẻ; kết thúc mẻ.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, Layers, Plus } from 'lucide-react';
import {
  BATCH_STATUS_LABELS,
  JOB_STATUS_LABELS,
  SERVICE_KIND_LABELS,
  SERVICE_KINDS,
  fmtKg,
  type BatchCandidateDto,
  type BatchDto,
  type MachineDto,
  type ServiceKind,
  type SupplyDto,
} from '@laundry/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtNum } from '../lib/format.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, cx } from '../components/ui.tsx';

const KEYS = [['batches'], ['batch-candidates'], ['machines'], ['jobs'], ['job'], ['supplies'], ['stock-moves']];

export default function Batches() {
  const can = useApp((s) => s.can);
  const [sp] = useSearchParams();
  const focus = sp.get('id');
  const [tab, setTab] = useState<'running' | 'done'>('running');
  const [create, setCreate] = useState(false);
  const [useOn, setUseOn] = useState<BatchDto | null>(null);
  const list = useQuery({ queryKey: ['batches', tab], queryFn: () => api.get<BatchDto[]>(`/batches?status=${tab}`) });
  const one = useQuery({ queryKey: ['batches', 'one', focus], queryFn: () => api.get<BatchDto>(`/batches/${focus}`), enabled: !!focus });
  const { busy, run } = useAct(KEYS);
  const rows = [...(list.data ?? [])];
  if (one.data && !rows.some((b) => b.id === one.data.id)) rows.unshift(one.data);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Mẻ giặt')}
        subtitle={t('Gộp túi, món nhiều đơn vào một mẻ; tem vẫn giữ liên kết với đơn')}
        actions={
          can('job.work') && (
            <Button data-tour="batches-create" onClick={() => setCreate(true)}>
              <Plus size={16} /> {t('Tạo mẻ')}
            </Button>
          )
        }
      />
      <div data-tour="batches-tabs">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'running', label: t('Đang chạy') },
          { id: 'done', label: t('Đã xong') },
        ]}
      />
      </div>
      {list.isLoading ? (
        <Loading />
      ) : !rows.length ? (
        <Card>
          <Empty icon={<Layers size={28} />} title={tab === 'running' ? t('Không có mẻ nào đang chạy') : t('Chưa có mẻ nào')} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((b) => (
            <Card
              key={b.id}
              className={cx(b.id === focus && 'ring-2 ring-brand-500')}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono">{b.code}</span>
                  <Badge color={b.status === 'running' ? 'blue' : 'emerald'}>{t(BATCH_STATUS_LABELS[b.status])}</Badge>
                  <span className="text-sm font-normal text-slate-500">
                    {t(SERVICE_KIND_LABELS[b.kind])}
                    {b.machineName && ` · ${b.machineName}`}
                  </span>
                </span>
              }
              actions={
                b.status === 'running' &&
                can('job.work') && (
                  <div className="flex gap-1.5">
                    {can('supply.use') && (
                      <Button size="xs" variant="outline" onClick={() => setUseOn(b)}>
                        <FlaskConical size={13} /> {t('Ghi hóa chất')}
                      </Button>
                    )}
                    <Button size="xs" loading={busy === b.id} onClick={() => void run(b.id, () => api.post(`/batches/${b.id}/finish`), t('Đã xong mẻ {code}', { code: b.code }))}>
                      {t('Xong mẻ')}
                    </Button>
                  </div>
                )
              }
            >
              <div className="mb-2 text-sm text-slate-600">
                {fmtKg(b.loadG)}
                {b.capacityKg ? ` / ${b.capacityKg} kg (${Math.round(b.loadG / (b.capacityKg * 10))}%)` : ''} · {t('{n} món', { n: b.pieces })} · {fmtDateTime(b.startedAt)}
                {b.finishedAt && ` → ${fmtDateTime(b.finishedAt)}`}
                {b.by && ` · ${b.by}`}
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {b.items.map((i) => (
                  <li key={i.id} className="flex gap-2 py-1">
                    <span className="font-mono">{i.tag}</span>
                    <Link to={`/jobs/${i.jobId}`} className="text-brand-700 hover:underline">
                      {i.jobCode}
                    </Link>
                    <span className="flex-1 truncate text-slate-600">
                      {i.customerName} · {i.description}
                    </span>
                    <span className="text-slate-500">{i.weightG > 0 ? fmtKg(i.weightG) : t('{n} món', { n: i.pieces })}</span>
                  </li>
                ))}
              </ul>
              {b.supplies.length > 0 && (
                <div className="mt-2 text-xs text-slate-500">
                  {t('Hóa chất')}: {b.supplies.map((s) => `${s.name} ${fmtNum(s.qty)} ${s.unit}`).join(', ')}
                </div>
              )}
              {b.note && <div className="mt-1 text-xs text-slate-500">{b.note}</div>}
            </Card>
          ))}
        </div>
      )}
      {create && <CreateDialog onClose={() => setCreate(false)} />}
      {useOn && <UseDialog batch={useOn} onClose={() => setUseOn(null)} />}
    </div>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const cands = useQuery({ queryKey: ['batch-candidates'], queryFn: () => api.get<BatchCandidateDto[]>('/batches/candidates') });
  const machines = useQuery({ queryKey: ['machines'], queryFn: () => api.get<MachineDto[]>('/machines') });
  const [kind, setKind] = useState<ServiceKind>('wash_dry');
  const [machineId, setMachine] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct(KEYS);
  const machine = (machines.data ?? []).find((m) => m.id === machineId);
  const shown = useMemo(() => (cands.data ?? []).filter((c) => !c.serviceKind || c.serviceKind === kind || kind === 'other'), [cands.data, kind]);
  const load = shown.filter((c) => sel.has(c.id)).reduce((a, c) => a + c.weightG, 0);
  const over = !!machine && load > machine.capacityKg * 1000;
  const save = async () => {
    const r = await run('x', () => api.post<BatchDto>('/batches', { clientKey: key, kind, machineId: machineId || null, itemIds: [...sel].filter((id) => shown.some((c) => c.id === id)), note }), t('Đã tạo mẻ'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      wide="xl"
      onClose={onClose}
      title={t('Tạo mẻ giặt')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy === 'x'} disabled={!sel.size || over} onClick={() => void save()}>
            {t('Bắt đầu mẻ')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('Loại mẻ')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as ServiceKind)}>
              {SERVICE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(SERVICE_KIND_LABELS[k])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Máy')}>
            <Select value={machineId} onChange={(e) => setMachine(e.target.value)}>
              <option value="">{t('Không ghi máy')}</option>
              {(machines.data ?? [])
                .filter((m) => m.active)
                .map((m) => (
                  <option key={m.id} value={m.id} disabled={!!m.runningBatch}>
                    {m.name} · {m.capacityKg} kg{m.runningBatch ? ` · ${t('đang chạy {code}', { code: m.runningBatch })}` : ''}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('Ghi chú')}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Nước nóng, đồ trắng…')} />
          </Field>
        </div>
        <div className={cx('text-sm', over ? 'font-semibold text-red-600' : 'text-slate-600')}>
          {t('Đã chọn {n} tem, {kg}', { n: sel.size, kg: fmtKg(load) })}
          {machine && ` / ${machine.capacityKg} kg`}
          {over && ` · ${t('Vượt công suất máy')}`}
        </div>
        {cands.isLoading ? (
          <Loading />
        ) : !shown.length ? (
          <Empty title={t('Không có túi, món nào chờ xếp mẻ')} />
        ) : (
          <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm">
            {shown.map((c) => (
              <li key={c.id}>
                <label className="flex items-center gap-2 px-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={sel.has(c.id)}
                    onChange={(e) => {
                      const s = new Set(sel);
                      if (e.target.checked) s.add(c.id);
                      else s.delete(c.id);
                      setSel(s);
                    }}
                  />
                  <span className="font-mono">{c.tag}</span>
                  {c.express && <Badge color="red">{t('Nhanh')}</Badge>}
                  <span className="flex-1 truncate">
                    {c.customerName} · {c.description}
                  </span>
                  <span className="text-xs text-slate-500">{t(JOB_STATUS_LABELS[c.jobStatus])}</span>
                  <span className="w-20 text-right text-slate-600">{c.weightG > 0 ? fmtKg(c.weightG) : t('{n} món', { n: c.pieces })}</span>
                  <span className="w-28 text-right text-xs text-slate-500">{c.promisedAt ? fmtDateTime(c.promisedAt) : ''}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function UseDialog({ batch, onClose }: { batch: BatchDto; onClose: () => void }) {
  const supplies = useQuery({ queryKey: ['supplies'], queryFn: () => api.get<SupplyDto[]>('/supplies') });
  const [supplyId, setSupply] = useState('');
  const [qty, setQty] = useState(0);
  const [key] = useState(newKey);
  const { busy, run } = useAct(KEYS);
  const s = (supplies.data ?? []).find((x) => x.id === supplyId);
  const save = async () => {
    const r = await run('x', () => api.post<BatchDto>(`/batches/${batch.id}/supplies`, { clientKey: key, supplyId, qty }), t('Đã ghi hóa chất'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Ghi hóa chất cho mẻ {code}', { code: batch.code })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy === 'x'} disabled={!supplyId || qty < 1 || (!!s && qty > s.stock)} onClick={() => void save()}>
            {t('Ghi')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Hóa chất, vật tư')}>
          <Select value={supplyId} onChange={(e) => setSupply(e.target.value)}>
            <option value="">—</option>
            {(supplies.data ?? [])
              .filter((x) => x.active)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({t('tồn')} {fmtNum(x.stock)} {x.unit})
                </option>
              ))}
          </Select>
        </Field>
        <Field label={s ? t('Số lượng ({unit})', { unit: s.unit }) : t('Số lượng')} hint={s && qty > s.stock ? t('Không đủ tồn') : undefined}>
          <Input type="number" min={1} value={qty || ''} onChange={(e) => setQty(Math.max(0, Math.round(Number(e.target.value)) || 0))} />
        </Field>
      </div>
    </Modal>
  );
}
