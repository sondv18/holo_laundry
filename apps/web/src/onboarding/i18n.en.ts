// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Có gì mới': "What's new",
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin tiệm': 'Fill in shop details',
  'Lập bảng giá dịch vụ': 'Set up the price list',
  'Khai máy giặt, máy sấy': 'Add washers and dryers',
  'Nhận đơn giặt đầu tiên': 'Take in your first order',
  'Lập mẻ giặt đầu tiên': 'Start your first wash batch',
  'Trả đồ, thu tiền lần đầu': 'Hand back an order and take payment',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Laundry': 'Welcome to HOLO Laundry',
  'Làm quen menu, số đơn đang ở tiệm và danh sách việc cần làm.': 'Get to know the menu, orders in the shop and the to-do list.',
  'Hướng dẫn sẽ đi lần lượt qua các màn chính của tiệm giặt, theo đúng đường đi của một túi đồ: nhận đồ, giặt sấy là, trả đồ, thu tiền. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'This guide walks through the main screens of the laundry in the order a bag of clothes moves: intake, washing, drying, ironing, hand-back and payment. Click "Next" to continue, "Skip" to stop; reopen and continue any time from the Guide menu.',
  'Menu chính': 'Main menu',
  'Đơn giặt, Bảng việc, Mẻ giặt, Hóa chất, Khách hàng, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Orders, Job board, Wash batches, Supplies, Customers, Cash, Staff pay, Settings. You only see the screens your account may use.',
  'Đồ đang ở tiệm': 'Laundry in the shop',
  'Số đơn ở từng bước: đã nhận, đang giặt, đang sấy, đang là, kiểm tra, đóng gói, chờ trả. Có cả đơn trễ hẹn và đồ quá hạn nhận. Bấm một ô để xem danh sách.':
    'Orders at each step: received, washing, drying, ironing, checking, packing, ready. Late orders and items left past pickup are counted too. Click a tile to see the list.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu của tiệm). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off as you complete them (based on your shop data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner opens the guide from the current screen to the end, or for this screen only. The Guide page in the menu replays everything or continues where you stopped.',
  // Tour: Cài đặt tiệm
  'Cài đặt tiệm': 'Shop settings',
  'Thông tin in trên phiếu, phụ thu giặt nhanh, phí lưu kho, mức bồi thường.': 'Details printed on slips, express surcharge, storage fee, compensation limits.',
  'Thông tin tiệm': 'Shop details',
  'Tên tiệm, địa chỉ, số điện thoại. Các thông tin này in trên phiếu nhận đồ, tem túi và phiếu trả đồ.':
    'Shop name, address and phone number. They are printed on intake slips, bag tags and hand-back slips.',
  'Quy định giặt, lưu đồ, bồi thường': 'Washing, storage and compensation rules',
  'Phụ thu giặt nhanh, số ngày giữ đồ miễn phí, phí lưu kho mỗi ngày quá hạn, mức bồi thường tối đa khi mất hoặc hỏng đồ, và điều khoản in trên phiếu nhận.':
    'Express surcharge, free storage days, storage fee per overdue day, maximum compensation for lost or damaged items, and the terms printed on the intake slip.',
  'Lưu cài đặt': 'Save settings',
  'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click "Save changes" after editing. This to-do item ticks itself once a phone number or address is set.',
  // Tour: Bảng giá dịch vụ
  'Bảng giá dịch vụ': 'Price list',
  'Bảng giá': 'Price list',
  'Giặt sấy theo kg, giặt hấp theo món, phụ phí; cân tối thiểu và thời gian làm.': 'Wash & dry by kg, dry cleaning by item, extra fees; minimum weight and turnaround time.',
  'Tab Bảng giá dịch vụ': 'Price list tab',
  'Bấm tab "Bảng giá dịch vụ" để lập danh sách dịch vụ của tiệm: giặt sấy theo kg, giặt hấp áo vest, chăn mền, giày…':
    'Click the "Price list" tab to list your services: wash & dry by kg, dry-cleaned suits, blankets, shoes…',
  'Thêm dịch vụ': 'Add a service',
  'Mỗi dịch vụ tính theo kg, theo món hoặc là phụ phí. Có giá, cân tối thiểu (với dịch vụ kg), số giờ làm để tự tính giờ hẹn trả và hoa hồng cho nhân viên. Lúc nhận đồ chỉ cần bấm chọn.':
    'Each service is charged by kg, by item or as a fee. It has a price, a minimum weight (for kg services), turnaround hours used to set the pickup time, and staff commission. At intake you just click it.',
  // Tour: Máy giặt
  'Máy giặt, máy sấy': 'Washers and dryers',
  'Máy giặt': 'Machines',
  'Khai các máy giặt, máy sấy và công suất để lập mẻ giặt.': 'Add your washers, dryers and their capacity for wash batches.',
  'Tab Máy giặt, máy sấy': 'Washers and dryers tab',
  'Bấm tab "Máy giặt, máy sấy" để khai các máy của tiệm.': 'Click the "Washers and dryers" tab to add your machines.',
  'Thêm máy': 'Add a machine',
  'Tên máy, loại máy và công suất (kg). Khi lập mẻ giặt, phần mềm không cho xếp quá công suất của máy.':
    'Machine name, type and capacity (kg). When you build a wash batch, the software will not let you load more than the capacity.',
  // Tour: Nhân viên
  'Nhân viên': 'Staff',
  'Thêm nhân viên giặt, thu ngân, tài khoản đăng nhập theo vai trò.': 'Add laundry staff and cashiers, with sign-in accounts by role.',
  'Thêm nhân viên': 'Add staff',
  'Thêm nhân viên giặt để phân đơn và tính hoa hồng. Tạo tài khoản đăng nhập khi người đó cần dùng phần mềm: quản lý, tiếp nhận thu ngân, nhân viên giặt.':
    'Add laundry staff to assign orders and calculate commission. Create a sign-in account when someone needs the software: manager, front desk/cashier, laundry staff.',
  'Danh sách nhân viên': 'Staff list',
  'Người nghỉ việc thì bỏ chọn Đang làm, lịch sử đơn và tiền công vẫn giữ.': 'When someone leaves, untick Active; their order and pay history is kept.',
  // Tour: Hóa chất
  'Hóa chất, vật tư': 'Supplies',
  'Hóa chất': 'Supplies',
  'Bột giặt, nước xả, túi đựng: nhập kho, kiểm kê, lịch sử xuất nhập.': 'Detergent, softener, bags: receive stock, stock counts, movement history.',
  'Thêm hóa chất, vật tư': 'Add a supply',
  'Bột giặt, nước xả, chất tẩy, túi đựng đồ… với đơn vị tính và mức tồn tối thiểu. Sắp hết sẽ được báo ở Tổng quan.':
    'Detergent, softener, bleach, laundry bags… with a unit and a minimum stock level. Low stock is flagged on the Overview.',
  'Nhập kho và lịch sử': 'Receiving stock and history',
  'Nút cuối mỗi dòng để nhập kho, kiểm kê, xem lịch sử. Hóa chất dùng cho từng mẻ giặt tự trừ kho và tính vào lãi của tiệm.':
    'Buttons at the end of each row receive stock, count stock and show history. Supplies used in each wash batch are deducted from stock and counted against profit.',
  // Tour: Nhận đồ
  'Nhận đồ': 'Intake',
  'Ghi khách, chọn dịch vụ, cân hoặc đếm từng túi, hẹn trả, in phiếu và tem.': 'Record the customer, pick services, weigh or count each bag, set pickup, print slip and tags.',
  'Khách hàng': 'Customer',
  'Gõ số điện thoại: khách cũ tự hiện tên. Chọn khách mang đồ tới hay giao tận nhà.': 'Type the phone number: returning customers fill in automatically. Choose drop-off or home delivery.',
  'Dịch vụ': 'Services',
  'Bấm dịch vụ trong bảng giá để thêm: giặt sấy theo kg, giặt hấp theo món, phụ phí. Bật Giặt nhanh để cộng phụ thu.':
    'Click services from the price list: wash & dry by kg, dry cleaning by item, extra fees. Turn on Express to add the surcharge.',
  'Túi, món': 'Bags and items',
  'Mỗi túi hoặc món lẻ là một tem riêng: số món, cân nặng, chất liệu, màu, vết bẩn, tình trạng (sờn, mất cúc, phai màu…). Tiền theo kg tự tính từ cân.':
    'Each bag or single item gets its own tag: piece count, weight, fabric, colour, stains, condition (worn, missing buttons, faded…). Per-kg charges are calculated from the weight.',
  'Hẹn trả, cọc': 'Pickup time, deposit',
  'Bỏ trống giờ hẹn thì phần mềm tự tính theo thời gian làm của dịch vụ. Phân nhân viên phụ trách, thu cọc nếu có.':
    'Leave the pickup time empty to calculate it from the service turnaround. Assign a staff member and take a deposit if any.',
  'Ảnh tình trạng': 'Condition photos',
  'Chụp ảnh đồ lúc nhận, nhất là đồ đắt tiền hoặc đã có vết, để tránh tranh chấp khi trả.': 'Photograph items at intake, especially expensive or already stained ones, to avoid disputes at hand-back.',
  'Lưu đơn, in phiếu và tem': 'Save, print slip and tags',
  'Bấm "Lưu đơn". Để chọn "In phiếu" thì in ngay phiếu nhận cho khách và tem QR dán từng túi.':
    'Click "Save order". With "Print slip" ticked, the customer slip and QR tags for each bag print right away.',
  // Tour: Bảng việc
  'Bảng việc': 'Job board',
  'Theo dõi đồ theo từng bước giặt, sấy, là, kiểm tra, đóng gói.': 'Follow laundry through washing, drying, ironing, checking and packing.',
  'Đồ theo từng bước': 'Laundry by step',
  'Mỗi cột là một bước: đã nhận, đang giặt, đang sấy, đang là, kiểm tra, đóng gói, chờ trả. Thẻ đỏ là đơn đã quá giờ hẹn. Bấm một thẻ để mở đơn.':
    'Each column is a step: received, washing, drying, ironing, checking, packing, ready. Red cards are past their pickup time. Click a card to open the order.',
  'Xử lý một đơn': 'Working an order',
  'Trong đơn: nhân viên giặt chuyển bước khi làm xong, giặt lại phải ghi lý do, ghi sự cố thất lạc hoặc hư hỏng cho đúng món. Mọi lần đổi trạng thái đều ghi ai làm, lúc nào, và hiện ngay trên mọi máy.':
    'Inside an order: staff move it to the next step when done, a rewash needs a reason, and lost or damaged items are recorded against the exact item. Every status change records who and when, and shows up on every device at once.',
  // Tour: Mẻ giặt
  'Mẻ giặt': 'Wash batches',
  'Gộp túi, món của nhiều đơn vào một mẻ máy, ghi hóa chất dùng.': 'Group bags and items from several orders into one machine load and record supplies used.',
  'Tạo mẻ giặt': 'Create a batch',
  'Chọn máy rồi tick các túi, món cần giặt chung (của nhiều đơn). Phần mềm cộng cân và không cho xếp quá công suất máy; tem vẫn giữ liên kết với đơn.':
    'Pick a machine and tick the bags and items to wash together (from several orders). The software adds up the weight and will not exceed the machine capacity; tags stay linked to their orders.',
  'Mẻ đang chạy': 'Running batches',
  'Ghi hóa chất dùng cho mẻ (tự trừ kho) và bấm Xong khi máy chạy xong. Tab Đã xong lưu lịch sử từng mẻ.':
    'Record supplies used for the batch (deducted from stock) and click Done when the machine finishes. The Done tab keeps the history of every batch.',
  // Tour: Trả đồ
  'Đơn giặt, trả đồ và thu tiền': 'Orders, hand-back and payment',
  'Trả đồ': 'Hand-back',
  'Tìm đơn, báo khách, đếm món, trả đồ, thu tiền, xử lý công nợ.': 'Find orders, notify customers, count items, hand back, take payment, handle debts.',
  'Lọc đơn': 'Filter orders',
  'Đang xử lý, Trễ hẹn, Chờ trả, Quá hạn lưu, Công nợ, Sự cố chờ duyệt, Đã trả, Đã hủy. Khách tới lấy đồ: mở mục Chờ trả.':
    'In progress, Late, Ready, Past storage, Debts, Incidents to approve, Delivered, Cancelled. When a customer comes to collect: open Ready.',
  'Tìm đơn': 'Find an order',
  'Tìm theo mã đơn, mã tem (quét QR trên túi), tên khách hoặc số điện thoại.': 'Search by order code, tag code (scan the QR on the bag), customer name or phone number.',
  'Trả đồ, thu tiền': 'Hand back and take payment',
  'Mở đơn Chờ trả: soạn sẵn tin báo khách, đếm đủ số món rồi bấm Trả đồ. Khách lấy trước một phần thì thu đúng phần đó. Thu tiền mặt, chuyển khoản VietQR hoặc thẻ; ghi nợ cần quyền và lý do. Tiền mặt tự vào sổ quỹ.':
    'Open a Ready order: use the prepared message to notify the customer, count every piece, then click Hand back. If the customer takes only part, charge just that part. Take cash, VietQR transfer or card; recording a debt needs permission and a reason. Cash goes into the cash book automatically.',
  'Khách mang đồ tới: bấm đây để tạo đơn mới.': 'A customer brings laundry: click here to create a new order.',
  // Tour: Thu chi
  'Thu chi và kiểm két': 'Cash and till count',
  'Thu chi': 'Cash',
  'Sổ quỹ tiền mặt, phiếu thu chi khác, kiểm két cuối ngày.': 'Cash book, other receipts and expenses, end-of-day till count.',
  'Sổ quỹ tiền mặt': 'Cash book',
  'Tiền mặt thu cọc và trả đồ tự vào sổ quỹ. Tồn đầu, thu, chi và tồn cuối của từng ngày.': 'Cash from deposits and hand-backs goes into the cash book. Opening balance, in, out and closing balance for each day.',
  'Phiếu thu, phiếu chi': 'Receipts and expenses',
  'Ghi các khoản khác: tiền điện nước, mặt bằng, mua bột giặt trả tiền mặt.': 'Record other items: utilities, rent, detergent paid in cash.',
  'Kiểm két': 'Till count',
  'Cuối ngày đếm tiền thật trong két, phần mềm báo thừa hoặc thiếu so với sổ.': 'At the end of the day count the real cash; the software shows any surplus or shortfall against the book.',
  // Tour: Báo cáo
  'Báo cáo': 'Reports',
  'Doanh thu theo kg, theo món, lãi, tỉ lệ đúng hẹn, công suất máy, xuất Excel.': 'Revenue by kg and by item, profit, on-time rate, machine usage, Excel export.',
  'Chọn khoảng ngày': 'Choose a date range',
  'Báo cáo nằm ở cuối màn Tổng quan: chọn hôm nay, tuần này, tháng này, tháng trước hoặc khoảng tùy ý.':
    'Reports are at the bottom of the Overview: choose today, this week, this month, last month or a custom range.',
  'Số liệu tổng': 'Totals',
  'Doanh thu, lãi sau hóa chất và bồi thường, số đơn đã trả, tỉ lệ trả đúng hẹn. Bên dưới là doanh thu theo ngày, theo nhân viên, theo dịch vụ, công suất máy, sự cố và công nợ.':
    'Revenue, profit after supplies and compensation, orders delivered and on-time rate. Below: revenue by day, by staff and by service, machine usage, incidents and debts.',
  'Xuất Excel': 'Export to Excel',
  'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.': 'Download the report to send to your accountant or keep on file.',
  // Tour: Tiền công
  'Tiền công nhân viên': 'Staff pay',
  'Tiền công': 'Staff pay',
  'Hoa hồng theo đơn, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.': 'Commission per order, base pay, bonuses, deductions, advances, closing a period.',
  'Chọn kỳ': 'Choose a period',
  'Chọn tháng hoặc khoảng ngày cần xem tiền công.': 'Choose the month or date range to see pay for.',
  'Tiền công từng người': 'Pay per person',
  'Còn nhận = hoa hồng + thưởng + lương cứng − phạt − tạm ứng. Hoa hồng chốt trên từng dòng dịch vụ lúc trả hết đồ. Nhân viên chỉ thấy tiền công của mình.':
    'To receive = commission + bonuses + base pay − deductions − advances. Commission is fixed on each service line when all items are handed back. Staff only see their own pay.',
  // Tour: Giao diện
  'Giao diện và ngôn ngữ': 'Appearance and language',
  'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.': 'Vietnamese / English, dark mode, accent colour, horizontal or vertical menu.',
  'Ngôn ngữ': 'Language',
  'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.': 'Switch between Vietnamese and English. Saved on this device.',
  'Giao diện': 'Appearance',
  'Tab "Giao diện & ngôn ngữ": chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.':
    'The "Appearance & language" tab: light / dark mode, accent colour, menu colour, horizontal or vertical menu, turning guides on or off.',
  'Tùy chỉnh giao diện': 'Customize the look',
  'Đổi xong áp dụng ngay, lưu riêng trên từng máy.': 'Changes apply at once and are saved per device.',
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài đặt tiệm, bảng giá, máy giặt tới nhận đồ, giặt, trả đồ, thu tiền và xem báo cáo.':
    'Goes through the main screens in order, from shop settings, price list and machines to intake, washing, hand-back, payment and reports.',
  'Tổng quan': 'Overview',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
  // Tour: Khách hàng
  'Khách hàng và lịch sử đơn': 'Customers and order history',
  'Danh bạ khách': 'Customers',
  'Tìm khách quen, ghi chú cách giặt riêng, lịch sử đơn giặt, công nợ, tổng chi tiêu.': 'Find regulars, special washing notes, order history, unpaid balances, total spend.',
  'Tìm khách': 'Find a customer',
  'Gõ số điện thoại hoặc tên. Khách được tự lưu khi nhận đồ, nên thường không cần thêm tay.':
    'Type a phone number or name. Customers are saved automatically at intake, so you rarely need to add them by hand.',
  'Thêm khách': 'Add customer',
  'Thêm trước khách quen hoặc khách giao nhận tận nhà: số điện thoại, tên và ghi chú như đồ trắng giặt riêng, không dùng nước xả, gọi trước khi giao.':
    'Add regulars or pickup-and-delivery customers ahead of time: phone number, name and notes such as wash whites separately, no softener, call before delivery.',
  'Danh sách khách': 'Customer list',
  'Số lần đến, tổng chi tiêu và lần gần nhất. Bấm một dòng để xem lịch sử đơn giặt: trạng thái, số tiền, đơn còn nợ; bấm một đơn để mở đơn đó.':
    'Visits, total spend and last visit. Click a row for the order history: status, amount, unpaid orders; click an order to open it.',
};

export default en;
