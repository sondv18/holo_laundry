// SPDX-License-Identifier: GPL-3.0-or-later
// Mảnh giao diện dùng chung cho đơn giặt: nhãn trạng thái, cân nặng, dấu giặt nhanh.
import { Zap } from 'lucide-react';
import { JOB_STATUS_COLORS, JOB_STATUS_LABELS, fmtKg, type JobStatus } from '@laundry/shared';
import { getLang, t } from '../lib/i18n.ts';
import { Badge } from './ui.tsx';

export function StatusBadge({ status, partial }: { status: JobStatus; partial?: boolean }) {
  return (
    <Badge color={JOB_STATUS_COLORS[status]}>
      {t(JOB_STATUS_LABELS[status])}
      {partial && status === 'ready' ? ` · ${t('Đã trả một phần')}` : ''}
    </Badge>
  );
}

export function ExpressMark() {
  return (
    <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 text-xs font-semibold text-amber-800" title={t('Giặt nhanh')}>
      <Zap size={12} />
      {t('Nhanh')}
    </span>
  );
}

export const kg = (grams: number) => fmtKg(grams, getLang() === 'en' ? 'en' : 'vi');
