// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC.
// Bảng nghiệp vụ: docs/02-dac-ta.md mục 10.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','cashier','washer')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
`,
  },
  {
    // Giai đoạn 1: bảng giá, nhân viên, khách, máy, hóa chất, ĐƠN GIẶT, tem món, mẻ giặt, sự cố, thu chi, tiền công
    name: '0002_laundry_core',
    sql: `
CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'wash_dry' CHECK (kind IN ('wash_dry','dry_clean','iron','stain','other')),
  unit TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg','item')),
  price INTEGER NOT NULL,
  min_weight_g INTEGER NOT NULL DEFAULT 0,
  turnaround_hours INTEGER NOT NULL DEFAULT 24,
  commission_kind TEXT NOT NULL DEFAULT 'percent' CHECK (commission_kind IN ('percent','fixed')),
  commission_value INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  user_id TEXT REFERENCES users(id),
  is_tech INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE staff_service_rates (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  service_id TEXT NOT NULL REFERENCES services(id),
  kind TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
  value INTEGER NOT NULL,
  PRIMARY KEY (staff_id, service_id)
);

CREATE TABLE staff_salaries (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  from_day TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (staff_id, from_day)
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_customers_phone ON customers(phone) WHERE phone <> '';

CREATE TABLE machines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'wash_dry',
  capacity_kg INTEGER NOT NULL CHECK (capacity_kg > 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Hóa chất, vật tư: tồn kho và giá vốn bình quân lưu sẵn, mọi thay đổi đi kèm một dòng stock_moves
CREATE TABLE supplies (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'ml',
  cost INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  min_stock INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Đơn giặt: đồ của một khách từ lúc nhận tới lúc trả hết
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('received','washing','drying','ironing','checking','packing','ready','delivered','cancelled')),
  status_at INTEGER NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  express INTEGER NOT NULL DEFAULT 0,
  express_pct INTEGER NOT NULL DEFAULT 0,
  delivery_mode TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery_mode IN ('pickup','home')),
  delivery_address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  promised_at INTEGER,
  tech_staff_id TEXT REFERENCES staff(id),
  discount INTEGER NOT NULL DEFAULT 0,
  discount_reason TEXT NOT NULL DEFAULT '',
  rewash_count INTEGER NOT NULL DEFAULT 0,
  ready_at INTEGER,
  notified_at INTEGER,
  -- chốt lúc trả hết đồ
  due INTEGER NOT NULL DEFAULT 0,
  storage_fee INTEGER NOT NULL DEFAULT 0,
  delivered_at INTEGER,
  delivered_day TEXT,
  delivered_by TEXT,
  receiver_name TEXT NOT NULL DEFAULT '',
  receiver_phone TEXT NOT NULL DEFAULT '',
  cancelled_by TEXT,
  cancelled_at INTEGER,
  cancel_reason TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_jobs_status ON jobs(status, created_at);
CREATE INDEX idx_jobs_day ON jobs(day);
CREATE INDEX idx_jobs_delivered ON jobs(delivered_day);
CREATE INDEX idx_jobs_customer ON jobs(customer_id);
CREATE INDEX idx_jobs_tech ON jobs(tech_staff_id, status);

-- Dòng tiền: dịch vụ theo kg (qty = gam), theo món (qty = số món), phụ phí
CREATE TABLE job_lines (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL CHECK (kind IN ('kg','item','fee')),
  service_id TEXT REFERENCES services(id),
  service_kind TEXT,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  billed_qty INTEGER NOT NULL,
  price INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  staff_id TEXT REFERENCES staff(id),
  discount_share INTEGER NOT NULL DEFAULT 0,
  commission INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_lines_job ON job_lines(job_id);

-- Tem: một túi đồ hoặc một món lẻ; đếm món lúc nhận (pieces) và lúc trả (returned_pieces)
CREATE TABLE job_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  seq INTEGER NOT NULL,
  tag TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('bag','piece')),
  line_id TEXT REFERENCES job_lines(id),
  description TEXT NOT NULL DEFAULT '',
  pieces INTEGER NOT NULL CHECK (pieces > 0),
  weight_g INTEGER NOT NULL DEFAULT 0,
  material TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  stains TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'in_shop' CHECK (state IN ('in_shop','delivered','lost')),
  returned_pieces INTEGER,
  delivered_at INTEGER,
  delivered_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_items_job ON job_items(job_id);

-- Mẻ giặt: gộp túi, món của nhiều đơn; liên kết giữ lại sau khi xong
CREATE TABLE batches (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  machine_id TEXT REFERENCES machines(id),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','done')),
  load_g INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  started_by TEXT,
  started_at INTEGER NOT NULL,
  finished_by TEXT,
  finished_at INTEGER
);
CREATE INDEX idx_batches_status ON batches(status, started_at);
CREATE TABLE batch_items (
  batch_id TEXT NOT NULL REFERENCES batches(id),
  item_id TEXT NOT NULL REFERENCES job_items(id),
  job_id TEXT NOT NULL REFERENCES jobs(id),
  PRIMARY KEY (batch_id, item_id)
);
CREATE INDEX idx_batch_items_item ON batch_items(item_id);
CREATE INDEX idx_batch_items_job ON batch_items(job_id);

CREATE TABLE stock_moves (
  id TEXT PRIMARY KEY,
  supply_id TEXT NOT NULL REFERENCES supplies(id),
  kind TEXT NOT NULL CHECK (kind IN ('in','use','adjust')),
  qty INTEGER NOT NULL,
  unit_cost INTEGER NOT NULL DEFAULT 0,
  batch_id TEXT REFERENCES batches(id),
  supplier TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  client_key TEXT UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_stock_moves_supply ON stock_moves(supply_id, created_at);
CREATE INDEX idx_stock_moves_batch ON stock_moves(batch_id);

CREATE TABLE job_payments (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit','payment','refund','compensation')),
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  client_key TEXT UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_payments_job ON job_payments(job_id);
CREATE INDEX idx_job_payments_day ON job_payments(day);

-- Sự cố: thất lạc, hư hỏng; bồi thường phải được duyệt
CREATE TABLE job_incidents (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  item_id TEXT NOT NULL REFERENCES job_items(id),
  kind TEXT NOT NULL CHECK (kind IN ('lost','damaged','other')),
  description TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  cap INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decision_note TEXT NOT NULL DEFAULT '',
  payment_id TEXT REFERENCES job_payments(id),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  decided_by TEXT,
  decided_at INTEGER
);
CREATE INDEX idx_job_incidents_job ON job_incidents(job_id);

-- Lịch sử đơn: chỉ thêm, không sửa, không xóa
CREATE TABLE job_events (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  meta_json TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_events_job ON job_events(job_id, created_at);

CREATE TABLE job_photos (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL DEFAULT 'intake',
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_photos_job ON job_photos(job_id);

CREATE TABLE cash_entries (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','out')),
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','transfer','card')),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_by TEXT,
  deleted_at INTEGER
);
CREATE INDEX idx_cash_entries_day ON cash_entries(day);

CREATE TABLE cash_counts (
  day TEXT PRIMARY KEY,
  counted INTEGER NOT NULL,
  expected INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE payroll_items (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bonus','penalty','advance','salary')),
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX idx_payroll_items_day ON payroll_items(day);

CREATE TABLE payroll_periods (
  id TEXT PRIMARY KEY,
  from_day TEXT NOT NULL,
  to_day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'closed' CHECK (status IN ('closed','reopened')),
  closed_by TEXT,
  closed_at INTEGER NOT NULL,
  reopened_by TEXT,
  reopened_at INTEGER,
  reopen_reason TEXT
);
`,
  },
];
