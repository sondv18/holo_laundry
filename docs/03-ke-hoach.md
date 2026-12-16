# 03 · Kế hoạch xây dựng — HOLO Laundry

Nguyên tắc:
- **Dựng từ khuôn HOLO**: sao chép **HOLO Repair** (`D:/ai_code/holo_repair`, lõi phiếu việc nhiều trạng thái), giữ đăng nhập, phân quyền, i18n, giao diện sáng / tối và màu, launcher Windows, bộ cài, Docker, CI, sao lưu, thu chi, tiền công; bỏ phần chỉ của tiệm sửa chữa (IMEI, mật khẩu máy, báo giá chờ duyệt, linh kiện, bảo hành), thay bằng đơn giặt, tem, mẻ giặt, hóa chất, sự cố.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.**
- Quy tắc nghiệp vụ lấy theo mã trong `02-dac-ta.md`; test đặt tên theo mã (ví dụ `BR-16 đếm món lúc trả phải khớp`).
- Giấy phép và miễn trừ bắt buộc theo khuôn: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý ở màn Thiết lập lần đầu.
- Trạng thái và bảng chuyển ở một chỗ (`JOB_FLOW`, `packages/shared/src/laundry.ts`), nghiệp vụ đơn trong `apps/server/src/app/jobs.ts`, mẻ giặt trong `app/batches.ts`.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Laundry |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `LaundryHoloAI` |
| Repo | GitHub `sondv18/holo_laundry` (thư mục máy `D:/ai_code/holo_laundry`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\LaundryHoloAI\data` |
| Tiền tố biến môi trường | `LD_` (`LD_DATA_DIR`, `LD_WEB_DIR`, `LD_PORT`, `LD_MODE`, `LD_ALLOW_LAN`, `LD_PUBLIC_HOSTS`, `LD_SECRET`…) |
| Khóa localStorage | `ld.` (`ld.lang`, `ld.mode`, `ld.accent`, `ld.menu`, `ld.nav`) |
| Gói | `@laundry/shared`, `@laundry/web`, `@laundry/server` |
| Cổng mặc định | 48110 |
| Cookie phiên | `ldsid` (`SESSION_COOKIE` trong `apps/server/src/http/app.ts`). Cookie không phân biệt cổng: mỗi bản sao **phải đổi tên cookie** riêng, nếu trùng thì các phần mềm HOLO chạy cùng 127.0.0.1 sẽ đăng xuất lẫn nhau |
| Ảnh Docker | `ghcr.io/sondv18/holo_laundry` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry): máy đã cài sẽ mất dữ liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung (xong)

- Sao chép holo_repair (bỏ `node_modules`, `release`, `.git`, dữ liệu) → đổi tên theo bảng trên, cookie `ldsid`, phiên bản 0.1.0 ở cả 4 `package.json`.
- Bỏ IMEI, mật khẩu máy, báo giá chờ duyệt, kho linh kiện, bảo hành; giữ nhân viên, bảng giá, khách, thu chi, tiền công, cài đặt.
- Vai trò owner / manager / cashier (tiếp nhận, thu ngân) / washer (nhân viên giặt) và bảng quyền mục 9 của `02-dac-ta.md`. Biểu tượng máy giặt, màu mặc định xanh ngọc.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Lõi đơn giặt → bản 0.1 (xong)

| STT | Màn hình / phần | Quy tắc |
|---|---|---|
| 1 | Nhận đồ (`/jobs/new`): khách, dịch vụ kg/món, phụ phí, tem từng túi/món, giặt nhanh, giao tận nhà, hẹn trả, cọc, ảnh, in phiếu và tem | BR-01 → BR-07, BR-17 |
| 2 | Danh sách đơn (`/jobs`): lọc và số đếm (đang làm, của tôi, trễ hẹn, chờ trả, quá hạn nhận, còn nợ, sự cố…), theo nhân viên, tìm cả mã tem, Excel | BR-11, BR-12, BR-19 |
| 3 | Chi tiết đơn (`/jobs/:id`): thao tác theo trạng thái, giặt lại, báo khách, sửa dịch vụ/cân lại, thêm tem, giảm giá, cọc, thu, thu nợ, hoàn tiền, trả từng phần, trả hết, hủy, sự cố và duyệt bồi thường, ảnh, lịch sử, ghi chú | BR-08 → BR-13, BR-16 → BR-24 |
| 4 | Bảng việc (`/board`) | BR-11 |
| 5 | Mẻ giặt (`/batches`): tạo mẻ, ghi hóa chất, xong mẻ | BR-14, BR-15 |
| 6 | Hóa chất (`/supplies`): danh mục, nhập kho, kiểm kê, lịch sử | BR-15 |
| 7 | In phiếu nhận, tem, phiếu trả đồ | BR-02 |
| 8 | Tổng quan và báo cáo, Excel | BR-26 |
| 9 | Tiền công, chốt kỳ | TC-01 → TC-06, BR-25 |
| 10 | Khách hàng, nhân viên, thu chi, cài đặt (phụ thu nhanh, giữ đồ, phí lưu, bồi thường, bảng giá, máy giặt) | |
| 11 | Tiếng Anh đầy đủ, dữ liệu mẫu `scripts/demo.mjs` | |

**Xong khi:** typecheck, lint, test, build qua; chạy thử trên trình duyệt ở cổng 48110 với dữ liệu mẫu.

## Giai đoạn 2 — sau 0.1

- **Nhiều chi nhánh:** bảng `branches`, đơn, mẻ, hóa chất, thu chi theo chi nhánh; tài khoản gắn chi nhánh; chuyển đồ giữa chi nhánh (điểm nhận → xưởng giặt).
- Gửi SMS / Zalo OA tự động: đã nhận đồ, đồ xong, sắp quá hạn nhận.
- Trang tra cứu đơn cho khách bằng mã đơn và số điện thoại.
- Giao nhận tận nhà: lịch, tuyến, người giao, thu hộ.
- Gói giặt trả trước (thẻ theo kg hoặc số lần), khách hàng doanh nghiệp xuất hóa đơn theo tháng.
- Cân điện tử nối cổng USB/serial điền thẳng số cân.
- Bộ cài Windows và ảnh Docker bản 0.1 (dựng `launcher`, `installer`; đổi biểu tượng `launcher/assets/app.ico` vẫn còn là biểu tượng cũ).

## Chạy khi phát triển

```bash
export PATH="/d/ai_code/pos_local/.tools/node:$PATH"
pnpm install
pnpm dev                       # máy chủ + giao diện
pnpm typecheck && pnpm lint && pnpm test && pnpm build
# Chạy bản đã build với dữ liệu mẫu (thư mục dữ liệu trống):
LD_DATA_DIR=/tmp/ld LD_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
node scripts/demo.mjs http://127.0.0.1:48110 /tmp/ld/tai-khoan-mau.txt
```
