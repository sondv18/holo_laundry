// SPDX-License-Identifier: GPL-3.0-or-later
// Bảng việc: các đơn đang ở tiệm xếp cột theo bước giặt → sấy → là → kiểm tra → đóng gói → chờ trả; trễ hẹn tô đỏ.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Clock } from 'lucide-react';
import { JOB_STATUS_LABELS, OPEN_STATUSES, type JobListItemDto, type JobStatus } from '@laundry/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDateTime } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Loading, PageHeader, Switch, cx } from '../components/ui.tsx';
import { ExpressMark } from '../components/JobBits.tsx';

export default function Board() {
  const can = useApp((s) => s.can);
  const [mine, setMine] = useState(false);
  const filter = mine ? 'mine' : 'open';
  const list = useQuery({ queryKey: ['jobs', `board:${filter}`], queryFn: () => api.get<JobListItemDto[]>(`/jobs?filter=${filter}&limit=500`) });
  const by = new Map<JobStatus, JobListItemDto[]>();
  for (const s of OPEN_STATUSES) by.set(s, []);
  for (const j of list.data ?? []) by.get(j.status)?.push(j);
  // Đơn giặt nhanh, hẹn sớm lên đầu cột
  for (const rows of by.values()) rows.sort((a, b) => Number(b.express) - Number(a.express) || (a.promisedAt ?? 9e15) - (b.promisedAt ?? 9e15));
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Bảng việc')}
        subtitle={t('Đồ đang ở tiệm theo từng bước; thẻ đỏ là đã quá giờ hẹn trả')}
        actions={!can('job.assign') ? <Switch checked={mine} onChange={setMine} label={t('Chỉ việc của tôi')} /> : undefined}
      />
      {list.isLoading ? (
        <Loading />
      ) : (
        <div data-tour="board-columns" className="flex gap-3 overflow-x-auto pb-2">
          {OPEN_STATUSES.map((s) => {
            const rows = by.get(s) ?? [];
            return (
              <div key={s} className="flex w-56 shrink-0 flex-col rounded-xl bg-slate-100 p-2">
                <div className="mb-2 flex items-center px-1 text-sm font-semibold text-slate-700">
                  {t(JOB_STATUS_LABELS[s])}
                  <span className="ml-auto rounded-full bg-white px-2 text-xs text-slate-500">{rows.length}</span>
                </div>
                <div className="space-y-2">
                  {rows.map((j) => (
                    <Link
                      key={j.id}
                      to={`/jobs/${j.id}`}
                      className={cx('block rounded-lg border bg-white p-2.5 text-sm shadow-sm hover:border-brand-300', j.overdue || j.abandoned ? 'border-red-300' : 'border-slate-200')}
                    >
                      <div className="flex items-center gap-1">
                        <span className="whitespace-nowrap font-semibold text-brand-700">{j.code}</span>
                        {j.express && <ExpressMark />}
                        <span className="ml-auto truncate text-xs text-slate-400" title={fmtDateTime(j.statusAt)}>
                          {fmtAgo(j.statusAt)}
                        </span>
                      </div>
                      <div className="mt-1 font-medium">{j.customerName || j.customerPhone || '—'}</div>
                      <div className="line-clamp-2 text-xs text-slate-600">{j.summary}</div>
                      <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-500">
                        <span className="truncate">{t('{n} món', { n: j.pieces })}</span>
                        {j.promisedAt && (
                          <span className={cx('ml-auto flex shrink-0 items-center gap-0.5', j.overdue && 'font-semibold text-red-600')}>
                            <Clock size={12} />
                            {fmtDateTime(j.promisedAt)}
                          </span>
                        )}
                      </div>
                      {j.abandoned && <div className="mt-1 text-xs font-semibold text-red-600">{t('Quá hạn lưu')}</div>}
                    </Link>
                  ))}
                  {!rows.length && <div className="px-1 py-3 text-center text-xs text-slate-400">{t('Trống')}</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
