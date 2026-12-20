# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Laundry

Tiền lưu **số nguyên đồng**. Thời gian lưu **mili-giây UTC**; "ngày" của đơn, của khoản thu và của kỳ tiền công tính theo múi giờ của tiệm trong Cài đặt. Cân lưu **số nguyên gam**. Máy chủ luôn tự tính lại tiền (không tin giá do giao diện gửi lên). Test đặt tên theo mã quy tắc (`tests/jobs.test.ts`, `tests/api.test.ts`, `packages/shared/src/shared.test.ts`).

Trong mã nguồn, một **đơn giặt** vẫn là bảng `jobs` và API `/jobs` (khuôn phiếu nhiều trạng thái dùng chung các phần mềm HOLO).

---

## 1. Quy trình nghiệp vụ

```
Đã nhận ─┬─▶ Đang giặt ─▶ Đang sấy ─┬─▶ Đang là ─▶ Kiểm tra ─▶ Đóng gói ─▶ Chờ trả ─▶ Đã trả
         │                           └────────────────▲   │  ▲                 │   (trả hết)
         ├─▶ Đang là (chỉ là) ────────────────────────┘   │  └── là lại        │
         └─▶ Kiểm tra (đồ không cần giặt)                 └── giặt lại (BR-10) ◀┘
mọi trạng thái trước Đã trả: Hủy (BR-20) nếu chưa trả món nào và không có món trong mẻ đang chạy
```

| Trạng thái (`status`) | Nghĩa |
|---|---|
| `received` Đã nhận | Vừa nhận đồ, đã in phiếu và tem |
| `washing` Đang giặt | Đồ đã vào mẻ (tạo mẻ tự chuyển đơn Đã nhận sang Đang giặt) hoặc nhân viên chuyển tay |
| `drying` Đang sấy | |
| `ironing` Đang là | |
| `checking` Kiểm tra | Kiểm tra sạch vết, đủ món, tình trạng |
| `packing` Đóng gói | |
| `ready` Chờ trả | Đồ xong, chờ khách nhận. Trả từng phần vẫn giữ Chờ trả đến khi trả hết |
| `delivered` Đã trả | Trả hết đồ, thu tiền (hoặc ghi nợ), chốt hoa hồng. Không sửa được nữa |
| `cancelled` Đã hủy | |

Bảng chuyển (`JOB_FLOW`, `packages/shared/src/laundry.ts`): `received → washing, ironing, checking`; `washing → drying`; `drying → ironing, checking`; `ironing → checking`; `checking → packing, ironing, washing`; `packing → ready`; `ready → washing, checking`. Về `washing` từ `checking` hoặc `ready` là **giặt lại**. `delivered` chỉ qua thao tác Trả đồ, `cancelled` chỉ qua Hủy đơn.

## 2. Quy tắc nghiệp vụ (BR)

### 2.1. Nhận đồ

| Mã | Quy tắc |
|---|---|
| BR-01 | Đơn bắt buộc có khách (tên hoặc số điện thoại), ít nhất một dòng dịch vụ và ít nhất một tem (túi hoặc món lẻ). Số điện thoại đã có thì gắn vào khách cũ |
| BR-02 | Mã đơn theo ngày của tiệm `GL-yyMMdd-NNN`; mỗi túi/món một tem `<mã đơn>-NN`, in tem kèm QR. Tìm đơn được bằng mã tem (quét tem trên túi) |
| BR-03 | Mọi thao tác tạo chứng từ (tạo đơn, cọc, thu tiền, trả đồ, hoàn tiền, duyệt bồi thường, tạo mẻ, ghi hóa chất, nhập kho) mang `clientKey`; gửi lại cùng khóa trả về kết quả cũ, không tạo thêm |
| BR-04 | Dòng **theo kg**: tiền = giá/kg × cân tính tiền, cân tính tiền = max(cân thật, cân tối thiểu của dịch vụ), làm tròn đến đồng. Dòng **theo món**: giá × số món. Dòng **phụ phí** (giao tận nhà, tẩy thêm…) cần tên và giá. Giá khác bảng giá cần quyền `job.price`. Dịch vụ đã tắt không dùng được |
| BR-05 | Ảnh tình trạng: JPEG, PNG hoặc WebP, tối đa 1,5 MB mỗi ảnh (giao diện tự thu nhỏ), tối đa 12 ảnh mỗi đơn, lưu trong cơ sở dữ liệu (nằm trong bản sao lưu) |
| BR-06 | **Giặt nhanh**: phụ thu theo % trong Cài đặt (mặc định 50%), lưu cố định trên đơn lúc nhận; chỉ tính trên dòng dịch vụ, không tính trên phụ phí. Hẹn trả bỏ trống thì tự tính = thời gian làm dài nhất của các dịch vụ, giặt nhanh còn một nửa; giờ tự tính rơi vào lúc tiệm đóng cửa thì dời sang giờ mở cửa kế tiếp (giờ mở/đóng cửa trong Cài đặt, mặc định 07:00–21:00, đóng sớm hơn mở là tiệm mở qua đêm) |
| BR-07 | Mỗi tem ghi loại (túi hoặc món lẻ), dòng dịch vụ, mô tả, **số món**, cân, chất liệu, màu, vết bẩn, tình trạng. Tổng số món là con số đối chiếu khi trả. Tem phải gắn với dòng dịch vụ, không gắn với phụ phí. Thêm tem sau khi nhận phải có lý do |

