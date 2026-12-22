// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Laundry. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền (perms) lấy đúng quyền của menu / nút trong app (packages/shared/src/roles.ts).
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Laundry',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, số đơn đang ở tiệm và danh sách việc cần làm.',
  routes: ['/dashboard'],
  steps: [
    {
      route: '/dashboard',
      title: 'Chào mừng đến HOLO Laundry',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn chính của tiệm giặt, theo đúng đường đi của một túi đồ: nhận đồ, giặt sấy là, trả đồ, thu tiền. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Đơn giặt, Bảng việc, Mẻ giặt, Hóa chất, Khách hàng, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'dash-status',
      optional: true,
      title: 'Đồ đang ở tiệm',
      body: 'Số đơn ở từng bước: đã nhận, đang giặt, đang sấy, đang là, kiểm tra, đóng gói, chờ trả. Có cả đơn trễ hẹn và đồ quá hạn nhận. Bấm một ô để xem danh sách.',
      side: 'bottom',
    },
    {
      target: 'onb-checklist',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu của tiệm). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const shop: TourDef = {
  id: 'shop',
  title: 'Cài đặt tiệm',
  screen: 'Cài đặt tiệm',
  summary: 'Thông tin in trên phiếu, phụ thu giặt nhanh, phí lưu kho, mức bồi thường.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin tiệm',
      body: 'Tên tiệm, địa chỉ, số điện thoại. Các thông tin này in trên phiếu nhận đồ, tem túi và phiếu trả đồ.',
      side: 'bottom',
    },
    {
      target: 'settings-rules',
      title: 'Quy định giặt, lưu đồ, bồi thường',
      body: 'Phụ thu giặt nhanh, số ngày giữ đồ miễn phí, phí lưu kho mỗi ngày quá hạn, mức bồi thường tối đa khi mất hoặc hỏng đồ, và điều khoản in trên phiếu nhận.',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu cài đặt',
      body: 'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const services: TourDef = {
  id: 'services',
  title: 'Bảng giá dịch vụ',
  screen: 'Bảng giá',
  summary: 'Giặt sấy theo kg, giặt hấp theo món, phụ phí; cân tối thiểu và thời gian làm.',
  routes: ['/settings'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Tab Bảng giá dịch vụ',
      body: 'Bấm tab "Bảng giá dịch vụ" để lập danh sách dịch vụ của tiệm: giặt sấy theo kg, giặt hấp áo vest, chăn mền, giày…',
      side: 'bottom',
      advanceWhen: { appear: 'services-add' },
    },
    {
      target: 'services-add',
      optional: true,
      title: 'Thêm dịch vụ',
      body: 'Mỗi dịch vụ tính theo kg, theo món hoặc là phụ phí. Có giá, cân tối thiểu (với dịch vụ kg), số giờ làm để tự tính giờ hẹn trả và hoa hồng cho nhân viên. Lúc nhận đồ chỉ cần bấm chọn.',
      side: 'left',
    },
  ],
};

const machines: TourDef = {
  id: 'machines',
  title: 'Máy giặt, máy sấy',
  screen: 'Máy giặt',
  summary: 'Khai các máy giặt, máy sấy và công suất để lập mẻ giặt.',
  routes: ['/settings'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Tab Máy giặt, máy sấy',
      body: 'Bấm tab "Máy giặt, máy sấy" để khai các máy của tiệm.',
      side: 'bottom',
      advanceWhen: { appear: 'machines-add' },
    },
    {
      target: 'machines-add',
      optional: true,
      title: 'Thêm máy',
      body: 'Tên máy, loại máy và công suất (kg). Khi lập mẻ giặt, phần mềm không cho xếp quá công suất của máy.',
      side: 'left',
    },
  ],
};

const staff: TourDef = {
  id: 'staff',
  title: 'Nhân viên',
  screen: 'Nhân viên',
  summary: 'Thêm nhân viên giặt, thu ngân, tài khoản đăng nhập theo vai trò.',
  routes: ['/staff'],
  perms: ['users.manage'],
  steps: [
    {
      target: 'staff-add',
      route: '/staff',
      title: 'Thêm nhân viên',
      body: 'Thêm nhân viên giặt để phân đơn và tính hoa hồng. Tạo tài khoản đăng nhập khi người đó cần dùng phần mềm: quản lý, tiếp nhận thu ngân, nhân viên giặt.',
      side: 'left',
    },
    {
      target: 'staff-list',
      title: 'Danh sách nhân viên',
      body: 'Người nghỉ việc thì bỏ chọn Đang làm, lịch sử đơn và tiền công vẫn giữ.',
      side: 'top',
    },
  ],
};

