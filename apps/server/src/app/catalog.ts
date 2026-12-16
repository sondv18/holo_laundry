// SPDX-License-Identifier: GPL-3.0-or-later
// Bảng giá dịch vụ giặt là, máy giặt / sấy và danh sách nhân viên.
import type { z } from 'zod';
import type { MachineDto, MachineInput, ServiceDto, ServiceInput, StaffDto, StaffInput } from '@laundry/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { setSalary } from './payroll.ts';

export function serviceDto(r: Row): ServiceDto {
  return {
    id: r.id,
    name: r.name,
    groupName: r.group_name,
    kind: r.kind,
    unit: r.unit,
    price: r.price,
    minWeightG: r.min_weight_g,
    turnaroundHours: r.turnaround_hours,
    commissionKind: r.commission_kind,
    commissionValue: r.commission_value,
    sort: r.sort,
    active: !!r.active,
  };
}

export function staffDto(r: Row): StaffDto {
  return { id: r.id, name: r.name, phone: r.phone, userId: r.user_id, sort: r.sort, active: !!r.active, isTech: !!r.is_tech };
}

/** Ai đăng nhập cũng xem được (để nhập phiếu, xem bảng); chỉ người có quyền mới sửa. */
export function listServices(ctx: AppContext): ServiceDto[] {
  return ctx.db.all<Row>('SELECT * FROM services ORDER BY active DESC, sort, name COLLATE NOCASE').map(serviceDto);
}

export function saveService(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ServiceInput>): ServiceDto {
  requirePerm(actor, 'catalog.manage');
  if (i.commissionKind === 'percent' && i.commissionValue > 100) throw badRequest('Hoa hồng phần trăm tối đa 100');
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE services SET name=?, group_name=?, kind=?, unit=?, price=?, min_weight_g=?, turnaround_hours=?, commission_kind=?, commission_value=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.groupName,
        i.kind,
        i.unit,
        i.price,
        i.minWeightG,
        i.turnaroundHours,
        i.commissionKind,
        i.commissionValue,
        i.sort,
        i.active ? 1 : 0,
        now,
        id,
      );
      if (!r.changes) throw notFound('Dịch vụ');
    } else {
      ctx.db.run(
        'INSERT INTO services(id, name, group_name, kind, unit, price, min_weight_g, turnaround_hours, commission_kind, commission_value, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        sid,
        i.name,
        i.groupName,
        i.kind,
        i.unit,
        i.price,
        i.minWeightG,
        i.turnaroundHours,
        i.commissionKind,
        i.commissionValue,
        i.sort,
        i.active ? 1 : 0,
        now,
        now,
      );
    }
    ctx.audit(actor, id ? 'service.update' : 'service.create', 'service', sid, i);
  });
  ctx.notify('catalog');
  return serviceDto(ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', sid)!);
}

export function listStaff(ctx: AppContext): StaffDto[] {
  return ctx.db.all<Row>('SELECT * FROM staff ORDER BY active DESC, sort, name COLLATE NOCASE').map(staffDto);
}

export function saveStaff(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof StaffInput>): StaffDto {
  requirePerm(actor, 'catalog.manage');
  if (i.userId) {
    if (!ctx.db.get('SELECT 1 FROM users WHERE id = ?', i.userId)) throw badRequest('Tài khoản không tồn tại');
    if (ctx.db.get('SELECT 1 FROM staff WHERE user_id = ? AND id <> ?', i.userId, id ?? '')) throw badRequest('Tài khoản này đã gắn với nhân viên khác');
  }
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
      if (!cur) throw notFound('Nhân viên');
      ctx.db.run(
        'UPDATE staff SET name=?, phone=?, user_id=?, sort=?, active=?, is_tech=?, updated_at=? WHERE id=?',
        i.name,
        i.phone,
        i.userId,
        i.sort,
        i.active ? 1 : 0,
        i.isTech ? 1 : 0,
        now,
        id,
      );
      // Cho nghỉ việc: thôi tính lương cứng từ hôm nay
      if (!i.active && cur.active) setSalary(ctx, actor, id, shopDay(ctx), 0);
    } else {
      ctx.db.run(
        'INSERT INTO staff(id, name, phone, user_id, sort, active, is_tech, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
        sid,
        i.name,
        i.phone,
        i.userId,
        i.sort,
        i.active ? 1 : 0,
        i.isTech ? 1 : 0,
        now,
        now,
      );
    }
    ctx.audit(actor, id ? 'staff.update' : 'staff.create', 'staff', sid, i);
  });
  ctx.notify('catalog');
  return staffDto(ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', sid)!);
}

// ---------- máy giặt, máy sấy (BR-14)
function machineDto(ctx: AppContext, r: Row): MachineDto {
  const b = ctx.db.get<Row>("SELECT code FROM batches WHERE machine_id = ? AND status = 'running' LIMIT 1", r.id);
  return { id: r.id, name: r.name, kind: r.kind, capacityKg: r.capacity_kg, active: !!r.active, runningBatch: (b?.code as string) ?? null };
}

export function listMachines(ctx: AppContext): MachineDto[] {
  return ctx.db.all<Row>('SELECT * FROM machines ORDER BY active DESC, name COLLATE NOCASE').map((r) => machineDto(ctx, r));
}

export function saveMachine(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof MachineInput>): MachineDto {
  requirePerm(actor, 'catalog.manage');
  const now = ctx.now();
  const mid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run('UPDATE machines SET name=?, kind=?, capacity_kg=?, active=?, updated_at=? WHERE id=?', i.name, i.kind, i.capacityKg, i.active ? 1 : 0, now, id);
      if (!r.changes) throw notFound('Máy');
    } else ctx.db.run('INSERT INTO machines(id, name, kind, capacity_kg, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', mid, i.name, i.kind, i.capacityKg, i.active ? 1 : 0, now, now);
    ctx.audit(actor, id ? 'machine.update' : 'machine.create', 'machine', mid, i);
  });
  ctx.notify('catalog');
  return machineDto(ctx, ctx.db.get<Row>('SELECT * FROM machines WHERE id = ?', mid)!);
}
