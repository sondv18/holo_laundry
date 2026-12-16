# HOLO Laundry — ghi chú cho Claude

- Phần mềm tiệm giặt là. Lõi là **đơn giặt nhiều trạng thái** (đã nhận → đang giặt → đang sấy → đang là → kiểm tra → đóng gói → chờ trả → đã trả, hoặc hủy), dựng từ HOLO Repair. Trong mã, một đơn vẫn là bảng `jobs` và API `/jobs`. Nghiệp vụ và mã quy tắc (BR-01 → BR-26, TC) ở `docs/02-dac-ta.md`; test đặt tên theo mã quy tắc (`tests/jobs.test.ts`).
- Trạng thái, bảng chuyển (`JOB_FLOW`), công thức (tính kg, phụ thu, phí lưu, trả từng phần, giới hạn bồi thường), schema Zod và DTO: `packages/shared/src/laundry.ts`; báo cáo, thu chi, tiền công: `laundry2.ts`. Nghiệp vụ đơn: `apps/server/src/app/jobs.ts`; mẻ giặt: `app/batches.ts`; hóa chất: `app/supplies.ts`.
- Mỗi đơn có dòng dịch vụ (`job_lines`: kg / món / phụ phí) và tem (`job_items`: túi hoặc món lẻ, số món, trạng thái ở tiệm / đã trả / thất lạc). Mẻ giặt (`batches`, `batch_items`) gom tem của nhiều đơn, giữ liên kết đơn.
- Mọi đổi trạng thái gửi kèm `from` (trạng thái đang thấy), lệch thì 409 STALE. Mọi thao tác tạo chứng từ có `clientKey` chống gửi trùng. Mọi thay đổi ghi `job_events` (chỉ thêm). Đơn đã trả không sửa: điều chỉnh bằng hoàn tiền. Bồi thường là `job_payments.kind = compensation` (không tính vào đã thu).
- Cân lưu số nguyên gam. Tiền lưu số nguyên đồng. Thời gian lưu mili-giây UTC. Không dùng font-weight 800 (dùng 700).
- Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite 7 + Tailwind 4), `packages/shared` (alias `@laundry/shared`). Khuôn chung `D:/ai_code/content_holoai/docs/KHUON-DU-AN.md`.
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (dạng `D:/` không chạy trong Git Bash). Test chạy bằng `pnpm exec vitest run`, không dùng npx.
- Kiểm tra trước khi commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Giao diện tiếng Việt qua `t()`; câu mới phải có bản tiếng Anh: `node scripts/i18n.mjs missing thieu.json` rồi `merge`. Nhãn trong shared (trạng thái, loại dịch vụ) và thông báo lỗi máy chủ cũng cần bản dịch (mẫu `{a}` cho câu có biến).
- Mọi route API nằm trong `apps/server/src/http/routes.ts`; kiểm quyền bằng `requirePerm` (`app/perm.ts`) theo bảng quyền `packages/shared/src/roles.ts` (owner, manager, cashier, washer).
- Migration chỉ thêm mới trong `db/migrations.ts`, không sửa migration đã phát hành (0001, 0002 chưa phát hành).
- Máy chủ đọc `index.html` một lần lúc khởi động: build lại web thì phải khởi động lại máy chủ.
- Dữ liệu mẫu: `node scripts/demo.mjs <địa chỉ> <file ghi tài khoản>` trên thư mục dữ liệu trống; mật khẩu chỉ ghi vào file.
- Tài liệu sản phẩm: `docs/`.