### 2.2. Trạng thái và lịch sử

| Mã | Quy tắc |
|---|---|
| BR-08 | Chỉ chuyển theo bảng mục 1, cần quyền `job.work`. Mỗi yêu cầu gửi kèm trạng thái người dùng đang thấy (`from`); khác trạng thái thật thì `409 STALE`. Không chuyển sang Đóng gói/Chờ trả khi còn món trong mẻ đang chạy |
| BR-09 | Mọi thay đổi ghi `job_events` (chỉ thêm). Sửa thông tin đơn, sửa dịch vụ (cân lại), thêm tem bắt buộc lý do và lưu bản trước khi sửa (`audit_log`). Đã trả một phần thì không sửa dịch vụ nữa |
| BR-10 | Giặt lại (về Đang giặt từ Kiểm tra hoặc Chờ trả) bắt buộc lý do, tăng `rewash_count`, đưa vào báo cáo |
| BR-11 | Đơn chưa xong (trước Chờ trả) có hẹn trả đã qua là **trễ hẹn**: tô đỏ ở danh sách, bảng việc, tổng quan; có bộ lọc riêng |
| BR-12 | **Quá hạn nhận (đồ bỏ quên)**: Chờ trả quá số ngày giữ miễn phí (mặc định 30) thì vào danh sách quá hạn nhận; phí lưu = số ngày quá hạn (làm tròn lên) × phí mỗi ngày (0 = không thu). Phí lưu tính sống khi đơn còn Chờ trả, chốt cố định lúc trả hết |
| BR-13 | Báo khách đồ xong chỉ khi Chờ trả; ghi kênh (gọi điện, tin nhắn, Zalo) và thời điểm; giao diện có sẵn câu nhắn để chép |

### 2.3. Mẻ giặt và hóa chất

| Mã | Quy tắc |
|---|---|
| BR-14 | Mẻ gom túi/món của **nhiều đơn**, mỗi món vẫn giữ liên kết với đơn (`batch_items`). Chỉ xếp món đang ở tiệm, đơn ở bước Đã nhận đến Kiểm tra; một món chỉ ở một mẻ đang chạy (`409 IN_BATCH`); máy đang chạy mẻ khác thì `409 MACHINE_BUSY`; tổng cân không vượt công suất máy. Mã mẻ `ME-yyMMdd-NN`. Kết thúc mẻ thì món được giải phóng |
| BR-15 | Ghi hóa chất dùng cho mẻ trừ kho, không cho tồn âm (`409 OUT_OF_STOCK`), lưu giá vốn tại thời điểm dùng. Nhập kho tính **giá vốn bình quân gia quyền**; kiểm kê có lý do |

### 2.4. Trả đồ, tiền

