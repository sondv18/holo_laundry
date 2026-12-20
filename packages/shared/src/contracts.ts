// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod) và kiểu dữ liệu trả về (DTO) dùng chung cho server và giao diện.
import { z } from 'zod';
import type { Permission, SystemRole } from './roles.ts';

const str = (max: number) => z.string().trim().max(max);

export interface ApiErrorDto {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

// ---------- xác thực
export const SetupInput = z.object({
  fullName: str(100).min(1),
  username: str(60).min(3).regex(/^[a-zA-Z0-9._@-]+$/, 'Tên đăng nhập chỉ gồm chữ không dấu, số và . _ @ -'),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200),
  setupToken: z.string().max(200).optional(),
});
export const LoginInput = z.object({ username: str(60).min(1), password: z.string().min(1).max(200) });
export const ChangePasswordInput = z.object({ current: z.string().min(1), next: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200) });

export interface MeDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  /** Quyền của vai trò, để giao diện ẩn/hiện chức năng (máy chủ vẫn kiểm lại). */
  permissions: Permission[];
  csrfToken: string;
}

// ---------- người dùng
export const UserInput = z.object({
  username: SetupInput.shape.username,
  fullName: str(100).min(1),
  role: z.enum(['manager', 'cashier', 'washer']),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200).optional(),
  active: z.boolean().default(true),
});
export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  active: boolean;
  lastLoginAt: number | null;
  createdAt: number;
}

// ---------- thông tin tiệm
export const ShopInput = z.object({
  name: str(120).min(1, 'Nhập tên tiệm'),
  address: str(300).default(''),
  phone: str(30).default(''),
  /** Múi giờ tính ngày của phiếu; trống = múi giờ của máy chạy phần mềm. */
  timezone: str(60).default(''),
  /** Giờ mở và đóng cửa (HH:MM); hẹn trả tự tính được dời vào giờ mở cửa. Đóng < mở: mở qua đêm (BR-06). */
  openTime: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:MM').default('07:00'),
  closeTime: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:MM').default('21:00'),
  /** Tài khoản nhận chuyển khoản (hiện mã VietQR trên phiếu). */
  bankBin: str(6).default(''),
  bankAccountNo: str(19).default(''),
  bankAccountName: str(60).default(''),
  /** Khổ giấy in biên nhận (máy in nhiệt) và có tự in sau khi tiếp nhận không. */
  paperWidth: z.enum(['80', '58']).default('80'),
  autoPrint: z.boolean().default(false),
  /** Lời cảm ơn cuối phiếu in. */
  receiptFooter: str(200).default(''),
  /** Phụ thu giặt nhanh, phần trăm trên tiền dịch vụ (BR-06). */
  expressPct: z.number().int().min(0).max(300).default(50),
  /** Số ngày giữ đồ miễn phí sau khi đồ xong (Chờ trả); quá thì là đồ quá hạn lưu (BR-12). */
  storageGraceDays: z.number().int().min(1).max(365).default(30),
  /** Phí lưu kho mỗi ngày quá hạn, đồng (0 = không thu) (BR-12). */
  storageFeePerDay: z.number().int().min(0).max(10_000_000).default(0),
  /** Giới hạn bồi thường một món: tối đa số lần giá dịch vụ của món và trần tiền (BR-23). */
  compensationMultiple: z.number().int().min(1).max(100).default(10),
  compensationCap: z.number().int().min(0).max(1_000_000_000).default(1_000_000),
  /** Điều khoản in trên biên nhận (đồ để quên, thời hạn nhận đồ, giới hạn bồi thường…). */
  intakeTerms: str(1000).default(''),
});
export type ShopDto = z.infer<typeof ShopInput>;
