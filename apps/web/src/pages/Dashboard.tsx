// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan: số đơn theo trạng thái, đơn trễ hẹn, quá hạn nhận, sự cố; người xem được báo cáo thấy luôn báo cáo kỳ.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Download, Printer } from 'lucide-react';
import { JOB_STATUS_LABELS, OPEN_STATUSES, fmtKg, PAY_METHOD_LABELS, PAY_METHODS, ROLE_LABELS, type JobListItemDto, type JobStatus, type ReportDto, type ShopDto } from '@laundry/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t, viDates } from '../lib/i18n.ts';
import { fmtDate, fmtNum, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { PeriodPicker, presets, type Period } from '../components/PeriodPicker.tsx';
import { Button, Card, Loading, PageHeader, cx } from '../components/ui.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';
import { JobTable } from './Jobs.tsx';

type Counts = Record<JobStatus, number> & { overdue: number; abandoned: number; incidents: number };

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const view = can('job.view');
  const counts = useQuery({ queryKey: ['job-counts'], queryFn: () => api.get<Counts>('/jobs/counts'), enabled: view });
  const overdue = useQuery({ queryKey: ['jobs', 'dash-overdue'], queryFn: () => api.get<JobListItemDto[]>('/jobs?filter=overdue&limit=10'), enabled: view });
  const c = counts.data;
  return (
    <div className="space-y-4">
      <PageHeader title={shop.data?.name ?? 'HOLO Laundry'} subtitle={`${me.fullName} · ${t(ROLE_LABELS[me.role])}`} />
      <OnboardingChecklist />
      {/* khung Hướng dẫn có ngay từ lúc vào màn, kể cả khi số liệu chưa về (bấm ❓ lúc đang tải không bỏ bước) */}
      {view && !c && <div data-tour="dash-status" className="h-16 print:hidden" />}
      {view && c && (
        <div data-tour="dash-status" className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10 print:hidden">
          {OPEN_STATUSES.map((s) => (
            <Link key={s} to={`/jobs?f=${s === 'ready' ? 'ready' : 'open'}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 hover:border-brand-300">
              <div className="truncate text-xs text-slate-500">{t(JOB_STATUS_LABELS[s])}</div>
              <div className="text-xl font-bold tabular">{c[s]}</div>
            </Link>
          ))}
          <Link to="/jobs?f=overdue" className={cx('rounded-xl border px-3 py-2', c.overdue ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Trễ hẹn')}</div>
            <div className="text-xl font-bold tabular">{c.overdue}</div>
          </Link>
          <Link to="/jobs?f=abandoned" className={cx('rounded-xl border px-3 py-2', c.abandoned ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Quá hạn nhận')}</div>
            <div className="text-xl font-bold tabular">{c.abandoned}</div>
          </Link>
          <Link to="/jobs?f=incident" className={cx('rounded-xl border px-3 py-2', c.incidents ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Sự cố chờ duyệt')}</div>
            <div className="text-xl font-bold tabular">{c.incidents}</div>
          </Link>
        </div>
      )}
      {view && !!overdue.data?.length && (
        <Card title={t('Đơn trễ hẹn trả')} className="print:hidden">
          <JobTable rows={overdue.data} compact />
        </Card>
      )}
      {can('report.view') ? (
        <ReportSection />
      ) : (
        <Card title={t('Quy trình một đơn giặt')}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>{t('Nhận đồ: cân kg hoặc đếm từng món, ghi vết bẩn, chụp ảnh, in phiếu và tem từng túi.')}</li>
            <li>{t('Xếp túi vào mẻ giặt theo loại và máy, ghi hóa chất dùng.')}</li>
            <li>{t('Giặt, sấy, là, kiểm tra, đóng gói rồi chuyển Chờ trả và báo khách.')}</li>
            <li>{t('Trả đồ: đếm đủ món, thu tiền; trả từng phần được, quá hạn nhận tính phí lưu kho.')}</li>
          </ol>
        </Card>
      )}
    </div>
  );
}

/** Khối báo cáo: chọn kỳ, In, Excel và các bảng số liệu (BR-25). */
function ReportSection() {
  const [p, setP] = useState<Period>(() => presets()[2]!.p);
  const q = useQuery({ queryKey: ['report', p.from, p.to], queryFn: () => api.get<ReportDto>(`/reports?from=${p.from}&to=${p.to}`) });
  const r = q.data;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div data-tour="reports-period">
          <PeriodPicker value={p} onChange={setP} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer size={16} /> {t('In')}
          </Button>
          <Button data-tour="reports-export" variant="outline" onClick={() => void download(`/reports/export?from=${p.from}&to=${p.to}`, 'bao-cao.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
            <Download size={16} /> {t('Excel')}
          </Button>
        </div>
      </div>
      <div className="mb-3 hidden text-sm print:block">
        {fmtDate(p.from)} → {fmtDate(p.to)}
      </div>
      {!r ? (
        <div data-tour="reports-stats">
          <Loading />
        </div>
      ) : (
        <div className="space-y-4">
          <div data-tour="reports-stats" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label={t('Doanh thu')} value={fmtVnd(r.revenue)} sub={r.discount ? t('đã trừ giảm giá {n}', { n: fmtVnd(r.discount) }) : undefined} strong />
            <Tile label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} sub={t('doanh thu − hóa chất − bồi thường')} tone={r.grossProfit < 0 ? 'red' : undefined} />
            <Tile
              label={t('Đơn đã trả')}
              value={fmtNum(r.delivered)}
              sub={t('nhận {a} đơn · {kg} · {p} món · hủy {b}', { a: r.received, kg: fmtKg(r.receivedKgG), p: r.receivedPieces, b: r.cancelled })}
            />
            <Tile
              label={t('Đúng hẹn')}
              value={r.onTimeRate === null ? '—' : `${String(r.onTimeRate).replace(".", ",")}%`}
              sub={t('làm trung bình {n} giờ · giặt lại {r}', { n: fmtNum(Math.round(r.avgTurnaroundHours * 10) / 10), r: r.rewashes })}
            />
          </div>

          <Card title={t('Doanh thu theo ngày')}>
            <DayBars data={r.byDay} from={r.from} to={r.to} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('Theo nhân viên')}>
              <table className="w-full text-sm tabular">
                <thead className="text-right text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-3 text-left">{t('Nhân viên')}</th>
                    <th className="pr-3">{t('Đơn')}</th>
                    <th className="pr-3">{t('Doanh thu')}</th>
                    <th>{t('Hoa hồng')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-right">
                  {r.byTech.map((s) => (
                    <tr key={s.staffId}>
                      <td className="py-1.5 pr-3 text-left font-medium">{s.name}</td>
                      <td className="pr-3">{s.jobs}</td>
                      <td className="pr-3 font-semibold">{fmtVnd(s.revenue)}</td>
                      <td>{fmtVnd(s.commission)}</td>
                    </tr>
                  ))}
                  {r.byTech.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-3 text-left text-slate-500">
                        {t('Không có đơn trả trong kỳ.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
            <Card title={t('Cơ cấu doanh thu')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Giặt theo kg')} value={fmtVnd(r.kgRevenue)} />
                <Line label={t('Giặt theo món')} value={fmtVnd(r.itemRevenue)} />
                <Line label={t('Phụ phí')} value={fmtVnd(r.feeRevenue)} />
                <Line label={t('Phụ thu giặt nhanh')} value={fmtVnd(r.expressFees)} />
                <Line label={t('Phí lưu kho')} value={fmtVnd(r.storageFees)} />
                <Line label={`− ${t('Giảm giá')}`} value={`−${fmtVnd(r.discount)}`} muted />
                <Line label={`− ${t('Hóa chất dùng')}`} value={`−${fmtVnd(r.suppliesCost)}`} muted />
                <Line label={`− ${t('Bồi thường')}`} value={`−${fmtVnd(r.compensation)}`} muted />
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} strong />
                </div>
              </dl>
              {r.refunds > 0 && <p className="mt-3 text-xs text-slate-500">{t('Đã hoàn tiền cho khách trong kỳ: {n}.', { n: fmtVnd(r.refunds) })}</p>}
            </Card>
            <Card title={t('Theo dịch vụ')}>
              <Bars rows={r.byService.slice(0, 10).map((s) => ({ label: s.name, value: s.amount, note: s.unit === 'kg' ? fmtKg(s.qty) : `×${s.qty}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Công suất máy')}>
              {r.machines.length ? (
                <table className="w-full text-sm tabular">
                  <thead className="text-right text-xs text-slate-500">
                    <tr>
                      <th className="py-1 pr-3 text-left">{t('Máy')}</th>
                      <th className="pr-3">{t('Mẻ')}</th>
                      <th className="pr-3">{t('Tổng cân')}</th>
                      <th>{t('Tải trung bình')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-right">
                    {r.machines.map((m) => (
                      <tr key={m.id}>
                        <td className="py-1.5 pr-3 text-left">{m.name}</td>
                        <td className="pr-3">{m.batches}</td>
                        <td className="pr-3">{fmtKg(m.loadG)}</td>
                        <td>{m.avgLoadPct === null ? '—' : `${m.avgLoadPct}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>
              )}
            </Card>
            <Card title={t('Theo cách thanh toán')}>
              <Bars rows={PAY_METHODS.map((m) => ({ label: t(PAY_METHOD_LABELS[m]), value: r.byMethod[m] }))} empty="" />
            </Card>
            <Card title={t('Thu chi và lãi lỗ')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Lãi gộp giặt là')} value={fmtVnd(r.grossProfit)} />
                {r.cash
                  .filter((x) => x.kind === 'in')
                  .map((x) => (
                    <Line key={'i' + x.category} label={`+ ${x.category}`} value={fmtVnd(x.amount)} muted />
                  ))}
                {r.cash
                  .filter((x) => x.kind === 'out')
                  .map((x) => (
                    <Line key={'o' + x.category} label={`− ${x.category}`} value={`−${fmtVnd(x.amount)}`} muted />
                  ))}
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi lỗ')} value={fmtVnd(r.profit)} strong />
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                {t('Hoa hồng nhân viên trong kỳ {n}: chỉ trừ vào lãi lỗ khi đã lập phiếu chi Lương.', { n: fmtVnd(r.commission) })}
                {r.newCustomers > 0 && ` ${t('Khách mới: {n}.', { n: r.newCustomers })}`}
              </p>
            </Card>
            <Card title={t('Sự cố, công nợ')}>
              <dl className="space-y-1.5 text-sm tabular">
                {r.incidents.map((x) => (
                  <Line key={x.kind} label={`${x.kind === 'lost' ? t('Thất lạc') : x.kind === 'damaged' ? t('Hư hỏng') : t('Khác')} × ${x.count}`} value={fmtVnd(x.amount)} muted />
                ))}
                {r.incidents.length === 0 && <p className="text-slate-500">{t('Không có sự cố trong kỳ.')}</p>}
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Đơn trễ hẹn hiện tại')} value={fmtNum(r.overdueNow)} />
                  <Line label={t('Đơn quá hạn nhận hiện tại')} value={fmtNum(r.abandonedNow)} />
                  <Line label={t('Công nợ khách hiện tại')} value={fmtVnd(r.debtNow)} strong />
                </div>
              </dl>
            </Card>
            <Card title={t('Hóa chất sắp hết')} actions={<Link to="/supplies" className="text-sm text-brand-700 hover:underline">{t('Hóa chất')}</Link>}>
              {r.lowStock.length ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {r.lowStock.map((x) => (
                    <li key={x.id} className="flex justify-between py-1.5">
                      <span>{x.name}</span>
                      <span className="font-semibold text-red-600 tabular">
                        {fmtNum(x.stock)} / {fmtNum(x.minStock)} {x.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có hóa chất nào dưới mức tối thiểu.')}</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub, strong, tone }: { label: string; value: string; sub?: string; strong?: boolean; tone?: 'red' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx('mt-0.5 font-bold tabular', strong ? 'text-2xl text-brand-700' : 'text-xl text-slate-900', tone === 'red' && 'text-red-600')}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? 'text-slate-500' : 'text-slate-700'}>{label}</dt>
      <dd className={strong ? 'text-base font-bold' : 'font-semibold'}>{value}</dd>
    </div>
  );
}

/** Thanh ngang so sánh (một chuỗi, một màu). */
function Bars({ rows, empty }: { rows: { label: string; value: number; note?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="text-sm text-slate-500">{empty || t('Không có số liệu.')}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${fmtVnd(r.value)}`}>
          <div className="mb-0.5 flex justify-between gap-2">
            <span className="truncate">
              {r.label} {r.note && <span className="text-slate-400">{r.note}</span>}
            </span>
            <span className="font-semibold tabular">{fmtVnd(r.value)}</span>
          </div>
          <div className="h-2 rounded-r bg-slate-100">
            <div className="h-2 rounded-r bg-brand-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Cột doanh thu theo ngày, có chú thích khi rê chuột. */
function DayBars({ data: raw, from, to }: { data: ReportDto['byDay']; from: string; to: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!raw.length) return <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>;
  const days: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); days.length <= 92 && d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const byDay = new Map(raw.map((d) => [d.day, d]));
  const data = days.length <= 92 ? days.map((day) => byDay.get(day) ?? { day, received: 0, delivered: 0, revenue: 0, kgG: 0 }) : raw;
  const max = Math.max(1, ...data.map((d) => d.revenue));
  const h = hover !== null ? data[hover]! : null;
  return (
    <div>
      <div className="mb-2 h-5 text-sm text-slate-600">
        {h ? `${viDates(h.day)} · ${fmtVnd(h.revenue)} · ${t('nhận {a} đơn ({kg}), trả {b} đơn', { a: h.received, kg: fmtKg(h.kgG), b: h.delivered })}` : t('Rê chuột vào cột để xem số liệu')}
      </div>
      <div className="flex h-40 items-end gap-[2px] border-b border-slate-200" onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.day} className="flex h-full min-w-0 flex-1 cursor-default items-end" onMouseEnter={() => setHover(i)}>
            {d.revenue > 0 && <div className={cx('mx-auto w-full max-w-10 rounded-t', hover === i ? 'bg-brand-700' : 'bg-brand-500')} style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%` }} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-400">
        <span>{viDates(data[0]!.day)}</span>
        {data.length > 1 && <span>{viDates(data[data.length - 1]!.day)}</span>}
      </div>
    </div>
  );
}