| Mã | Quy tắc |
|---|---|
| BR-16 | Trả đồ chỉ khi Chờ trả: chọn tem giao, **đếm số món thực trả phải khớp** tổng món của các tem đã chọn (không khớp thì đếm lại hoặc ghi sự cố thất lạc). **Trả từng phần**: đã thu sau lần này ≥ làm tròn lên(tiền phải trả × số món đã trả / tổng món); món thất lạc không tính. **Trả hết**: thu đúng số còn lại; khách trả trước dư thì hoàn tiền thừa. Món có sự cố chờ duyệt không trả được. Gửi lại cùng `clientKey` không trả hai lần |
| BR-17 | Cọc khi nhận không vượt tiền đơn; thu trước không vượt số còn phải trả |
| BR-18 | Đơn đã trả không sửa, không hủy. Điều chỉnh bằng chứng từ **hoàn tiền** liên kết với đơn (quyền `job.cancel`, lý do, không vượt số đã thu) |
| BR-19 | Trả hết khi chưa thu đủ chỉ khi có quyền `job.price` và lý do: phần thiếu thành **công nợ**, thu nợ sau (không vượt số nợ). Có bộ lọc đơn còn nợ |
| BR-20 | Hủy đơn cần quyền `job.cancel` và lý do; tự hoàn tiền đã thu. Không hủy khi đã trả món nào hoặc còn món trong mẻ đang chạy |
| BR-21 | Giảm giá cần quyền `job.price` và lý do, không lớn hơn tiền dịch vụ + phụ thu; ghi nhật ký. Giảm giá chia theo tỉ lệ vào các dòng (khớp từng đồng) |
| BR-22 | Hoa hồng của nhân viên phụ trách, chốt lúc trả hết: theo % trên tiền dòng sau giảm giá hoặc cố định mỗi đơn vị (kg làm tròn lên, hoặc món); mức riêng của nhân viên ghi đè mức chung (TC-01) |

### 2.5. Sự cố, bồi thường

| Mã | Quy tắc |
|---|---|
| BR-23 | Ghi sự cố (thất lạc, hư hỏng, khác) cho **từng tem**, đề xuất số tiền. Giới hạn bồi thường của món = min(hệ số × tiền dịch vụ của món, mức trần mỗi món) theo Cài đặt (mặc định 10 lần, trần 1.000.000 đ). Mỗi món một sự cố chờ duyệt |
| BR-24 | Duyệt hoặc từ chối cần quyền `incident.approve`; người ghi sự cố không tự duyệt (trừ chủ tiệm); từ chối phải có lý do; duyệt không vượt giới hạn. Duyệt thất lạc thì món chuyển sang Thất lạc và không tính khi đếm trả. Tiền bồi thường là chứng từ chi liên kết với đơn (`job_payments.kind = compensation`), vào sổ quỹ nếu trả tiền mặt, trừ vào lãi gộp |

### 2.6. Tiền công (TC)

| Mã | Quy tắc |
|---|---|
| TC-01 | Mỗi dịch vụ có hoa hồng (phần trăm hoặc cố định); đặt mức riêng cho từng nhân viên |
| TC-02 | Hoa hồng lưu cố định trên dòng lúc trả hết; đổi mức sau đó không đổi tiền công cũ |
| TC-04 | Khoản theo kỳ: thưởng, phạt, tạm ứng; lương cứng tháng theo ngày áp dụng |
| TC-05 | Bảng tiền công theo kỳ: số đơn đã trả, doanh thu, hoa hồng, thưởng, phạt, tạm ứng, lương cứng, còn nhận. Nhân viên xem của mình; xuất Excel |
| TC-06 / BR-25 | Chốt kỳ (chủ tiệm): sau khi chốt không trả đồ, không hoàn tiền, không sửa khoản tiền công vào ngày trong kỳ; mở chốt có lý do, ghi nhật ký |

### 2.7. Báo cáo (BR-26)

Theo kỳ: đơn nhận (số đơn, tổng cân, số món), đơn trả, hủy; doanh thu tách giặt theo kg, theo món, phụ phí, phụ thu giặt nhanh, phí lưu kho; giảm giá; hóa chất đã dùng (giá vốn); bồi thường; hoàn tiền; lãi gộp; theo cách trả; theo ngày (kèm cân); theo nhân viên (đơn, doanh thu, hoa hồng); theo dịch vụ; thời gian làm trung bình (nhận → Chờ trả); tỉ lệ đúng hẹn; số lần giặt lại; sự cố theo loại; công suất máy (số mẻ, tổng cân, tải trung bình so với công suất); hóa chất dưới tồn tối thiểu; đơn đang ở tiệm theo trạng thái; đơn trễ hẹn, quá hạn nhận, công nợ tại lúc xem; thu chi và lãi lỗ đơn giản. Xuất Excel báo cáo, danh sách đơn, tiền công.

## 3. Kiểm soát chung