const supplies: TourDef = {
  id: 'supplies',
  title: 'Hóa chất, vật tư',
  screen: 'Hóa chất',
  summary: 'Bột giặt, nước xả, túi đựng: nhập kho, kiểm kê, lịch sử xuất nhập.',
  routes: ['/supplies'],
  perms: ['stock.manage'],
  steps: [
    {
      target: 'supplies-add',
      route: '/supplies',
      title: 'Thêm hóa chất, vật tư',
      body: 'Bột giặt, nước xả, chất tẩy, túi đựng đồ… với đơn vị tính và mức tồn tối thiểu. Sắp hết sẽ được báo ở Tổng quan.',
      side: 'left',
    },
    {
      target: 'supplies-tabs',
      title: 'Nhập kho và lịch sử',
      body: 'Nút cuối mỗi dòng để nhập kho, kiểm kê, xem lịch sử. Hóa chất dùng cho từng mẻ giặt tự trừ kho và tính vào lãi của tiệm.',
      side: 'bottom',
    },
  ],
};

const intake: TourDef = {
  id: 'intake',
  title: 'Nhận đồ',
  screen: 'Nhận đồ',
  summary: 'Ghi khách, chọn dịch vụ, cân hoặc đếm từng túi, hẹn trả, in phiếu và tem.',
  routes: ['/jobs/new'],
  perms: ['job.create'],
  steps: [
    {
      target: 'intake-customer',
      route: '/jobs/new',
      title: 'Khách hàng',
      body: 'Gõ số điện thoại: khách cũ tự hiện tên. Chọn khách mang đồ tới hay giao tận nhà.',
      side: 'bottom',
    },
    {
      target: 'intake-services',
      title: 'Dịch vụ',
      body: 'Bấm dịch vụ trong bảng giá để thêm: giặt sấy theo kg, giặt hấp theo món, phụ phí. Bật Giặt nhanh để cộng phụ thu.',
      side: 'bottom',
    },
    {
      target: 'intake-items',
      title: 'Túi, món',
      body: 'Mỗi túi hoặc món lẻ là một tem riêng: số món, cân nặng, chất liệu, màu, vết bẩn, tình trạng (sờn, mất cúc, phai màu…). Tiền theo kg tự tính từ cân.',
      side: 'top',
    },
    {
      target: 'intake-promise',
      title: 'Hẹn trả, cọc',
      body: 'Bỏ trống giờ hẹn thì phần mềm tự tính theo thời gian làm của dịch vụ. Phân nhân viên phụ trách, thu cọc nếu có.',
      side: 'top',
    },
    {
      target: 'intake-photos',
      optional: true,
      title: 'Ảnh tình trạng',
      body: 'Chụp ảnh đồ lúc nhận, nhất là đồ đắt tiền hoặc đã có vết, để tránh tranh chấp khi trả.',
      side: 'top',
    },
    {
      target: 'intake-save',
      title: 'Lưu đơn, in phiếu và tem',
      body: 'Bấm "Lưu đơn". Để chọn "In phiếu" thì in ngay phiếu nhận cho khách và tem QR dán từng túi.',
      side: 'bottom',
    },
  ],
};

const board: TourDef = {
  id: 'board',
  title: 'Bảng việc',
  screen: 'Bảng việc',
  summary: 'Theo dõi đồ theo từng bước giặt, sấy, là, kiểm tra, đóng gói.',
  routes: ['/board'],
  perms: ['job.view'],
  steps: [
    {
      target: 'board-columns',
      route: '/board',
      title: 'Đồ theo từng bước',
      body: 'Mỗi cột là một bước: đã nhận, đang giặt, đang sấy, đang là, kiểm tra, đóng gói, chờ trả. Thẻ đỏ là đơn đã quá giờ hẹn. Bấm một thẻ để mở đơn.',
      side: 'bottom',
    },
    {
      title: 'Xử lý một đơn',
      body: 'Trong đơn: nhân viên giặt chuyển bước khi làm xong, giặt lại phải ghi lý do, ghi sự cố thất lạc hoặc hư hỏng cho đúng món. Mọi lần đổi trạng thái đều ghi ai làm, lúc nào, và hiện ngay trên mọi máy.',
    },
  ],
};

