import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import {
  type AuthenticatedRequest,
  checkAuthRateLimit,
  createSessionToken,
  hashPassword,
  isBootstrapSecretRequired,
  requireAdmin,
  requireAuth,
  verifyBootstrapSecret,
  verifyPassword,
} from './server/auth.ts';
import {
  type AuditLogRecord,
  db,
  type DocumentMessageRecord,
  type DocumentRecord,
  getUserByEmail,
  getUserById,
  getUserCount,
  recordAuditLog,
  seedStarterDocumentForAdmin,
  toPublicUser,
  type UserRecord,
  type UserRole,
  type UserStatus,
} from './server/db.ts';
import { analyzeDocumentWithGemini, askDocumentCounsel } from './server/gemini.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);

// Security response headers (keep frame embedding open for AI Studio preview iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '15mb' }));

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function formatDocumentSummary(doc: DocumentRecord) {
  let analysis = null;
  if (doc.analysis_json) {
    try {
      analysis = JSON.parse(doc.analysis_json);
    } catch {
      analysis = null;
    }
  }
  return {
    id: doc.id,
    title: doc.title,
    filename: doc.filename,
    mimeType: doc.mime_type,
    sizeBytes: doc.size_bytes,
    docType: doc.doc_type,
    status: doc.status,
    analysisError: doc.analysis_error,
    analysis,
    uploadedBy: doc.uploaded_by,
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
    hasBinaryPayload: Boolean(doc.raw_base64),
    excerpt: doc.content_text.slice(0, 260),
  };
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const message = err instanceof Error ? err.message : 'Document intelligence request failed.';
  const lower = message.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('api key')) {
    return {
      status: 400,
      message: 'Gemini API key is missing or invalid. Please check Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
    };
  }
  return { status: 500, message };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    timestamp: new Date().toISOString(),
  });
});

// Auth status for first-run bootstrap vs sign-in
app.get('/api/auth/status', (_req, res) => {
  const userCount = getUserCount();
  res.json({
    needsBootstrap: userCount === 0,
    bootstrapSecretRequired: userCount === 0 && isBootstrapSecretRequired(),
    userCount,
  });
});

