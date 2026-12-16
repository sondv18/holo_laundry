// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền của tiệm giặt là (docs/02-dac-ta.md mục 9).

export type SystemRole = 'owner' | 'manager' | 'cashier' | 'washer';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'cashier', 'washer'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ tiệm',
  manager: 'Quản lý',
  cashier: 'Tiếp nhận, thu ngân',
  washer: 'Nhân viên giặt',
};

export type Permission =
  | 'job.view' // xem đơn, bảng việc, mẻ giặt
  | 'job.create' // nhận đồ, sửa đơn, in tem
  | 'job.work' // đổi trạng thái giặt, sấy, là; lập mẻ giặt
  | 'job.assign' // phân nhân viên phụ trách
  | 'job.deliver' // cọc, thu tiền, trả đồ, báo khách
  | 'job.price' // sửa giá khác bảng giá, giảm giá, cho nợ
  | 'job.cancel' // hủy đơn, hoàn tiền
  | 'incident.approve' // duyệt bồi thường thất lạc, hư hỏng
  | 'supply.use' // ghi hóa chất dùng cho mẻ
  | 'stock.manage' // danh mục hóa chất, nhập kho, kiểm kê
  | 'cash.manage' // thu chi, kiểm két
  | 'payroll.view_all'
  | 'payroll.manage'
  | 'payroll.close'
  | 'report.view'
  | 'customer.manage'
  | 'catalog.manage' // bảng giá, máy giặt, nhân viên
  | 'settings.manage'
  | 'users.manage';

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: [
    'job.view',
    'job.create',
    'job.work',
    'job.assign',
    'job.deliver',
    'job.price',
    'job.cancel',
    'incident.approve',
    'supply.use',
    'stock.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'payroll.close',
    'report.view',
    'customer.manage',
    'catalog.manage',
    'settings.manage',
    'users.manage',
  ],
  manager: [
    'job.view',
    'job.create',
    'job.work',
    'job.assign',
    'job.deliver',
    'job.price',
    'job.cancel',
    'incident.approve',
    'supply.use',
    'stock.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'report.view',
    'customer.manage',
  ],
  cashier: ['job.view', 'job.create', 'job.deliver', 'customer.manage'],
  washer: ['job.view', 'job.work', 'supply.use'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
