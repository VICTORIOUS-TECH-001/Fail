import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type UserRole = 'admin' | 'counsel' | 'analyst';
export type UserStatus = 'active' | 'disabled';
export type DocumentStatus = 'uploaded' | 'analyzing' | 'analyzed' | 'error';

export interface UserRecord {
  id: string;
  full_name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  created_at: string;
  last_login_at: string | null;
}

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface DocumentRecord {
  id: string;
  title: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  content_text: string;
  raw_base64: string | null;
  doc_type: string;
  status: DocumentStatus;
  analysis_json: string | null;
  analysis_error: string | null;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentMessageRecord {
  id: string;
  document_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'fire-counsel.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'counsel', 'analyst')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    content_text TEXT NOT NULL,
    raw_base64 TEXT,
    doc_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'uploaded' CHECK(status IN ('uploaded', 'analyzing', 'analyzed', 'error')),
    analysis_json TEXT,
    analysis_error TEXT,
    uploaded_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS document_messages (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id),
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    details TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_doc ON document_messages(document_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
`);

export function toPublicUser(row: UserRecord): PublicUser {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

export function getUserCount(): number {
  const row = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  return row.count;
}

export function getUserByEmail(email: string): UserRecord | undefined {
  return db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(email.trim()) as UserRecord | undefined;
}

export function getUserById(id: string): UserRecord | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRecord | undefined;
}

export function recordAuditLog(entry: {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  details?: string | null;
  ipAddress?: string | null;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_email, action, target_type, target_id, details, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    entry.actorId ?? null,
    entry.actorEmail ?? null,
    entry.action,
    entry.targetType ?? null,
    entry.targetId ?? null,
    entry.details ?? null,
    entry.ipAddress ?? null,
    new Date().toISOString()
  );
}

const SAMPLE_MSA_TEXT = `MASTER SERVICES AND DATA PROCESSING AGREEMENT

Effective Date: January 15, 2026
Between: Northbridge Logistics Corp. ("Client") and Meridian Cloud Systems Inc. ("Provider")

1. SCOPE OF SERVICES AND SERVICE LEVELS
Provider shall deliver managed infrastructure monitoring and encrypted telemetry ingestion under Exhibit A. Provider targets 99.9% monthly uptime, excluding scheduled maintenance windows of up to 8 hours per calendar month with 24 hours prior notice. Sole remedy for SLA breach is service credit capped at 10% of the affected monthly invoice.

2. FEES, RENEWAL, AND PRICE ESCALATION
Annual subscription fee is $144,000, payable net 15 days from invoice date. Late payments accrue interest at 1.5% per month. This Agreement automatically renews for successive 12-month terms unless Client delivers written notice of non-renewal at least 90 days prior to expiration. Provider may increase renewal fees by up to 12% upon 30 days notice prior to the renewal date.

3. INTELLECTUAL PROPERTY AND FEEDBACK
Provider retains all right, title, and interest in the Platform, analytics models, and aggregated operational telemetry derived from Client usage. Client grants Provider a perpetual, irrevocable, royalty-free license to use any Client suggestions or configuration improvements without attribution or compensation.

4. LIMITATION OF LIABILITY AND INDEMNIFICATION
EXCEPT FOR CLIENT'S PAYMENT AND INDEMNITY OBLIGATIONS, NEITHER PARTY SHALL BE LIABLE FOR INDIRECT, INCIDENTAL, OR CONSEQUENTIAL DAMAGES. PROVIDER'S AGGREGATE LIABILITY UNDER THIS AGREEMENT SHALL NOT EXCEED FEES PAID BY CLIENT IN THE THREE (3) MONTHS PRECEDING THE CLAIM. Client shall indemnify Provider against all third-party claims arising from Client Data, including regulatory inquiries. Provider offers no IP infringement indemnity for open-source or third-party subprocessors.

5. DATA SECURITY AND TERMINATION
Provider shall notify Client within ten (10) business days of confirming a security incident impacting Client Data. Client may terminate for uncured material breach upon 45 days written notice; Provider may suspend services immediately upon 5 days notice of overdue balance. Upon termination, Client has 15 days to export data before permanent deletion.

6. GOVERNING LAW AND DISPUTE RESOLUTION
This Agreement is governed by the laws of the State of Delaware without regard to conflict of law principles. Any dispute shall be resolved by binding arbitration in Wilmington, Delaware, with each party bearing its own attorneys' fees.`;

export function seedStarterDocumentForAdmin(adminId: string): void {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM documents').get() as { count: number };
  if (existing.count > 0) {
    return;
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO documents (
      id, title, filename, mime_type, size_bytes, content_text, raw_base64,
      doc_type, status, analysis_json, analysis_error, uploaded_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    'Northbridge–Meridian Master Services Agreement (Sample)',
    'northbridge-meridian-msa-2026.txt',
    'text/plain',
    Buffer.byteLength(SAMPLE_MSA_TEXT, 'utf8'),
    SAMPLE_MSA_TEXT,
    null,
    'Commercial Contract',
    'uploaded',
    null,
    null,
    adminId,
    now,
    now
  );
}
