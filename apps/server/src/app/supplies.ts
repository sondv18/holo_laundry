// SPDX-License-Identifier: GPL-3.0-or-later
// Hóa chất, vật tư (docs/02-dac-ta.md BR-15): nhập kho có giá vốn bình quân, kiểm kê điều chỉnh có lý do,
// ghi dùng cho mẻ giặt nằm ở batches.ts. Tồn kho không bao giờ âm.
import type { z } from 'zod';
import { movingAverageCost, type StockAdjustInput, type StockInInput, type StockMoveDto, type SupplyDto, type SupplyInput } from '@laundry/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';

function dto(r: Row): SupplyDto {
  return { id: r.id, sku: r.sku, name: r.name, unit: r.unit, minStock: r.min_stock, active: !!r.active, stock: r.stock, cost: r.cost };
}
const one = (ctx: AppContext, id: string) => dto(ctx.db.get<Row>('SELECT * FROM supplies WHERE id = ?', id)!);

/** Ai đăng nhập cũng xem được (để ghi dùng cho mẻ); giá vốn chỉ trả cho người quản kho. */
export function listSupplies(ctx: AppContext, actor: Actor): SupplyDto[] {
  const showCost = actor.role === 'owner' || actor.role === 'manager';
  return ctx.db.all<Row>('SELECT * FROM supplies ORDER BY active DESC, name COLLATE NOCASE').map((r) => ({ ...dto(r), cost: showCost ? r.cost : 0 }));
}

export function saveSupply(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof SupplyInput>): SupplyDto {
  requirePerm(actor, 'stock.manage');
  if (i.sku && ctx.db.get('SELECT 1 FROM supplies WHERE sku = ? AND id <> ?', i.sku, id ?? '')) throw badRequest('Mã hóa chất đã có');
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run('UPDATE supplies SET sku=?, name=?, unit=?, min_stock=?, active=?, updated_at=? WHERE id=?', i.sku, i.name, i.unit, i.minStock, i.active ? 1 : 0, now, id);
      if (!r.changes) throw notFound('Hóa chất');
    } else {
      ctx.db.run('INSERT INTO supplies(id, sku, name, unit, min_stock, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)', sid, i.sku, i.name, i.unit, i.minStock, i.active ? 1 : 0, now, now);
    }
    ctx.audit(actor, id ? 'supply.update' : 'supply.create', 'supply', sid, i);
  });
  ctx.notify('stock');
  return one(ctx, sid);
}

/** BR-15: nhập kho, giá vốn bình quân gia quyền. Gửi lại cùng clientKey không nhập hai lần (BR-03). */
export function stockIn(ctx: AppContext, actor: Actor, i: z.infer<typeof StockInInput>): SupplyDto {
  requirePerm(actor, 'stock.manage');
  if (!ctx.db.get('SELECT 1 FROM stock_moves WHERE client_key = ?', i.clientKey)) {
    ctx.db.tx(() => {
      const p = ctx.db.get<Row>('SELECT * FROM supplies WHERE id = ?', i.supplyId);
      if (!p) throw notFound('Hóa chất');
      const now = ctx.now();
      ctx.db.run('UPDATE supplies SET stock = stock + ?, cost = ?, updated_at = ? WHERE id = ?', i.qty, movingAverageCost(p.stock, p.cost, i.qty, i.unitCost), now, p.id);
      ctx.db.run(
        "INSERT INTO stock_moves(id, supply_id, kind, qty, unit_cost, supplier, note, day, client_key, created_by, created_at) VALUES (?,?,'in',?,?,?,?,?,?,?,?)",
        uuidv7(),
        p.id,
        i.qty,
        i.unitCost,
        i.supplier,
        i.note,
        shopDay(ctx, now),
        i.clientKey,
        actor.userId,
        now,
      );
      ctx.audit(actor, 'stock.in', 'supply', p.id, i);
    });
    ctx.notify('stock');
  }
  return one(ctx, i.supplyId);
}

/** Kiểm kê: đặt tồn thực tế, ghi phiếu điều chỉnh chênh lệch kèm lý do. */
export function adjustStock(ctx: AppContext, actor: Actor, i: z.infer<typeof StockAdjustInput>): SupplyDto {
  requirePerm(actor, 'stock.manage');
  ctx.db.tx(() => {
    const p = ctx.db.get<Row>('SELECT * FROM supplies WHERE id = ?', i.supplyId);
    if (!p) throw notFound('Hóa chất');
    const diff = i.counted - (p.stock as number);
    if (!diff) return;
    const now = ctx.now();
    ctx.db.run('UPDATE supplies SET stock = ?, updated_at = ? WHERE id = ?', i.counted, now, p.id);
    ctx.db.run(
      "INSERT INTO stock_moves(id, supply_id, kind, qty, unit_cost, note, day, created_by, created_at) VALUES (?,?,'adjust',?,?,?,?,?,?)",
      uuidv7(),
      p.id,
      diff,
      p.cost,
      i.reason,
      shopDay(ctx, now),
      actor.userId,
      now,
    );
    ctx.audit(actor, 'stock.adjust', 'supply', p.id, { before: p.stock, after: i.counted, reason: i.reason });
  });
  ctx.notify('stock');
  return one(ctx, i.supplyId);
}

export function listMoves(ctx: AppContext, actor: Actor, supplyId: string | null, limit = 200): StockMoveDto[] {
  requirePerm(actor, 'stock.manage');
  return ctx.db
    .all<Row>(
      `SELECT m.*, p.name AS supply_name, b.code AS batch_code, u.full_name AS user_name FROM stock_moves m JOIN supplies p ON p.id = m.supply_id
       LEFT JOIN batches b ON b.id = m.batch_id LEFT JOIN users u ON u.id = m.created_by ${supplyId ? 'WHERE m.supply_id = ?' : ''} ORDER BY m.created_at DESC LIMIT ?`,
      ...(supplyId ? [supplyId] : []),
      limit,
    )
    .map((r) => ({
      id: r.id,
      supplyId: r.supply_id,
      supplyName: r.supply_name,
      kind: r.kind,
      qty: r.qty,
      unitCost: r.unit_cost,
      batchId: r.batch_id ?? null,
      batchCode: r.batch_code ?? null,
      note: r.supplier ? `${r.supplier}${r.note ? ' · ' + r.note : ''}` : r.note,
      by: r.user_name ?? null,
      at: r.created_at,
    }));
}
