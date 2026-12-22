// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: 4 tab gọn. Màn rộng dàn các khối thành nhiều cột; màn hẹp xếp dọc.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { VN_BANKS, type ShopDto } from '@laundry/shared';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api, errMsg, download } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { LegalSummary } from '../components/Terms.tsx';
import { MachinesTab, ServicesTab } from './Catalog.tsx';
import { OnboardingSettingsCard } from '../onboarding/index.ts';
import { Button, Card, Field, Input, Loading, PageHeader, Select, Switch, Tabs, Textarea, TimeInput } from '../components/ui.tsx';

type Tab = 'shop' | 'backup' | 'services' | 'machines' | 'appearance' | 'account';
const ALIAS: Record<string, Tab> = { about: 'account' };

export default function Settings() {
  const can = useApp((s) => s.can);
  // Giữ tab trên địa chỉ (?tab=): đổi ngôn ngữ vẽ lại cả ứng dụng nhưng vẫn ở đúng tab
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(can('settings.manage') ? [{ id: 'shop' as Tab, label: t('Tiệm') }, { id: 'backup' as Tab, label: t('Sao lưu') }] : []),
    ...(can('catalog.manage') ? [{ id: 'services' as Tab, label: t('Bảng giá dịch vụ') }] : []),
    ...(can('catalog.manage') ? [{ id: 'machines' as Tab, label: t('Máy giặt, máy sấy') }] : []),
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản & điều khoản') },
  ];
  const want = sp.get('tab') ?? '';
  const tab: Tab = items.find((i) => i.id === (ALIAS[want] ?? want))?.id ?? items[0]!.id;
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <div data-tour="settings-tabs">
        <Tabs value={tab} onChange={setTab} items={items} />
      </div>
      {tab === 'shop' && <Shop />}
      {tab === 'backup' && (
        <div className="max-w-3xl">
          <OrdersExcelCard />
        </div>
      )}
      {tab === 'services' && <ServicesTab />}
      {tab === 'machines' && <MachinesTab />}
      {tab === 'appearance' && (
        <div className="space-y-4">
          <Appearance />
          <OnboardingSettingsCard />
        </div>
      )}
      {tab === 'account' && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Account />
          <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
            <LegalSummary />
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- tiệm: thông tin, quy định giặt, chuyển khoản, in; một nút Lưu cho cả tab
function Shop() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const [f, setF] = useState<ShopDto | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  if (!f) return <Loading />;
  const dirty = JSON.stringify(f) !== JSON.stringify(q.data);
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/shop', f);
      await qc.invalidateQueries({ queryKey: ['shop'] });
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Hiện trên giao diện, phiếu nhận đồ và phiếu trả đồ.')}</p>
        <Button data-tour="settings-save" onClick={save} loading={busy} disabled={!dirty}>
          {dirty ? t('Lưu thay đổi') : t('Đã lưu')}
        </Button>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card tour="settings-shop" title={t('Thông tin tiệm')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên tiệm')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label={t('Múi giờ')} hint={t('Dùng để tính ngày của đơn. Để trống: theo giờ của máy chạy phần mềm.')} className="sm:col-span-2">
              <Input value={f.timezone} placeholder="Asia/Ho_Chi_Minh" onChange={(e) => setF({ ...f, timezone: e.target.value })} />
            </Field>
            <Field label={t('Giờ mở cửa')}>
              <TimeInput step={15} value={f.openTime} onChange={(v) => setF({ ...f, openTime: v })} />
            </Field>
            <Field label={t('Giờ đóng cửa')} hint={t('Hẹn trả tự tính rơi vào lúc đóng cửa sẽ dời sang giờ mở cửa kế tiếp. Đóng sớm hơn mở: tiệm mở qua đêm.')}>
              <TimeInput step={15} value={f.closeTime} onChange={(v) => setF({ ...f, closeTime: v })} />
            </Field>
          </div>
        </Card>
        <Card tour="settings-rules" title={t('Quy định giặt, lưu đồ, bồi thường')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Phụ thu giặt nhanh (%)')} hint={t('Cộng vào tiền dịch vụ của đơn giặt nhanh.')}>
              <Input type="number" min={0} max={300} value={f.expressPct} onChange={(e) => setF({ ...f, expressPct: num(e.target.value) })} />
            </Field>
            <Field label={t('Giữ đồ miễn phí (ngày)')} hint={t('Tính từ lúc đồ xong. Quá hạn thì đơn vào mục quá hạn nhận.')}>
              <Input type="number" min={0} value={f.storageGraceDays} onChange={(e) => setF({ ...f, storageGraceDays: num(e.target.value) })} />
            </Field>
            <Field label={t('Phí lưu kho mỗi ngày quá hạn (đồng)')} hint={t('0 = không thu phí lưu kho.')}>
              <Input type="number" min={0} step={1000} value={f.storageFeePerDay} onChange={(e) => setF({ ...f, storageFeePerDay: num(e.target.value) })} />
            </Field>
            <Field label={t('Bồi thường tối đa (lần tiền dịch vụ của món)')} hint={t('Ví dụ 10: món giặt 30.000 bồi thường tối đa 300.000.')}>
              <Input type="number" min={0} value={f.compensationMultiple} onChange={(e) => setF({ ...f, compensationMultiple: num(e.target.value) })} />
            </Field>
            <Field label={t('Mức trần bồi thường mỗi món (đồng)')}>
              <Input type="number" min={0} step={100000} value={f.compensationCap} onChange={(e) => setF({ ...f, compensationCap: num(e.target.value) })} />
            </Field>
            <Field label={t('Điều khoản in trên phiếu nhận')} className="sm:col-span-2">
              <Textarea rows={3} value={f.intakeTerms} onChange={(e) => setF({ ...f, intakeTerms: e.target.value })} />
            </Field>
          </div>
        </Card>
        <Card title={t('Tài khoản nhận chuyển khoản')}>
          <p className="mb-3 text-sm text-slate-500">{t('Khi khách chuyển khoản, màn trả đồ hiện mã VietQR đúng số tiền. Mã tạo ngay trên máy, không cần mạng.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Ngân hàng')}>
              <Select value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value })}>
                <option value="">{t('Chưa chọn')}</option>
                {VN_BANKS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.trim() })} />
            </Field>
            <Field label={t('Tên chủ tài khoản')} className="sm:col-span-2">
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
          </div>
        </Card>
        <Card title={t('In phiếu')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Khổ giấy máy in nhiệt')}>
              <Select value={f.paperWidth} onChange={(e) => setF({ ...f, paperWidth: e.target.value as '80' | '58' })}>
                <option value="80">80 mm (K80)</option>
                <option value="58">58 mm (K58)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.autoPrint} onChange={(e) => setF({ ...f, autoPrint: e.target.checked })} /> {t('Tự in phiếu nhận và tem sau khi nhận đồ')}
            </label>
            <Field label={t('Lời chào cuối phiếu')} className="sm:col-span-2">
              <Input value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------- tài khoản