// Atomic one-time first-administrator creation
function handleBootstrap(req: Request, res: Response): void {
  const ip = getClientIp(req);
  if (!checkAuthRateLimit(`bootstrap:${ip}`, 12)) {
    res.status(429).json({ error: 'Too many setup attempts. Please wait a few minutes.' });
    return;
  }

  const body = req.body as {
    fullName?: string;
    email?: string;
    password?: string;
    bootstrapSecret?: string;
  };

  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const bootstrapSecret = typeof body.bootstrapSecret === 'string' ? body.bootstrapSecret : undefined;

  if (fullName.length < 2 || fullName.length > 100) {
    res.status(400).json({ error: 'Please enter a valid full name (at least 2 characters).' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  if (!verifyBootstrapSecret(bootstrapSecret)) {
    recordAuditLog({
      actorEmail: email,
      action: 'admin_bootstrap_rejected',
      details: 'Invalid one-time bootstrap secret provided.',
      ipAddress: ip,
    });
    res.status(401).json({
      error: 'Invalid or missing one-time bootstrap secret. Enter the secret configured in Settings > Secrets.',
      code: 'BOOTSTRAP_SECRET_INVALID',
    });
    return;
  }

  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();
  const userId = crypto.randomUUID();

  try {
    const createFirstAdmin = db.transaction(() => {
      const count = getUserCount();
      if (count > 0) {
        return false;
      }
      db.prepare(
        `INSERT INTO users (id, full_name, email, password_hash, role, status, created_at, last_login_at)
         VALUES (?, ?, ?, ?, 'admin', 'active', ?, ?)`
      ).run(userId, fullName, email, passwordHash, now, now);
      return true;
    });

    const created = createFirstAdmin();
    if (!created) {
      res.status(409).json({
        error: 'An administrator account already exists. Please sign in instead.',
      });
      return;
    }

    seedStarterDocumentForAdmin(userId);

    recordAuditLog({
      actorId: userId,
      actorEmail: email,
      action: 'admin_bootstrap_completed',
      targetType: 'user',
      targetId: userId,
      details: 'Initial administrator account claimed and workspace initialized.',
      ipAddress: ip,
    });

    const userRecord = getUserById(userId)!;
    const token = createSessionToken(userRecord.id, userRecord.role);
    res.status(201).json({
      token,
      user: toPublicUser(userRecord),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to complete administrator setup.';
    res.status(500).json({ error: msg });
  }
}

app.post('/api/auth/bootstrap', handleBootstrap);
app.post('/api/admin/bootstrap', handleBootstrap);

// Sign in
app.post('/api/auth/login', (req, res) => {
  const ip = getClientIp(req);
  if (!checkAuthRateLimit(`login:${ip}`, 20)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait before retrying.' });
    return;
  }

  if (getUserCount() === 0) {
    res.status(409).json({ error: 'Workspace setup is incomplete. Please create the first administrator.' });
    return;
  }

  const body = req.body as { email?: string; password?: string };
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = getUserByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordAuditLog({
      actorEmail: email,
      action: 'auth_login_failed',
      details: 'Invalid email or password.',
      ipAddress: ip,
    });
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.status !== 'active') {
    recordAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth_login_blocked',
      details: 'Attempted sign-in to disabled account.',
      ipAddress: ip,
    });
    res.status(401).json({ error: 'This account has been disabled by an administrator.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, user.id);

  recordAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth_login_succeeded',
    targetType: 'user',
    targetId: user.id,
    ipAddress: ip,
  });

  const updated = getUserById(user.id)!;
  const token = createSessionToken(updated.id, updated.role);
  res.json({
    token,
    user: toPublicUser(updated),
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body as { currentPassword?: string; newPassword?: string };
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    return;
  }

  const user = getUserById(req.authUser!.id);
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const newHash = hashPassword(newPassword);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);

  recordAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth_password_changed',
    targetType: 'user',
    targetId: user.id,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

// Documents Vault
const ALLOWED_MIME_TYPES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

app.get('/api/documents', requireAuth, (_req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM documents ORDER BY updated_at DESC, created_at DESC')
    .all() as DocumentRecord[];
  res.json({
    documents: rows.map(formatDocumentSummary),
  });
});

app.post('/api/documents', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body as {
    title?: string;
    filename?: string;
    mimeType?: string;
    docType?: string;
    contentText?: string;
    rawBase64?: string | null;
  };

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const filename = typeof body.filename === 'string' ? body.filename.trim() : 'document.txt';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'text/plain';
  const docType = typeof body.docType === 'string' ? body.docType.trim() || 'General Document' : 'General Document';
  const contentText = typeof body.contentText === 'string' ? body.contentText : '';
  const rawBase64 = typeof body.rawBase64 === 'string' && body.rawBase64.length > 0 ? body.rawBase64 : null;

  if (title.length < 2 || title.length > 180) {
    res.status(400).json({ error: 'Document title must be between 2 and 180 characters.' });
    return;
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    res.status(400).json({
      error: 'Unsupported file type. Upload TXT, Markdown, CSV, JSON, PDF, PNG, JPEG, or WebP.',
    });
    return;
  }

  if (!contentText.trim() && !rawBase64) {
    res.status(400).json({ error: 'Document content is empty.' });
    return;
  }

  const sizeBytes = rawBase64
    ? Math.floor((rawBase64.length * 3) / 4)
    : Buffer.byteLength(contentText, 'utf8');

  if (sizeBytes > 10 * 1024 * 1024) {
    res.status(400).json({ error: 'Document exceeds the 10 MB size limit.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO documents (
      id, title, filename, mime_type, size_bytes, content_text, raw_base64,
      doc_type, status, analysis_json, analysis_error, uploaded_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'uploaded', NULL, NULL, ?, ?, ?)`
  ).run(
    id,
    title,
    filename.slice(0, 180),
    mimeType,
    sizeBytes,
    contentText,
    rawBase64,
    docType.slice(0, 80),
    req.authUser!.id,
    now,
    now
  );

  recordAuditLog({
    actorId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    action: 'document_uploaded',
    targetType: 'document',
    targetId: id,
    details: `${title} (${filename})`,
    ipAddress: getClientIp(req),
  });

  const created = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as DocumentRecord;
  res.status(201).json({
    document: {
      ...formatDocumentSummary(created),
      contentText: created.content_text,
    },
  });
});

app.get('/api/documents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as DocumentRecord | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  const messages = db
    .prepare('SELECT * FROM document_messages WHERE document_id = ? ORDER BY created_at ASC')
    .all(doc.id) as DocumentMessageRecord[];

  res.json({
    document: {
      ...formatDocumentSummary(doc),
      contentText: doc.content_text,
    },
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      createdAt: m.created_at,
    })),
  });
});

app.delete('/api/documents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as DocumentRecord | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  if (req.authUser!.role !== 'admin' && doc.uploaded_by !== req.authUser!.id) {
    res.status(401).json({ error: 'Only an administrator or the document owner can remove this document.' });
    return;
  }

  db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);
  recordAuditLog({
    actorId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    action: 'document_deleted',
    targetType: 'document',
    targetId: doc.id,
    details: doc.title,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

// Gemini Document Analysis
app.post('/api/documents/:id/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as DocumentRecord | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  const startedAt = new Date().toISOString();
  db.prepare(`UPDATE documents SET status = 'analyzing', analysis_error = NULL, updated_at = ? WHERE id = ?`).run(
    startedAt,
    doc.id
  );

  try {
    const analysis = await analyzeDocumentWithGemini(doc);
    const completedAt = new Date().toISOString();
    db.prepare(
      `UPDATE documents SET status = 'analyzed', analysis_json = ?, analysis_error = NULL, updated_at = ? WHERE id = ?`
    ).run(JSON.stringify(analysis), completedAt, doc.id);

    recordAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'document_analyzed',
      targetType: 'document',
      targetId: doc.id,
      details: `${doc.title} · Risk: ${analysis.overallRiskLevel}`,
      ipAddress: getClientIp(req),
    });

    const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(doc.id) as DocumentRecord;
    res.json({
      document: {
        ...formatDocumentSummary(updated),
        contentText: updated.content_text,
      },
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    db.prepare(`UPDATE documents SET status = 'error', analysis_error = ?, updated_at = ? WHERE id = ?`).run(
      message,
      new Date().toISOString(),
      doc.id
    );
    recordAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'document_analysis_failed',
      targetType: 'document',
      targetId: doc.id,
      details: message,
      ipAddress: getClientIp(req),
    });
    res.status(status).json({ error: message });
  }
});

// Grounded Counsel Q&A
app.post('/api/documents/:id/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as DocumentRecord | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  const body = req.body as { question?: string };
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (question.length < 2 || question.length > 4000) {
    res.status(400).json({ error: 'Question must be between 2 and 4000 characters.' });
    return;
  }

  const history = db
    .prepare('SELECT * FROM document_messages WHERE document_id = ? ORDER BY created_at ASC')
    .all(doc.id) as DocumentMessageRecord[];

  const userMessageId = crypto.randomUUID();
  const userMessageTime = new Date().toISOString();

  try {
    const answer = await askDocumentCounsel(doc, history, question);
    const assistantMessageId = crypto.randomUUID();
    const assistantTime = new Date().toISOString();

    const saveMessages = db.transaction(() => {
      db.prepare(
        `INSERT INTO document_messages (id, document_id, user_id, role, content, created_at)
         VALUES (?, ?, ?, 'user', ?, ?)`
      ).run(userMessageId, doc.id, req.authUser!.id, question, userMessageTime);

      db.prepare(
        `INSERT INTO document_messages (id, document_id, user_id, role, content, created_at)
         VALUES (?, ?, ?, 'assistant', ?, ?)`
      ).run(assistantMessageId, doc.id, req.authUser!.id, answer, assistantTime);
    });
    saveMessages();

    recordAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'document_counsel_queried',
      targetType: 'document',
      targetId: doc.id,
      details: question.slice(0, 140),
      ipAddress: getClientIp(req),
    });

    res.json({
      userMessage: {
        id: userMessageId,
        role: 'user',
        content: question,
        createdAt: userMessageTime,
      },
      assistantMessage: {
        id: assistantMessageId,
        role: 'assistant',
        content: answer,
        createdAt: assistantTime,
      },
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Admin Team & Access Management
app.get('/api/users', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as UserRecord[];
  res.json({ users: rows.map(toPublicUser) });
});

app.post('/api/users', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const body = req.body as {
    fullName?: string;
    email?: string;
    password?: string;
    role?: UserRole;
  };

  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const role: UserRole = body.role === 'admin' || body.role === 'counsel' || body.role === 'analyst' ? body.role : 'counsel';

  if (fullName.length < 2 || fullName.length > 100) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  if (getUserByEmail(email)) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users (id, full_name, email, password_hash, role, status, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, NULL)`
  ).run(id, fullName, email, passwordHash, role, now);

  recordAuditLog({
    actorId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    action: 'user_created',
    targetType: 'user',
    targetId: id,
    details: `${email} (${role})`,
    ipAddress: getClientIp(req),
  });

  const created = getUserById(id)!;
  res.status(201).json({ user: toPublicUser(created) });
});

app.patch('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const target = getUserById(req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const body = req.body as { role?: UserRole; status?: UserStatus };
  const nextRole =
    body.role === 'admin' || body.role === 'counsel' || body.role === 'analyst' ? body.role : target.role;
  const nextStatus = body.status === 'active' || body.status === 'disabled' ? body.status : target.status;

  if (target.id === req.authUser!.id && (nextStatus !== 'active' || nextRole !== 'admin')) {
    res.status(400).json({ error: 'You cannot disable or demote your own active administrator account.' });
    return;
  }

  db.prepare('UPDATE users SET role = ?, status = ? WHERE id = ?').run(nextRole, nextStatus, target.id);

  recordAuditLog({
    actorId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    action: 'user_updated',
    targetType: 'user',
    targetId: target.id,
    details: `${target.email} -> role:${nextRole}, status:${nextStatus}`,
    ipAddress: getClientIp(req),
  });

  const updated = getUserById(target.id)!;
  res.json({ user: toPublicUser(updated) });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const target = getUserById(req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }

  const reassignDocs = db.transaction(() => {
    db.prepare('UPDATE documents SET uploaded_by = ? WHERE uploaded_by = ?').run(req.authUser!.id, target.id);
    db.prepare('DELETE FROM document_messages WHERE user_id = ?').run(target.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
  });
  reassignDocs();

  recordAuditLog({
    actorId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    action: 'user_deleted',
    targetType: 'user',
    targetId: target.id,
    details: target.email,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

// Audit Logs
app.get('/api/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows =
    req.authUser!.role === 'admin'
      ? (db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all() as AuditLogRecord[])
      : (db
          .prepare('SELECT * FROM audit_logs WHERE actor_id = ? ORDER BY created_at DESC LIMIT 100')
          .all(req.authUser!.id) as AuditLogRecord[]);

  res.json({
    logs: rows.map((r) => ({
      id: r.id,
      actorEmail: r.actor_email,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      details: r.details,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
    })),
  });
});

// JSON 404 for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fire Counsel server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Fire Counsel server:', err);
  process.exit(1);
});
