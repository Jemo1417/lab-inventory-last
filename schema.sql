-- ============================================================================
-- TechnoLabs v2.5 Pro & V8.0 AI — Cloudflare D1 SQL Database Schema (schema.sql)
-- Hayat Hospital Abha (Technolabs.online)
-- Prepared & Verified: Done by Jamal Asiri (Admin 👑 - 32726)
-- ============================================================================

CREATE TABLE IF NOT EXISTS app_state (
  state_key TEXT PRIMARY KEY,
  state_json TEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emp_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  hiring_date TEXT,
  email TEXT,
  section TEXT,
  role TEXT DEFAULT 'staff',
  permissions_json TEXT
);

CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  barcode TEXT,
  company TEXT,
  category TEXT,
  lot TEXT,
  expiry TEXT,
  pack_size INTEGER DEFAULT 1,
  lab_boxes INTEGER DEFAULT 0,
  lab_carts INTEGER DEFAULT 0,
  wh_boxes INTEGER DEFAULT 0,
  wh_carts INTEGER DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  serial TEXT,
  dept TEXT,
  saturday_maint TEXT,
  cal_control TEXT,
  reagents TEXT,
  updated_by TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lot_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  test_id TEXT NOT NULL,
  test_name TEXT NOT NULL,
  category TEXT,
  unit TEXT,
  ref_range TEXT,
  tea_limit TEXT,
  eval_mode TEXT,
  current_reagent TEXT,
  new_reagent TEXT,
  current_lot TEXT,
  new_lot TEXT,
  exp_current TEXT,
  exp_new TEXT,
  samples_json TEXT,
  avg_diff_unit TEXT,
  avg_diff_pct TEXT,
  final_status TEXT,
  technologist TEXT,
  supervisor TEXT,
  quality_officer TEXT,
  lab_director TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cap_tea_analytes (
  id TEXT PRIMARY KEY,
  cat TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  ref_range TEXT,
  pct REAL,
  abs_limit REAL,
  text_limit TEXT,
  half_limit TEXT,
  test_type TEXT DEFAULT 'quant',
  is_custom INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_info TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lab_kpis (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  phase TEXT NOT NULL,
  standard TEXT,
  dir TEXT DEFAULT 'max',
  target REAL NOT NULL,
  prev REAL,
  actual REAL NOT NULL,
  unit TEXT DEFAULT '%',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS capa_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_date TEXT NOT NULL,
  event_type TEXT NOT NULL,
  description TEXT NOT NULL,
  root_cause TEXT,
  corrective_action TEXT,
  owner TEXT,
  status TEXT DEFAULT 'مغلق ومعتمد ✓',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
