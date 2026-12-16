# HOLO Laundry

Phần mềm quản lý tiệm giặt là, giặt sấy, giặt khô: **đơn giặt nhiều trạng thái** từ lúc nhận đồ đến lúc trả đồ, cân theo kg hoặc đếm từng món, tem cho từng túi và món, mẻ giặt theo máy, hóa chất, trả từng phần, đồ quá hạn nhận, sự cố và bồi thường có duyệt, tiền công, thu chi, báo cáo. Chạy trên máy Windows không cần mạng (điện thoại, máy tính bảng trong tiệm vào qua Wi-Fi) hoặc trên VPS gắn tên miền.

Giấy phép: GPL-3.0-or-later. Cùng khuôn với HOLO POS, HOLO Salon, HOLO Repair.

## Cách tiệm dùng

```
Nhận đồ (cân, đếm, in tem) → Mẻ giặt → Đang giặt → Đang sấy → Đang là → Kiểm tra → Đóng gói → Chờ trả, báo khách → Trả đồ (đếm món, thu tiền)
```

Quy tắc nghiệp vụ: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch các giai đoạn: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1.0: nhận đồ theo kg (cân tối thiểu) hoặc theo món, phụ phí, giặt nhanh có phụ thu, giao tận nhà, tem từng túi/món ghi số món, chất liệu, màu, vết bẩn, tình trạng, ảnh, hẹn trả, cọc, in phiếu nhận và tem có QR; mẻ giặt gom nhiều đơn theo máy (chặn quá công suất), hóa chất trừ kho theo mẻ, giá vốn bình quân, nhập kho, kiểm kê; bảng việc, trễ hẹn, giặt lại có lý do; báo khách đồ xong; trả đồ có đếm món, trả từng phần, công nợ, VietQR, phiếu trả đồ; đồ quá hạn nhận và phí lưu kho; sự cố thất lạc, hư hỏng, bồi thường có trần và duyệt; hủy và hoàn tiền bằng chứng từ; lịch sử đơn; tiền công (hoa hồng, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ), khách hàng, thu chi, báo cáo và Excel; 4 vai trò, sáng/tối, tiếng Việt/English.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48110 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
LD_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ tiệm. Dữ liệu mẫu để thử (thư mục dữ liệu trống): `node scripts/demo.mjs http://127.0.0.1:48110 <file ghi tài khoản>`.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_laundry/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `LD_DATA_DIR` | Thư mục dữ liệu (`laundry.db`, `secret.key`, log) | `%LOCALAPPDATA%\LaundryHoloAI\data` hoặc `~/.local/share/LaundryHoloAI/data` |
| `LD_PORT` | Cổng | 48110 (chế độ máy tự tìm cổng trống) |
| `LD_WEB_DIR` | Thư mục giao diện đã build | — |
| `LD_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `LD_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `LD_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `LD_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `LD_HOST`, `LD_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `LD_SECURE_COOKIE`, `LD_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `LD_BACKUP_DIR`, `LD_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Laundry được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
