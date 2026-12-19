// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách đơn giặt: lọc theo nhóm (đang xử lý, trễ hẹn, chờ trả, quá hạn lưu, công nợ, sự cố…), tìm theo mã đơn, mã tem, tên, số điện thoại.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AlertTriangle, FileSpreadsheet, Plus, Search, Shirt } from 'lucide-react';
import { JOB_FILTERS, type JobFilter, type JobListItemDto, type JobStatus, type StaffDto } from '@laundry/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Card, Empty, Input, Loading, PageHeader, Select, cx } from '../components/ui.tsx';
import { ExpressMark, StatusBadge } from '../components/JobBits.tsx';

const FILTER_LABELS: Record<JobFilter, string> = {
  open: 'Đang xử lý',
  mine: 'Việc của tôi',
  overdue: 'Trễ hẹn',
  ready: 'Chờ trả',
  abandoned: 'Quá hạn lưu',
  debt: 'Công nợ',
  incident: 'Sự cố chờ duyệt',
  done: 'Đã trả',
  cancelled: 'Đã hủy',
  all: 'Tất cả',
};

type Counts = Record<JobStatus, number> & { overdue: number; abandoned: number; incidents: number };

function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const h = setTimeout(() => setD(v), ms);
    return () => clearTimeout(h);
  }, [v, ms]);
  return d;
}

