// SPDX-License-Identifier: GPL-3.0-or-later
// In khổ máy in nhiệt 80mm / 58mm: phiếu nhận đồ (có QR mã đơn), tem từng túi/món (mỗi tem một khúc giấy),
// phiếu trả đồ (món đã trả, còn lại, tiền).
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ITEM_KIND_LABELS, ITEM_STATE_LABELS, PAY_METHOD_LABELS, fmtKg, type JobDto, type ShopDto } from '@laundry/shared';
import { api } from '../lib/api.ts';
import { autoPrint } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtNum } from '../lib/format.ts';
import { QrImage } from '../components/QrImage.tsx';

const Line = ({ l, r, b }: { l: string; r: string; b?: boolean }) => (
  <div className={`row ${b ? 'b' : ''}`}>
    <span>{l}</span>
    <span>{r}</span>
  </div>
);
const dt = (ms: number) => fmtDateTime(ms);

export type PrintKind = 'receipt' | 'tags' | 'delivery';

export default function PrintJob() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const kind = (sp.get('kind') as PrintKind) || 'receipt';
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const jq = useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobDto>(`/jobs/${id}`) });
  const ready = !!shop.data && !!jq.data;
  useEffect(() => {
    if (ready) autoPrint();
  }, [ready]);
  if (!shop.data || !jq.data) return null;
  const s = shop.data;
  const j = jq.data;
  const w = s.paperWidth === '58' ? 58 : 80;
  const style = (
    <style>{`
      @page { size: ${w}mm auto; margin: 0; }
      html, body, #root { height: auto; background: #fff; }
      body { margin: 0; }
      .receipt { margin: 0 auto; padding: 2mm 3mm; font-family: Arial, 'Segoe UI', sans-serif; font-size: ${w === 58 ? 10 : 12}px; color: #000; line-height: 1.3; }
      .receipt .c { text-align: center; }
      .receipt .b { font-weight: bold; }
      .receipt .big { font-size: ${w === 58 ? 13 : 16}px; font-weight: bold; }
      .receipt .code { font-size: ${w === 58 ? 16 : 20}px; font-weight: bold; letter-spacing: 1px; }
      .receipt hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
      .receipt .row { display: flex; justify-content: space-between; gap: 4px; }
      .receipt .muted { font-size: 0.9em; }
      .tag { page-break-after: always; break-after: page; padding: 2mm 0 4mm; border-bottom: 1px dashed #000; }
      .tag:last-child { page-break-after: auto; break-after: auto; }
      @media screen { body { background: #e2e8f0; } .receipt { background: #fff; margin: 16px auto; box-shadow: 0 1px 4px rgba(0,0,0,.2); } }
    `}</style>
  );

  // Tem: mỗi túi/món một tem, dán hoặc buộc vào túi, đi theo đồ qua mọi mẻ giặt.
  if (kind === 'tags')
    return (
      <div className="receipt" style={{ width: `${w - 6}mm` }}>
        {style}
        {j.items.map((i, k) => (
          <div key={i.id} className="tag">
            <div className="row">
              <span className="b">{s.name}</span>
              <span>
                {k + 1}/{j.items.length}
              </span>
            </div>
            <div className="c code">{i.tag}</div>
            <div className="c">
              <QrImage text={i.tag} size={w === 58 ? 70 : 90} />
            </div>
            <div className="b">
              {j.customerName} {j.customerPhone.slice(-4) && `· ${j.customerPhone.slice(-4)}`}
            </div>
            <div>
              {t(ITEM_KIND_LABELS[i.kind])} · {t('{n} món', { n: i.pieces })}
              {i.weightG > 0 && ` · ${fmtKg(i.weightG)}`}
            </div>
            <div>{i.description || i.lineName}</div>
            {(i.color || i.material) && <div className="muted">{[i.material, i.color].filter(Boolean).join(' · ')}</div>}
            {i.stains && (
              <div className="muted">
                {t('Vết bẩn')}: {i.stains}
              </div>
            )}
            {j.express && <div className="b">{t('GIẶT NHANH')}</div>}
            {j.promisedAt && <div>{t('Hẹn trả')}: {dt(j.promisedAt)}</div>}
          </div>
        ))}
      </div>
    );

  const title = kind === 'receipt' ? t('PHIẾU NHẬN ĐỒ GIẶT') : t('PHIẾU TRẢ ĐỒ');
  const delivered = j.items.filter((i) => i.state === 'delivered');
  const left = j.items.filter((i) => i.state === 'in_shop');
  return (
    <div className="receipt" style={{ width: `${w - 6}mm` }}>
      {style}
      <div className="c">
        <div className="big">{s.name}</div>
        {s.address && <div>{s.address}</div>}
        {s.phone && <div>{t('ĐT: {phone}', { phone: s.phone })}</div>}
      </div>
      <hr />
      <div className="c b">{title}</div>
      <div className="c code">{j.code}</div>
      {j.status === 'cancelled' && <div className="c b">{t('ĐÃ HỦY')}</div>}
      {j.express && <div className="c b">{t('GIẶT NHANH')}</div>}
      <div>{t('Ngày nhận')}: {dt(j.createdAt)}</div>
      <div>
        {t('Khách')}: <b>{j.customerName}</b> {j.customerPhone}
      </div>
      {j.deliveryMode === 'home' && (
        <div>
          {t('Giao tận nhà')}: {j.deliveryAddress}
        </div>
      )}
      <hr />
      {j.lines.map((l) => (
        <div key={l.id}>
          <div className="b">{l.name}</div>
          <Line l={l.kind === 'kg' ? `${fmtKg(l.qty)}${l.billedQty > l.qty ? ` (${t('tính')} ${fmtKg(l.billedQty)})` : ''} × ${fmtNum(l.price)}` : `${l.qty} × ${fmtNum(l.price)}`} r={fmtNum(l.amount)} />
        </div>
      ))}
      <hr />
      {j.expressFee > 0 && <Line l={t('Phụ thu giặt nhanh {p}%', { p: j.expressPct })} r={fmtNum(j.expressFee)} />}
      {j.storageFee > 0 && <Line l={t('Phí lưu kho')} r={fmtNum(j.storageFee)} />}
      {j.discount > 0 && <Line l={t('Giảm giá')} r={`-${fmtNum(j.discount)}`} />}
      <Line l={t('Tổng cộng')} r={fmtNum(j.due)} b />
      {kind === 'receipt' && (
        <>
          {j.paid > 0 && <Line l={t('Đã đặt cọc')} r={fmtNum(j.paid)} b />}
          <Line l={t('Còn phải trả')} r={fmtNum(Math.max(0, j.balance))} />
          {j.promisedAt && <Line l={t('Hẹn trả')} r={dt(j.promisedAt)} b />}
          <hr />
          <div className="b">{t('{n} tem, {p} món', { n: j.items.length, p: j.pieces })}</div>
          {j.items.map((i) => (
            <div key={i.id} className="muted">
              {i.tag} · {t('{n} món', { n: i.pieces })} · {i.description || i.lineName}
              {i.stains && ` · ${t('Vết bẩn')}: ${i.stains}`}
              {i.condition && ` · ${i.condition}`}
            </div>
          ))}
          <hr />
          {s.intakeTerms && <div className="muted">{s.intakeTerms}</div>}
          <div className="row" style={{ marginTop: 18 }}>
            <span className="c" style={{ flex: 1 }}>
              {t('Khách ký')}
            </span>
            <span className="c" style={{ flex: 1 }}>
              {t('Người nhận đồ')}
            </span>
          </div>
          <div style={{ height: 36 }} />
        </>
      )}
      {kind === 'delivery' && (
        <>
          {j.payments.map((p) => (
            <Line
              key={p.id}
              l={`${p.kind === 'refund' ? t('Hoàn lại') : p.kind === 'compensation' ? t('Bồi thường') : p.kind === 'deposit' ? t('Đặt cọc') : t('Thanh toán')} (${t(PAY_METHOD_LABELS[p.method])})`}
              r={(p.kind === 'refund' || p.kind === 'compensation' ? '-' : '') + fmtNum(p.amount)}
            />
          ))}
          {j.debt > 0 ? <Line l={t('Còn nợ')} r={fmtNum(j.debt)} b /> : j.balance > 0 && <Line l={t('Còn phải trả')} r={fmtNum(j.balance)} b />}
          <hr />
          <div className="b">{t('Đã trả {n} món', { n: delivered.reduce((a, i) => a + i.pieces, 0) })}</div>
          {delivered.map((i) => (
            <div key={i.id} className="muted">
              {i.tag} · {t('{n} món', { n: i.pieces })} {i.deliveredAt ? `· ${dt(i.deliveredAt)}` : ''}
            </div>
          ))}
          {left.length > 0 && (
            <>
              <div className="b">{t('Còn ở tiệm {n} món', { n: left.reduce((a, i) => a + i.pieces, 0) })}</div>
              {left.map((i) => (
                <div key={i.id} className="muted">
                  {i.tag} · {t('{n} món', { n: i.pieces })}
                </div>
              ))}
            </>
          )}
          {j.items
            .filter((i) => i.state === 'lost')
            .map((i) => (
              <div key={i.id} className="muted">
                {i.tag} · {t(ITEM_STATE_LABELS[i.state])}
              </div>
            ))}
          {j.receiverName && (
            <div>
              {t('Người nhận đồ')}: {j.receiverName} {j.receiverPhone}
            </div>
          )}
          <div className="muted">{t('Quý khách vui lòng kiểm tra đồ tại quầy. Tiệm không nhận khiếu nại thiếu món sau khi đã ký nhận.')}</div>
        </>
      )}
      <hr />
      <div className="c" style={{ marginTop: 4 }}>
        <QrImage text={j.code} size={w === 58 ? 90 : 110} />
      </div>
      {s.receiptFooter && <div className="c">{s.receiptFooter}</div>}
      <div className="c muted">HOLO Laundry</div>
    </div>
  );
}