| Yêu cầu | Cách làm |
|---|---|
| Phân quyền theo vai trò | Bảng mục 9; máy chủ kiểm lại mọi API (`requirePerm`), giao diện chỉ ẩn nút |
| Chi nhánh | Bản 0.1 một tiệm. Nhiều chi nhánh là việc sau 0.1 (xem `03-ke-hoach.md`) |
| Lưu người, thời điểm, lý do sửa, hủy, giảm giá | `job_events` + `audit_log`; lý do bắt buộc khi sửa thông tin, sửa dịch vụ, thêm tem, giảm giá, giặt lại, hủy, hoàn tiền, cho nợ, từ chối bồi thường, kiểm kê |
| Giao dịch đã chốt điều chỉnh bằng chứng từ liên kết | BR-18 (hoàn tiền), BR-24 (bồi thường), TC-06 |
| Chống gửi trùng khi mất kết nối | BR-03 |
| Tìm kiếm, lọc, xuất Excel | Danh sách đơn: mã đơn, mã tem, tên, số điện thoại, mô tả món; lọc đang làm, của tôi, trễ hẹn, chờ trả, quá hạn nhận, còn nợ, có sự cố, đã trả, đã hủy, theo nhân viên; Excel |
| Sao lưu | Theo khuôn: tự động hằng ngày và trước khi nâng cấp, tải bản sao lưu, khôi phục |
| Đối soát cuối ca/kỳ | Sổ quỹ theo ngày (tiền mặt từ đơn + thu chi − hoàn − bồi thường), kiểm két, chốt kỳ tiền công |

## 4. Các phân hệ

| Phân hệ | Chức năng |
|---|---|
| Đơn giặt | Danh sách, lọc, tìm (cả mã tem), Excel; nhận đồ (dịch vụ kg/món, phụ phí, tem từng túi/món, giặt nhanh, giao tận nhà, hẹn trả, cọc, ảnh); chi tiết đơn (thao tác theo trạng thái, giặt lại, báo khách, trả từng phần, công nợ, sự cố, tiền, ảnh, lịch sử) |
| Bảng việc | Cột theo trạng thái đang mở, giặt nhanh lên đầu, trễ hẹn tô đỏ, lọc việc của tôi |
| Mẻ giặt | Tạo mẻ từ các tem chờ, chọn loại và máy, chặn quá công suất; ghi hóa chất; kết thúc mẻ |
| Hóa chất | Danh mục, tồn, giá vốn bình quân, nhập kho, kiểm kê, lịch sử (dùng cho mẻ nào) |
| In | Phiếu nhận đồ (QR mã đơn, danh sách tem), tem từng túi/món (QR mã tem), phiếu trả đồ (món đã trả, còn lại, tiền), khổ 80/58 mm |
| Khách hàng | Tìm, ghi chú, lịch sử đơn, số đơn, tổng chi tiêu |
| Nhân viên | Nhân viên giặt và nhân viên khác, tài khoản, lương cứng, hoa hồng riêng |
| Thu chi, tiền công, tổng quan | Theo khuôn HOLO, nguồn số liệu là đơn giặt |
| Cài đặt | Thông tin tiệm, phụ thu giặt nhanh, ngày giữ đồ miễn phí, phí lưu kho, hệ số và trần bồi thường, điều khoản in trên phiếu nhận, bảng giá dịch vụ, máy giặt và máy sấy, VietQR, giao diện, ngôn ngữ, sao lưu |

## 9. Phân quyền

| Quyền | Chủ tiệm | Quản lý | Tiếp nhận, thu ngân | Nhân viên giặt |
|---|---|---|---|---|
| `job.view` xem đơn, bảng việc, mẻ, ghi sự cố | ✓ | ✓ | ✓ | ✓ |
| `job.create` nhận đồ, sửa đơn, thêm tem | ✓ | ✓ | ✓ | |
| `job.work` đổi trạng thái giặt, tạo và kết thúc mẻ | ✓ | ✓ | | ✓ |
| `job.assign` phân nhân viên phụ trách | ✓ | ✓ | | |
| `job.deliver` cọc, thu tiền, báo khách, trả đồ | ✓ | ✓ | ✓ | |
| `job.price` sửa giá, giảm giá, cho nợ | ✓ | ✓ | | |
| `job.cancel` hủy đơn, hoàn tiền | ✓ | ✓ | | |
| `incident.approve` duyệt bồi thường | ✓ | ✓ | | |
| `supply.use` ghi hóa chất cho mẻ | ✓ | ✓ | | ✓ |
| `stock.manage` hóa chất, nhập kho, kiểm kê | ✓ | ✓ | | |
| `customer.manage` khách hàng | ✓ | ✓ | ✓ | |
| `cash.manage` thu chi | ✓ | ✓ | | |
| `report.view`, `payroll.view_all`, `payroll.manage` | ✓ | ✓ | | |
| `payroll.close`, `catalog.manage`, `settings.manage`, `users.manage` | ✓ | | | |