export default function Jobs() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filter = (JOB_FILTERS as readonly string[]).includes(sp.get('f') ?? '') ? (sp.get('f') as JobFilter) : 'open';
  const [q, setQ] = useState('');
  const [tech, setTech] = useState('');
  const dq = useDebounced(q.trim());
  const params = new URLSearchParams({ filter, q: dq, ...(tech ? { tech } : {}) }).toString();
  const list = useQuery({ queryKey: ['jobs', params], queryFn: () => api.get<JobListItemDto[]>(`/jobs?${params}`) });
  const counts = useQuery({ queryKey: ['job-counts'], queryFn: () => api.get<Counts>('/jobs/counts') });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const techs = (staff.data ?? []).filter((s) => s.isTech);
  const c = counts.data;
  const countOf: Partial<Record<JobFilter, number>> = c
    ? {
        open: c.received + c.washing + c.drying + c.ironing + c.checking + c.packing + c.ready,
        overdue: c.overdue,
        ready: c.ready,
        abandoned: c.abandoned,
        incident: c.incidents,
      }
    : {};
  const filters = JOB_FILTERS.filter((f) => f !== 'mine' || !can('job.assign'));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Đơn giặt')}
        subtitle={t('Tìm theo mã đơn, mã tem trên túi, tên khách hoặc số điện thoại')}
        actions={
          <>
            {can('report.view') && (
              <Button variant="secondary" onClick={() => void download(`/jobs/export?${params}`, 'don-giat.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
                <FileSpreadsheet size={16} /> {t('Xuất Excel')}
              </Button>
            )}
            {can('job.create') && (
              <Button data-tour="jobs-new" onClick={() => nav('/jobs/new')}>
                <Plus size={16} /> {t('Nhận đồ')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="jobs-filters" className="flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setSp(f === 'open' ? {} : { f }, { replace: true })}
            className={cx(
              'rounded-full border px-3 py-1 text-sm',
              filter === f ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
              (f === 'overdue' || f === 'abandoned' || f === 'incident') && filter !== f && (countOf[f] ?? 0) > 0 && 'border-red-300 text-red-700',
            )}
          >
            {t(FILTER_LABELS[f])}
            {countOf[f] !== undefined && <span className="ml-1.5 opacity-75">{countOf[f]}</span>}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <div data-tour="jobs-search" className="relative min-w-64 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder={t('Mã đơn, mã tem, tên, số điện thoại…')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        {can('job.assign') && techs.length > 0 && (
          <Select className="w-48" value={tech} onChange={(e) => setTech(e.target.value)}>
            <option value="">{t('Mọi nhân viên')}</option>
            {techs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      <Card tour="jobs-list">
        {list.isLoading ? (
          <Loading />
        ) : !list.data?.length ? (
          <Empty icon={<Shirt size={28} />} title={t('Không có đơn nào')}>
            {can('job.create') && filter === 'open' && !dq && t('Bấm Nhận đồ khi khách mang đồ tới.')}
          </Empty>
        ) : (
          <JobTable rows={list.data} />
        )}
      </Card>
    </div>
  );
}

export function JobTable({ rows, compact }: { rows: JobListItemDto[]; compact?: boolean }) {
  const can = useApp((s) => s.can);
  const money = can('job.price') || can('job.deliver');
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="py-1 pr-3">{t('Mã đơn')}</th>
            <th className="py-1 pr-3">{t('Khách')}</th>
            <th className="py-1 pr-3">{t('Dịch vụ')}</th>
            {!compact && <th className="py-1 pr-3 text-right">{t('Số món')}</th>}
            <th className="py-1 pr-3">{t('Trạng thái')}</th>
            {!compact && <th className="py-1 pr-3">{t('Nhân viên')}</th>}
            <th className="py-1 pr-3">{t('Hẹn trả')}</th>
            {money && <th className="py-1 pr-3 text-right">{t('Phải trả')}</th>}
            {money && !compact && <th className="py-1 text-right">{t('Đã thu')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((j) => (
            <tr key={j.id} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="py-2 pr-3 whitespace-nowrap">
                <Link to={`/jobs/${j.id}`} className="font-semibold text-brand-700 hover:underline">
                  {j.code}
                </Link>{' '}
                {j.express && <ExpressMark />}
                {j.openIncidents > 0 && <AlertTriangle size={14} className="ml-1 inline text-red-600" aria-label={t('Sự cố chờ duyệt')} />}
                <div className="text-xs text-slate-400">{fmtDateTime(j.createdAt)}</div>
              </td>
              <td className="py-2 pr-3">
                <div>{j.customerName || '—'}</div>
                <div className="text-xs text-slate-500">{j.customerPhone}</div>
              </td>
              <td className="max-w-72 py-2 pr-3">
                <div className="truncate" title={j.summary}>
                  {j.summary}
                </div>
                {j.deliveryMode === 'home' && <div className="text-xs text-slate-500">{t('Giao tận nhà')}</div>}
              </td>
              {!compact && (
                <td className="py-2 pr-3 text-right whitespace-nowrap">
                  {j.deliveredPieces > 0 && j.status !== 'delivered' ? `${j.deliveredPieces}/${j.pieces}` : j.pieces}
                </td>
              )}
              <td className="py-2 pr-3">
                <StatusBadge status={j.status} partial={j.deliveredPieces > 0} />
                {j.abandoned && <div className="text-xs font-semibold text-red-600">{t('Quá hạn lưu')}</div>}
              </td>
              {!compact && <td className="py-2 pr-3">{j.techName || <span className="text-slate-400">—</span>}</td>}
              <td className={cx('py-2 pr-3 whitespace-nowrap', j.overdue && 'font-semibold text-red-600')}>
                {j.deliveredAt ? fmtDate(new Date(j.deliveredAt).toISOString()) : j.promisedAt ? fmtDateTime(j.promisedAt) : '—'}
                {j.overdue && <div className="text-xs">{t('Trễ hẹn')}</div>}
              </td>
              {money && <td className="py-2 pr-3 text-right">{j.due ? fmtVnd(j.due) : '—'}</td>}
              {money && !compact && (
                <td className="py-2 text-right">
                  {j.paid ? fmtVnd(j.paid) : '—'}
                  {j.debt > 0 && <div className="text-xs font-semibold text-red-600">{t('Nợ {n}', { n: fmtVnd(j.debt) })}</div>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