function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Đổi mật khẩu · {name}', { name: `${me.fullName} (@${me.username})` })}>
      <div className="space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}

const fileSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

interface OrdersExcelDto {
  enabled: boolean;
  keep: number;
  items: { name: string; size: number; createdAt: number }[];
}

/** Excel đơn hàng hằng ngày: bật/tắt và tải các file đã lưu cạnh bản sao lưu. */
function OrdersExcelCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders-excel'], queryFn: () => api.get<OrdersExcelDto>('/admin/orders-excel') });
  const [busy, setBusy] = useState(false);
  const d = q.data;
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      qc.setQueryData(['orders-excel'], await api.put<OrdersExcelDto>('/admin/orders-excel', { enabled: on }));
      toast(on ? t('Đã bật xuất Excel đơn hàng hằng ngày') : t('Đã tắt xuất Excel đơn hàng hằng ngày'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-tour="settings-orders-excel">
      <Card title={t('Excel đơn hàng hằng ngày')}>
        {!d ? (
          <Loading />
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <Switch checked={d.enabled} disabled={busy} onChange={(v) => void toggle(v)} label={t('Xuất Excel danh sách đơn hàng mỗi ngày')} />
              <div>
                <div className="font-medium">{t('Xuất Excel danh sách đơn hàng mỗi ngày')}</div>
                <p className="text-slate-500">{t('Sau mỗi ngày làm việc, tự lưu file Excel các đơn giặt nhận hoặc trả trong ngày, dịch vụ và tiền thu trong ngày cạnh bản sao lưu. Giữ {n} bản gần nhất. Mở được bằng Excel hoặc Google Sheets mà không cần phần mềm.', { n: d.keep })}</p>
              </div>
            </div>
            {d.items.length > 0 ? (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {d.items.map((f) => (
                  <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="flex items-center gap-2 font-mono text-xs">
                      <FileSpreadsheet size={14} className="text-emerald-600" /> {f.name}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-xs text-slate-500">{fileSize(f.size)}</span>
                      <Button size="sm" variant="outline" onClick={() => void download(`/admin/orders-excel/${encodeURIComponent(f.name)}/download`, f.name).catch((e) => toast(errMsg(e), 'error'))}>
                        <Download size={14} /> {t('Tải về')}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-slate-500">{t('Chưa có file nào. File của một ngày được tạo sau khi ngày đó kết thúc (ngày không có đơn thì không tạo file).')}</div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
