// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn của HOLO Laundry (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [shop, services, machines, jobs, batches, done] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    safe(() => apiGet<unknown[]>('/services')),
    safe(() => apiGet<unknown[]>('/machines')),
    has('job.view') ? safe(() => apiGet<unknown[]>('/jobs?filter=all')) : undefined,
    has('job.view') ? safe(() => apiGet<unknown[]>('/batches?status=all')) : undefined,
    has('job.view') ? safe(() => apiGet<unknown[]>('/jobs?filter=done')) : undefined,
  ]);
  return {
    shopInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasService: Array.isArray(services) ? services.length > 0 : undefined,
    hasMachine: Array.isArray(machines) ? machines.length > 0 : undefined,
    hasJob: Array.isArray(jobs) ? jobs.length > 0 : undefined,
    hasBatch: Array.isArray(batches) ? batches.length > 0 : undefined,
    hasDelivered: Array.isArray(done) ? done.length > 0 : undefined,
  };
}