const batches: TourDef = {
  id: 'batches',
  title: 'Mẻ giặt',
  screen: 'Mẻ giặt',
  summary: 'Gộp túi, món của nhiều đơn vào một mẻ máy, ghi hóa chất dùng.',
  routes: ['/batches'],
  perms: ['job.view'],
  steps: [
    {
      target: ['batches-create', 'batches-tabs'],
      route: '/batches',
      title: 'Tạo mẻ giặt',
      body: 'Chọn máy rồi tick các túi, món cần giặt chung (của nhiều đơn). Phần mềm cộng cân và không cho xếp quá công suất máy; tem vẫn giữ liên kết với đơn.',
      side: 'left',
    },
    {
      target: 'batches-tabs',
      title: 'Mẻ đang chạy',
      body: 'Ghi hóa chất dùng cho mẻ (tự trừ kho) và bấm Xong khi máy chạy xong. Tab Đã xong lưu lịch sử từng mẻ.',
      side: 'bottom',
    },
  ],
};

const jobs: TourDef = {
  id: 'jobs',
  title: 'Đơn giặt, trả đồ và thu tiền',
  screen: 'Trả đồ',
  summary: 'Tìm đơn, báo khách, đếm món, trả đồ, thu tiền, xử lý công nợ.',
  routes: ['/jobs'],
  perms: ['job.view'],
  steps: [
    {
      target: 'jobs-filters',
      route: '/jobs',
      title: 'Lọc đơn',
      body: 'Đang xử lý, Trễ hẹn, Chờ trả, Quá hạn lưu, Công nợ, Sự cố chờ duyệt, Đã trả, Đã hủy. Khách tới lấy đồ: mở mục Chờ trả.',
      side: 'bottom',
    },
    {
      target: 'jobs-search',
      title: 'Tìm đơn',
      body: 'Tìm theo mã đơn, mã tem (quét QR trên túi), tên khách hoặc số điện thoại.',
      side: 'bottom',
    },
    {
      target: 'jobs-list',
      title: 'Trả đồ, thu tiền',
      body: 'Mở đơn Chờ trả: soạn sẵn tin báo khách, đếm đủ số món rồi bấm Trả đồ. Khách lấy trước một phần thì thu đúng phần đó. Thu tiền mặt, chuyển khoản VietQR hoặc thẻ; ghi nợ cần quyền và lý do. Tiền mặt tự vào sổ quỹ.',
      side: 'top',
    },
    {
      target: 'jobs-new',
      optional: true,
      title: 'Nhận đồ',
      body: 'Khách mang đồ tới: bấm đây để tạo đơn mới.',
      side: 'left',
    },
  ],
};

const customers: TourDef = {
  id: 'customers',
  title: 'Khách hàng và lịch sử đơn',
  screen: 'Danh bạ khách',
  summary: 'Tìm khách quen, ghi chú cách giặt riêng, lịch sử đơn giặt, công nợ, tổng chi tiêu.',
  routes: ['/customers'],
  perms: ['customer.manage'],
  steps: [
    {
      target: 'customers-search',
      route: '/customers',
      title: 'Tìm khách',
      body: 'Gõ số điện thoại hoặc tên. Khách được tự lưu khi nhận đồ, nên thường không cần thêm tay.',
      side: 'bottom',
    },
    {
      target: 'customers-add',
      title: 'Thêm khách',
      body: 'Thêm trước khách quen hoặc khách giao nhận tận nhà: số điện thoại, tên và ghi chú như đồ trắng giặt riêng, không dùng nước xả, gọi trước khi giao.',
      side: 'left',
    },
    {
      target: 'customers-list',
      title: 'Danh sách khách',
      body: 'Số lần đến, tổng chi tiêu và lần gần nhất. Bấm một dòng để xem lịch sử đơn giặt: trạng thái, số tiền, đơn còn nợ; bấm một đơn để mở đơn đó.',
      side: 'top',
    },
  ],
};

