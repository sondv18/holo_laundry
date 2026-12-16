// SPDX-License-Identifier: GPL-3.0-or-later
// MẺ GIẶT (docs/02-dac-ta.md BR-14, BR-15): gộp túi, món của nhiều đơn vào một mẻ theo loại dịch vụ và máy,
// không vượt công suất máy; liên kết món ↔ đơn ↔ mẻ giữ lại sau khi xong. Ghi hóa chất dùng cho mẻ (trừ kho).
import type { z } from 'zod';
import { WORK_STATUSES, fmtKg, type BatchCandidateDto, type BatchCreateInput, type BatchDto, type BatchUseInput } from '@laundry/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { jobEvent, loadJob, setStatus } from './jobs.ts';

/** Đơn còn đang làm (trước Đóng gói) mới xếp mẻ được. */
const BATCHABLE = WORK_STATUSES.filter((s) => s !== 'packing');

function nextCode(ctx: AppContext, day: string): string {
  const prefix = `ME-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  const last = ctx.db.get<Row>('SELECT code FROM batches WHERE code LIKE ? ORDER BY code DESC LIMIT 1', prefix + '%');
  const n = last ? Number(String(last.code).slice(prefix.length)) + 1 : 1;
  return prefix + String(n).padStart(2, '0');
}

export function batchDto(ctx: AppContext, id: string): BatchDto {
  const b = ctx.db.get<Row>('SELECT b.*, m.name AS m_name, m.capacity_kg, u.full_name AS u_name FROM batches b LEFT JOIN machines m ON m.id = b.machine_id LEFT JOIN users u ON u.id = b.started_by WHERE b.id = ?', id);
  if (!b) throw notFound('Mẻ giặt');
  const items = ctx.db
    .all<Row>(
      `SELECT i.*, j.code AS job_code, c.name AS c_name FROM batch_items bi JOIN job_items i ON i.id = bi.item_id JOIN jobs j ON j.id = bi.job_id
       JOIN customers c ON c.id = j.customer_id WHERE bi.batch_id = ? ORDER BY j.code, i.seq`,
      id,
    )
    .map((i) => ({ id: i.id, tag: i.tag, jobId: i.job_id, jobCode: i.job_code, customerName: i.c_name, description: i.description, pieces: i.pieces, weightG: i.weight_g }));
  const supplies = ctx.db
    .all<Row>('SELECT m.supply_id, s.name, s.unit, SUM(-m.qty) AS qty, SUM(-m.qty * m.unit_cost) AS cost FROM stock_moves m JOIN supplies s ON s.id = m.supply_id WHERE m.batch_id = ? GROUP BY m.supply_id', id)
    .map((s) => ({ supplyId: s.supply_id, name: s.name, unit: s.unit, qty: s.qty, cost: s.cost }));
  return {
    id: b.id,
    code: b.code,
    kind: b.kind,
    machineId: b.machine_id ?? null,
    machineName: b.m_name ?? '',
    capacityKg: b.capacity_kg ?? null,
    status: b.status,
    note: b.note,
    loadG: b.load_g,
    pieces: items.reduce((a, i) => a + i.pieces, 0),
    items,
    supplies,
    startedAt: b.started_at,
    finishedAt: b.finished_at ?? null,
    by: b.u_name ?? null,
  };
}

export function listBatches(ctx: AppContext, actor: Actor, status: 'running' | 'done' | 'all'): BatchDto[] {
  requirePerm(actor, 'job.view');
  const rows = ctx.db.all<Row>(`SELECT id FROM batches ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY started_at DESC LIMIT 100`, ...(status === 'all' ? [] : [status]));
  return rows.map((r) => batchDto(ctx, r.id));
}

/** Túi, món còn ở tiệm, đơn đang làm, không nằm trong mẻ đang chạy. */
export function batchCandidates(ctx: AppContext, actor: Actor): BatchCandidateDto[] {
  requirePerm(actor, 'job.view');
  const st = BATCHABLE.map((s) => `'${s}'`).join(',');
  return ctx.db
    .all<Row>(
      `SELECT i.*, j.code AS job_code, j.status AS job_status, j.express, j.promised_at, c.name AS c_name, l.service_kind FROM job_items i
       JOIN jobs j ON j.id = i.job_id JOIN customers c ON c.id = j.customer_id LEFT JOIN job_lines l ON l.id = i.line_id
       WHERE i.state = 'in_shop' AND j.status IN (${st})
       AND NOT EXISTS (SELECT 1 FROM batch_items bi JOIN batches b ON b.id = bi.batch_id WHERE bi.item_id = i.id AND b.status = 'running')
       ORDER BY j.express DESC, COALESCE(j.promised_at, 9e15), j.code, i.seq LIMIT 500`,
    )
    .map((i) => ({
      id: i.id,
      tag: i.tag,
      jobId: i.job_id,
      jobCode: i.job_code,
      jobStatus: i.job_status,
      express: !!i.express,
      customerName: i.c_name,
      description: i.description,
      serviceKind: i.service_kind ?? null,
      pieces: i.pieces,
      weightG: i.weight_g,
      promisedAt: i.promised_at ?? null,
    }));
}

/** BR-14: lập mẻ từ túi, món của nhiều đơn. Đơn Đã nhận tự sang Đang giặt. */
export function createBatch(ctx: AppContext, actor: Actor, i: z.infer<typeof BatchCreateInput>): BatchDto {
  requirePerm(actor, 'job.work');
  const dup = ctx.db.get<Row>('SELECT id FROM batches WHERE client_key = ?', i.clientKey);
  if (dup) return batchDto(ctx, dup.id);
  const id = uuidv7();
  ctx.db.tx(() => {
    let cap: number | null = null;
    if (i.machineId) {
      const m = ctx.db.get<Row>('SELECT * FROM machines WHERE id = ?', i.machineId);
      if (!m) throw notFound('Máy');
      if (!m.active) throw badRequest(`Máy ${m.name} đang ngừng`);
      const busy = ctx.db.get<Row>("SELECT code FROM batches WHERE machine_id = ? AND status = 'running'", m.id);
      if (busy) throw conflict('MACHINE_BUSY', `Máy ${m.name} đang chạy mẻ ${busy.code}`);
      cap = (m.capacity_kg as number) * 1000;
    }
    const ids = [...new Set(i.itemIds)];
    const items = ids.map((x) => {
      const it = ctx.db.get<Row>('SELECT i.*, j.status AS job_status, j.code AS job_code FROM job_items i JOIN jobs j ON j.id = i.job_id WHERE i.id = ?', x);
      if (!it) throw notFound('Túi, món');
      if (it.state !== 'in_shop') throw badRequest(`${it.tag} không còn ở tiệm`);
      if (!BATCHABLE.includes(it.job_status)) throw badRequest(`Đơn ${it.job_code} không ở bước giặt`);
      const running = ctx.db.get<Row>("SELECT b.code FROM batch_items bi JOIN batches b ON b.id = bi.batch_id WHERE bi.item_id = ? AND b.status = 'running'", x);
      if (running) throw conflict('IN_BATCH', `${it.tag} đang ở mẻ ${running.code}`);
      return it;
    });
    const load = items.reduce((a, x) => a + (x.weight_g as number), 0);
    if (cap !== null && load > cap) throw badRequest(`Mẻ nặng ${fmtKg(load)}, quá công suất máy ${fmtKg(cap)}`);
    const now = ctx.now();
    const code = nextCode(ctx, shopDay(ctx, now));
    ctx.db.run(
      "INSERT INTO batches(id, code, kind, machine_id, status, load_g, note, client_key, started_by, started_at) VALUES (?,?,?,?,'running',?,?,?,?,?)",
      id,
      code,
      i.kind,
      i.machineId,
      load,
      i.note,
      i.clientKey,
      actor.userId,
      now,
    );
    for (const it of items) ctx.db.run('INSERT INTO batch_items(batch_id, item_id, job_id) VALUES (?,?,?)', id, it.id, it.job_id);
    for (const jobId of new Set(items.map((x) => x.job_id as string))) {
      const tags = items.filter((x) => x.job_id === jobId).map((x) => x.tag).join(', ');
      const job = loadJob(ctx, jobId);
      if (job.status === 'received') setStatus(ctx, actor, job, 'washing', 'batch', `Vào mẻ ${code}: ${tags}`, { batchId: id });
      else jobEvent(ctx, actor, jobId, 'batch', null, null, `Vào mẻ ${code}: ${tags}`, { batchId: id });
    }
    ctx.audit(actor, 'batch.create', 'batch', id, { code, items: items.length, load });
  });
  ctx.notify('batches', 'jobs');
  return batchDto(ctx, id);
}

export function finishBatch(ctx: AppContext, actor: Actor, id: string): BatchDto {
  requirePerm(actor, 'job.work');
  ctx.db.tx(() => {
    const b = ctx.db.get<Row>('SELECT * FROM batches WHERE id = ?', id);
    if (!b) throw notFound('Mẻ giặt');
    if (b.status !== 'running') return;
    ctx.db.run("UPDATE batches SET status = 'done', finished_by = ?, finished_at = ? WHERE id = ?", actor.userId, ctx.now(), id);
    for (const r of ctx.db.all<Row>('SELECT DISTINCT job_id FROM batch_items WHERE batch_id = ?', id)) jobEvent(ctx, actor, r.job_id, 'batch', null, null, `Xong mẻ ${b.code}`, { batchId: id });
  });
  ctx.notify('batches', 'jobs');
  return batchDto(ctx, id);
}

/** BR-15: ghi hóa chất dùng cho mẻ: trừ kho (không âm), chốt giá vốn bình quân lúc dùng. */
export function useSupply(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof BatchUseInput>): BatchDto {
  requirePerm(actor, 'supply.use');
  if (ctx.db.get('SELECT 1 FROM stock_moves WHERE client_key = ?', i.clientKey)) return batchDto(ctx, id);
  ctx.db.tx(() => {
    const b = ctx.db.get<Row>('SELECT * FROM batches WHERE id = ?', id);
    if (!b) throw notFound('Mẻ giặt');
    const s = ctx.db.get<Row>('SELECT * FROM supplies WHERE id = ?', i.supplyId);
    if (!s) throw notFound('Hóa chất');
    if ((s.stock as number) < i.qty) throw conflict('OUT_OF_STOCK', `Không đủ tồn kho ${s.name}: còn ${s.stock} ${s.unit}`);
    const now = ctx.now();
    ctx.db.run('UPDATE supplies SET stock = stock - ?, updated_at = ? WHERE id = ?', i.qty, now, s.id);
    ctx.db.run(
      "INSERT INTO stock_moves(id, supply_id, kind, qty, unit_cost, batch_id, note, day, client_key, created_by, created_at) VALUES (?,?,'use',?,?,?,?,?,?,?,?)",
      uuidv7(),
      s.id,
      -i.qty,
      s.cost,
      id,
      b.code,
      shopDay(ctx, now),
      i.clientKey,
      actor.userId,
      now,
    );
  });
  ctx.notify('batches', 'stock');
  return batchDto(ctx, id);
}
