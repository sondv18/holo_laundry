# 01 · Mô tả sản phẩm — HOLO Laundry

> Phần mềm quản lý tiệm giặt là, giặt sấy, giặt khô: **đơn giặt nhiều trạng thái** từ lúc nhận đồ đến lúc trả đồ, cân theo kg hoặc đếm từng món, tem cho từng túi và từng món, mẻ giặt theo máy, hóa chất, trả từng phần, đồ quá hạn nhận, sự cố và bồi thường có duyệt, tiền công, thu chi và báo cáo. Miễn phí, mã nguồn mở (GPL-3.0), cùng khuôn với HOLO POS, HOLO Salon, HOLO Repair.

## 1. Vấn đề

Tiệm giặt là nhỏ thường quản lý bằng sổ, phiếu viết tay và trí nhớ:

- **Lẫn đồ giữa các khách.** Túi không có tem hoặc tem viết tay bị nhòe khi giặt; gộp đồ nhiều khách vào một máy rồi không biết món nào của ai.
- **Thiếu món lúc trả.** Lúc nhận không đếm, lúc trả khách bảo thiếu một chiếc áo, tiệm không có gì để đối chiếu.
- **Tranh chấp vết bẩn, hư hỏng.** Vết ố có từ trước hay do tiệm làm? Không ghi, không chụp ảnh thì khó phân xử.
- **Tính tiền theo kg dễ sai:** cân tối thiểu, giặt nhanh phụ thu, phụ phí giao tận nhà mỗi người tính một kiểu.
- **Đồ bỏ quên** chất đầy kệ, không biết để bao lâu, có thu phí lưu không.
- **Bồi thường tùy hứng**, không có mức trần, không ai duyệt.
- **Hóa chất** dùng không ghi, cuối tháng không biết hết bao nhiêu tiền, máy nào chạy non tải.

## 2. Giải pháp: một đơn giặt đi theo đồ từ lúc nhận đến lúc trả

```
Nhận đồ → Đang giặt → Đang sấy → Đang là → Kiểm tra → Đóng gói → Chờ trả → Đã trả
                                             └── giặt lại (có lý do, được đếm)
```

1. **Nhận đồ trong một màn:** khách (tự nhận khách cũ theo số điện thoại), bấm dịch vụ để thêm dòng **theo kg** (cân tối thiểu) hoặc **theo món** (vest, chăn, giày), phụ phí; mỗi túi hoặc món lẻ là một **tem** ghi số món, cân, chất liệu, màu, vết bẩn, tình trạng; ảnh tình trạng; giặt nhanh có phụ thu; giao tận nhà; hẹn trả tự gợi ý; cọc. In **phiếu nhận** có QR và **tem từng túi/món**.
2. **Mẻ giặt:** gom tem của nhiều đơn vào một mẻ theo loại và máy, chặn quá công suất, mỗi món vẫn giữ liên kết với đơn; ghi hóa chất dùng cho mẻ.
3. **Bảng việc** theo bước: giặt, sấy, là, kiểm tra, đóng gói; giặt nhanh lên đầu, trễ hẹn tô đỏ.
4. **Báo khách đồ xong** (gọi điện, tin nhắn, Zalo) với câu nhắn có sẵn để chép.
5. **Trả đồ có đếm món:** chọn túi giao, đếm số món phải khớp lúc nhận; **trả từng phần** với số tiền tối thiểu tương ứng; trả hết thu đúng số còn lại (nhiều cách trả, VietQR) hoặc ghi công nợ có lý do. In phiếu trả đồ.
6. **Đồ quá hạn nhận:** quá số ngày giữ miễn phí thì vào danh sách riêng và tự tính phí lưu kho.
7. **Sự cố và bồi thường:** ghi thất lạc, hư hỏng cho từng tem; bồi thường có trần (hệ số × giá dịch vụ của món, mức tối đa mỗi món), phải được quản lý khác người ghi duyệt; chi bồi thường là chứng từ liên kết đơn.
8. **Mọi thay đổi có dấu vết:** lịch sử đơn ghi người, thời điểm, trạng thái trước và sau, lý do; sửa dịch vụ, thêm tem, giảm giá, giặt lại, hủy đều bắt buộc lý do; đơn đã trả chỉ điều chỉnh bằng chứng từ hoàn tiền.
9. **Tiền công, thu chi, báo cáo:** doanh thu theo kg và theo món, phụ thu, phí lưu, hóa chất, bồi thường, lãi gộp, đúng hẹn, giặt lại, công suất máy, công nợ, hoa hồng nhân viên; xuất Excel.

## 3. Hai cách chạy (giống HOLO POS)

| | Chạy trên máy | Chạy trên VPS |
|---|---|---|
| Cài đặt | Bộ cài Windows `LaundryHoloAI-Setup.exe` | Docker, xem `04-cai-dat-vps.md` |
| Dữ liệu | `%LOCALAPPDATA%\LaundryHoloAI\data` | Thư mục `/data` của container |
| Dùng nhiều máy | Bật chia sẻ mạng LAN | Truy cập qua tên miền, HTTPS |

## 4. Ai dùng

| Vai trò | Việc chính |
|---|---|
| Chủ tiệm | Mọi việc, cài đặt, bảng giá, máy giặt, tài khoản, chốt kỳ tiền công |
| Quản lý | Phân việc, sửa giá, giảm giá, cho nợ, hủy đơn, duyệt bồi thường, hóa chất, thu chi, báo cáo |
| Tiếp nhận, thu ngân | Nhận đồ, in tem, thu cọc, báo khách, trả đồ, thu tiền, khách hàng |
| Nhân viên giặt | Giặt, sấy, là, kiểm tra, đóng gói, xếp mẻ, ghi hóa chất, ghi sự cố, xem việc và tiền công của mình |

## 5. Phạm vi

- **Bản 0.1 (đã làm):** toàn bộ vòng đời đơn giặt ở mục 2, mẻ giặt, hóa chất, tiền công, thu chi, báo cáo, xuất Excel, sao lưu, tiếng Việt và tiếng Anh.
- **Sau 0.1:** nhiều chi nhánh (phân quyền theo chi nhánh, chuyển đồ giữa chi nhánh), gửi SMS / Zalo tự động, trang tra cứu đơn cho khách, tuyến giao nhận tận nhà, gói giặt trả trước (thẻ thành viên theo kg), cân điện tử nối thẳng vào máy tính.