const cash: TourDef = {
  id: 'cash',
  title: 'Thu chi và kiểm két',
  screen: 'Thu chi',
  summary: 'Sổ quỹ tiền mặt, phiếu thu chi khác, kiểm két cuối ngày.',
  routes: ['/cash'],
  perms: ['cash.manage'],
  steps: [
    {
      target: 'cash-book',
      route: '/cash',
      title: 'Sổ quỹ tiền mặt',
      body: 'Tiền mặt thu cọc và trả đồ tự vào sổ quỹ. Tồn đầu, thu, chi và tồn cuối của từng ngày.',
      side: 'right',
    },
    {
      target: 'cash-entry',
      title: 'Phiếu thu, phiếu chi',
      body: 'Ghi các khoản khác: tiền điện nước, mặt bằng, mua bột giặt trả tiền mặt.',
      side: 'bottom',
    },
    {
      target: 'cash-count',
      title: 'Kiểm két',
      body: 'Cuối ngày đếm tiền thật trong két, phần mềm báo thừa hoặc thiếu so với sổ.',
      side: 'bottom',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Doanh thu theo kg, theo món, lãi, tỉ lệ đúng hẹn, công suất máy, xuất Excel.',
  routes: ['/dashboard'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-period',
      route: '/dashboard',
      title: 'Chọn khoảng ngày',
      body: 'Báo cáo nằm ở cuối màn Tổng quan: chọn hôm nay, tuần này, tháng này, tháng trước hoặc khoảng tùy ý.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu tổng',
      body: 'Doanh thu, lãi sau hóa chất và bồi thường, số đơn đã trả, tỉ lệ trả đúng hẹn. Bên dưới là doanh thu theo ngày, theo nhân viên, theo dịch vụ, công suất máy, sự cố và công nợ.',
      side: 'bottom',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const payroll: TourDef = {
  id: 'payroll',
  title: 'Tiền công nhân viên',
  screen: 'Tiền công',
  summary: 'Hoa hồng theo đơn, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.',
  routes: ['/payroll'],
  steps: [
    {
      target: 'payroll-period',
      route: '/payroll',
      title: 'Chọn kỳ',
      body: 'Chọn tháng hoặc khoảng ngày cần xem tiền công.',
      side: 'bottom',
    },
    {
      target: 'payroll-table',
      optional: true,
      title: 'Tiền công từng người',
      body: 'Còn nhận = hoa hồng + thưởng + lương cứng − phạt − tạm ứng. Hoa hồng chốt trên từng dòng dịch vụ lúc trả hết đồ. Nhân viên chỉ thấy tiền công của mình.',
      side: 'top',
    },
  ],
};

const appearance: TourDef = {
  id: 'appearance',
  title: 'Giao diện và ngôn ngữ',
  summary: 'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.',
  routes: ['/settings'],
  steps: [
    {
      target: 'lang-switch',
      route: '/settings',
      title: 'Ngôn ngữ',
      body: 'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.',
      side: 'bottom',
    },
    {
      target: 'settings-tabs',
      title: 'Giao diện',
      body: 'Tab "Giao diện & ngôn ngữ": chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.',
      side: 'bottom',
    },
    {
      target: 'settings-appearance',
      optional: true,
      title: 'Tùy chỉnh giao diện',
      body: 'Đổi xong áp dụng ngay, lưu riêng trên từng máy.',
      side: 'top',
    },
  ],
};

// Chưa có tour "Có gì mới": 0.1.0 là bản đầu tiên. Bản sau thêm TourDef với whatsNewVersion (xem docs/onboarding.md).
export const TOURS: TourDef[] = [welcome, shop, services, machines, staff, supplies, intake, board, batches, jobs, customers, cash, reports, payroll, appearance];

/**
 * Hành trình đầy đủ theo đường đi của một túi đồ trong tiệm giặt: cài đặt tiệm → bảng giá dịch vụ → máy giặt
 * → nhân viên → hóa chất → nhận đồ (phiếu, tem) → bảng việc → mẻ giặt → trả đồ, thu tiền → khách hàng → thu chi → báo cáo
 * → tiền công.
 * Màn người dùng không có quyền thì tự bỏ qua (nhân viên giặt: Tổng quan → Bảng việc → Mẻ giặt → Trả đồ → Tiền công;
 * thu ngân: Tổng quan → Nhận đồ → Bảng việc → Mẻ giặt → Trả đồ → Khách hàng → Tiền công).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt tiệm, bảng giá, máy giặt tới nhận đồ, giặt, trả đồ, thu tiền và xem báo cáo.',
  tourIds: ['welcome', 'shop', 'services', 'machines', 'staff', 'supplies', 'intake', 'board', 'batches', 'jobs', 'customers', 'cash', 'reports', 'payroll'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ tiệm, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin tiệm', tourId: 'shop', fact: 'shopInfo' },
  { id: 'services', title: 'Lập bảng giá dịch vụ', tourId: 'services', fact: 'hasService' },
  { id: 'machines', title: 'Khai máy giặt, máy sấy', tourId: 'machines', fact: 'hasMachine' },
  { id: 'first-job', title: 'Nhận đơn giặt đầu tiên', tourId: 'intake', fact: 'hasJob' },
  { id: 'first-batch', title: 'Lập mẻ giặt đầu tiên', tourId: 'batches', fact: 'hasBatch' },
  { id: 'first-delivery', title: 'Trả đồ, thu tiền lần đầu', tourId: 'jobs', fact: 'hasDelivered' },
];

/** Quyền cần có để thấy checklist người mới (chủ tiệm). */
export const CHECKLIST_PERM = 'settings.manage';