Mọi người xem được tiền công của chính mình. Giá vốn hóa chất chỉ chủ tiệm và quản lý thấy.

## 10. Dữ liệu

Kiến trúc theo khuôn HOLO: Fastify + `node:sqlite`. Migration chỉ thêm mới (`apps/server/src/db/migrations.ts`; 0001, 0002 chưa phát hành).

| Bảng | Nội dung chính |
|---|---|
| `users`, `sessions`, `settings`, `audit_log` | Theo khuôn |
| `services` | Bảng giá: nhóm, loại (giặt sấy, giặt khô, là, tẩy, khác), đơn vị (kg/món), giá, cân tối thiểu, thời gian làm, hoa hồng |
| `staff`, `staff_service_rates`, `staff_salaries` | Nhân viên (`is_tech` = nhân viên giặt), hoa hồng riêng, lương cứng theo ngày áp dụng |
| `customers` | Khách hàng |
| `machines` | Máy giặt, máy sấy: loại, công suất kg |
| `supplies` | Hóa chất, vật tư: mã, tên, đơn vị, tồn (`CHECK >= 0`), giá vốn bình quân, tồn tối thiểu |
| `jobs` | Đơn: mã, ngày, trạng thái, khách, giặt nhanh và % phụ thu, giao nhận và địa chỉ, ghi chú, hẹn trả, nhân viên phụ trách, giảm giá và lý do, số lần giặt lại, lúc xong, lúc báo khách, số phải trả và phí lưu khi trả hết, người nhận, hủy (người, lúc, lý do), `client_key` |
| `job_lines` | Dòng: loại (kg/món/phụ phí), dịch vụ, tên, số lượng (gam hoặc món), số tính tiền, giá, thành tiền, nhân viên, giảm giá phân bổ, hoa hồng |
| `job_items` | Tem: số thứ tự, mã tem (duy nhất), loại, dòng dịch vụ, mô tả, số món, cân, chất liệu, màu, vết bẩn, tình trạng, trạng thái (ở tiệm, đã trả, thất lạc), lúc và người trả |
| `batches`, `batch_items` | Mẻ giặt: mã, loại, máy, trạng thái, tải; món trong mẻ kèm đơn |
| `stock_moves` | Nhập, dùng cho mẻ, kiểm kê: số lượng có dấu, giá vốn, mẻ, nhà cung cấp, `client_key` |
| `job_payments` | Cọc, thu, hoàn, bồi thường: cách trả, số tiền, ngày, `client_key` |
| `job_incidents` | Sự cố: tem, loại, mô tả, số tiền, giới hạn, trạng thái, người ghi, người duyệt, chứng từ chi |
| `job_events` | Lịch sử đơn (BR-09) |
| `job_photos` | Ảnh tình trạng (BLOB) |
| `cash_entries`, `cash_counts` | Thu chi ngoài đơn, kiểm két |
| `payroll_items`, `payroll_periods` | Khoản tiền công, kỳ đã chốt |

## 11. Cập nhật tức thời giữa các máy

Máy chủ phát sự kiện qua SSE (`/api/v1/events`) với loại `jobs`, `stock`, `catalog`, `batches`; các màn đang mở tự tải lại. Mất kết nối thì tự nối lại.

## 12. Kiểm thử bắt buộc

- Mỗi quy tắc BR-01 đến BR-26 và TC có ít nhất một test mang mã trong tên.
- Phân quyền theo bảng mục 9 (`tests/api.test.ts`, `packages/shared/src/shared.test.ts`).
- Tiền khớp từng đồng: tính theo kg, phụ thu, phí lưu, phải trả, trả từng phần, đã thu, hoàn, bồi thường, hoa hồng, giá vốn bình quân.
- i18n đủ bản dịch tiếng Anh cho mọi câu `t()` (`tests/i18n.test.ts`).
