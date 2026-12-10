import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';

const execFileAsync = promisify(execFile);
import {
  BACKUPS_DIR,
  CLINIC_DOCS_DIR,
  DATA_DIR,
  computeAnalytics,
  createAccountRecord,
  createBackupSnapshot,
  defaultFeatureFlags,
  defaultUiPreferences,
  getPublicSettings,
  loadDatabase,
  sanitizeAccount,
  saveDatabase,
  verifyPassword,
  type ClinicDatabase,
} from './server/db.ts';
import {
  buildSatusehatFhirBundle,
  dispatchToSatusehat,
  testSatusehatCredentials,
} from './server/satusehat.ts';
import type {
  AccountType,
  AccountingCategory,
  AccountingEntry,
  AccountingEntryType,
  AppUpdateAsset,
  AppUpdateInfo,
  AttendanceRecord,
  AttendanceStatus,
  BillingInvoice,
  BodyFindingType,
  BodyRegionMarker,
  ClinicDocument,
  ClinicDocumentCategory,
  ClinicDocumentFileType,
  ClinicFeatureFlags,
  ClinicUiPreferences,
  ClinicalScreening,
  ConnectedNode,
  CpptNote,
  DailyStaffFeeEntry,
  DirectPharmacySale,
  DirectPharmacySaleItem,
  ExamPhotoAttachment,
  InpatientAdmission,
  InpatientBed,
  InpatientMedicationLog,
  InpatientMedicationSchedule,
  InpatientMonitoringEntry,
  InventoryItem,
  InvoiceLineItem,
  LabCategory,
  LabOrder,
  LabResultRow,
  LabTestCatalogItem,
  MedicalLetter,
  MedicalLetterType,
  MedicalRecord,
  NetworkConnectionInfo,
  NetworkLanEndpoint,
  Patient,
  PrescriptionItem,
  QueueEntry,
  QueueStatus,
  ScreeningType,
  ServiceTariffItem,
  StaffCategory,
  StaffMember,
  TaxSettings,
  ThemeId,
  UserRole,
  VitalSigns,
} from './src/types/clinic.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_KEY =
  process.env.SESSION_SIGNING_KEY || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  sub: string;
  username: string;
  fullName: string;
  role: UserRole;
  accountType: AccountType;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  user?: SessionPayload;
}

interface SseClient {
  id: string;
  res: Response;
  isPublic: boolean;
  node?: ConnectedNode;
}

const sseClients = new Map<string, SseClient>();

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_KEY)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_KEY)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getConnectedNodes(): ConnectedNode[] {
  const list: ConnectedNode[] = [];
  for (const client of sseClients.values()) {
    if (!client.isPublic && client.node) {
      list.push(client.node);
    }
  }
  return list;
}

function broadcastEvent(event: string, data: unknown, includePublic = false): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients.values()) {
    if (client.isPublic && !includePublic) {
      continue;
    }
    try {
      client.res.write(payload);
    } catch {
      sseClients.delete(client.id);
    }
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi otentikasi diperlukan.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah kedaluwarsa atau tidak valid.' });
    return;
  }
  req.user = payload;
  next();
}

function requireServerAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'server_admin') {
    res.status(403).json({ error: 'Akses khusus Akun Server (Administrator Klinik).' });
    return;
  }
  next();
}

function requireMedicalRecordEditor(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || (req.user.role !== 'dokter' && req.user.role !== 'server_admin')) {
    res.status(403).json({
      error: 'Akses mengubah atau menghapus rekam medis khusus Dokter atau Server Admin.',
    });
    return;
  }
  next();
}

let activeHttpServerRef: http.Server | null = null;

function getAppRootDir(): string {
  return process.env.KLINIK_APP_ROOT || process.cwd();
}

function getNodeSpawnEnv(): NodeJS.ProcessEnv {
  const execDir = path.dirname(process.execPath);
  const curPath = process.env.PATH || '';
  return {
    ...process.env,
    PATH: curPath.includes(execDir) ? curPath : `${execDir}${path.delimiter}${curPath}`,
  };
}

function resolveNpmBin(): string {
  const candidate = path.join(
    path.dirname(process.execPath),
    process.platform === 'win32' ? 'npm.cmd' : 'npm'
  );
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

interface LocalUpdateMeta {
  commitSha?: string;
  updatedAt?: string;
  repoUrl?: string;
}

function getUpdateMetaPath(): string {
  return path.join(DATA_DIR, 'update-meta.json');
}

function readLocalUpdateMeta(): LocalUpdateMeta {
  try {
    const raw = fs.readFileSync(getUpdateMetaPath(), 'utf8');
    const parsed = JSON.parse(raw) as LocalUpdateMeta;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalUpdateMeta(meta: LocalUpdateMeta): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(getUpdateMetaPath(), JSON.stringify(meta, null, 2), 'utf8');
  } catch {
    // non-fatal metadata write failure
  }
}

function detectInstallMode(appRoot: string): 'source_git' | 'source_folder' | 'packaged_readonly' {
  const isAsar =
    appRoot.includes('.asar') ||
    Boolean((process.versions as Record<string, string | undefined>).electron && !fs.existsSync(path.join(appRoot, 'src')));
  if (isAsar || !fs.existsSync(path.join(appRoot, 'package.json')) || !fs.existsSync(path.join(appRoot, 'src'))) {
    return 'packaged_readonly';
  }
  try {
    fs.accessSync(appRoot, fs.constants.W_OK);
  } catch {
    return 'packaged_readonly';
  }
  if (fs.existsSync(path.join(appRoot, '.git'))) {
    return 'source_git';
  }
  return 'source_folder';
}

async function getLocalCommitSha(
  appRoot: string,
  installMode: 'source_git' | 'source_folder' | 'packaged_readonly'
): Promise<string> {
  if (installMode === 'source_git') {
    try {
      const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
        cwd: appRoot,
        env: getNodeSpawnEnv(),
        timeout: 3000,
      });
      const sha = stdout.trim();
      if (/^[0-9a-f]{7,40}$/i.test(sha)) {
        return sha;
      }
    } catch {
      // fall through to stored meta
    }
  }
  return readLocalUpdateMeta().commitSha || '';
}

function getLocalBuildMtimeMs(appRoot: string): number {
  const candidates = [
    path.join(appRoot, 'dist-server', 'server.mjs'),
    path.join(appRoot, 'dist', 'index.html'),
    path.join(appRoot, 'package.json'),
  ];
  for (const p of candidates) {
    try {
      const st = fs.statSync(p);
      if (st.mtimeMs > 0) return st.mtimeMs;
    } catch {
      // continue
    }
  }
  return 0;
}

const SKIP_UPDATE_OVERLAY_ENTRIES = new Set([
  'data',
  'backups',
  'node_modules',
  '.git',
  'release',
  'dist',
  'dist-server',
  '.env',
  '.env.local',
  '.env.production',
]);

function copyDirOverlay(srcDir: string, destDir: string, isRoot = true): void {
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (isRoot && SKIP_UPDATE_OVERLAY_ENTRIES.has(entry.name)) {
      continue;
    }
    if (entry.name.startsWith('.env')) {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    const resolvedDest = path.resolve(destPath);
    const resolvedBase = path.resolve(destDir);
    if (!resolvedDest.startsWith(resolvedBase + path.sep) && resolvedDest !== resolvedBase) {
      continue;
    }
    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyDirOverlay(srcPath, destPath, false);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function scheduleSelfRestart(appRoot: string): void {
  setTimeout(async () => {
    for (const client of sseClients.values()) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();

    const closePromise = new Promise<void>((resolve) => {
      if (!activeHttpServerRef) {
        resolve();
        return;
      }
      const fallbackTimer = setTimeout(resolve, 1500);
      activeHttpServerRef.close(() => {
        clearTimeout(fallbackTimer);
        resolve();
      });
    });

    await closePromise;

    // 1. If managed by Linux Mint systemd user service, restart cleanly via systemctl
    if (process.platform === 'linux') {
      try {
        await execFileAsync(
          'systemctl',
          ['--user', 'is-active', '--quiet', 'klinik-wijaya.service'],
          { env: getNodeSpawnEnv(), timeout: 2500 }
        );
        const child = spawn('systemctl', ['--user', 'restart', 'klinik-wijaya.service'], {
          cwd: appRoot,
          detached: true,
          stdio: 'ignore',
          env: getNodeSpawnEnv(),
        });
        child.unref();
        setTimeout(() => process.exit(0), 300);
        return;
      } catch {
        // Not running via systemd user service; fall through to detached respawn
      }
    }

    // 2. Detached process respawn (e.g. MULAI_KLINIK_WIJAYA_LINUX.sh / npm start)
    try {
      const args = [...process.execArgv, ...process.argv.slice(1)];
      const child = spawn(process.execPath, args, {
        cwd: appRoot,
        detached: true,
        stdio: 'ignore',
        env: getNodeSpawnEnv(),
      });
      child.unref();
    } catch (err) {
      console.error('Gagal melakukan respawn server otomatis:', err);
    }
    process.exit(0);
  }, 600);
}

function readInstalledAppVersion(): string {
  try {
    const pkgPath = path.join(getAppRootDir(), 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as { version?: string };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim().replace(/^v/i, '')
      : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').split('-')[0].split('.').map((n) => Number(n) || 0);
  const cleanB = b.replace(/^v/i, '').split('-')[0].split('.').map((n) => Number(n) || 0);
  const len = Math.max(cleanA.length, cleanB.length, 3);
  for (let i = 0; i < len; i++) {
    const av = cleanA[i] ?? 0;
    const bv = cleanB[i] ?? 0;
    if (av > bv) return 1;
    if (av < bv) return -1;
  }
  return 0;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  if (net.isIPv4(v4)) {
    const parts = v4.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }
  return false;
}

async function validateExternalUpdateUrl(rawUrl: string): Promise<URL | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    return null;
  }
  if (net.isIP(host)) {
    return isPrivateOrLoopbackIp(host) ? null : parsed;
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.some((r) => isPrivateOrLoopbackIp(r.address))) {
      return null;
    }
  } catch {
    // Allow fetch to fail cleanly with network error if DNS unavailable offline
  }
  return parsed;
}

function generateQueueNumber(queue: QueueEntry[], poli: string, scheduledDate: string): string {
  const prefix = poli.includes('Gigi') ? 'B' : poli.includes('KIA') ? 'C' : 'A';
  const countForPrefix = queue.filter(
    (q) => q.scheduledDate === scheduledDate && q.queueNumber.startsWith(`${prefix}-`)
  ).length;
  return `${prefix}-${String(countForPrefix + 1).padStart(3, '0')}`;
}

function generateBookingCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = 'KW-';
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

function sanitizeImageDataUrl(raw: unknown): string | undefined {
  if (raw === '') return '';
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 900_000) return undefined;
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

function normalizeUpdateRepoInput(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned)) {
    return `https://github.com/${cleaned}`;
  }
  return cleaned;
}

function parseGithubRepo(urlObj: URL): { owner: string; repo: string } | null {
  if (urlObj.hostname.toLowerCase() !== 'github.com') return null;
  const ghMatch = urlObj.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  if (!ghMatch) return null;
  return { owner: ghMatch[1], repo: ghMatch[2] };
}

function classifyUpdateAssetPlatform(filename: string): AppUpdateAsset['platform'] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.deb') || lower.endsWith('.appimage') || lower.endsWith('.tar.gz') || lower.endsWith('.rpm')) {
    return 'linux';
  }
  if (lower.endsWith('.exe') || lower.endsWith('.msi')) {
    return 'windows';
  }
  if (lower.endsWith('.zip') || lower.endsWith('.tar')) {
    return 'source';
  }
  return 'other';
}

function sanitizeExamPhotos(raw: unknown): ExamPhotoAttachment[] {
  if (!Array.isArray(raw)) return [];
  const results: ExamPhotoAttachment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ExamPhotoAttachment>;
    const cleanDataUrl = sanitizeImageDataUrl(obj.dataUrl);
    if (!cleanDataUrl) continue;
    results.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 40) : `eph-${crypto.randomUUID().slice(0, 8)}`,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 100) : 'Foto Pemeriksaan',
      notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 300) : undefined,
      dataUrl: cleanDataUrl,
      capturedAt:
        typeof obj.capturedAt === 'string' && obj.capturedAt.trim()
          ? obj.capturedAt.trim().slice(0, 40)
          : new Date().toISOString(),
    });
    if (results.length >= 8) break;
  }
  return results;
}

const ALLOWED_BODY_FINDINGS = new Set<BodyFindingType>([
  'nyeri',
  'kgb',
  'massa',
  'luka',
  'bengkak',
  'ruam',
  'fraktur',
  'lainnya',
]);

function sanitizeBodyMarkers(raw: unknown): BodyRegionMarker[] {
  if (!Array.isArray(raw)) return [];
  const results: BodyRegionMarker[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BodyRegionMarker>;
    const x = Number(obj.xPercent);
    const y = Number(obj.yPercent);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const findingType: BodyFindingType =
      typeof obj.findingType === 'string' && ALLOWED_BODY_FINDINGS.has(obj.findingType as BodyFindingType)
        ? (obj.findingType as BodyFindingType)
        : 'nyeri';
    results.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 40) : `bm-${crypto.randomUUID().slice(0, 8)}`,
      view: obj.view === 'back' ? 'back' : 'front',
      xPercent: Math.max(0, Math.min(100, Number(x.toFixed(1)))),
      yPercent: Math.max(0, Math.min(100, Number(y.toFixed(1)))),
      regionLabel:
        typeof obj.regionLabel === 'string' && obj.regionLabel.trim()
          ? obj.regionLabel.trim().slice(0, 80)
          : 'Wilayah Tubuh',
      findingType,
      note: typeof obj.note === 'string' ? obj.note.trim().slice(0, 300) : '',
    });
    if (results.length >= 25) break;
  }
  return results;
}

function mergeFeatureFlags(
  current: ClinicFeatureFlags | undefined,
  patch: Partial<ClinicFeatureFlags> | undefined
): ClinicFeatureFlags {
  const base: ClinicFeatureFlags = { ...defaultFeatureFlags(), ...(current || {}) };
  if (!patch || typeof patch !== 'object') return base;
  (Object.keys(base) as Array<keyof ClinicFeatureFlags>).forEach((key) => {
    if (typeof patch[key] === 'boolean') {
      base[key] = patch[key] as boolean;
    }
  });
  return base;
}

function mergeUiPreferences(
  current: ClinicUiPreferences | undefined,
  patch: Partial<ClinicUiPreferences> | undefined
): ClinicUiPreferences {
  const base: ClinicUiPreferences = { ...defaultUiPreferences(), ...(current || {}) };
  if (!patch || typeof patch !== 'object') return base;
  const allowedFonts = new Set([
    'plus-jakarta', 'inter', 'poppins', 'nunito', 'manrope', 'outfit', 'rubik',
    'figtree', 'lato', 'open-sans', 'ibm-plex-sans', 'roboto', 'merriweather', 'lora',
    'arial', 'tahoma', 'verdana', 'segoe-ui', 'calibri', 'trebuchet', 'times-new-roman', 'georgia',
  ]);
  if (typeof patch.fontFamily === 'string' && allowedFonts.has(patch.fontFamily)) {
    base.fontFamily = patch.fontFamily as ClinicUiPreferences['fontFamily'];
  }
  if (patch.fontScale === 'compact' || patch.fontScale === 'normal' || patch.fontScale === 'large') {
    base.fontScale = patch.fontScale;
  }
  if (patch.density === 'compact' || patch.density === 'comfortable') {
    base.density = patch.density;
  }
  if (typeof patch.animationsEnabled === 'boolean') {
    base.animationsEnabled = patch.animationsEnabled;
  }
  if (typeof patch.clinicTagline === 'string') {
    base.clinicTagline = patch.clinicTagline.trim().slice(0, 120);
  }
  if (typeof patch.receiptFooterNote === 'string') {
    base.receiptFooterNote = patch.receiptFooterNote.trim().slice(0, 220);
  }
  if (typeof patch.idleLockMinutes === 'number' && Number.isFinite(patch.idleLockMinutes)) {
    base.idleLockMinutes = Math.max(1, Math.min(120, Math.round(patch.idleLockMinutes)));
  }
  if (typeof patch.ttvAlertSystolic === 'number' && Number.isFinite(patch.ttvAlertSystolic)) {
    base.ttvAlertSystolic = Math.max(100, Math.min(240, Math.round(patch.ttvAlertSystolic)));
  }
  if (typeof patch.ttvAlertTemp === 'number' && Number.isFinite(patch.ttvAlertTemp)) {
    base.ttvAlertTemp = Math.max(35, Math.min(42, Number(patch.ttvAlertTemp.toFixed(1))));
  }
  return base;
}

function normalizePoliInput(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase();
  if (clean.includes('gigi')) return 'Poli Gigi';
  if (clean.includes('kia') || clean.includes('anak') || clean.includes('kandung') || clean.includes('bidan')) {
    return 'Poli KIA & Anak';
  }
  return 'Poli Umum';
}

function parseWhatsappCommandText(rawText: string): {
  isDaftar: boolean;
  fullName: string;
  nik: string;
  poli: string;
  complaint: string;
} {
  const trimmed = rawText.trim();
  const sep = trimmed.includes('#') ? '#' : '|';
  const parts = trimmed.split(sep).map((s) => s.trim());
  const firstUpper = (parts[0] || '').toUpperCase();

  if (firstUpper.startsWith('DAFTAR')) {
    // Support DAFTAR#Nama#NIK#Poli#Keluhan OR DAFTAR#Nama#Poli#Keluhan
    const p1 = parts[1] || '';
    const p2 = parts[2] || '';
    const p3 = parts[3] || '';
    const p4 = parts[4] || '';
    const p2IsNik = /^\d{8,16}$/.test(p2.replace(/\D/g, '')) && p2.replace(/\D/g, '').length >= 12;
    if (p2IsNik) {
      return {
        isDaftar: true,
        fullName: p1,
        nik: p2.replace(/\D/g, '').slice(0, 16),
        poli: normalizePoliInput(p3),
        complaint: p4 || 'Pendaftaran via WhatsApp',
      };
    }
    return {
      isDaftar: true,
      fullName: p1,
      nik: '',
      poli: normalizePoliInput(p2),
      complaint: p3 || p4 || 'Pendaftaran via WhatsApp',
    };
  }

  return {
    isDaftar: false,
    fullName: '',
    nik: '',
    poli: 'Poli Umum',
    complaint: trimmed,
  };
}

function enqueuePatientFromChannel(
  db: ClinicDatabase,
  params: {
    fullName: string;
    nik?: string;
    phone: string;
    birthDate?: string;
    gender?: 'L' | 'P';
    poli?: string;
    complaint?: string;
    scheduledDate?: string;
    channel: 'web' | 'whatsapp';
  }
): { queueEntry: QueueEntry; patient: Patient } {
  const cleanNik = (params.nik || '').replace(/\D/g, '').slice(0, 16);
  const cleanPoli = normalizePoliInput(params.poli);
  const targetDate = params.scheduledDate || new Date().toISOString().slice(0, 10);
  const cleanPhone = params.phone.trim();
  const normIncoming = normalizeWaPhone(cleanPhone);

  let patient = cleanNik
    ? db.patients.find((p) => p.nik === cleanNik)
    : db.patients.find(
        (p) =>
          p.fullName.toLowerCase() === params.fullName.trim().toLowerCase() &&
          (p.phone === cleanPhone || normalizeWaPhone(p.phone) === normIncoming)
      );

  if (!patient) {
    const nextRmNum = db.patients.length + 1;
    patient = {
      id: `pat-${crypto.randomUUID().slice(0, 8)}`,
      noRm: `KW-${new Date().getFullYear()}-${String(nextRmNum).padStart(4, '0')}`,
      nik: cleanNik || `TEMP-${Date.now().toString().slice(-10)}`,
      fullName: params.fullName.trim(),
      birthDate: params.birthDate || '1995-01-01',
      gender: params.gender === 'P' ? 'P' : 'L',
      phone: cleanPhone,
      address: params.channel === 'whatsapp' ? 'Pendaftaran WhatsApp' : 'Pendaftaran Online',
      bloodType: '-',
      allergies: [],
      chronicConditions: [],
      createdAt: new Date().toISOString(),
    };
    db.patients.unshift(patient);
    broadcastEvent('patient:updated', patient);
  }

  const queueEntry: QueueEntry = {
    id: `q-${crypto.randomUUID().slice(0, 8)}`,
    queueNumber: generateQueueNumber(db.queue, cleanPoli, targetDate),
    bookingCode: generateBookingCode(),
    patientId: patient.id,
    patientName: patient.fullName,
    nik: patient.nik,
    phone: patient.phone,
    poli: cleanPoli,
    complaint: (params.complaint || 'Konsultasi umum').trim(),
    source: 'online',
    channel: params.channel,
    status: 'menunggu',
    scheduledDate: targetDate,
    registeredAt: new Date().toISOString(),
  };

  db.queue.push(queueEntry);
  saveDatabase(db);

  broadcastEvent('queue:updated', db.queue, true);
  broadcastEvent('analytics:refresh', computeAnalytics(db));

  return { queueEntry, patient };
}

function getNetworkConnectionInfo(req: Request, db: ClinicDatabase): NetworkConnectionInfo {
  const interfaces = os.networkInterfaces();
  const lanUrls: NetworkLanEndpoint[] = [];
  for (const [ifaceName, list] of Object.entries(interfaces)) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) {
        const url = `http://${item.address}:${PORT}`;
        lanUrls.push({
          iface: ifaceName,
          address: item.address,
          url,
          portalUrl: `${url}/?portal=online`,
        });
      }
    }
  }

  const forwardedHost = req.get('x-forwarded-host') || req.get('host') || '';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const inferredOrigin = forwardedHost ? `${proto}://${forwardedHost}` : `http://localhost:${PORT}`;
  const publicBaseUrl =
    (db.settings.publicServerUrl && db.settings.publicServerUrl.trim()) ||
    process.env.APP_URL ||
    inferredOrigin;
  const cleanBase = publicBaseUrl.replace(/\/+$/, '');

  return {
    port: PORT,
    hostname: os.hostname(),
    lanUrls,
    publicBaseUrl: cleanBase,
    whatsappWebhookUrl: `${cleanBase}/api/webhooks/whatsapp`,
  };
}

async function startServer() {
  loadDatabase();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: false }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // =========================================================================
  // AUTH & FIRST-RUN SETUP
  // =========================================================================
  app.get('/api/auth/status', (_req, res) => {
    const db = loadDatabase();
    res.json({
      needsSetup: db.accounts.length === 0,
      hasEnvPasscode: Boolean(process.env.KLINIK_ADMIN_PASSCODE?.trim()),
      clinicName: db.settings.clinicName,
      clinicLogoDataUrl: db.settings.clinicLogoDataUrl || '',
      activeTheme: db.settings.activeTheme,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const db = loadDatabase();
    if (db.accounts.length > 0) {
      res.status(409).json({ error: 'Akun Server sudah diaktifkan sebelumnya.' });
      return;
    }

    const { username, password, fullName, createStarterClients, clientPassword } = req.body as {
      username?: string;
      password?: string;
      fullName?: string;
      createStarterClients?: boolean;
      clientPassword?: string;
    };

    if (!username || username.trim().length < 3) {
      res.status(400).json({ error: 'Username minimal 3 karakter.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Kata sandi Akun Server minimal 6 karakter.' });
      return;
    }
    if (!fullName || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
      return;
    }

    const serverAdmin = createAccountRecord({
      username: username.trim(),
      password,
      fullName: fullName.trim(),
      role: 'server_admin',
      accountType: 'server',
      poli: 'Semua Poli (Server)',
    });
    db.accounts.push(serverAdmin);

    if (createStarterClients) {
      const cliPass = clientPassword && clientPassword.length >= 6 ? clientPassword : password;
      db.accounts.push(
        createAccountRecord({
          username: 'dokter',
          password: cliPass,
          fullName: 'dr. Aditya Wijaya',
          role: 'dokter',
          accountType: 'client',
          poli: 'Poli Umum',
          sipNumber: 'SIP-440/182/2026',
        }),
        createAccountRecord({
          username: 'loket',
          password: cliPass,
          fullName: 'Petugas Pendaftaran',
          role: 'loket',
          accountType: 'client',
          poli: 'Loket Pendaftaran',
        })
      );
    }

    saveDatabase(db);

    const payload: SessionPayload = {
      sub: serverAdmin.id,
      username: serverAdmin.username,
      fullName: serverAdmin.fullName,
      role: serverAdmin.role,
      accountType: serverAdmin.accountType,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    };

    res.status(201).json({
      token: signToken(payload),
      user: sanitizeAccount(serverAdmin),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = loadDatabase();
    const { username, password } = req.body as { username?: string; password?: string };

    if (!username || !password) {
      res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
      return;
    }

    const cleanUser = username.trim().toLowerCase();
    const envPasscode = process.env.KLINIK_ADMIN_PASSCODE?.trim();

    if (envPasscode && cleanUser === 'server' && password === envPasscode) {
      const payload: SessionPayload = {
        sub: 'env-server-admin',
        username: 'server',
        fullName: 'Server Admin (Env)',
        role: 'server_admin',
        accountType: 'server',
        exp: Date.now() + 1000 * 60 * 60 * 12,
      };
      res.json({
        token: signToken(payload),
        user: {
          id: 'env-server-admin',
          username: 'server',
          fullName: 'Server Admin (Env)',
          role: 'server_admin',
          accountType: 'server',
          poli: 'Semua Poli (Server)',
          active: true,
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }

    const account = db.accounts.find((a) => a.username === cleanUser);
    if (!account || !verifyPassword(password, account.passwordHash, account.passwordSalt)) {
      res.status(401).json({ error: 'Username atau kata sandi salah.' });
      return;
    }
    if (!account.active) {
      res.status(403).json({ error: 'Akun ini sedang dinonaktifkan oleh Server Admin.' });
      return;
    }

    account.lastActiveAt = new Date().toISOString();
    saveDatabase(db);

    const payload: SessionPayload = {
      sub: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role,
      accountType: account.accountType,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    };

    res.json({
      token: signToken(payload),
      user: sanitizeAccount(account),
    });
  });

  // =========================================================================
  // REAL-TIME MULTI-PC & PUBLIC PORTAL SSE STREAM
  // =========================================================================
  app.get('/api/events', (req, res) => {
    const isPublic = req.query.public === '1';
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const pcLabel =
      typeof req.query.pc === 'string' && req.query.pc.trim()
        ? req.query.pc.trim().slice(0, 40)
        : 'PC-Browser';

    let user: SessionPayload | null = null;
    if (!isPublic) {
      user = verifyToken(token);
      if (!user) {
        res.status(401).json({ error: 'Token SSE tidak valid.' });
        return;
      }
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const clientId = crypto.randomUUID();
    const node: ConnectedNode | undefined = user
      ? {
          sessionId: clientId,
          pcLabel,
          accountType: user.accountType,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          connectedAt: new Date().toISOString(),
          lastPing: new Date().toISOString(),
        }
      : undefined;

    sseClients.set(clientId, { id: clientId, res, isPublic, node });

    if (!isPublic) {
      broadcastEvent('nodes:updated', getConnectedNodes());
    }

    const heartbeat = setInterval(() => {
      try {
        if (node) node.lastPing = new Date().toISOString();
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(clientId);
      if (!isPublic) {
        broadcastEvent('nodes:updated', getConnectedNodes());
      }
    });
  });

  // =========================================================================
  // PUBLIC PORTAL DAFTAR ONLINE (WEB & WHATSAPP, NO STAFF LOGIN REQUIRED)
  // =========================================================================
  app.get('/api/public/clinic-info', (_req, res) => {
    const db = loadDatabase();
    const today = new Date().toISOString().slice(0, 10);
    const activeToday = db.queue.filter(
      (q) => q.scheduledDate === today && q.status !== 'selesai' && q.status !== 'batal'
    );
    const waitingByPoli: Record<string, number> = {
      'Poli Umum': activeToday.filter((q) => q.poli === 'Poli Umum').length,
      'Poli Gigi': activeToday.filter((q) => q.poli === 'Poli Gigi').length,
      'Poli KIA & Anak': activeToday.filter((q) => q.poli === 'Poli KIA & Anak').length,
    };

    res.json({
      clinicName: db.settings.clinicName,
      clinicAddress: db.settings.clinicAddress,
      city: db.settings.city,
      phone: db.settings.phone,
      clinicLogoDataUrl: db.settings.clinicLogoDataUrl || '',
      whatsappNumber: db.settings.whatsappNumber || '',
      whatsappGatewayEnabled: db.settings.whatsappGatewayEnabled ?? true,
      activeTheme: db.settings.activeTheme,
      waitingByPoli,
      recentActiveQueue: activeToday.slice(0, 12).map((q) => ({
        queueNumber: q.queueNumber,
        poli: q.poli,
        status: q.status,
        initials: q.patientName
          .split(' ')
          .map((w) => w[0]?.toUpperCase() || '')
          .join('')
          .slice(0, 3),
        source: q.source,
        channel: q.channel || (q.source === 'online' ? 'web' : 'walk-in'),
      })),
    });
  });

  app.post('/api/public/daftar-online', (req, res) => {
    const db = loadDatabase();
    const { fullName, nik, phone, birthDate, gender, poli, complaint, scheduledDate } = req.body as {
      fullName?: string;
      nik?: string;
      phone?: string;
      birthDate?: string;
      gender?: 'L' | 'P';
      poli?: string;
      complaint?: string;
      scheduledDate?: string;
    };

    if (!fullName || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Nama lengkap pasien wajib diisi.' });
      return;
    }
    if (!phone || phone.trim().length < 8) {
      res.status(400).json({ error: 'Nomor WhatsApp/HP aktif wajib diisi.' });
      return;
    }

    const { queueEntry, patient } = enqueuePatientFromChannel(db, {
      fullName,
      nik,
      phone,
      birthDate,
      gender,
      poli,
      complaint,
      scheduledDate,
      channel: 'web',
    });

    res.status(201).json({
      queueEntry,
      noRm: patient.noRm,
      clinicName: db.settings.clinicName,
    });
  });

  app.post('/api/public/whatsapp-register', (req, res) => {
    const db = loadDatabase();
    if (db.settings.whatsappGatewayEnabled === false) {
      res.status(403).json({ error: 'Pendaftaran via WhatsApp sedang dinonaktifkan oleh klinik.' });
      return;
    }
    const { phone, messageText, fullName, nik, poli, complaint } = req.body as {
      phone?: string;
      messageText?: string;
      fullName?: string;
      nik?: string;
      poli?: string;
      complaint?: string;
    };

    const parsed = messageText ? parseWhatsappCommandText(messageText) : null;
    const finalName = (parsed?.isDaftar && parsed.fullName) || fullName || '';
    const finalNik = (parsed?.isDaftar && parsed.nik) || nik || '';
    const finalPoli = (parsed?.isDaftar && parsed.poli) || poli || 'Poli Umum';
    const finalComplaint = (parsed?.isDaftar && parsed.complaint) || complaint || 'Daftar via WhatsApp';

    if (!finalName || finalName.trim().length < 2) {
      res.status(400).json({
        error: 'Format belum lengkap. Gunakan format: DAFTAR#Nama Lengkap#NIK#Poli#Keluhan',
      });
      return;
    }
    if (!phone || phone.trim().length < 8) {
      res.status(400).json({ error: 'Nomor WhatsApp pasien wajib diisi.' });
      return;
    }

    const { queueEntry, patient } = enqueuePatientFromChannel(db, {
      fullName: finalName,
      nik: finalNik,
      phone,
      poli: finalPoli,
      complaint: finalComplaint,
      channel: 'whatsapp',
    });

    const replyMessage = [
      `*${db.settings.clinicName} — Konfirmasi Antrean WhatsApp*`,
      `No. Antrean: *${queueEntry.queueNumber}*`,
      `Kode Booking: *${queueEntry.bookingCode}*`,
      `Nama: ${queueEntry.patientName} (${patient.noRm})`,
      `Poli: ${queueEntry.poli}`,
      `Tanggal: ${queueEntry.scheduledDate}`,
      `Silakan tunjukkan kode booking ini saat tiba di loket klinik.`,
    ].join('\n');

    res.status(201).json({
      queueEntry,
      noRm: patient.noRm,
      clinicName: db.settings.clinicName,
      replyMessage,
    });
  });

  // Real WhatsApp Webhook (Meta Cloud API Verification + Fonnte / Standard Gateway)
  app.get('/api/webhooks/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || 'klinik-wijaya-wa-verify';
    if (mode === 'subscribe' && token === expectedToken && typeof challenge === 'string') {
      res.status(200).send(challenge);
      return;
    }
    res.json({
      status: 'ready',
      format: 'DAFTAR#Nama Lengkap#NIK#Poli Umum/Poli Gigi/Poli KIA#Keluhan',
    });
  });

  app.post('/api/webhooks/whatsapp', (req, res) => {
    const db = loadDatabase();
    if (db.settings.whatsappGatewayEnabled === false) {
      res.status(403).json({ error: 'Gateway WhatsApp dinonaktifkan.' });
      return;
    }

    const configuredSecret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
    if (configuredSecret) {
      const provided = String(req.headers['x-webhook-secret'] || '');
      if (provided !== configuredSecret) {
        res.status(401).json({ error: 'Signature webhook WhatsApp tidak valid.' });
        return;
      }
    }

    const body = (req.body || {}) as Record<string, unknown>;
    let senderPhone = '';
    let senderName = '';
    let messageText = '';

    // 1. Meta WhatsApp Cloud API shape
    const entries = Array.isArray(body.entry) ? body.entry : null;
    if (entries && entries[0] && typeof entries[0] === 'object') {
      const changes = (entries[0] as Record<string, unknown>).changes;
      if (Array.isArray(changes) && changes[0] && typeof changes[0] === 'object') {
        const value = (changes[0] as Record<string, unknown>).value as Record<string, unknown> | undefined;
        const messages = value && Array.isArray(value.messages) ? value.messages : null;
        const contacts = value && Array.isArray(value.contacts) ? value.contacts : null;
        if (messages && messages[0] && typeof messages[0] === 'object') {
          const msg = messages[0] as Record<string, unknown>;
          senderPhone = String(msg.from || '');
          const textObj = msg.text as Record<string, unknown> | undefined;
          messageText = String(textObj?.body || '');
        }
        if (contacts && contacts[0] && typeof contacts[0] === 'object') {
          const profile = (contacts[0] as Record<string, unknown>).profile as Record<string, unknown> | undefined;
          senderName = String(profile?.name || '');
        }
      }
    }

    // 2. Fonnte / Wablas / Standard JSON webhook shape
    if (!messageText) {
      senderPhone = String(body.sender || body.phone || body.from || body.From || '');
      senderName = String(body.name || body.pushName || senderName || '');
      messageText = String(body.message || body.text || body.Body || '');
    }

    if (!messageText.trim()) {
      res.status(400).json({ error: 'Pesan WhatsApp kosong.' });
      return;
    }

    const parsed = parseWhatsappCommandText(messageText);
    if (!parsed.isDaftar || !parsed.fullName) {
      res.json({
        ok: true,
        ignored: true,
        replyMessage:
          `Halo, untuk daftar antrean online ${db.settings.clinicName}, balas dengan format:\nDAFTAR#Nama Lengkap#NIK 16 Digit#Poli Umum/Poli Gigi/Poli KIA#Keluhan Singkat`,
      });
      return;
    }

    const { queueEntry, patient } = enqueuePatientFromChannel(db, {
      fullName: parsed.fullName || senderName || 'Pasien WhatsApp',
      nik: parsed.nik,
      phone: senderPhone || '081200000000',
      poli: parsed.poli,
      complaint: parsed.complaint,
      channel: 'whatsapp',
    });

    const replyMessage = `Terima kasih, pendaftaran ${queueEntry.patientName} (${patient.noRm}) berhasil!\nNo. Antrean: *${queueEntry.queueNumber}* (${queueEntry.poli})\nKode Booking: *${queueEntry.bookingCode}*\nMohon datang 15 menit sebelum giliran Anda.`;

    res.status(201).json({
      ok: true,
      queueEntry,
      replyMessage,
    });
  });

  // =========================================================================
  // PROTECTED CLINIC WORKSPACE ROUTES (SERVER & CLIENT ACCOUNTS)
  // =========================================================================
  app.get('/api/network/info', requireAuth, (req, res) => {
    const db = loadDatabase();
    res.json(getNetworkConnectionInfo(req, db));
  });

  app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    res.json({
      user: req.user,
      settings: getPublicSettings(db),
      accounts: req.user?.role === 'server_admin' ? db.accounts.map(sanitizeAccount) : [],
      patients: db.patients,
      records: db.records,
      queue: db.queue,
      backups: db.backups,
      modules: db.modules,
      inventory: db.inventory,
      directSales: db.directSales,
      labOrders: db.labOrders,
      invoices: db.invoices,
      beds: db.beds,
      admissions: db.admissions,
      letters: db.letters,
      screenings: db.screenings,
      staffMembers: db.staffMembers,
      staffFeeLogs: db.staffFeeLogs,
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      attendanceLogs: db.attendanceLogs,
      accountingEntries: db.accountingEntries,
      taxSettings: db.taxSettings,
      clinicDocuments: db.clinicDocuments,
      networkInfo: getNetworkConnectionInfo(req, db),
      analytics: computeAnalytics(db),
      connectedNodes: getConnectedNodes(),
    });
  });

  // Patients
  app.post('/api/patients', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<Patient>;
    if (!body.fullName || body.fullName.trim().length < 2) {
      res.status(400).json({ error: 'Nama pasien wajib diisi.' });
      return;
    }

    const nextRmNum = db.patients.length + 1;
    const patient: Patient = {
      id: `pat-${crypto.randomUUID().slice(0, 8)}`,
      noRm: body.noRm?.trim() || `KW-${new Date().getFullYear()}-${String(nextRmNum).padStart(4, '0')}`,
      nik: (body.nik || '').trim(),
      ihsNumber: body.ihsNumber?.trim() || undefined,
      fullName: body.fullName.trim(),
      parentName: typeof body.parentName === 'string' && body.parentName.trim() ? body.parentName.trim() : undefined,
      birthDate: body.birthDate || '1990-01-01',
      gender: body.gender === 'P' ? 'P' : 'L',
      phone: (body.phone || '').trim(),
      address: (body.address || '').trim(),
      bloodType: body.bloodType || '-',
      allergies: Array.isArray(body.allergies) ? body.allergies : [],
      chronicConditions: Array.isArray(body.chronicConditions) ? body.chronicConditions : [],
      createdAt: new Date().toISOString(),
    };

    db.patients.unshift(patient);
    saveDatabase(db);
    broadcastEvent('patient:updated', patient);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.status(201).json(patient);
  });

  app.put('/api/patients/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.patients.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<Patient>;
    const existing = db.patients[idx];
    const nextParentName =
      body.parentName !== undefined
        ? (typeof body.parentName === 'string' && body.parentName.trim() ? body.parentName.trim() : undefined)
        : existing.parentName;
    const updated: Patient = {
      ...existing,
      ...body,
      fullName: typeof body.fullName === 'string' && body.fullName.trim() ? body.fullName.trim() : existing.fullName,
      parentName: nextParentName,
      id: existing.id,
      noRm: existing.noRm,
    };
    db.patients[idx] = updated;
    saveDatabase(db);
    broadcastEvent('patient:updated', updated);
    res.json(updated);
  });

  app.delete('/api/patients/:id', requireAuth, requireServerAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.patients.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const targetId = db.patients[idx].id;
    const cascadeRecords = req.query.cascadeRecords === 'true';
    db.patients.splice(idx, 1);

    let deletedRecordsCount = 0;
    if (cascadeRecords) {
      const before = db.records.length;
      db.records = db.records.filter((r) => r.patientId !== targetId);
      deletedRecordsCount = before - db.records.length;
    }

    saveDatabase(db);
    broadcastEvent('patient:deleted', { id: targetId, cascadeRecords });
    if (deletedRecordsCount > 0) {
      broadcastEvent('records:updated', db.records);
    }
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json({ ok: true, id: targetId, deletedRecordsCount });
  });

  app.post('/api/patients/import', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      mode?: 'skip' | 'update';
      returnList?: boolean;
      rows?: Array<Partial<Patient>>;
    };
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris data pasien untuk diimpor.' });
      return;
    }

    const mode = body.mode === 'update' ? 'update' : 'skip';
    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    const existingRmSet = new Set(db.patients.map((p) => p.noRm.trim().toLowerCase()));
    let nextSeq = db.patients.length + 1;

    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i];
      const fullName = typeof raw?.fullName === 'string' ? raw.fullName.trim() : '';
      if (fullName.length < 2) {
        errors.push(`Baris ${i + 1}: Nama pasien wajib diisi (minimal 2 karakter).`);
        continue;
      }

      const rawNoRm = typeof raw.noRm === 'string' ? raw.noRm.trim() : '';
      const rawNik = typeof raw.nik === 'string' ? raw.nik.trim() : '';
      const rawParentName = typeof raw.parentName === 'string' ? raw.parentName.trim() : '';
      const rawBirthDate =
        typeof raw.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.birthDate.trim())
          ? raw.birthDate.trim()
          : '1990-01-01';
      const gender: 'L' | 'P' = raw.gender === 'P' ? 'P' : 'L';
      const phone = typeof raw.phone === 'string' ? raw.phone.trim() : '';
      const address = typeof raw.address === 'string' ? raw.address.trim() : '';
      const bloodType =
        typeof raw.bloodType === 'string' && raw.bloodType.trim() ? raw.bloodType.trim() : '-';
      const ihsNumber =
        typeof raw.ihsNumber === 'string' && raw.ihsNumber.trim()
          ? raw.ihsNumber.trim()
          : undefined;
      const allergies = Array.isArray(raw.allergies)
        ? raw.allergies.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const chronicConditions = Array.isArray(raw.chronicConditions)
        ? raw.chronicConditions.map((s) => String(s).trim()).filter(Boolean)
        : [];

      const matchIdx = db.patients.findIndex(
        (p) =>
          (rawNoRm && p.noRm.trim().toLowerCase() === rawNoRm.toLowerCase()) ||
          (rawNik && rawNik.length >= 8 && p.nik.trim() === rawNik)
      );

      if (matchIdx !== -1) {
        if (mode === 'update') {
          const existing = db.patients[matchIdx];
          db.patients[matchIdx] = {
            ...existing,
            fullName,
            parentName: rawParentName || existing.parentName,
            nik: rawNik || existing.nik,
            ihsNumber: ihsNumber ?? existing.ihsNumber,
            birthDate:
              typeof raw.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.birthDate.trim())
                ? raw.birthDate.trim()
                : existing.birthDate,
            gender,
            phone: phone || existing.phone,
            address: address || existing.address,
            bloodType: bloodType !== '-' ? bloodType : existing.bloodType,
            allergies: allergies.length > 0 ? allergies : existing.allergies,
            chronicConditions:
              chronicConditions.length > 0 ? chronicConditions : existing.chronicConditions,
          };
          updatedCount += 1;
        } else {
          skippedCount += 1;
        }
        continue;
      }

      let noRm = rawNoRm;
      while (!noRm || existingRmSet.has(noRm.toLowerCase())) {
        noRm = `KW-${new Date().getFullYear()}-${String(nextSeq).padStart(4, '0')}`;
        nextSeq += 1;
      }
      existingRmSet.add(noRm.toLowerCase());

      const patient: Patient = {
        id: `pat-${crypto.randomUUID().slice(0, 8)}`,
        noRm,
        nik: rawNik,
        ihsNumber,
        fullName,
        parentName: rawParentName || undefined,
        birthDate: rawBirthDate,
        gender,
        phone,
        address,
        bloodType,
        allergies,
        chronicConditions,
        createdAt: new Date().toISOString(),
      };
      db.patients.unshift(patient);
      insertedCount += 1;
    }

    saveDatabase(db);
    broadcastEvent('patients:updated', db.patients);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      errors,
      patients: body.returnList === false ? [] : db.patients,
    });
  });

  // Queue Management (Walk-in + Status Sync)
  app.post('/api/queue', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      patientId?: string;
      patientName?: string;
      parentName?: string;
      nik?: string;
      phone?: string;
      poli?: string;
      complaint?: string;
      source?: 'online' | 'walk-in';
    };

    let patient = body.patientId
      ? db.patients.find((p) => p.id === body.patientId)
      : undefined;

    if (!patient && body.patientName) {
      const nextRmNum = db.patients.length + 1;
      patient = {
        id: `pat-${crypto.randomUUID().slice(0, 8)}`,
        noRm: `KW-${new Date().getFullYear()}-${String(nextRmNum).padStart(4, '0')}`,
        nik: (body.nik || '').trim(),
        fullName: body.patientName.trim(),
        parentName: body.parentName?.trim() || undefined,
        birthDate: '1990-01-01',
        gender: 'L',
        phone: (body.phone || '').trim(),
        address: '-',
        bloodType: '-',
        allergies: [],
        chronicConditions: [],
        createdAt: new Date().toISOString(),
      };
      db.patients.unshift(patient);
      broadcastEvent('patient:updated', patient);
    }

    if (!patient) {
      res.status(400).json({ error: 'Pilih pasien atau masukkan nama pasien baru.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const poli = body.poli || 'Poli Umum';
    const entry: QueueEntry = {
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      queueNumber: generateQueueNumber(db.queue, poli, today),
      bookingCode: generateBookingCode(),
      patientId: patient.id,
      patientName: patient.fullName,
      nik: patient.nik,
      phone: patient.phone,
      poli,
      complaint: (body.complaint || 'Pemeriksaan klinis').trim(),
      source: body.source === 'online' ? 'online' : 'walk-in',
      channel: body.source === 'online' ? 'web' : 'walk-in',
      status: 'menunggu',
      scheduledDate: today,
      registeredAt: new Date().toISOString(),
    };

    db.queue.push(entry);
    saveDatabase(db);
    broadcastEvent('queue:updated', db.queue, true);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.status(201).json(entry);
  });

  app.post('/api/queue/whatsapp-intake', requireAuth, (req, res) => {
    const db = loadDatabase();
    const { messageText, senderPhone } = req.body as {
      messageText?: string;
      senderPhone?: string;
    };
    if (!messageText || !messageText.trim()) {
      res.status(400).json({ error: 'Tempelkan teks pesan WhatsApp pasien terlebih dahulu.' });
      return;
    }
    const parsed = parseWhatsappCommandText(messageText);
    if (!parsed.fullName) {
      res.status(400).json({
        error: 'Nama pasien tidak terbaca. Gunakan format: DAFTAR#Nama#NIK#Poli#Keluhan',
      });
      return;
    }
    const { queueEntry, patient } = enqueuePatientFromChannel(db, {
      fullName: parsed.fullName,
      nik: parsed.nik,
      phone: senderPhone?.trim() || '081200000000',
      poli: parsed.poli,
      complaint: parsed.complaint,
      channel: 'whatsapp',
    });
    res.status(201).json({
      queueEntry,
      noRm: patient.noRm,
      replyMessage: `Pendaftaran ${queueEntry.patientName} berhasil. No. Antrean: ${queueEntry.queueNumber} (${queueEntry.poli}), Kode: ${queueEntry.bookingCode}.`,
    });
  });

  app.patch('/api/queue/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.queue.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Antrean tidak ditemukan.' });
      return;
    }
    const { status } = req.body as { status?: QueueStatus };
    if (!status) {
      res.status(400).json({ error: 'Status antrean wajib diisi.' });
      return;
    }
    const now = new Date().toISOString();
    const updated: QueueEntry = {
      ...db.queue[idx],
      status,
      calledAt: status === 'dipanggil' ? now : db.queue[idx].calledAt,
      completedAt: status === 'selesai' ? now : db.queue[idx].completedAt,
    };
    db.queue[idx] = updated;
    saveDatabase(db);
    broadcastEvent('queue:updated', db.queue, true);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json(updated);
  });

  // Medical Records (EMR + Copy Resep + Queue completion)
  app.post('/api/records', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<MedicalRecord> & { completeQueue?: boolean };

    if (!body.patientId) {
      res.status(400).json({ error: 'Pasien wajib dipilih.' });
      return;
    }

    const now = new Date().toISOString();
    const record: MedicalRecord = {
      id: `rm-${crypto.randomUUID().slice(0, 8)}`,
      patientId: body.patientId,
      queueId: body.queueId,
      visitDate: body.visitDate || now,
      doctorId: req.user?.sub || 'doc',
      doctorName: body.doctorName || req.user?.fullName || 'Dokter Klinik',
      poli: body.poli || 'Poli Umum',
      subjective: (body.subjective || '').trim(),
      objective: (body.objective || '').trim(),
      vitals: body.vitals || {
        systolic: 120,
        diastolic: 80,
        heartRate: 78,
        temperature: 36.6,
        respiratoryRate: 18,
        weightKg: 60,
        heightCm: 165,
      },
      icd10Code: (body.icd10Code || '').trim(),
      icd10Name: (body.icd10Name || '').trim(),
      assessmentNote: (body.assessmentNote || '').trim(),
      planNote: (body.planNote || '').trim(),
      prescriptions: Array.isArray(body.prescriptions) ? body.prescriptions : [],
      examPhotos: sanitizeExamPhotos(body.examPhotos),
      bodyMarkers: sanitizeBodyMarkers(body.bodyMarkers),
      attachments: Array.isArray(body.attachments)
        ? body.attachments
            .filter(
              (a) =>
                a &&
                typeof a.id === 'string' &&
                typeof a.name === 'string' &&
                typeof a.url === 'string' &&
                a.url.startsWith('https://')
            )
            .slice(0, 10)
        : [],
      satusehatStatus: 'belum',
      createdAt: now,
      updatedAt: now,
    };

    db.records.unshift(record);

    if (body.queueId) {
      const qIdx = db.queue.findIndex((q) => q.id === body.queueId);
      if (qIdx !== -1) {
        db.queue[qIdx] = {
          ...db.queue[qIdx],
          status: body.completeQueue ? 'selesai' : 'diperiksa',
          completedAt: body.completeQueue ? now : db.queue[qIdx].completedAt,
        };
        broadcastEvent('queue:updated', db.queue, true);
      }
    }

    saveDatabase(db);
    broadcastEvent('record:saved', record);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.status(201).json(record);
  });

  app.put('/api/records/:id', requireAuth, requireMedicalRecordEditor, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.records.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Rekam medis tidak ditemukan.' });
      return;
    }
    const current = db.records[idx];
    const body = req.body as Partial<MedicalRecord>;
    const updated: MedicalRecord = {
      ...current,
      poli: typeof body.poli === 'string' && body.poli.trim() ? body.poli.trim() : current.poli,
      visitDate:
        typeof body.visitDate === 'string' && body.visitDate.trim()
          ? body.visitDate.trim()
          : current.visitDate,
      doctorName:
        typeof body.doctorName === 'string' && body.doctorName.trim()
          ? body.doctorName.trim()
          : current.doctorName,
      subjective:
        typeof body.subjective === 'string' ? body.subjective.trim() : current.subjective,
      objective:
        typeof body.objective === 'string' ? body.objective.trim() : current.objective,
      vitals: body.vitals ? { ...current.vitals, ...body.vitals } : current.vitals,
      icd10Code: typeof body.icd10Code === 'string' ? body.icd10Code.trim() : current.icd10Code,
      icd10Name: typeof body.icd10Name === 'string' ? body.icd10Name.trim() : current.icd10Name,
      assessmentNote:
        typeof body.assessmentNote === 'string'
          ? body.assessmentNote.trim()
          : current.assessmentNote,
      planNote: typeof body.planNote === 'string' ? body.planNote.trim() : current.planNote,
      prescriptions: Array.isArray(body.prescriptions)
        ? body.prescriptions.filter((rx) => rx && typeof rx.drugName === 'string' && rx.drugName.trim())
        : current.prescriptions,
      examPhotos: Array.isArray(body.examPhotos) ? sanitizeExamPhotos(body.examPhotos) : current.examPhotos,
      bodyMarkers: Array.isArray(body.bodyMarkers) ? sanitizeBodyMarkers(body.bodyMarkers) : current.bodyMarkers,
      updatedAt: new Date().toISOString(),
    };
    db.records[idx] = updated;
    saveDatabase(db);
    broadcastEvent('record:saved', updated);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json(updated);
  });

  app.delete('/api/records/:id', requireAuth, requireMedicalRecordEditor, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.records.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Rekam medis tidak ditemukan.' });
      return;
    }
    const [removed] = db.records.splice(idx, 1);
    saveDatabase(db);
    broadcastEvent('record:deleted', { id: removed.id });
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json({ ok: true, id: removed.id });
  });

  app.post(
    '/api/records/bulk-delete',
    requireAuth,
    requireMedicalRecordEditor,
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const { ids } = req.body as { ids?: unknown };
      if (!Array.isArray(ids) || ids.length === 0) {
        res.status(400).json({ error: 'Pilih minimal 1 rekam medis untuk dihapus.' });
        return;
      }
      const idSet = new Set(ids.filter((id): id is string => typeof id === 'string'));
      const before = db.records.length;
      db.records = db.records.filter((r) => !idSet.has(r.id));
      const deletedCount = before - db.records.length;
      saveDatabase(db);
      broadcastEvent('records:updated', db.records);
      broadcastEvent('analytics:refresh', computeAnalytics(db));
      res.json({ ok: true, deletedCount, remainingCount: db.records.length });
    }
  );

  app.post('/api/records/import', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      mode?: 'skip' | 'update' | 'always_insert';
      returnList?: boolean;
      rows?: Array<{
        id?: string;
        visitDate?: string;
        noRm?: string;
        patientName?: string;
        parentName?: string;
        nik?: string;
        birthDate?: string;
        gender?: 'L' | 'P';
        phone?: string;
        poli?: string;
        doctorName?: string;
        icd10Code?: string;
        icd10Name?: string;
        subjective?: string;
        objective?: string;
        systolic?: number;
        diastolic?: number;
        heartRate?: number;
        temperature?: number;
        respiratoryRate?: number;
        spo2?: number;
        weightKg?: number;
        heightCm?: number;
        assessmentNote?: string;
        planNote?: string;
        prescriptionsSummary?: string;
        satusehatStatus?: 'belum' | 'terkirim' | 'gagal';
      }>;
    };

    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris data rekam medis untuk diimpor.' });
      return;
    }

    const mode =
      body.mode === 'update' || body.mode === 'always_insert' ? body.mode : 'skip';
    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let createdPatientsCount = 0;
    const errors: string[] = [];

    const existingRmSet = new Set(db.patients.map((p) => p.noRm.trim().toLowerCase()));
    let nextRmSeq = db.patients.length + 1;
    const nowIso = new Date().toISOString();

    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i];
      const rawName = typeof raw?.patientName === 'string' ? raw.patientName.trim() : '';
      const rawParentName = typeof raw?.parentName === 'string' ? raw.parentName.trim() : '';
      const rawNoRm = typeof raw?.noRm === 'string' ? raw.noRm.trim() : '';
      const rawNik = typeof raw?.nik === 'string' ? raw.nik.trim() : '';

      if (rawName.length < 2 && !rawNoRm) {
        errors.push(`Baris ${i + 1}: Nama Pasien dan No. RM sama-sama kosong.`);
        continue;
      }

      let patient = db.patients.find(
        (p) =>
          (rawNoRm && p.noRm.trim().toLowerCase() === rawNoRm.toLowerCase()) ||
          (rawNik && rawNik.length >= 8 && p.nik.trim() === rawNik) ||
          (rawName &&
            p.fullName.trim().toLowerCase() === rawName.toLowerCase() &&
            (!rawParentName || (p.parentName || '').trim().toLowerCase() === rawParentName.toLowerCase()))
      );

      if (!patient) {
        let newNoRm = rawNoRm;
        while (!newNoRm || existingRmSet.has(newNoRm.toLowerCase())) {
          newNoRm = `KW-${new Date().getFullYear()}-${String(nextRmSeq).padStart(4, '0')}`;
          nextRmSeq += 1;
        }
        existingRmSet.add(newNoRm.toLowerCase());

        patient = {
          id: `pat-${crypto.randomUUID().slice(0, 8)}`,
          noRm: newNoRm,
          nik: rawNik,
          fullName: rawName || `Pasien ${newNoRm}`,
          parentName: rawParentName || undefined,
          birthDate:
            typeof raw.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.birthDate.trim())
              ? raw.birthDate.trim()
              : '1990-01-01',
          gender: raw.gender === 'P' ? 'P' : 'L',
          phone: typeof raw.phone === 'string' ? raw.phone.trim() : '',
          address: '',
          bloodType: '-',
          allergies: [],
          chronicConditions: [],
          createdAt: nowIso,
        };
        db.patients.unshift(patient);
        createdPatientsCount += 1;
      } else if (rawParentName && !patient.parentName) {
        patient.parentName = rawParentName;
      }

      const visitDate =
        typeof raw.visitDate === 'string' && raw.visitDate.trim().length >= 10
          ? raw.visitDate.trim()
          : nowIso;
      const visitYmd = visitDate.slice(0, 10);
      const icd10Code = (typeof raw.icd10Code === 'string' && raw.icd10Code.trim()
        ? raw.icd10Code.trim()
        : 'Z00.0'
      ).toUpperCase();
      const icd10Name =
        typeof raw.icd10Name === 'string' && raw.icd10Name.trim()
          ? raw.icd10Name.trim()
          : 'Pemeriksaan Medis Umum';
      const poli =
        typeof raw.poli === 'string' && raw.poli.trim() ? raw.poli.trim() : 'Poli Umum';
      const doctorName =
        typeof raw.doctorName === 'string' && raw.doctorName.trim()
          ? raw.doctorName.trim()
          : req.user?.fullName || 'dr. Pemeriksa Klinik';
      const subjective =
        typeof raw.subjective === 'string' && raw.subjective.trim()
          ? raw.subjective.trim()
          : '-';
      const objective =
        typeof raw.objective === 'string' && raw.objective.trim()
          ? raw.objective.trim()
          : 'Dalam batas wajar';
      const assessmentNote =
        typeof raw.assessmentNote === 'string' && raw.assessmentNote.trim()
          ? raw.assessmentNote.trim()
          : `${icd10Code} ${icd10Name}`;
      const planNote =
        typeof raw.planNote === 'string' && raw.planNote.trim()
          ? raw.planNote.trim()
          : 'Terapi sesuai indikasi klinis.';

      const vitals: VitalSigns = {
        systolic: Math.max(40, Math.min(280, Math.round(Number(raw.systolic) || 120))),
        diastolic: Math.max(30, Math.min(180, Math.round(Number(raw.diastolic) || 80))),
        heartRate: Math.max(20, Math.min(240, Math.round(Number(raw.heartRate) || 80))),
        temperature: Math.max(30, Math.min(44, Number(raw.temperature) || 36.6)),
        respiratoryRate: Math.max(6, Math.min(80, Math.round(Number(raw.respiratoryRate) || 18))),
        spo2: Math.max(50, Math.min(100, Math.round(Number(raw.spo2) || 98))),
        weightKg: Math.max(1, Math.min(350, Number(raw.weightKg) || 60)),
        heightCm: Math.max(30, Math.min(250, Math.round(Number(raw.heightCm) || 165))),
      };

      const prescriptions: PrescriptionItem[] =
        typeof raw.prescriptionsSummary === 'string' &&
        raw.prescriptionsSummary.trim() &&
        raw.prescriptionsSummary.trim() !== '-'
          ? raw.prescriptionsSummary
              .split(';')
              .map((part) => part.trim())
              .filter(Boolean)
              .map((part) => {
                const parenMatch = part.match(/^([^(]+)\(([^)]+)\)$/);
                const drugName = (parenMatch ? parenMatch[1] : part).trim();
                const meta = parenMatch ? parenMatch[2].trim() : '';
                return {
                  id: `rx-${crypto.randomUUID().slice(0, 8)}`,
                  drugName,
                  dosage: '-',
                  quantity: 1,
                  unit: 'Item',
                  instructions: meta || 'Sesuai aturan dokter',
                };
              })
          : [];

      const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
      const existingIdx =
        mode === 'always_insert'
          ? -1
          : db.records.findIndex(
              (r) =>
                (rawId && r.id === rawId) ||
                (r.patientId === patient.id &&
                  r.visitDate.slice(0, 10) === visitYmd &&
                  r.icd10Code.toUpperCase() === icd10Code &&
                  r.subjective.trim().toLowerCase() === subjective.toLowerCase())
            );

      const satusehatStatus: MedicalRecord['satusehatStatus'] =
        raw.satusehatStatus === 'terkirim' || raw.satusehatStatus === 'gagal'
          ? raw.satusehatStatus
          : 'belum';

      if (existingIdx !== -1) {
        if (mode === 'skip') {
          skippedCount += 1;
          continue;
        }
        const cur = db.records[existingIdx];
        db.records[existingIdx] = {
          ...cur,
          visitDate,
          poli,
          doctorName,
          subjective,
          objective,
          vitals,
          icd10Code,
          icd10Name,
          assessmentNote,
          planNote,
          prescriptions: prescriptions.length > 0 ? prescriptions : cur.prescriptions,
          updatedAt: nowIso,
        };
        updatedCount += 1;
        continue;
      }

      const rec: MedicalRecord = {
        id: rawId && !db.records.some((r) => r.id === rawId) ? rawId : `rm-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        visitDate,
        doctorId: req.user?.sub || 'usr-import',
        doctorName,
        poli,
        subjective,
        objective,
        vitals,
        icd10Code,
        icd10Name,
        assessmentNote,
        planNote,
        prescriptions,
        dispenseStatus: prescriptions.length > 0 ? 'diserahkan' : undefined,
        satusehatStatus,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.records.unshift(rec);
      insertedCount += 1;
    }

    saveDatabase(db);
    if (createdPatientsCount > 0) {
      broadcastEvent('patients:updated', db.patients);
    }
    broadcastEvent('records:updated', db.records);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      createdPatientsCount,
      errors,
      records: body.returnList === false ? [] : db.records,
      patients: body.returnList === false ? [] : db.patients,
    });
  });

  app.get('/api/analytics', requireAuth, (_req, res) => {
    const db = loadDatabase();
    res.json(computeAnalytics(db));
  });

  // =========================================================================
  // SATUSEHAT KEMENKES FHIR R4 INTEGRATION
  // =========================================================================
  app.get('/api/satusehat/preview/:recordId', requireAuth, (req, res) => {
    const db = loadDatabase();
    const record = db.records.find((r) => r.id === req.params.recordId);
    if (!record) {
      res.status(404).json({ error: 'Rekam medis tidak ditemukan.' });
      return;
    }
    const patient = db.patients.find((p) => p.id === record.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Data pasien tidak ditemukan.' });
      return;
    }
    res.json(buildSatusehatFhirBundle(record, patient, db.settings));
  });

  app.post('/api/satusehat/test', requireAuth, requireServerAdmin, async (_req, res) => {
    const db = loadDatabase();
    const clientId = process.env.SATUSEHAT_CLIENT_ID || db.settings.satusehatClientId;
    const clientSecret =
      process.env.SATUSEHAT_CLIENT_SECRET || db.settings.satusehatClientSecret;
    const result = await testSatusehatCredentials(db.settings, clientId, clientSecret);
    res.json(result);
  });

  app.post('/api/satusehat/dispatch/:recordId', requireAuth, async (req, res) => {
    const db = loadDatabase();
    const idx = db.records.findIndex((r) => r.id === req.params.recordId);
    if (idx === -1) {
      res.status(404).json({ error: 'Rekam medis tidak ditemukan.' });
      return;
    }
    const record = db.records[idx];
    const patient = db.patients.find((p) => p.id === record.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }

    const clientId = process.env.SATUSEHAT_CLIENT_ID || db.settings.satusehatClientId;
    const clientSecret =
      process.env.SATUSEHAT_CLIENT_SECRET || db.settings.satusehatClientSecret;

    const result = await dispatchToSatusehat(
      record,
      patient,
      db.settings,
      clientId,
      clientSecret
    );

    const updated: MedicalRecord = {
      ...record,
      satusehatStatus: result.ok ? 'terkirim' : 'gagal',
      satusehatEncounterId: result.encounterId || record.satusehatEncounterId,
      satusehatSyncedAt: result.ok ? new Date().toISOString() : record.satusehatSyncedAt,
      satusehatLastError: result.ok ? undefined : result.message,
      updatedAt: new Date().toISOString(),
    };
    db.records[idx] = updated;
    saveDatabase(db);
    broadcastEvent('record:saved', updated);
    broadcastEvent('analytics:refresh', computeAnalytics(db));

    res.json({
      record: updated,
      result,
    });
  });

  // =========================================================================
  // BACKUP & RESTORE REKAM MEDIS
  // =========================================================================
  app.post('/api/backups/create', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const snapshot = createBackupSnapshot(db, req.user?.fullName || 'Server Admin');
    broadcastEvent('backups:updated', db.backups);
    res.status(201).json(snapshot);
  });

  app.get('/api/backups/export-payload', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    res.json({
      backupFormat: 'klinik-wijaya-rm-v1',
      exportedAt: new Date().toISOString(),
      exportedBy: req.user?.fullName || 'Server Admin',
      clinicIdentity: {
        clinicName: db.settings.clinicName,
        clinicAddress: db.settings.clinicAddress,
        city: db.settings.city,
        phone: db.settings.phone,
        email: db.settings.email,
        kodeFaskes: db.settings.kodeFaskes,
        satusehatOrgId: db.settings.satusehatOrgId,
      },
      patients: db.patients,
      records: db.records,
      queue: db.queue,
      inventory: db.inventory,
      directSales: db.directSales,
      labOrders: db.labOrders,
      invoices: db.invoices,
      beds: db.beds,
      admissions: db.admissions,
      letters: db.letters,
      screenings: db.screenings,
      staffMembers: db.staffMembers,
      staffFeeLogs: db.staffFeeLogs,
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      attendanceLogs: db.attendanceLogs,
      accountingEntries: db.accountingEntries,
      taxSettings: db.taxSettings,
    });
  });

  app.get('/api/backups/:id/download', requireAuth, (req, res) => {
    const db = loadDatabase();
    const snapshot = db.backups.find((b) => b.id === req.params.id);
    if (!snapshot) {
      res.status(404).json({ error: 'File backup tidak ditemukan.' });
      return;
    }
    const safeName = path.basename(snapshot.filename);
    const resolved = path.resolve(BACKUPS_DIR, safeName);
    if (!resolved.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Berkas backup di server tidak tersedia.' });
      return;
    }
    res.download(resolved, safeName);
  });

  app.post('/api/backups/restore', requireAuth, requireServerAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const { backupData, mode } = req.body as {
      backupData?: {
        backupFormat?: string;
        patients?: Patient[];
        records?: MedicalRecord[];
        queue?: QueueEntry[];
        inventory?: InventoryItem[];
        directSales?: DirectPharmacySale[];
        labOrders?: LabOrder[];
        invoices?: BillingInvoice[];
        beds?: InpatientBed[];
        admissions?: InpatientAdmission[];
        letters?: MedicalLetter[];
        screenings?: ClinicalScreening[];
        staffMembers?: StaffMember[];
        staffFeeLogs?: DailyStaffFeeEntry[];
        labCatalog?: LabTestCatalogItem[];
        serviceTariffs?: ServiceTariffItem[];
        attendanceLogs?: AttendanceRecord[];
        accountingEntries?: AccountingEntry[];
        taxSettings?: TaxSettings;
      };
      mode?: 'merge' | 'replace';
    };

    if (
      !backupData ||
      backupData.backupFormat !== 'klinik-wijaya-rm-v1' ||
      !Array.isArray(backupData.patients) ||
      !Array.isArray(backupData.records)
    ) {
      res.status(400).json({ error: 'Format file backup tidak valid (harus klinik-wijaya-rm-v1).' });
      return;
    }

    // Create automatic safety snapshot before restoring
    createBackupSnapshot(db, `Auto-Before-Restore (${req.user?.username})`);

    if (mode === 'replace') {
      db.patients = backupData.patients;
      db.records = backupData.records;
      if (Array.isArray(backupData.queue)) db.queue = backupData.queue;
      if (Array.isArray(backupData.inventory)) db.inventory = backupData.inventory;
      if (Array.isArray(backupData.directSales)) db.directSales = backupData.directSales;
      if (Array.isArray(backupData.labOrders)) db.labOrders = backupData.labOrders;
      if (Array.isArray(backupData.invoices)) db.invoices = backupData.invoices;
      if (Array.isArray(backupData.beds)) db.beds = backupData.beds;
      if (Array.isArray(backupData.admissions)) db.admissions = backupData.admissions;
      if (Array.isArray(backupData.letters)) db.letters = backupData.letters;
      if (Array.isArray(backupData.screenings)) db.screenings = backupData.screenings;
      if (Array.isArray(backupData.staffMembers)) db.staffMembers = backupData.staffMembers;
      if (Array.isArray(backupData.staffFeeLogs)) db.staffFeeLogs = backupData.staffFeeLogs;
      if (Array.isArray(backupData.labCatalog)) db.labCatalog = backupData.labCatalog;
      if (Array.isArray(backupData.serviceTariffs)) db.serviceTariffs = backupData.serviceTariffs;
      if (Array.isArray(backupData.attendanceLogs)) db.attendanceLogs = backupData.attendanceLogs;
      if (Array.isArray(backupData.accountingEntries)) db.accountingEntries = backupData.accountingEntries;
      if (backupData.taxSettings) db.taxSettings = backupData.taxSettings;
    } else {
      const existingPatIds = new Set(db.patients.map((p) => p.id));
      for (const p of backupData.patients) {
        if (!existingPatIds.has(p.id)) {
          db.patients.push(p);
        }
      }
      const existingRecIds = new Set(db.records.map((r) => r.id));
      for (const r of backupData.records) {
        if (!existingRecIds.has(r.id)) {
          db.records.push(r);
        }
      }
      if (Array.isArray(backupData.letters)) {
        const ids = new Set(db.letters.map((l) => l.id));
        for (const l of backupData.letters) if (!ids.has(l.id)) db.letters.push(l);
      }
      if (Array.isArray(backupData.screenings)) {
        const ids = new Set(db.screenings.map((s) => s.id));
        for (const s of backupData.screenings) if (!ids.has(s.id)) db.screenings.push(s);
      }
      if (Array.isArray(backupData.directSales)) {
        const ids = new Set(db.directSales.map((d) => d.id));
        for (const d of backupData.directSales) if (!ids.has(d.id)) db.directSales.push(d);
      }
    }

    saveDatabase(db);
    broadcastEvent('backups:updated', db.backups);
    broadcastEvent('records:updated', db.records);
    broadcastEvent('analytics:refresh', computeAnalytics(db));
    res.json({
      ok: true,
      patientCount: db.patients.length,
      recordCount: db.records.length,
    });
  });

  app.get('/api/export/csv', requireAuth, (_req, res) => {
    const db = loadDatabase();
    const patientMap = new Map(db.patients.map((p) => [p.id, p]));
    const headers = [
      'ID_RM',
      'Tanggal_Kunjungan',
      'No_RM',
      'Nama_Pasien',
      'NIK',
      'Poli',
      'Dokter',
      'TD_mmHg',
      'Nadi',
      'Suhu_C',
      'ICD10',
      'Diagnosis',
      'Jumlah_Item_Resep',
      'Status_SATUSEHAT',
    ];
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = db.records.map((r) => {
      const p = patientMap.get(r.patientId);
      return [
        r.id,
        r.visitDate,
        p?.noRm || '',
        p?.fullName || '',
        p?.nik || '',
        r.poli,
        r.doctorName,
        `${r.vitals.systolic}/${r.vitals.diastolic}`,
        r.vitals.heartRate,
        r.vitals.temperature,
        r.icd10Code,
        r.icd10Name,
        r.prescriptions.length,
        r.satusehatStatus,
      ]
        .map(escapeCsv)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rekam-medis-klinik-wijaya.csv"');
    res.send(csv);
  });

  // =========================================================================
  // SETTINGS, THEME, ACCOUNTS (SERVER/CLIENT), & MODULAR EXTENSIONS
  // =========================================================================
  app.put('/api/settings/theme', requireAuth, (req, res) => {
    const db = loadDatabase();
    const { activeTheme, glassOpacity, uiPreferences } = req.body as {
      activeTheme?: ThemeId;
      glassOpacity?: number;
      uiPreferences?: Partial<ClinicUiPreferences>;
    };
    if (activeTheme) {
      db.settings.activeTheme = activeTheme;
    }
    if (typeof glassOpacity === 'number' && glassOpacity >= 55 && glassOpacity <= 96) {
      db.settings.glassOpacity = glassOpacity;
    }
    if (uiPreferences) {
      db.settings.uiPreferences = mergeUiPreferences(db.settings.uiPreferences, uiPreferences);
    }
    db.settings.updatedAt = new Date().toISOString();
    saveDatabase(db);
    const pub = getPublicSettings(db);
    broadcastEvent('settings:updated', pub);
    res.json(pub);
  });

  app.put('/api/settings', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const body = req.body as {
      clinicName?: string;
      clinicAddress?: string;
      city?: string;
      phone?: string;
      email?: string;
      kodeFaskes?: string;
      clinicLogoDataUrl?: string;
      satusehatOrgId?: string;
      satusehatEnv?: 'sandbox' | 'production';
      satusehatClientId?: string;
      satusehatClientSecret?: string;
      whatsappNumber?: string;
      whatsappGatewayEnabled?: boolean;
      publicServerUrl?: string;
      autoBackupEnabled?: boolean;
      backupIntervalHours?: number;
      updateRepoUrl?: string;
      activeTheme?: ThemeId;
      glassOpacity?: number;
      featureFlags?: Partial<ClinicFeatureFlags>;
      uiPreferences?: Partial<ClinicUiPreferences>;
    };

    if (body.clinicLogoDataUrl !== undefined) {
      const cleanedLogo = sanitizeImageDataUrl(body.clinicLogoDataUrl);
      if (cleanedLogo === undefined) {
        res.status(400).json({ error: 'Format logo klinik harus JPEG/PNG/WebP maksimal 700KB.' });
        return;
      }
      db.settings.clinicLogoDataUrl = cleanedLogo;
    }

    if (body.clinicName !== undefined) db.settings.clinicName = body.clinicName.trim() || 'Klinik Wijaya';
    if (body.clinicAddress !== undefined) db.settings.clinicAddress = body.clinicAddress.trim();
    if (body.city !== undefined) db.settings.city = body.city.trim();
    if (body.phone !== undefined) db.settings.phone = body.phone.trim();
    if (body.email !== undefined) db.settings.email = body.email.trim();
    if (body.kodeFaskes !== undefined) db.settings.kodeFaskes = body.kodeFaskes.trim();
    if (body.satusehatOrgId !== undefined) db.settings.satusehatOrgId = body.satusehatOrgId.trim();
    if (body.satusehatEnv === 'sandbox' || body.satusehatEnv === 'production') {
      db.settings.satusehatEnv = body.satusehatEnv;
    }
    if (body.satusehatClientId !== undefined) db.settings.satusehatClientId = body.satusehatClientId.trim();
    if (body.satusehatClientSecret && body.satusehatClientSecret.trim().length > 0) {
      db.settings.satusehatClientSecret = body.satusehatClientSecret.trim();
    }
    if (body.whatsappNumber !== undefined) {
      db.settings.whatsappNumber = normalizeWaPhone(body.whatsappNumber);
    }
    if (typeof body.whatsappGatewayEnabled === 'boolean') {
      db.settings.whatsappGatewayEnabled = body.whatsappGatewayEnabled;
    }
    if (body.publicServerUrl !== undefined) {
      const cleaned = body.publicServerUrl.trim();
      if (!cleaned || cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
        db.settings.publicServerUrl = cleaned.replace(/\/+$/, '');
      }
    }
    if (typeof body.autoBackupEnabled === 'boolean') {
      db.settings.autoBackupEnabled = body.autoBackupEnabled;
    }
    if (typeof body.backupIntervalHours === 'number') {
      db.settings.backupIntervalHours = Math.max(1, Math.min(72, body.backupIntervalHours));
    }
    if (body.updateRepoUrl !== undefined) {
      const normalizedRepo = normalizeUpdateRepoInput(body.updateRepoUrl);
      if (normalizedRepo && !normalizedRepo.startsWith('https://')) {
        res.status(400).json({
          error: 'Sumber update harus berupa HTTPS URL yang valid atau format GitHub owner/repo.',
        });
        return;
      }
      db.settings.updateRepoUrl = normalizedRepo;
    }
    if (body.activeTheme) db.settings.activeTheme = body.activeTheme;
    if (typeof body.glassOpacity === 'number' && body.glassOpacity >= 55 && body.glassOpacity <= 96) {
      db.settings.glassOpacity = body.glassOpacity;
    }
    if (body.featureFlags) {
      db.settings.featureFlags = mergeFeatureFlags(db.settings.featureFlags, body.featureFlags);
    }
    if (body.uiPreferences) {
      db.settings.uiPreferences = mergeUiPreferences(db.settings.uiPreferences, body.uiPreferences);
    }

    db.settings.updatedAt = new Date().toISOString();
    saveDatabase(db);
    const pub = getPublicSettings(db);
    broadcastEvent('settings:updated', pub);
    res.json(pub);
  });

  // =========================================================================
  // PEMERIKSAAN & PENERAPAN UPDATE APLIKASI (GITHUB RELEASES / MANIFEST / GIT)
  // =========================================================================
  app.get('/api/app/update/check', requireAuth, async (req, res) => {
    const db = loadDatabase();
    const currentVersion = readInstalledAppVersion();
    const checkedAt = new Date().toISOString();
    const queryUrl = typeof req.query.url === 'string' ? normalizeUpdateRepoInput(req.query.url) : '';
    const appRoot = getAppRootDir();
    const installMode = detectInstallMode(appRoot);
    const localCommitSha = await getLocalCommitSha(appRoot, installMode);
    const localBuildMtimeMs = getLocalBuildMtimeMs(appRoot);

    let configuredUrl =
      queryUrl ||
      normalizeUpdateRepoInput(db.settings.updateRepoUrl || '') ||
      normalizeUpdateRepoInput(process.env.KLINIK_UPDATE_MANIFEST_URL || '');

    // Auto-detect origin HTTPS GitHub repo if running from git clone and no URL configured
    if (!configuredUrl && installMode === 'source_git') {
      try {
        const { stdout } = await execFileAsync('git', ['remote', 'get-url', 'origin'], {
          cwd: appRoot,
          env: getNodeSpawnEnv(),
          timeout: 3000,
        });
        const originUrl = normalizeUpdateRepoInput(stdout.trim());
        if (originUrl.startsWith('https://github.com/')) {
          configuredUrl = originUrl.replace(/\.git$/, '');
        }
      } catch {
        // ignore if no git remote
      }
    }

    let latestVersion = currentVersion;
    let hasUpdate = false;
    let publishedAt: string | undefined;
    let releasePageUrl: string | undefined;
    let sourceMode: AppUpdateInfo['sourceMode'] = 'local';
    let releaseNotes = 'Versi terpasang saat ini berjalan normal.';
    let changelog: string[] = [
      'Import Data Pasien, Rekam Medis (.xls/.xlsx/.csv), Obat & Tarif tanpa batas baris (unlimited)',
      'Lembar Informed Consent editable & cetak A4 + Import Dokumen Word/PDF',
      'Upload foto hasil pemeriksaan & penandaan wilayah tubuh interaktif di EMR',
      'Input & hapus SDM lengkap dengan foto + ganti logo klinik di Pengaturan',
    ];
    let assets: AppUpdateAsset[] = [];
    let remoteCommitSha = '';
    let remoteCommitMessage = '';
    let canApplyServerUpdate = installMode !== 'packaged_readonly';
    let updateHint =
      'Masukkan repositori GitHub (contoh: user/klinik-wijaya atau https://github.com/...) atau URL Manifest JSON HTTPS untuk memeriksa rilis daring terbaru.';

    // 1. Check remote HTTPS manifest or GitHub release/commits/package.json if configured
    if (configuredUrl) {
      const validated = await validateExternalUpdateUrl(configuredUrl);
      if (!validated) {
        updateHint =
          'URL sumber pembaruan harus menggunakan HTTPS publik yang valid (bukan alamat lokal/privat).';
      } else {
        try {
          const gh = parseGithubRepo(validated);
          if (gh) {
            sourceMode = 'github';
            releasePageUrl = `https://github.com/${gh.owner}/${gh.repo}/releases`;

            const [relResp, commitResp] = await Promise.all([
              fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}/releases/latest`, {
                headers: {
                  Accept: 'application/vnd.github+json',
                  'User-Agent': 'Klinik-Wijaya-Updater',
                },
                signal: AbortSignal.timeout(7000),
              }).catch(() => null),
              fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}/commits/HEAD`, {
                headers: {
                  Accept: 'application/vnd.github+json',
                  'User-Agent': 'Klinik-Wijaya-Updater',
                },
                signal: AbortSignal.timeout(7000),
              }).catch(() => null),
            ]);

            let remoteCommitDateMs = 0;
            if (commitResp && commitResp.ok) {
              const commitJson = (await commitResp.json()) as {
                sha?: string;
                html_url?: string;
                commit?: {
                  message?: string;
                  committer?: { date?: string };
                  author?: { date?: string };
                };
              };
              if (typeof commitJson.sha === 'string') {
                remoteCommitSha = commitJson.sha.trim();
              }
              const rawMsg = commitJson.commit?.message || '';
              remoteCommitMessage = rawMsg.split('\n')[0].trim();
              const commitDateStr =
                commitJson.commit?.committer?.date || commitJson.commit?.author?.date;
              if (commitDateStr) {
                publishedAt = publishedAt || commitDateStr;
                const parsedMs = Date.parse(commitDateStr);
                if (Number.isFinite(parsedMs)) {
                  remoteCommitDateMs = parsedMs;
                }
              }
            }

            if (relResp && relResp.ok) {
              const data = (await relResp.json()) as {
                tag_name?: string;
                name?: string;
                body?: string;
                html_url?: string;
                published_at?: string;
                assets?: Array<{
                  name?: string;
                  size?: number;
                  browser_download_url?: string;
                }>;
              };
              const remoteVer = (data.tag_name || data.name || currentVersion).replace(/^v/i, '');
              latestVersion = remoteVer;
              hasUpdate = compareSemver(remoteVer, currentVersion) > 0;
              publishedAt = data.published_at || publishedAt;
              if (data.html_url && data.html_url.startsWith('https://')) {
                releasePageUrl = data.html_url;
              }
              releaseNotes = data.name || `Rilis GitHub v${remoteVer}`;
              if (data.body) {
                changelog = data.body
                  .split('\n')
                  .map((l) => l.replace(/^[-*#>\s]+/, '').trim())
                  .filter(Boolean)
                  .slice(0, 10);
              }
              if (Array.isArray(data.assets)) {
                assets = data.assets
                  .filter(
                    (a) =>
                      typeof a.name === 'string' &&
                      typeof a.browser_download_url === 'string' &&
                      a.browser_download_url.startsWith('https://')
                  )
                  .map((a) => ({
                    name: String(a.name),
                    sizeBytes: Number(a.size) || 0,
                    downloadUrl: String(a.browser_download_url),
                    platform: classifyUpdateAssetPlatform(String(a.name)),
                  }))
                  .slice(0, 12);
              }
            } else {
              // Fallback: check package.json on default branch
              try {
                const pkgResp = await fetch(
                  `https://raw.githubusercontent.com/${gh.owner}/${gh.repo}/HEAD/package.json`,
                  {
                    headers: { 'User-Agent': 'Klinik-Wijaya-Updater' },
                    signal: AbortSignal.timeout(5000),
                  }
                );
                if (pkgResp.ok) {
                  const pkgJson = (await pkgResp.json()) as { version?: string; name?: string };
                  if (pkgJson.version) {
                    const remoteVer = pkgJson.version.replace(/^v/i, '');
                    latestVersion = remoteVer;
                    hasUpdate = compareSemver(remoteVer, currentVersion) > 0;
                    releasePageUrl = `https://github.com/${gh.owner}/${gh.repo}`;
                    releaseNotes = remoteCommitMessage
                      ? `Commit terbaru GitHub: ${remoteCommitMessage}`
                      : `Cabang utama GitHub (package.json v${remoteVer})`;
                  }
                }
              } catch {
                // ignore fallback error
              }
            }

            // Detect newer commits on GitHub even if package.json version stayed 1.0.0
            if (remoteCommitSha) {
              const shortRemote = remoteCommitSha.slice(0, 7);
              const commitChanged =
                localCommitSha.length >= 7 && !remoteCommitSha.startsWith(localCommitSha.slice(0, 7));
              const newerThanLocalBuild =
                !localCommitSha &&
                remoteCommitDateMs > 0 &&
                localBuildMtimeMs > 0 &&
                remoteCommitDateMs > localBuildMtimeMs + 90_000;

              if (commitChanged || newerThanLocalBuild) {
                hasUpdate = true;
                if (compareSemver(latestVersion, currentVersion) <= 0) {
                  latestVersion = `${currentVersion} (${shortRemote})`;
                }
                if (remoteCommitMessage) {
                  releaseNotes = `Pembaruan GitHub (${shortRemote}): ${remoteCommitMessage}`;
                  if (!changelog.includes(remoteCommitMessage)) {
                    changelog = [`Commit ${shortRemote}: ${remoteCommitMessage}`, ...changelog].slice(
                      0,
                      10
                    );
                  }
                }
              }
            }

            if (hasUpdate) {
              updateHint =
                installMode === 'packaged_readonly'
                  ? `Tersedia pembaruan v${latestVersion} di GitHub. Unduh installer (.deb/.AppImage/.exe) terbaru atau jalankan dari folder instalasi Linux Mint.`
                  : `Tersedia pembaruan v${latestVersion} di GitHub. Klik "Update Aplikasi Sekarang" untuk mengunduh kode terbaru, membangun ulang, dan me-restart server otomatis.`;
            } else if (remoteCommitSha) {
              updateHint = `Kode lokal sudah selaras dengan GitHub (${remoteCommitSha.slice(0, 7)}). Jika Anda baru saja melakukan perubahan di AI Studio, pastikan sudah di-Push ke GitHub terlebih dahulu lalu klik Periksa Pembaruan lagi.`;
            } else {
              updateHint = `Repositori GitHub tidak mengembalikan info rilis terbaru (HTTP ${relResp?.status ?? 'error'}). Pastikan repositori bersifat publik.`;
            }
          } else {
            sourceMode = 'manifest';
            const resp = await fetch(validated.toString(), {
              headers: { Accept: 'application/json', 'User-Agent': 'Klinik-Wijaya-Updater' },
              signal: AbortSignal.timeout(7000),
            });
            if (resp.ok) {
              const data = (await resp.json()) as {
                version?: string;
                notes?: string;
                publishedAt?: string;
                releaseUrl?: string;
                changelog?: string[];
                assets?: AppUpdateAsset[];
              };
              const remoteVer = (data.version || currentVersion).replace(/^v/i, '');
              latestVersion = remoteVer;
              hasUpdate = compareSemver(remoteVer, currentVersion) > 0;
              publishedAt = data.publishedAt;
              if (data.releaseUrl && data.releaseUrl.startsWith('https://')) {
                releasePageUrl = data.releaseUrl;
              }
              releaseNotes = data.notes || `Manifest Rilis v${remoteVer}`;
              if (Array.isArray(data.changelog) && data.changelog.length > 0) {
                changelog = data.changelog.slice(0, 10).map(String);
              }
              if (Array.isArray(data.assets)) {
                assets = data.assets
                  .filter(
                    (a) => a && typeof a.downloadUrl === 'string' && a.downloadUrl.startsWith('https://')
                  )
                  .slice(0, 10);
              }
              updateHint = hasUpdate
                ? `Tersedia versi v${remoteVer} dari server rilis.`
                : `Aplikasi sudah menggunakan versi terbaru (v${currentVersion}).`;
            } else {
              updateHint = `Server manifest rilis mengembalikan HTTP ${resp.status}.`;
            }
          }
        } catch {
          updateHint =
            'Tidak dapat terhubung ke server pembaruan saat ini (mode luring / koneksi terbatas).';
        }
      }
    }

    // 2. Also check local .git upstream commits if running from source git repo
    if (installMode === 'source_git') {
      try {
        const ghCheck = configuredUrl ? parseGithubRepo(new URL(configuredUrl)) : null;
        if (ghCheck) {
          await execFileAsync(
            'git',
            ['fetch', '--quiet', `https://github.com/${ghCheck.owner}/${ghCheck.repo}.git`, 'HEAD'],
            { cwd: appRoot, env: getNodeSpawnEnv(), timeout: 8000 }
          );
          const { stdout } = await execFileAsync(
            'git',
            ['rev-list', '--count', 'HEAD..FETCH_HEAD'],
            { cwd: appRoot, env: getNodeSpawnEnv(), timeout: 4000 }
          );
          const behindCount = Number(stdout.trim()) || 0;
          if (behindCount > 0) {
            sourceMode = 'github';
            hasUpdate = true;
            canApplyServerUpdate = true;
            if (latestVersion === currentVersion) {
              latestVersion = `${currentVersion} (+${behindCount} commit)`;
            }
            updateHint =
              'Tersedia commit baru di GitHub. Klik "Update Aplikasi Sekarang" untuk menarik pembaruan, build ulang, dan restart otomatis.';
          }
        } else {
          await execFileAsync('git', ['fetch', '--quiet'], {
            cwd: appRoot,
            env: getNodeSpawnEnv(),
            timeout: 6000,
          });
          const { stdout } = await execFileAsync('git', ['rev-list', '--count', 'HEAD..@{u}'], {
            cwd: appRoot,
            env: getNodeSpawnEnv(),
            timeout: 4000,
          });
          const behindCount = Number(stdout.trim()) || 0;
          if (behindCount > 0) {
            sourceMode = 'git';
            hasUpdate = true;
            canApplyServerUpdate = true;
            latestVersion = `${currentVersion} (+${behindCount} commit)`;
            releaseNotes = `Tersedia ${behindCount} pembaruan commit baru pada repositori Git server.`;
            updateHint =
              'Klik "Update Aplikasi Sekarang" untuk menarik pembaruan, build ulang, dan restart otomatis.';
          } else if (sourceMode === 'local') {
            sourceMode = 'git';
            updateHint = `Repositori Git lokal sudah mutakhir pada versi v${currentVersion}.`;
          }
        }
      } catch {
        // Not tracking upstream remote or offline; keep remote status
      }
    }

    db.settings.lastUpdateCheckedAt = checkedAt;
    saveDatabase(db);
    broadcastEvent('settings:updated', getPublicSettings(db));

    const info: AppUpdateInfo = {
      currentVersion,
      latestVersion,
      hasUpdate,
      checkedAt,
      publishedAt,
      releaseChannel: 'Stabil (Klinik Desktop & LAN)',
      repoOrFeedUrl: configuredUrl,
      releasePageUrl,
      sourceMode,
      releaseNotes,
      changelog,
      assets,
      canApplyServerUpdate,
      updateHint,
      installMode,
      localCommitSha: localCommitSha ? localCommitSha.slice(0, 7) : undefined,
      remoteCommitSha: remoteCommitSha ? remoteCommitSha.slice(0, 7) : undefined,
      remoteCommitMessage: remoteCommitMessage || undefined,
    };
    res.json(info);
  });

  app.post('/api/app/update/apply', requireAuth, requireServerAdmin, async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const safetySnapshot = createBackupSnapshot(
      db,
      `Auto-Before-Update (${req.user?.username || 'admin'})`
    );
    broadcastEvent('backups:updated', db.backups);

    const reqBody = (req.body || {}) as { repoUrl?: string };
    const requestedRepo =
      typeof reqBody.repoUrl === 'string' ? normalizeUpdateRepoInput(reqBody.repoUrl) : '';
    if (requestedRepo && requestedRepo !== normalizeUpdateRepoInput(db.settings.updateRepoUrl || '')) {
      const validReqUrl = await validateExternalUpdateUrl(requestedRepo);
      if (validReqUrl) {
        db.settings.updateRepoUrl = requestedRepo;
        saveDatabase(db);
      }
    }

    const appRoot = getAppRootDir();
    const installMode = detectInstallMode(appRoot);

    if (installMode === 'packaged_readonly') {
      res.json({
        ok: true,
        applied: false,
        restarting: false,
        installMode,
        version: readInstalledAppVersion(),
        safetySnapshot,
        message: `Backup pengaman ${safetySnapshot.filename} berhasil dibuat, TETAPI update otomatis 1-klik tidak bisa diterapkan karena aplikasi berjalan dari paket installer (.deb / .AppImage / .exe) yang bersifat read-only. Silakan unduh & pasang installer versi terbaru atau jalankan dari folder sumber (INSTALL_KLINIK_MINT.sh).`,
      });
      return;
    }

    const configuredUrl =
      requestedRepo ||
      normalizeUpdateRepoInput(db.settings.updateRepoUrl || '') ||
      normalizeUpdateRepoInput(process.env.KLINIK_UPDATE_MANIFEST_URL || '');
    const validated = configuredUrl ? await validateExternalUpdateUrl(configuredUrl) : null;
    const gh = validated ? parseGithubRepo(validated) : null;
    const spawnEnv = getNodeSpawnEnv();
    const npmBin = resolveNpmBin();
    let appliedCommitSha = '';

    const formatExecError = (err: unknown): string => {
      if (!err || typeof err !== 'object') return String(err || 'Kesalahan tidak diketahui');
      const e = err as { message?: string; stderr?: string | Buffer; stdout?: string | Buffer };
      const stderrText =
        typeof e.stderr === 'string'
          ? e.stderr
          : Buffer.isBuffer(e.stderr)
          ? e.stderr.toString('utf8')
          : '';
      const stdoutText =
        typeof e.stdout === 'string'
          ? e.stdout
          : Buffer.isBuffer(e.stdout)
          ? e.stdout.toString('utf8')
          : '';
      const detail = (stderrText || stdoutText)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(-4)
        .join(' | ');
      return detail || e.message || 'Perintah pembaruan gagal dijalankan.';
    };

    const sha256File = (filePath: string): string => {
      try {
        return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
      } catch {
        return '';
      }
    };

    const pkgJsonPath = path.join(appRoot, 'package.json');
    const prevPkgHash = sha256File(pkgJsonPath);
    let currentStep = 'persiapan';

    try {
      if (installMode === 'source_git') {
        currentStep = 'mengambil kode dari GitHub (git fetch)';
        let remoteTarget = gh ? `https://github.com/${gh.owner}/${gh.repo}.git` : 'origin';
        if (gh) {
          try {
            const { stdout: originOut } = await execFileAsync('git', ['remote', 'get-url', 'origin'], {
              cwd: appRoot,
              env: spawnEnv,
              timeout: 3000,
            });
            const originNorm = originOut.trim().toLowerCase();
            if (originNorm.includes(`${gh.owner.toLowerCase()}/${gh.repo.toLowerCase()}`)) {
              // Keep 'origin' so SSH keys / Git Credential Manager / PAT on the PC continue to work
              remoteTarget = 'origin';
            }
          } catch {
            // no origin remote; keep public HTTPS target
          }
        }

        await execFileAsync('git', ['fetch', '--force', remoteTarget, 'HEAD'], {
          cwd: appRoot,
          env: spawnEnv,
          timeout: 45000,
        });
        const { stdout: fetchShaOut } = await execFileAsync('git', ['rev-parse', 'FETCH_HEAD'], {
          cwd: appRoot,
          env: spawnEnv,
          timeout: 5000,
        });
        appliedCommitSha = fetchShaOut.trim();

        // Protect live clinic DATA_DIR before any git merge/reset (handles older repos where data/ was tracked)
        const tmpDataSafeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-data-safe-'));
        try {
          if (fs.existsSync(DATA_DIR)) {
            fs.cpSync(DATA_DIR, tmpDataSafeDir, { recursive: true, force: true });
          }

          currentStep = 'menerapkan perubahan kode (git merge)';
          const safeCleanTargets = ['dist-server', 'dist', 'package-lock.json', 'bun.lock'];
          for (const rel of safeCleanTargets) {
            if (fs.existsSync(path.join(appRoot, rel))) {
              try {
                await execFileAsync('git', ['checkout', '--', rel], {
                  cwd: appRoot,
                  env: spawnEnv,
                  timeout: 5000,
                });
              } catch {
                // ignore untracked paths
              }
            }
          }

          try {
            await execFileAsync('git', ['merge', '--ff-only', 'FETCH_HEAD'], {
              cwd: appRoot,
              env: spawnEnv,
              timeout: 25000,
            });
          } catch {
            // Safe fallback when tracked data/, build files, or diverged ZIP-init history block fast-forward
            currentStep = 'menyelaraskan kode ke versi GitHub (git reset)';
            await execFileAsync('git', ['reset', '--hard', 'FETCH_HEAD'], {
              cwd: appRoot,
              env: spawnEnv,
              timeout: 25000,
            });
          } finally {
            // Always restore live clinic data & snapshots so database records are 100% intact
            if (fs.existsSync(tmpDataSafeDir)) {
              fs.mkdirSync(DATA_DIR, { recursive: true });
              fs.cpSync(tmpDataSafeDir, DATA_DIR, { recursive: true, force: true });
            }
          }
        } finally {
          fs.rmSync(tmpDataSafeDir, { recursive: true, force: true });
        }
      } else {
        // source_folder (installed via ZIP without .git): download latest tarball from GitHub and overlay source files
        if (!gh) {
          res.json({
            ok: true,
            applied: false,
            restarting: false,
            installMode,
            version: readInstalledAppVersion(),
            safetySnapshot,
            message: `Backup pengaman ${safetySnapshot.filename} sudah dibuat, tetapi alamat repositori GitHub belum diisi. Isi kolom "Repositori GitHub" (contoh: akun/klinik-wijaya) lalu klik Update lagi.`,
          });
          return;
        }

        currentStep = 'mengunduh arsip kode dari GitHub';
        const commitMetaResp = await fetch(
          `https://api.github.com/repos/${gh.owner}/${gh.repo}/commits/HEAD`,
          {
            headers: {
              Accept: 'application/vnd.github+json',
              'User-Agent': 'Klinik-Wijaya-Updater',
            },
            signal: AbortSignal.timeout(7000),
          }
        ).catch(() => null);
        if (commitMetaResp && commitMetaResp.ok) {
          const commitJson = (await commitMetaResp.json()) as { sha?: string };
          if (typeof commitJson.sha === 'string') {
            appliedCommitSha = commitJson.sha.trim();
          }
        }

        let tarResp = await fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}/tarball`, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Klinik-Wijaya-Updater',
          },
          signal: AbortSignal.timeout(60000),
        });
        if (!tarResp.ok) {
          tarResp = await fetch(`https://codeload.github.com/${gh.owner}/${gh.repo}/tar.gz/HEAD`, {
            headers: { 'User-Agent': 'Klinik-Wijaya-Updater' },
            signal: AbortSignal.timeout(60000),
          });
        }
        if (!tarResp.ok) {
          if (tarResp.status === 404 || tarResp.status === 401 || tarResp.status === 403) {
            throw new Error(
              `Repositori GitHub mengembalikan HTTP ${tarResp.status}. Pastikan repositori bersifat Public (atau gunakan instalasi git clone untuk repo Private).`
            );
          }
          throw new Error(`Gagal mengunduh arsip kode dari GitHub (HTTP ${tarResp.status}).`);
        }

        const tarBuf = Buffer.from(await tarResp.arrayBuffer());
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-update-'));
        const tarFile = path.join(tmpBase, 'repo.tar.gz');
        const extractDir = path.join(tmpBase, 'src');
        fs.mkdirSync(extractDir, { recursive: true });
        try {
          currentStep = 'mengekstrak pembaruan kode';
          fs.writeFileSync(tarFile, tarBuf);
          await execFileAsync('tar', ['-xzf', tarFile, '-C', extractDir, '--strip-components=1'], {
            env: spawnEnv,
            timeout: 45000,
          });
          copyDirOverlay(extractDir, appRoot, true);
        } finally {
          fs.rmSync(tmpBase, { recursive: true, force: true });
        }
      }

      // Only run npm install when package.json changed or build tools are missing.
      // CRITICAL: Force NODE_ENV=development + --include=dev so npm NEVER prunes vite/esbuild when server runs in NODE_ENV=production!
      const nextPkgHash = sha256File(pkgJsonPath);
      const binExt = process.platform === 'win32' ? '.cmd' : '';
      const hasViteBin = fs.existsSync(path.join(appRoot, 'node_modules', '.bin', `vite${binExt}`));
      const hasEsbuildBin = fs.existsSync(
        path.join(appRoot, 'node_modules', '.bin', `esbuild${binExt}`)
      );

      if (!hasViteBin || !hasEsbuildBin || prevPkgHash !== nextPkgHash) {
        currentStep = 'memasang dependensi (npm install)';
        const npmInstallEnv: NodeJS.ProcessEnv = {
          ...spawnEnv,
          NODE_ENV: 'development',
        };
        try {
          await execFileAsync(
            npmBin,
            ['install', '--include=dev', '--no-audit', '--no-fund'],
            {
              cwd: appRoot,
              env: npmInstallEnv,
              timeout: 180000,
            }
          );
        } catch {
          await execFileAsync(
            npmBin,
            ['install', '--include=dev', '--legacy-peer-deps', '--no-audit', '--no-fund'],
            {
              cwd: appRoot,
              env: npmInstallEnv,
              timeout: 180000,
            }
          );
        }
      }

      currentStep = 'membangun ulang aplikasi (npm run build)';
      await execFileAsync(npmBin, ['run', 'build'], {
        cwd: appRoot,
        env: spawnEnv,
        timeout: 180000,
      });

      const newVersion = readInstalledAppVersion();
      writeLocalUpdateMeta({
        commitSha: appliedCommitSha || undefined,
        updatedAt: new Date().toISOString(),
        repoUrl: configuredUrl || undefined,
      });

      const willAutoRestart = process.env.NODE_ENV === 'production';
      res.json({
        ok: true,
        applied: true,
        restarting: willAutoRestart,
        installMode,
        version: newVersion,
        commitSha: appliedCommitSha ? appliedCommitSha.slice(0, 7) : undefined,
        safetySnapshot,
        message: willAutoRestart
          ? `Pembaruan v${newVersion}${appliedCommitSha ? ` (${appliedCommitSha.slice(0, 7)})` : ''} berhasil diunduh dan dikompilasi! Server sedang restart otomatis, tunggu beberapa detik hingga halaman dimuat ulang...`
          : `Pembaruan v${newVersion}${appliedCommitSha ? ` (${appliedCommitSha.slice(0, 7)})` : ''} berhasil diunduh dan dikompilasi.`,
      });

      if (willAutoRestart) {
        scheduleSelfRestart(appRoot);
      }
      return;
    } catch (err) {
      res.json({
        ok: true,
        applied: false,
        restarting: false,
        installMode,
        version: readInstalledAppVersion(),
        safetySnapshot,
        message: `Backup pengaman ${safetySnapshot.filename} sudah dibuat, namun pembaruan gagal pada tahap "${currentStep}": ${formatExecError(err)}. Jika server Anda masih menjalankan versi lama sebelum perbaikan ini, jalankan ./UPDATE_KLINIK_MINT.sh sekali di terminal.`,
      });
    }
  });

  app.post('/api/accounts', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const { username, password, fullName, role, accountType, poli, sipNumber, photoDataUrl } = req.body as {
      username?: string;
      password?: string;
      fullName?: string;
      role?: UserRole;
      accountType?: AccountType;
      poli?: string;
      sipNumber?: string;
      photoDataUrl?: string;
    };

    if (!username || username.trim().length < 3) {
      res.status(400).json({ error: 'Username minimal 3 karakter.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }
    if (!fullName || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
      return;
    }

    const normalized = username.trim().toLowerCase();
    if (db.accounts.some((a) => a.username === normalized)) {
      res.status(409).json({ error: 'Username sudah terdaftar.' });
      return;
    }

    const validPhoto = sanitizeImageDataUrl(photoDataUrl);
    const newAcc = createAccountRecord({
      username: normalized,
      password,
      fullName,
      role: role || 'dokter',
      accountType: role === 'server_admin' ? 'server' : accountType || 'client',
      poli: poli || 'Poli Umum',
      sipNumber,
      photoDataUrl: validPhoto && validPhoto.length > 0 ? validPhoto : undefined,
    });

    db.accounts.push(newAcc);
    saveDatabase(db);
    res.status(201).json(sanitizeAccount(newAcc));
  });

  app.patch('/api/accounts/:id', requireAuth, requireServerAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.accounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    const { active, photoDataUrl, fullName, poli, sipNumber } = req.body as {
      active?: boolean;
      photoDataUrl?: string;
      fullName?: string;
      poli?: string;
      sipNumber?: string;
    };
    if (db.accounts[idx].id === req.user?.sub && active === false) {
      res.status(400).json({ error: 'Tidak dapat menonaktifkan akun yang sedang aktif digunakan.' });
      return;
    }
    if (typeof active === 'boolean') {
      db.accounts[idx].active = active;
    }
    if (typeof fullName === 'string' && fullName.trim().length >= 2) {
      db.accounts[idx].fullName = fullName.trim();
    }
    if (typeof poli === 'string') {
      db.accounts[idx].poli = poli.trim();
    }
    if (typeof sipNumber === 'string') {
      db.accounts[idx].sipNumber = sipNumber.trim() || undefined;
    }
    if (photoDataUrl !== undefined) {
      const cleaned = sanitizeImageDataUrl(photoDataUrl);
      if (cleaned === undefined) {
        res.status(400).json({ error: 'Format foto harus JPEG/PNG/WebP maksimal 700KB.' });
        return;
      }
      db.accounts[idx].photoDataUrl = cleaned || undefined;
    }
    saveDatabase(db);
    res.json(sanitizeAccount(db.accounts[idx]));
  });

  app.put('/api/modules/:id/toggle', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const idx = db.modules.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Modul tidak ditemukan.' });
      return;
    }
    if (db.modules[idx].category === 'core') {
      res.status(400).json({ error: 'Modul inti tidak dapat dinonaktifkan.' });
      return;
    }
    db.modules[idx].enabled = !db.modules[idx].enabled;
    db.settings.enabledModules = db.modules.filter((m) => m.enabled).map((m) => m.id);
    saveDatabase(db);
    broadcastEvent('modules:updated', db.modules);
    res.json(db.modules);
  });

  // =========================================================================
  // MODUL APOTEK, BMHP & PENJUALAN LANGSUNG TANPA DOKTER
  // =========================================================================
  app.post('/api/pharmacy/items', requireAuth, (req, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<InventoryItem>;
    if (!body.namaObat || body.namaObat.trim().length < 2) {
      res.status(400).json({ error: 'Nama obat atau BMHP wajib diisi.' });
      return;
    }
    const jenisItem = body.jenisItem === 'bmhp' ? 'bmhp' : 'obat';
    const item: InventoryItem = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      kodeObat:
        body.kodeObat?.trim() ||
        `${jenisItem === 'bmhp' ? 'BMHP' : 'OBT'}-${String(db.inventory.length + 1).padStart(3, '0')}`,
      namaObat: body.namaObat.trim(),
      jenisItem,
      kategori: body.kategori?.trim() || (jenisItem === 'bmhp' ? 'BMHP & Alkes Habis Pakai' : 'Umum'),
      satuan: body.satuan?.trim() || (jenisItem === 'bmhp' ? 'Pcs' : 'Tablet'),
      stok: Math.max(0, Number(body.stok) || 0),
      stokMinimal: Math.max(0, Number(body.stokMinimal) || 20),
      hargaSatuan: Math.max(0, Number(body.hargaSatuan) || 0),
      batchNo: body.batchNo?.trim() || '-',
      expiredDate: body.expiredDate || '2027-12-31',
      updatedAt: new Date().toISOString(),
    };
    db.inventory.unshift(item);
    saveDatabase(db);
    broadcastEvent('inventory:updated', db.inventory);
    res.status(201).json(item);
  });

  app.patch('/api/pharmacy/items/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.inventory.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item obat / BMHP tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<InventoryItem> & { addStock?: number };
    const current = db.inventory[idx];
    const nextStock =
      typeof body.addStock === 'number'
        ? Math.max(0, current.stok + body.addStock)
        : typeof body.stok === 'number'
        ? Math.max(0, body.stok)
        : current.stok;

    const updated: InventoryItem = {
      ...current,
      namaObat: body.namaObat?.trim() || current.namaObat,
      jenisItem: body.jenisItem === 'bmhp' || body.jenisItem === 'obat' ? body.jenisItem : current.jenisItem,
      kategori: body.kategori?.trim() || current.kategori,
      satuan: body.satuan?.trim() || current.satuan,
      stok: nextStock,
      hargaSatuan:
        typeof body.hargaSatuan === 'number'
          ? Math.max(0, body.hargaSatuan)
          : current.hargaSatuan,
      stokMinimal:
        typeof body.stokMinimal === 'number'
          ? Math.max(0, body.stokMinimal)
          : current.stokMinimal,
      expiredDate: body.expiredDate || current.expiredDate,
      batchNo: body.batchNo || current.batchNo,
      updatedAt: new Date().toISOString(),
    };
    db.inventory[idx] = updated;
    saveDatabase(db);
    broadcastEvent('inventory:updated', db.inventory);
    res.json(updated);
  });

  app.post('/api/pharmacy/import', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      mode?: 'update_price_add_stock' | 'update_price_set_stock' | 'skip';
      returnList?: boolean;
      rows?: Array<Partial<InventoryItem>>;
    };
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris data obat atau BMHP untuk diimpor.' });
      return;
    }

    const mode =
      body.mode === 'update_price_set_stock' || body.mode === 'skip'
        ? body.mode
        : 'update_price_add_stock';
    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    const existingCodeSet = new Set(db.inventory.map((i) => i.kodeObat.trim().toLowerCase()));
    let nextSeq = db.inventory.length + 1;
    const nowIso = new Date().toISOString();

    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i];
      const namaObat = typeof raw?.namaObat === 'string' ? raw.namaObat.trim() : '';
      if (namaObat.length < 2) {
        errors.push(`Baris ${i + 1}: Nama obat/BMHP wajib diisi (minimal 2 karakter).`);
        continue;
      }

      const rawKode = typeof raw.kodeObat === 'string' ? raw.kodeObat.trim() : '';
      const jenisItem: 'obat' | 'bmhp' = raw.jenisItem === 'bmhp' ? 'bmhp' : 'obat';
      const kategori =
        typeof raw.kategori === 'string' && raw.kategori.trim()
          ? raw.kategori.trim()
          : jenisItem === 'bmhp'
          ? 'BMHP & Alkes Habis Pakai'
          : 'Umum';
      const satuan =
        typeof raw.satuan === 'string' && raw.satuan.trim()
          ? raw.satuan.trim()
          : jenisItem === 'bmhp'
          ? 'Pcs'
          : 'Tablet';
      const stok = Math.max(0, Math.round(Number(raw.stok) || 0));
      const hasMinStock = raw.stokMinimal !== undefined && raw.stokMinimal !== null && !Number.isNaN(Number(raw.stokMinimal));
      const stokMinimal = hasMinStock ? Math.max(0, Math.round(Number(raw.stokMinimal))) : 20;
      const hasHarga = raw.hargaSatuan !== undefined && raw.hargaSatuan !== null && !Number.isNaN(Number(raw.hargaSatuan));
      const hargaSatuan = hasHarga ? Math.max(0, Math.round(Number(raw.hargaSatuan))) : 0;
      const batchNo =
        typeof raw.batchNo === 'string' && raw.batchNo.trim() ? raw.batchNo.trim() : '-';
      const expiredDate =
        typeof raw.expiredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.expiredDate.trim())
          ? raw.expiredDate.trim()
          : '2027-12-31';

      const matchIdx = db.inventory.findIndex(
        (item) =>
          (rawKode && item.kodeObat.trim().toLowerCase() === rawKode.toLowerCase()) ||
          item.namaObat.trim().toLowerCase() === namaObat.toLowerCase()
      );

      if (matchIdx !== -1) {
        if (mode === 'skip') {
          skippedCount += 1;
          continue;
        }
        const current = db.inventory[matchIdx];
        const nextStock =
          mode === 'update_price_set_stock' ? stok : Math.max(0, current.stok + stok);
        db.inventory[matchIdx] = {
          ...current,
          namaObat,
          jenisItem: raw.jenisItem === 'bmhp' || raw.jenisItem === 'obat' ? raw.jenisItem : current.jenisItem,
          kategori: typeof raw.kategori === 'string' && raw.kategori.trim() ? raw.kategori.trim() : current.kategori,
          satuan: typeof raw.satuan === 'string' && raw.satuan.trim() ? raw.satuan.trim() : current.satuan,
          stok: nextStock,
          stokMinimal: hasMinStock ? stokMinimal : current.stokMinimal,
          hargaSatuan: hasHarga ? hargaSatuan : current.hargaSatuan,
          batchNo: batchNo !== '-' ? batchNo : current.batchNo,
          expiredDate:
            typeof raw.expiredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.expiredDate.trim())
              ? raw.expiredDate.trim()
              : current.expiredDate,
          updatedAt: nowIso,
        };
        updatedCount += 1;
        continue;
      }

      let kodeObat = rawKode;
      while (!kodeObat || existingCodeSet.has(kodeObat.toLowerCase())) {
        kodeObat = `${jenisItem === 'bmhp' ? 'BMHP' : 'OBT'}-${String(nextSeq).padStart(3, '0')}`;
        nextSeq += 1;
      }
      existingCodeSet.add(kodeObat.toLowerCase());

      const item: InventoryItem = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        kodeObat,
        namaObat,
        jenisItem,
        kategori,
        satuan,
        stok,
        stokMinimal,
        hargaSatuan,
        batchNo,
        expiredDate,
        updatedAt: nowIso,
      };
      db.inventory.unshift(item);
      insertedCount += 1;
    }

    saveDatabase(db);
    broadcastEvent('inventory:updated', db.inventory);
    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      errors,
      inventory: body.returnList === false ? [] : db.inventory,
    });
  });

  app.post('/api/pharmacy/dispense/:recordId', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const recIdx = db.records.findIndex((r) => r.id === req.params.recordId);
    if (recIdx === -1) {
      res.status(404).json({ error: 'Rekam medis resep tidak ditemukan.' });
      return;
    }
    const record = db.records[recIdx];
    if (record.dispenseStatus === 'diserahkan') {
      res.status(400).json({ error: 'Resep ini sudah diserahkan sebelumnya.' });
      return;
    }

    const now = new Date().toISOString();
    for (const rx of record.prescriptions) {
      const invIdx = db.inventory.findIndex(
        (i) => i.namaObat.toLowerCase() === rx.drugName.trim().toLowerCase()
      );
      if (invIdx !== -1) {
        db.inventory[invIdx] = {
          ...db.inventory[invIdx],
          stok: Math.max(0, db.inventory[invIdx].stok - (Number(rx.quantity) || 0)),
          updatedAt: now,
        };
      }
    }

    const updatedRecord: MedicalRecord = {
      ...record,
      dispenseStatus: 'diserahkan',
      dispensedAt: now,
      dispensedBy: req.user?.fullName || 'Petugas Apotek',
      updatedAt: now,
    };
    db.records[recIdx] = updatedRecord;
    saveDatabase(db);
    broadcastEvent('record:saved', updatedRecord);
    broadcastEvent('inventory:updated', db.inventory);
    res.json({ record: updatedRecord, inventory: db.inventory });
  });

  app.post('/api/pharmacy/direct-sale', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      buyerName?: string;
      buyerPhone?: string;
      patientId?: string;
      items?: Array<{ inventoryId?: string; qty?: number }>;
      diskon?: number;
      metodeBayar?: 'Tunai' | 'QRIS' | 'Transfer Bank';
      catatan?: string;
    };

    const linkedPatient = body.patientId
      ? db.patients.find((p) => p.id === body.patientId)
      : undefined;
    const buyerName = (body.buyerName || linkedPatient?.fullName || '').trim();
    if (buyerName.length < 2) {
      res.status(400).json({ error: 'Nama pembeli atau pasien wajib diisi (min. 2 karakter).' });
      return;
    }

    const requested = Array.isArray(body.items) ? body.items : [];
    if (requested.length === 0) {
      res.status(400).json({ error: 'Pilih minimal 1 item obat atau BMHP untuk dijual.' });
      return;
    }

    const aggregated = new Map<string, number>();
    for (const row of requested) {
      if (!row?.inventoryId) continue;
      const qty = Math.floor(Number(row.qty) || 0);
      if (qty <= 0) {
        res.status(400).json({ error: 'Jumlah pembelian setiap item harus minimal 1.' });
        return;
      }
      aggregated.set(row.inventoryId, (aggregated.get(row.inventoryId) || 0) + qty);
    }

    if (aggregated.size === 0) {
      res.status(400).json({ error: 'Item pembelian tidak valid.' });
      return;
    }

    const saleItems: DirectPharmacySaleItem[] = [];
    for (const [invId, qty] of aggregated.entries()) {
      const inv = db.inventory.find((i) => i.id === invId);
      if (!inv) {
        res.status(404).json({ error: `Item inventori (${invId}) tidak ditemukan.` });
        return;
      }
      if (inv.stok < qty) {
        res.status(400).json({
          error: `Stok ${inv.namaObat} tidak mencukupi (tersedia ${inv.stok} ${inv.satuan}, diminta ${qty}).`,
        });
        return;
      }
      saleItems.push({
        inventoryId: inv.id,
        kodeObat: inv.kodeObat,
        namaItem: inv.namaObat,
        jenisItem: inv.jenisItem === 'bmhp' ? 'bmhp' : 'obat',
        satuan: inv.satuan,
        qty,
        hargaSatuan: inv.hargaSatuan,
        subtotal: qty * inv.hargaSatuan,
      });
    }

    const now = new Date().toISOString();
    for (const si of saleItems) {
      const invIdx = db.inventory.findIndex((i) => i.id === si.inventoryId);
      if (invIdx !== -1) {
        db.inventory[invIdx] = {
          ...db.inventory[invIdx],
          stok: Math.max(0, db.inventory[invIdx].stok - si.qty),
          updatedAt: now,
        };
      }
    }

    const grossTotal = saleItems.reduce((sum, item) => sum + item.subtotal, 0);
    const diskon = Math.max(0, Math.min(grossTotal, Math.round(Number(body.diskon) || 0)));
    const totalBayar = Math.max(0, grossTotal - diskon);
    const metodeBayar =
      body.metodeBayar === 'QRIS' || body.metodeBayar === 'Transfer Bank'
        ? body.metodeBayar
        : 'Tunai';

    const sale: DirectPharmacySale = {
      id: `ds-${crypto.randomUUID().slice(0, 8)}`,
      noStruk: `APT-${new Date().getFullYear()}-${String((db.directSales?.length || 0) + 1).padStart(4, '0')}`,
      buyerName,
      buyerPhone: body.buyerPhone?.trim() || linkedPatient?.phone || undefined,
      patientId: linkedPatient?.id,
      patientNoRm: linkedPatient?.noRm,
      items: saleItems,
      subtotal: grossTotal,
      diskon,
      totalBayar,
      metodeBayar,
      catatan: body.catatan?.trim() || 'Pembelian langsung obat/BMHP tanpa pemeriksaan dokter',
      petugas: req.user?.fullName || 'Petugas Apotek',
      createdAt: now,
    };

    const invoice: BillingInvoice = {
      id: `inv-bill-${crypto.randomUUID().slice(0, 8)}`,
      noKwitansi: `KW-APT-${new Date().getFullYear()}-${String(db.invoices.length + 1).padStart(3, '0')}`,
      patientId: linkedPatient?.id || 'walkin-pharmacy',
      patientName: `${buyerName} (Beli Langsung)`,
      noRm: linkedPatient?.noRm || 'NON-RM',
      penjamin: 'Umum',
      items: saleItems.map((si) => ({
        id: `bi-${crypto.randomUUID().slice(0, 6)}`,
        kategori: 'Obat',
        deskripsi: `${si.namaItem} [${si.jenisItem === 'bmhp' ? 'BMHP' : 'Obat'}] (${si.qty} ${si.satuan})`,
        qty: si.qty,
        hargaSatuan: si.hargaSatuan,
        subtotal: si.subtotal,
      })),
      diskon,
      totalTagihan: totalBayar,
      metodeBayar,
      status: 'lunas',
      createdAt: now,
      paidAt: now,
      cashierName: req.user?.fullName || 'Petugas Apotek',
    };
    sale.invoiceId = invoice.id;
    if (!db.directSales) db.directSales = [];
    db.directSales.unshift(sale);
    db.invoices.unshift(invoice);

    let accountingAdded = false;
    if (db.settings.featureFlags?.enableAutoAccountingSync !== false) {
      const accEntry: AccountingEntry = {
        id: `acc-ent-${crypto.randomUUID().slice(0, 8)}`,
        tanggal: now.slice(0, 10),
        tipe: 'pemasukan',
        kategori: 'Layanan Klinik',
        deskripsi: `Penjualan Langsung Apotek ${sale.noStruk} — ${sale.buyerName}`,
        referensiId: invoice.id,
        nominal: totalBayar,
        metode: metodeBayar,
        petugas: sale.petugas,
        createdAt: now,
      };
      db.accountingEntries.unshift(accEntry);
      accountingAdded = true;
    }

    saveDatabase(db);
    broadcastEvent('inventory:updated', db.inventory);
    broadcastEvent('direct-sales:updated', db.directSales);
    broadcastEvent('invoices:updated', db.invoices);
    if (accountingAdded) {
      broadcastEvent('accounting:updated', {
        accountingEntries: db.accountingEntries,
        taxSettings: db.taxSettings,
      });
    }
    broadcastEvent('analytics:refresh', computeAnalytics(db));

    res.status(201).json({
      sale,
      inventory: db.inventory,
      invoice,
    });
  });

  // =========================================================================
  // MODUL LABORATORIUM SEDERHANA (LIS)
  // =========================================================================
  app.post('/api/lab/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      patientId?: string;
      panelName?: string;
      totalHarga?: number;
      results?: LabResultRow[];
      notes?: string;
      completed?: boolean;
    };
    const patient = db.patients.find((p) => p.id === body.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const results = Array.isArray(body.results) ? body.results : [];
    const computedHarga =
      typeof body.totalHarga === 'number'
        ? Math.max(0, body.totalHarga)
        : results.reduce((sum, r) => sum + (Number(r.harga) || 0), 0);
    const now = new Date().toISOString();
    const order: LabOrder = {
      id: `lab-${crypto.randomUUID().slice(0, 8)}`,
      noLab: `LAB-${new Date().getFullYear()}-${String(db.labOrders.length + 1).padStart(3, '0')}`,
      patientId: patient.id,
      patientName: patient.fullName,
      noRm: patient.noRm,
      doctorName: req.user?.fullName || 'Petugas Lab',
      panelName: (body.panelName || results.map((r) => r.parameter).join(', ') || 'Pemeriksaan Laboratorium').trim(),
      totalHarga: computedHarga,
      status: body.completed ? 'selesai' : 'menunggu',
      results,
      notes: (body.notes || '').trim(),
      orderedAt: now,
      completedAt: body.completed ? now : undefined,
    };
    db.labOrders.unshift(order);
    saveDatabase(db);
    broadcastEvent('lab:updated', db.labOrders);
    res.status(201).json(order);
  });

  app.put('/api/lab/orders/:id/results', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.labOrders.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Order laboratorium tidak ditemukan.' });
      return;
    }
    const body = req.body as { results?: LabResultRow[]; notes?: string };
    const updated: LabOrder = {
      ...db.labOrders[idx],
      results: Array.isArray(body.results) ? body.results : db.labOrders[idx].results,
      notes: body.notes !== undefined ? body.notes.trim() : db.labOrders[idx].notes,
      status: 'selesai',
      completedAt: new Date().toISOString(),
    };
    db.labOrders[idx] = updated;
    saveDatabase(db);
    broadcastEvent('lab:updated', db.labOrders);
    res.json(updated);
  });

  // =========================================================================
  // MODUL KASIR & TAGIHAN PASIEN
  // =========================================================================
  app.post('/api/billing/invoices', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      patientId?: string;
      penjamin?: 'Umum' | 'BPJS Kesehatan' | 'Asuransi';
      items?: InvoiceLineItem[];
      diskon?: number;
      metodeBayar?: 'Tunai' | 'QRIS' | 'Transfer Bank' | 'Klaim BPJS';
      markPaid?: boolean;
    };
    const patient = db.patients.find((p) => p.id === body.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const items = Array.isArray(body.items) ? body.items : [];
    const gross = items.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);
    const diskon = Math.max(0, Number(body.diskon) || 0);
    const totalTagihan = Math.max(0, gross - diskon);
    const now = new Date().toISOString();

    const invoice: BillingInvoice = {
      id: `inv-bill-${crypto.randomUUID().slice(0, 8)}`,
      noKwitansi: `KW-INV-${new Date().getFullYear()}-${String(db.invoices.length + 1).padStart(3, '0')}`,
      patientId: patient.id,
      patientName: patient.fullName,
      noRm: patient.noRm,
      penjamin: body.penjamin || 'Umum',
      items,
      diskon,
      totalTagihan,
      metodeBayar: body.metodeBayar || 'Tunai',
      status: body.markPaid ? 'lunas' : 'belum_lunas',
      createdAt: now,
      paidAt: body.markPaid ? now : undefined,
      cashierName: req.user?.fullName || 'Kasir Klinik',
    };
    db.invoices.unshift(invoice);
    saveDatabase(db);
    broadcastEvent('invoices:updated', db.invoices);
    res.status(201).json(invoice);
  });

  app.patch('/api/billing/invoices/:id/pay', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
      return;
    }
    const { metodeBayar } = req.body as {
      metodeBayar?: 'Tunai' | 'QRIS' | 'Transfer Bank' | 'Klaim BPJS';
    };
    const updated: BillingInvoice = {
      ...db.invoices[idx],
      metodeBayar: metodeBayar || db.invoices[idx].metodeBayar,
      status: 'lunas',
      paidAt: new Date().toISOString(),
      cashierName: req.user?.fullName || 'Kasir Klinik',
    };
    db.invoices[idx] = updated;
    saveDatabase(db);
    broadcastEvent('invoices:updated', db.invoices);
    res.json(updated);
  });

  // =========================================================================
  // MODUL RAWAT INAP (KAMAR, ADMISI, CPPT, PEMULANGAN)
  // =========================================================================
  app.post('/api/inpatient/admit', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      patientId?: string;
      bedId?: string;
      dokterDpjp?: string;
      diagnosisMasuk?: string;
      initialVitals?: string;
      initialNote?: string;
      initialInstruction?: string;
    };
    const patient = db.patients.find((p) => p.id === body.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const bedIdx = db.beds.findIndex((b) => b.id === body.bedId);
    if (bedIdx === -1 || db.beds[bedIdx].status !== 'tersedia') {
      res.status(400).json({ error: 'Tempat tidur tidak tersedia untuk admisi.' });
      return;
    }
    const now = new Date().toISOString();
    const bed = db.beds[bedIdx];
    const admission: InpatientAdmission = {
      id: `adm-${crypto.randomUUID().slice(0, 8)}`,
      noRegRanap: `RI-${new Date().getFullYear()}-${String(db.admissions.length + 1).padStart(4, '0')}`,
      patientId: patient.id,
      patientName: patient.fullName,
      noRm: patient.noRm,
      bedId: bed.id,
      namaKamar: bed.namaKamar,
      tarifPerHari: bed.tarifPerHari,
      dokterDpjp: body.dokterDpjp?.trim() || req.user?.fullName || 'Dokter DPJP',
      diagnosisMasuk: (body.diagnosisMasuk || 'Observasi Rawat Inap').trim(),
      admittedAt: now,
      status: 'dirawat',
      cpptNotes: [
        {
          id: `cppt-${crypto.randomUUID().slice(0, 6)}`,
          waktu: now,
          petugas: req.user?.fullName || 'Dokter Jaga',
          peran: req.user?.role === 'perawat' ? 'Perawat' : 'Dokter DPJP',
          soapS: body.initialNote?.trim() || 'Pasien masuk ruang rawat inap untuk observasi & terapi lanjutan.',
          soapO: body.initialVitals?.trim() || 'TD 120/80 mmHg · N 80 · S 36.7°C · SpO2 98%',
          soapA: (body.diagnosisMasuk || 'Observasi Rawat Inap').trim(),
          soapP: body.initialInstruction?.trim() || 'Observasi tanda vital tiap 4 jam.',
          vitalsSummary: body.initialVitals?.trim() || 'TD 120/80 mmHg · N 80 · S 36.7°C',
          catatan: body.initialNote?.trim() || 'Pasien masuk ruang rawat inap dalam pengawasan.',
          instruksi: body.initialInstruction?.trim() || 'Observasi tanda vital tiap 4 jam.',
        },
      ],
      marLogs: [],
      monitoringLogs: [],
    };
    db.beds[bedIdx] = {
      ...bed,
      status: 'terisi',
      currentAdmissionId: admission.id,
    };
    db.admissions.unshift(admission);
    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    res.status(201).json({ admission, beds: db.beds });
  });

  app.post('/api/inpatient/admissions/:id/cppt', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.admissions.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data rawat inap tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<CpptNote>;
    const note: CpptNote = {
      id: `cppt-${crypto.randomUUID().slice(0, 6)}`,
      waktu: new Date().toISOString(),
      petugas: req.user?.fullName || 'Petugas Medis',
      peran: body.peran?.trim() || (req.user?.role === 'perawat' ? 'Perawat' : 'Dokter DPJP'),
      soapS: body.soapS?.trim() || '',
      soapO: body.soapO?.trim() || '',
      soapA: body.soapA?.trim() || '',
      soapP: body.soapP?.trim() || '',
      vitalsSummary: (body.vitalsSummary || body.soapO || '').trim(),
      catatan: (body.catatan || body.soapS || '').trim(),
      instruksi: (body.instruksi || body.soapP || '').trim(),
    };
    db.admissions[idx].cpptNotes.unshift(note);
    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    res.status(201).json(db.admissions[idx]);
  });

  app.post('/api/inpatient/admissions/:id/schedules', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.admissions.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data rawat inap tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<InpatientMedicationSchedule>;
    if (!body.namaObat || body.namaObat.trim().length < 2) {
      res.status(400).json({ error: 'Nama obat jadwal rutin wajib diisi.' });
      return;
    }
    const jamJadwal = Array.isArray(body.jamJadwal)
      ? body.jamJadwal.map((j) => String(j).trim()).filter(Boolean).slice(0, 6)
      : ['06:00', '14:00', '22:00'];
    const schedule: InpatientMedicationSchedule = {
      id: `sched-${crypto.randomUUID().slice(0, 6)}`,
      namaObat: body.namaObat.trim(),
      dosis: (body.dosis || '1 Dosis').trim(),
      rute: body.rute || 'Oral (PO)',
      frekuensiLabel: (body.frekuensiLabel || `${jamJadwal.length}x1 hari`).trim(),
      jamJadwal: jamJadwal.length > 0 ? jamJadwal : ['07:00'],
      catatanInstruksi: body.catatanInstruksi?.trim() || undefined,
      aktif: body.aktif !== false,
      dibuatOleh: req.user?.fullName || 'Dokter/Perawat Jaga',
      createdAt: new Date().toISOString(),
    };
    if (!db.admissions[idx].medicationSchedules) {
      db.admissions[idx].medicationSchedules = [];
    }
    db.admissions[idx].medicationSchedules!.unshift(schedule);
    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    res.status(201).json(db.admissions[idx]);
  });

  app.patch('/api/inpatient/admissions/:id/schedules/:schedId', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.admissions.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data rawat inap tidak ditemukan.' });
      return;
    }
    const schedules = db.admissions[idx].medicationSchedules || [];
    const sIdx = schedules.findIndex((s) => s.id === req.params.schedId);
    if (sIdx === -1) {
      res.status(404).json({ error: 'Jadwal obat tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<InpatientMedicationSchedule>;
    schedules[sIdx] = {
      ...schedules[sIdx],
      ...(typeof body.aktif === 'boolean' ? { aktif: body.aktif } : {}),
      ...(body.dosis ? { dosis: body.dosis.trim() } : {}),
      ...(body.frekuensiLabel ? { frekuensiLabel: body.frekuensiLabel.trim() } : {}),
      ...(Array.isArray(body.jamJadwal) && body.jamJadwal.length > 0
        ? { jamJadwal: body.jamJadwal.map((j) => String(j).trim()).filter(Boolean).slice(0, 6) }
        : {}),
      ...(body.catatanInstruksi !== undefined
        ? { catatanInstruksi: body.catatanInstruksi?.trim() || undefined }
        : {}),
    };
    db.admissions[idx].medicationSchedules = schedules;
    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    res.json(db.admissions[idx]);
  });

  app.post('/api/inpatient/admissions/:id/mar', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.admissions.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data rawat inap tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<InpatientMedicationLog> & { potongStokApotek?: boolean };
    if (!body.namaObat || body.namaObat.trim().length < 2) {
      res.status(400).json({ error: 'Nama obat wajib diisi.' });
      return;
    }
    const now = new Date().toISOString();
    const log: InpatientMedicationLog = {
      id: `mar-${crypto.randomUUID().slice(0, 6)}`,
      scheduleId: body.scheduleId?.trim() || undefined,
      waktuPemberian: now,
      jadwalSlot: body.jadwalSlot || 'Pagi (06-11)',
      namaObat: body.namaObat.trim(),
      dosis: (body.dosis || '1 Dosis').trim(),
      rute: body.rute || 'Oral (PO)',
      pemberi: req.user?.fullName || 'Perawat Jaga',
      status: body.status || 'Diberikan',
      catatan: body.catatan?.trim() || undefined,
    };
    if (!db.admissions[idx].marLogs) db.admissions[idx].marLogs = [];
    db.admissions[idx].marLogs.unshift(log);

    if (body.potongStokApotek && log.status === 'Diberikan') {
      const invIdx = db.inventory.findIndex(
        (i) => i.namaObat.toLowerCase() === log.namaObat.toLowerCase()
      );
      if (invIdx !== -1) {
        db.inventory[invIdx] = {
          ...db.inventory[invIdx],
          stok: Math.max(0, db.inventory[invIdx].stok - 1),
          updatedAt: now,
        };
        broadcastEvent('inventory:updated', db.inventory);
      }
    }

    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    res.status(201).json(db.admissions[idx]);
  });

  app.post('/api/inpatient/admissions/:id/monitoring', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.admissions.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data rawat inap tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<InpatientMonitoringEntry>;
    const entry: InpatientMonitoringEntry = {
      id: `mon-${crypto.randomUUID().slice(0, 6)}`,
      waktu: new Date().toISOString(),
      petugas: req.user?.fullName || 'Perawat Jaga',
      tekananDarah: (body.tekananDarah || '120/80').trim(),
      nadi: Number(body.nadi) || 80,
      suhu: Number(body.suhu) || 36.6,
      spo2: Number(body.spo2) || 98,
      cairanInfus: (body.cairanInfus || '-').trim(),
      intakeMl: Math.max(0, Number(body.intakeMl) || 0),
      outputUrineMl: Math.max(0, Number(body.outputUrineMl) || 0),
      dietNutrisi: (body.dietNutrisi || 'Diet Biasa TKTP').trim(),
      catatanKeperawatan: (body.catatanKeperawatan || '').trim(),
    };
    if (!db.admissions[idx].monitoringLogs) db.admissions[idx].monitoringLogs = [];
    db.admissions[idx].monitoringLogs.unshift(entry);
    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    res.status(201).json(db.admissions[idx]);
  });

  app.post('/api/inpatient/admissions/:id/discharge', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const idx = db.admissions.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data rawat inap tidak ditemukan.' });
      return;
    }
    const adm = db.admissions[idx];
    if (adm.status === 'pulang') {
      res.status(400).json({ error: 'Pasien sudah dipulangkan.' });
      return;
    }
    const body = (req.body || {}) as { resumePulang?: string };
    const now = new Date().toISOString();
    const days = Math.max(
      1,
      Math.ceil((Date.now() - new Date(adm.admittedAt).getTime()) / (1000 * 60 * 60 * 24))
    );
    const updatedAdm: InpatientAdmission = {
      ...adm,
      status: 'pulang',
      dischargedAt: now,
      resumePulang: body.resumePulang?.trim() || adm.resumePulang,
    };
    db.admissions[idx] = updatedAdm;

    const bedIdx = db.beds.findIndex((b) => b.id === adm.bedId);
    if (bedIdx !== -1) {
      db.beds[bedIdx] = {
        ...db.beds[bedIdx],
        status: 'pembersihan',
        currentAdmissionId: undefined,
      };
    }

    // Create draft invoice in Kasir for inpatient stay
    const roomSubtotal = days * adm.tarifPerHari;
    const invoice: BillingInvoice = {
      id: `inv-bill-${crypto.randomUUID().slice(0, 8)}`,
      noKwitansi: `KW-INV-${new Date().getFullYear()}-${String(db.invoices.length + 1).padStart(3, '0')}`,
      patientId: adm.patientId,
      patientName: adm.patientName,
      noRm: adm.noRm,
      penjamin: 'Umum',
      items: [
        {
          id: `bi-${crypto.randomUUID().slice(0, 6)}`,
          kategori: 'Kamar Rawat',
          deskripsi: `${adm.namaKamar} (${days} hari)`,
          qty: days,
          hargaSatuan: adm.tarifPerHari,
          subtotal: roomSubtotal,
        },
      ],
      diskon: 0,
      totalTagihan: roomSubtotal,
      metodeBayar: 'Tunai',
      status: 'belum_lunas',
      createdAt: now,
      cashierName: req.user?.fullName || 'Kasir',
    };
    db.invoices.unshift(invoice);

    saveDatabase(db);
    broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    broadcastEvent('invoices:updated', db.invoices);
    res.json({ admission: updatedAdm, beds: db.beds, invoice });
  });

  app.patch('/api/inpatient/beds/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.beds.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Kamar tidak ditemukan.' });
      return;
    }
    const { status } = req.body as { status?: 'tersedia' | 'pembersihan' };
    if (status === 'tersedia' || status === 'pembersihan') {
      db.beds[idx] = { ...db.beds[idx], status };
      saveDatabase(db);
      broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    }
    res.json(db.beds[idx]);
  });

  // =========================================================================
  // MODUL SDM (TENAGA MEDIS & NON-MEDIS) + JASA HARIAN
  // =========================================================================
  app.post('/api/staff/members', requireAuth, (req, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<StaffMember>;
    if (!body.nama || body.nama.trim().length < 2) {
      res.status(400).json({ error: 'Nama tenaga medis / non-medis wajib diisi.' });
      return;
    }
    let validPhoto: string | undefined;
    if (body.photoDataUrl !== undefined) {
      const cleaned = sanitizeImageDataUrl(body.photoDataUrl);
      if (cleaned === undefined) {
        res.status(400).json({ error: 'Format foto harus JPEG/PNG/WebP maksimal 700KB.' });
        return;
      }
      validPhoto = cleaned || undefined;
    }
    const kategori: StaffCategory = body.kategori === 'non_medis' ? 'non_medis' : 'medis';
    const prefix = kategori === 'medis' ? 'MED' : 'NMD';
    const count = db.staffMembers.filter((s) => s.kategori === kategori).length + 1;
    const member: StaffMember = {
      id: `stf-${crypto.randomUUID().slice(0, 8)}`,
      kodePegawai: body.kodePegawai?.trim() || `${prefix}-${String(count).padStart(3, '0')}`,
      nama: body.nama.trim(),
      kategori,
      profesi: (body.profesi || (kategori === 'medis' ? 'Dokter Umum' : 'Administrasi')).trim(),
      sipOrStr: body.sipOrStr?.trim() || undefined,
      noHp: (body.noHp || '-').trim(),
      photoDataUrl: validPhoto,
      jasaHarian: Math.max(0, Number(body.jasaHarian) || 0),
      jasaPerTindakan: Math.max(0, Number(body.jasaPerTindakan) || 0),
      aktif: true,
      createdAt: new Date().toISOString(),
    };
    db.staffMembers.unshift(member);
    saveDatabase(db);
    broadcastEvent('staff:updated', { staffMembers: db.staffMembers, staffFeeLogs: db.staffFeeLogs });
    res.status(201).json(member);
  });

  app.patch('/api/staff/members/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.staffMembers.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<StaffMember>;
    let nextPhotoPatch: { photoDataUrl?: string } = {};
    if (body.photoDataUrl !== undefined) {
      const cleaned = sanitizeImageDataUrl(body.photoDataUrl);
      if (cleaned === undefined) {
        res.status(400).json({ error: 'Format foto harus JPEG/PNG/WebP maksimal 700KB.' });
        return;
      }
      nextPhotoPatch = { photoDataUrl: cleaned || undefined };
    }
    const updated: StaffMember = {
      ...db.staffMembers[idx],
      ...(body.nama !== undefined ? { nama: body.nama.trim() } : {}),
      ...(body.kategori === 'medis' || body.kategori === 'non_medis' ? { kategori: body.kategori } : {}),
      ...(body.profesi !== undefined ? { profesi: body.profesi.trim() } : {}),
      ...(body.sipOrStr !== undefined ? { sipOrStr: body.sipOrStr.trim() || undefined } : {}),
      ...(body.noHp !== undefined ? { noHp: body.noHp.trim() } : {}),
      ...(typeof body.jasaHarian === 'number' ? { jasaHarian: Math.max(0, body.jasaHarian) } : {}),
      ...(typeof body.jasaPerTindakan === 'number'
        ? { jasaPerTindakan: Math.max(0, body.jasaPerTindakan) }
        : {}),
      ...(typeof body.aktif === 'boolean' ? { aktif: body.aktif } : {}),
      ...nextPhotoPatch,
    };
    db.staffMembers[idx] = updated;
    saveDatabase(db);
    broadcastEvent('staff:updated', { staffMembers: db.staffMembers, staffFeeLogs: db.staffFeeLogs });
    res.json(updated);
  });

  app.delete('/api/staff/members/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.staffMembers.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data dokter / karyawan tidak ditemukan.' });
      return;
    }
    const [removed] = db.staffMembers.splice(idx, 1);
    saveDatabase(db);
    broadcastEvent('staff:updated', { staffMembers: db.staffMembers, staffFeeLogs: db.staffFeeLogs });
    res.json({ deletedId: removed.id });
  });

  // =========================================================================
  // AI POSTER PROMO STATUS WHATSAPP (MENGGABUNGKAN FOTO STAF BERTUGAS)
  // =========================================================================
  app.post('/api/ai/promo-poster', requireAuth, async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        error:
          'GEMINI_API_KEY belum tersedia di server. Silakan konfirmasi penggunaan Gemini API berbayar agar AI dapat membuat poster promo Status WA.',
      });
      return;
    }

    const db = loadDatabase();
    const body = req.body as {
      staffIds?: string[];
      aspectRatio?: '9:16' | '3:4' | '1:1';
      headline?: string;
      promoNotes?: string;
      operatingHours?: string;
      contactInfo?: string;
    };

    const staffIds = Array.isArray(body.staffIds) ? body.staffIds.slice(0, 6) : [];
    if (staffIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal 1 staf yang sedang bertugas.' });
      return;
    }

    const selectedStaff = staffIds
      .map((id) => db.staffMembers.find((s) => s.id === id))
      .filter((s): s is StaffMember => Boolean(s));

    if (selectedStaff.length === 0) {
      res.status(400).json({ error: 'Data staf yang dipilih tidak ditemukan.' });
      return;
    }

    const aspectRatio: '9:16' | '3:4' | '1:1' =
      body.aspectRatio === '3:4' || body.aspectRatio === '1:1' ? body.aspectRatio : '9:16';

    const clinicName = db.settings.clinicName || 'Klinik Wijaya';
    const tagline = db.settings.uiPreferences?.clinicTagline || 'Melayani Sepenuh Hati';
    const headline = (body.headline || `Tim Medis Siaga Hari Ini di ${clinicName}`).trim().slice(0, 140);
    const promoNotes = (
      body.promoNotes || 'Pemeriksaan Dokter Umum, Gigi, KIA, Laboratorium Cepat & Apotek Lengkap'
    )
      .trim()
      .slice(0, 260);
    const operatingHours = (body.operatingHours || 'Buka Setiap Hari · 07.00 - 21.00 WIB').trim().slice(0, 100);
    const contactInfo = (
      body.contactInfo || `Daftar WA: ${db.settings.whatsappNumber || db.settings.phone || '-'}`
    )
      .trim()
      .slice(0, 120);

    const contentParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    const rosterDescriptions: string[] = [];

    selectedStaff.forEach((member, index) => {
      const hasPhoto = Boolean(member.photoDataUrl);
      rosterDescriptions.push(
        `${index + 1}. ${member.nama} (${member.profesi})${hasPhoto ? ' — foto referensi dilampirkan' : ' — buat potret staf medis Indonesia profesional berseragam klinik rapi'}`
      );
      if (member.photoDataUrl) {
        const match = member.photoDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
        if (match) {
          contentParts.push({
            inlineData: {
              mimeType: match[1],
              data: match[2],
            },
          });
        }
      }
    });

    const promptText = [
      `Buatkan 1 desain poster promosi kesehatan modern & profesional untuk Status WhatsApp klinik Indonesia bernama "${clinicName}".`,
      `Gabungkan potret ${selectedStaff.length} staf yang sedang bertugas hari ini dalam satu komposisi tim yang harmonis, hangat, ramah, tersenyum natural, dengan pencahayaan studio terang bernuansa teal-putih klinis modern (clean medical aesthetic).`,
      `Pertahankan kemiripan wajah dari setiap foto referensi yang dilampirkan.`,
      `Daftar tim yang tampil di poster:\n${rosterDescriptions.join('\n')}`,
      `Teks Bahasa Indonesia yang harus terbaca jelas, tajam, dan rapi di poster:`,
      `- Header Klinik: "${clinicName}" (${tagline})`,
      `- Judul Utama Besar: "${headline}"`,
      `- Layanan / Promo: "${promoNotes}"`,
      `- Label Jam Praktik: "${operatingHours}"`,
      `- Footer CTA: "${contactInfo}"`,
      `Pastikan tata letak tipografi bersih, tidak menumpuk di wajah, kontras tinggi, siap langsung diunggah ke Status WhatsApp (${aspectRatio}).`,
    ].join('\n');

    contentParts.push({ text: promptText });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: contentParts,
        config: {
          imageConfig: {
            aspectRatio,
          },
        },
      });

      const candidateParts = response.candidates?.[0]?.content?.parts || [];
      let generatedDataUrl = '';
      for (const part of candidateParts) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          generatedDataUrl = `data:${mime};base64,${part.inlineData.data}`;
          break;
        }
      }

      if (!generatedDataUrl) {
        res.status(502).json({
          error:
            'Model AI tidak mengembalikan gambar poster. Pastikan prompt jelas dan kunci API Gemini berbayar aktif.',
        });
        return;
      }

      const rosterLines = selectedStaff.map((s) => `• ${s.nama} (${s.profesi})`).join('\n');
      const captionText = [
        `*${headline}*`,
        `${clinicName} — ${tagline}`,
        '',
        `*Tim Bertugas Hari Ini:*`,
        rosterLines,
        '',
        `${promoNotes}`,
        `Jam Layanan: ${operatingHours}`,
        `${contactInfo}`,
        '',
        `Ketik *DAFTAR#Nama#Poli#Keluhan* untuk antrean online tanpa tunggu lama.`,
      ].join('\n');

      res.json({
        imageDataUrl: generatedDataUrl,
        captionText,
        modelUsed: 'gemini-3.1-flash-lite-image',
        staffCount: selectedStaff.length,
      });
    } catch (err) {
      console.error('[AI Promo Poster] Gemini error:', err);
      const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini AI.';
      res.status(502).json({
        error: `Gagal membuat poster AI: ${message}`,
      });
    }
  });

  app.post('/api/staff/fees', requireAuth, (req, res) => {
    const db = loadDatabase();
    const body = req.body as {
      tanggal?: string;
      staffId?: string;
      shift?: DailyStaffFeeEntry['shift'];
      jasaHarian?: number;
      jumlahPasien?: number;
      jasaPerTindakan?: number;
      bonusLain?: number;
      catatan?: string;
      markPaid?: boolean;
    };
    const staff = db.staffMembers.find((s) => s.id === body.staffId);
    if (!staff) {
      res.status(404).json({ error: 'Tenaga medis / non-medis tidak ditemukan.' });
      return;
    }
    const jasaHarian = Math.max(0, Number(body.jasaHarian ?? staff.jasaHarian) || 0);
    const jumlahPasien = Math.max(0, Number(body.jumlahPasien) || 0);
    const jasaPerTindakan = Math.max(0, Number(body.jasaPerTindakan ?? staff.jasaPerTindakan) || 0);
    const bonusLain = Math.max(0, Number(body.bonusLain) || 0);
    const totalJasa = jasaHarian + jumlahPasien * jasaPerTindakan + bonusLain;
    const now = new Date().toISOString();

    const entry: DailyStaffFeeEntry = {
      id: `fee-${crypto.randomUUID().slice(0, 8)}`,
      tanggal: body.tanggal || now.slice(0, 10),
      staffId: staff.id,
      nama: staff.nama,
      kategori: staff.kategori,
      profesi: staff.profesi,
      shift: body.shift || 'Pagi',
      jasaHarian,
      jumlahPasien,
      jasaPerTindakan,
      bonusLain,
      totalJasa,
      catatan: (body.catatan || '').trim(),
      statusBayar: body.markPaid ? 'dibayar' : 'belum_dibayar',
      paidAt: body.markPaid ? now : undefined,
      createdAt: now,
    };
    db.staffFeeLogs.unshift(entry);
    saveDatabase(db);
    broadcastEvent('staff:updated', { staffMembers: db.staffMembers, staffFeeLogs: db.staffFeeLogs });
    res.status(201).json(entry);
  });

  app.patch('/api/staff/fees/:id/pay', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.staffFeeLogs.findIndex((f) => f.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data jasa harian tidak ditemukan.' });
      return;
    }
    db.staffFeeLogs[idx] = {
      ...db.staffFeeLogs[idx],
      statusBayar: 'dibayar',
      paidAt: new Date().toISOString(),
    };
    saveDatabase(db);
    broadcastEvent('staff:updated', { staffMembers: db.staffMembers, staffFeeLogs: db.staffFeeLogs });
    res.json(db.staffFeeLogs[idx]);
  });

  // =========================================================================
  // PENGATURAN HARGA & TARIF (LAB TERPISAH, LAYANAN/TINDAKAN, KAMAR RANAP)
  // =========================================================================
  app.post('/api/tariffs/lab', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<LabTestCatalogItem>;
    if (!body.namaPemeriksaan || body.namaPemeriksaan.trim().length < 2) {
      res.status(400).json({ error: 'Nama parameter lab wajib diisi.' });
      return;
    }
    const item: LabTestCatalogItem = {
      id: `lc-${crypto.randomUUID().slice(0, 8)}`,
      kodeLab: body.kodeLab?.trim() || `LAB-${String(db.labCatalog.length + 1).padStart(2, '0')}`,
      namaPemeriksaan: body.namaPemeriksaan.trim(),
      kategori: (body.kategori as LabCategory) || 'Kimia Klinik',
      satuan: (body.satuan || '-').trim(),
      nilaiRujukan: (body.nilaiRujukan || '-').trim(),
      defaultValue: (body.defaultValue || '-').trim(),
      harga: Math.max(0, Number(body.harga) || 0),
      aktif: true,
    };
    db.labCatalog.push(item);
    saveDatabase(db);
    broadcastEvent('tariffs:updated', {
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      beds: db.beds,
    });
    res.status(201).json(item);
  });

  app.put('/api/tariffs/lab/:id', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const idx = db.labCatalog.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item tarif lab tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<LabTestCatalogItem>;
    db.labCatalog[idx] = {
      ...db.labCatalog[idx],
      ...(body.namaPemeriksaan !== undefined ? { namaPemeriksaan: body.namaPemeriksaan.trim() } : {}),
      ...(body.nilaiRujukan !== undefined ? { nilaiRujukan: body.nilaiRujukan.trim() } : {}),
      ...(body.satuan !== undefined ? { satuan: body.satuan.trim() } : {}),
      ...(typeof body.harga === 'number' ? { harga: Math.max(0, body.harga) } : {}),
      ...(typeof body.aktif === 'boolean' ? { aktif: body.aktif } : {}),
    };
    saveDatabase(db);
    broadcastEvent('tariffs:updated', {
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      beds: db.beds,
    });
    res.json(db.labCatalog[idx]);
  });

  app.post('/api/tariffs/service', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<ServiceTariffItem>;
    if (!body.namaLayanan || body.namaLayanan.trim().length < 2) {
      res.status(400).json({ error: 'Nama layanan wajib diisi.' });
      return;
    }
    const item: ServiceTariffItem = {
      id: `srv-${crypto.randomUUID().slice(0, 8)}`,
      kodeLayanan: body.kodeLayanan?.trim() || `SRV-${String(db.serviceTariffs.length + 1).padStart(2, '0')}`,
      namaLayanan: body.namaLayanan.trim(),
      kategori: body.kategori || 'Tindakan',
      harga: Math.max(0, Number(body.harga) || 0),
      aktif: true,
    };
    db.serviceTariffs.push(item);
    saveDatabase(db);
    broadcastEvent('tariffs:updated', {
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      beds: db.beds,
    });
    res.status(201).json(item);
  });

  app.put('/api/tariffs/service/:id', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const idx = db.serviceTariffs.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item tarif layanan tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<ServiceTariffItem>;
    db.serviceTariffs[idx] = {
      ...db.serviceTariffs[idx],
      ...(body.namaLayanan !== undefined ? { namaLayanan: body.namaLayanan.trim() } : {}),
      ...(typeof body.harga === 'number' ? { harga: Math.max(0, body.harga) } : {}),
      ...(typeof body.aktif === 'boolean' ? { aktif: body.aktif } : {}),
    };
    saveDatabase(db);
    broadcastEvent('tariffs:updated', {
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      beds: db.beds,
    });
    res.json(db.serviceTariffs[idx]);
  });

  app.put('/api/tariffs/bed/:id', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const idx = db.beds.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Kamar rawat inap tidak ditemukan.' });
      return;
    }
    const { tarifPerHari } = req.body as { tarifPerHari?: number };
    if (typeof tarifPerHari === 'number') {
      db.beds[idx] = { ...db.beds[idx], tarifPerHari: Math.max(0, tarifPerHari) };
      saveDatabase(db);
      broadcastEvent('tariffs:updated', {
        labCatalog: db.labCatalog,
        serviceTariffs: db.serviceTariffs,
        beds: db.beds,
      });
      broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    }
    res.json(db.beds[idx]);
  });

  app.post('/api/tariffs/import', requireAuth, requireServerAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      returnList?: boolean;
      rows?: Array<{
        target?: 'lab' | 'service' | 'bed';
        code?: string;
        name?: string;
        category?: string;
        unit?: string;
        reference?: string;
        harga?: number;
        aktif?: boolean;
      }>;
    };
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris tarif harga untuk diimpor.' });
      return;
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let bedUpdated = false;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i];
      const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
      const code = typeof raw?.code === 'string' ? raw.code.trim() : '';
      const harga = Math.max(0, Math.round(Number(raw?.harga) || 0));
      if (!name && !code) {
        errors.push(`Baris ${i + 1}: Kode atau nama tarif wajib diisi.`);
        continue;
      }

      const target = raw.target === 'lab' || raw.target === 'bed' ? raw.target : 'service';

      if (target === 'lab') {
        const idx = db.labCatalog.findIndex(
          (l) =>
            (code && l.kodeLab.toLowerCase() === code.toLowerCase()) ||
            (name && l.namaPemeriksaan.toLowerCase() === name.toLowerCase())
        );
        if (idx !== -1) {
          db.labCatalog[idx] = {
            ...db.labCatalog[idx],
            harga,
            ...(raw.unit?.trim() ? { satuan: raw.unit.trim() } : {}),
            ...(raw.reference?.trim() ? { nilaiRujukan: raw.reference.trim() } : {}),
            ...(typeof raw.aktif === 'boolean' ? { aktif: raw.aktif } : {}),
          };
          updatedCount += 1;
        } else if (name.length >= 2) {
          db.labCatalog.push({
            id: `lc-${crypto.randomUUID().slice(0, 8)}`,
            kodeLab: code || `LAB-${String(db.labCatalog.length + 1).padStart(2, '0')}`,
            namaPemeriksaan: name,
            kategori: (raw.category as LabCategory) || 'Kimia Klinik',
            satuan: raw.unit?.trim() || '-',
            nilaiRujukan: raw.reference?.trim() || '-',
            defaultValue: '-',
            harga,
            aktif: raw.aktif !== false,
          });
          insertedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else if (target === 'bed') {
        const idx = db.beds.findIndex(
          (b) =>
            (code && b.kodeKamar.toLowerCase() === code.toLowerCase()) ||
            (name && b.namaKamar.toLowerCase() === name.toLowerCase())
        );
        if (idx !== -1) {
          db.beds[idx] = { ...db.beds[idx], tarifPerHari: harga };
          updatedCount += 1;
          bedUpdated = true;
        } else {
          skippedCount += 1;
        }
      } else {
        const idx = db.serviceTariffs.findIndex(
          (s) =>
            (code && s.kodeLayanan.toLowerCase() === code.toLowerCase()) ||
            (name && s.namaLayanan.toLowerCase() === name.toLowerCase())
        );
        if (idx !== -1) {
          db.serviceTariffs[idx] = {
            ...db.serviceTariffs[idx],
            harga,
            ...(typeof raw.aktif === 'boolean' ? { aktif: raw.aktif } : {}),
          };
          updatedCount += 1;
        } else if (name.length >= 2) {
          const allowedCats: ServiceTariffItem['kategori'][] = [
            'Konsultasi',
            'Tindakan',
            'Surat Medis',
            'Administrasi',
          ];
          const cat = allowedCats.includes(raw.category as ServiceTariffItem['kategori'])
            ? (raw.category as ServiceTariffItem['kategori'])
            : 'Tindakan';
          db.serviceTariffs.push({
            id: `srv-${crypto.randomUUID().slice(0, 8)}`,
            kodeLayanan: code || `SRV-${String(db.serviceTariffs.length + 1).padStart(2, '0')}`,
            namaLayanan: name,
            kategori: cat,
            harga,
            aktif: raw.aktif !== false,
          });
          insertedCount += 1;
        } else {
          skippedCount += 1;
        }
      }
    }

    saveDatabase(db);
    broadcastEvent('tariffs:updated', {
      labCatalog: db.labCatalog,
      serviceTariffs: db.serviceTariffs,
      beds: db.beds,
    });
    if (bedUpdated) {
      broadcastEvent('inpatient:updated', { beds: db.beds, admissions: db.admissions });
    }
    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      errors,
      labCatalog: body.returnList === false ? [] : db.labCatalog,
      serviceTariffs: body.returnList === false ? [] : db.serviceTariffs,
      beds: body.returnList === false ? [] : db.beds,
    });
  });

  // =========================================================================
  // MODUL SURAT MEDIS (KEUR, CATIN, SAKIT, RUJUKAN) & SKRINING (EPUSKESMAS)
  // =========================================================================
  app.post('/api/letters', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      jenis?: MedicalLetterType;
      patientId?: string;
      tanggalSurat?: string;
      nomorSurat?: string;
      doctorName?: string;
      sipNumber?: string;
      data?: Record<string, string>;
    };
    const patient = db.patients.find((p) => p.id === body.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const jenis: MedicalLetterType = body.jenis || 'keur';
    const prefixMap: Record<MedicalLetterType, string> = {
      keur: 'SKD',
      catin: 'CATIN',
      sakit: 'SKS',
      rujukan: 'RJK',
      informed_consent: 'IC',
    };
    const now = new Date().toISOString();
    const letter: MedicalLetter = {
      id: `let-${crypto.randomUUID().slice(0, 8)}`,
      nomorSurat:
        (body.nomorSurat || '').trim() ||
        `${String(db.letters.length + 1).padStart(3, '0')}/${prefixMap[jenis]}-KW/${new Date().getFullYear()}`,
      jenis,
      patientId: patient.id,
      patientName: patient.fullName,
      noRm: patient.noRm,
      nik: patient.nik,
      birthDate: patient.birthDate,
      gender: patient.gender,
      address: patient.address,
      doctorName: (body.doctorName || req.user?.fullName || 'Dokter Pemeriksa').trim(),
      sipNumber: (body.sipNumber || 'SIP-440/182/2026').trim(),
      tanggalSurat: body.tanggalSurat || now.slice(0, 10),
      data: body.data || {},
      createdAt: now,
      updatedAt: now,
    };
    db.letters.unshift(letter);
    saveDatabase(db);
    broadcastEvent('letters:updated', db.letters);
    res.status(201).json(letter);
  });

  app.put('/api/letters/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.letters.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Surat tidak ditemukan.' });
      return;
    }
    const current = db.letters[idx];
    const body = req.body as Partial<MedicalLetter>;
    const updated: MedicalLetter = {
      ...current,
      ...(typeof body.nomorSurat === 'string' && body.nomorSurat.trim()
        ? { nomorSurat: body.nomorSurat.trim() }
        : {}),
      ...(typeof body.tanggalSurat === 'string' && body.tanggalSurat.trim()
        ? { tanggalSurat: body.tanggalSurat.trim() }
        : {}),
      ...(typeof body.patientName === 'string' && body.patientName.trim()
        ? { patientName: body.patientName.trim() }
        : {}),
      ...(typeof body.noRm === 'string' ? { noRm: body.noRm.trim() } : {}),
      ...(typeof body.nik === 'string' ? { nik: body.nik.trim() } : {}),
      ...(typeof body.birthDate === 'string' ? { birthDate: body.birthDate.trim() } : {}),
      ...(body.gender === 'L' || body.gender === 'P' ? { gender: body.gender } : {}),
      ...(typeof body.address === 'string' ? { address: body.address.trim() } : {}),
      ...(typeof body.doctorName === 'string' && body.doctorName.trim()
        ? { doctorName: body.doctorName.trim() }
        : {}),
      ...(typeof body.sipNumber === 'string' ? { sipNumber: body.sipNumber.trim() } : {}),
      ...(body.data && typeof body.data === 'object' ? { data: body.data } : {}),
      updatedAt: new Date().toISOString(),
    };
    db.letters[idx] = updated;
    saveDatabase(db);
    broadcastEvent('letters:updated', db.letters);
    res.json(updated);
  });

  app.delete('/api/letters/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.letters.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Surat tidak ditemukan.' });
      return;
    }
    const [removed] = db.letters.splice(idx, 1);
    saveDatabase(db);
    broadcastEvent('letters:updated', db.letters);
    res.json({ deletedId: removed.id });
  });

  // =========================================================================
  // ARSIP & IMPORT DOKUMEN KLINIK (WORD .DOCX/.DOC & PDF - LEGAL, SURAT MENYURAT, SOP)
  // =========================================================================
  const DOC_MIME_BY_EXT: Record<ClinicDocumentFileType, string> = {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    pdf: 'application/pdf',
  };

  app.get('/api/clinic-documents', requireAuth, (_req, res) => {
    const db = loadDatabase();
    res.json(db.clinicDocuments);
  });

  app.post('/api/clinic-documents', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      judul?: string;
      nomorDokumen?: string;
      kategori?: ClinicDocumentCategory;
      tanggalDokumen?: string;
      originalFilename?: string;
      fileBase64?: string;
      extractedText?: string;
      catatan?: string;
    };

    const judul = (body.judul || '').trim();
    const originalFilename = path.basename((body.originalFilename || '').trim());
    if (judul.length < 2) {
      res.status(400).json({ error: 'Judul dokumen wajib diisi (minimal 2 karakter).' });
      return;
    }
    if (!originalFilename) {
      res.status(400).json({ error: 'Nama file dokumen wajib disertakan.' });
      return;
    }
    const ext = path.extname(originalFilename).toLowerCase().replace(/^\./, '');
    if (ext !== 'docx' && ext !== 'doc' && ext !== 'pdf') {
      res.status(400).json({ error: 'Format file hanya mendukung Word (.docx / .doc) atau PDF (.pdf).' });
      return;
    }
    const fileType = ext as ClinicDocumentFileType;

    const rawBase64 = typeof body.fileBase64 === 'string'
      ? body.fileBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : '';
    if (!rawBase64 || !/^[A-Za-z0-9+/=\r\n]+$/.test(rawBase64)) {
      res.status(400).json({ error: 'Konten file base64 tidak valid atau kosong.' });
      return;
    }
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 6_500_000) {
      res.status(400).json({ error: 'Ukuran file dokumen harus antara 1 byte hingga 6 MB.' });
      return;
    }

    // Magic-bytes validation for PDF / DOCX (ZIP) / DOC (OLE2)
    if (fileType === 'pdf' && buffer.subarray(0, 4).toString('ascii') !== '%PDF') {
      res.status(400).json({ error: 'File .pdf tidak memiliki header PDF yang valid.' });
      return;
    }
    if (fileType === 'docx' && (buffer[0] !== 0x50 || buffer[1] !== 0x4b)) {
      res.status(400).json({ error: 'File .docx tidak memiliki struktur ZIP/OOXML yang valid.' });
      return;
    }

    const id = `doc-${crypto.randomUUID().slice(0, 8)}`;
    const storedFilename = `${id}-${crypto.randomUUID().slice(0, 6)}.${fileType}`;
    const targetPath = path.resolve(CLINIC_DOCS_DIR, storedFilename);
    if (!targetPath.startsWith(CLINIC_DOCS_DIR + path.sep)) {
      res.status(400).json({ error: 'Nama berkas penyimpanan tidak valid.' });
      return;
    }
    if (!fs.existsSync(CLINIC_DOCS_DIR)) {
      fs.mkdirSync(CLINIC_DOCS_DIR, { recursive: true });
    }
    fs.writeFileSync(targetPath, buffer);

    const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const now = new Date().toISOString();
    const allowedCats = new Set<ClinicDocumentCategory>([
      'Legal & Perizinan',
      'Surat Menyurat Resmi',
      'SOP & Kebijakan',
      'Kerja Sama / PKS',
      'Informed Consent Custom',
      'Lainnya',
    ]);
    const kategori: ClinicDocumentCategory =
      body.kategori && allowedCats.has(body.kategori) ? body.kategori : 'Legal & Perizinan';

    const doc: ClinicDocument = {
      id,
      judul: judul.slice(0, 160),
      nomorDokumen: (body.nomorDokumen || '').trim().slice(0, 80) || undefined,
      kategori,
      tanggalDokumen: (body.tanggalDokumen || '').trim() || now.slice(0, 10),
      fileType,
      originalFilename: originalFilename.slice(0, 180),
      storedFilename,
      mimeType: DOC_MIME_BY_EXT[fileType],
      sizeBytes: buffer.length,
      checksumSha256,
      extractedText: typeof body.extractedText === 'string' ? body.extractedText.slice(0, 200_000) : '',
      catatan: typeof body.catatan === 'string' ? body.catatan.trim().slice(0, 500) : undefined,
      uploadedBy: req.user?.fullName || 'Petugas Klinik',
      createdAt: now,
      updatedAt: now,
    };

    db.clinicDocuments.unshift(doc);
    saveDatabase(db);
    broadcastEvent('documents:updated', db.clinicDocuments);
    res.status(201).json(doc);
  });

  app.patch('/api/clinic-documents/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.clinicDocuments.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Dokumen klinik tidak ditemukan.' });
      return;
    }
    const body = req.body as Partial<ClinicDocument>;
    const current = db.clinicDocuments[idx];
    const updated: ClinicDocument = {
      ...current,
      ...(typeof body.judul === 'string' && body.judul.trim()
        ? { judul: body.judul.trim().slice(0, 160) }
        : {}),
      ...(body.nomorDokumen !== undefined
        ? { nomorDokumen: body.nomorDokumen.trim().slice(0, 80) || undefined }
        : {}),
      ...(body.kategori ? { kategori: body.kategori } : {}),
      ...(typeof body.tanggalDokumen === 'string' && body.tanggalDokumen.trim()
        ? { tanggalDokumen: body.tanggalDokumen.trim() }
        : {}),
      ...(typeof body.extractedText === 'string'
        ? { extractedText: body.extractedText.slice(0, 200_000) }
        : {}),
      ...(body.catatan !== undefined
        ? { catatan: body.catatan.trim().slice(0, 500) || undefined }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    db.clinicDocuments[idx] = updated;
    saveDatabase(db);
    broadcastEvent('documents:updated', db.clinicDocuments);
    res.json(updated);
  });

  app.get('/api/clinic-documents/:id/download', requireAuth, (req, res) => {
    const db = loadDatabase();
    const doc = db.clinicDocuments.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    const safeStored = path.basename(doc.storedFilename);
    const resolved = path.resolve(CLINIC_DOCS_DIR, safeStored);
    if (!resolved.startsWith(CLINIC_DOCS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File dokumen tidak tersedia di server.' });
      return;
    }
    const safeDownloadName = doc.originalFilename.replace(/[^A-Za-z0-9._-]/g, '_');
    const mime = DOC_MIME_BY_EXT[doc.fileType] || 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${req.query.preview === '1' && doc.fileType === 'pdf' ? 'inline' : 'attachment'}; filename="${safeDownloadName}"`
    );
    res.sendFile(resolved);
  });

  app.delete('/api/clinic-documents/:id', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.clinicDocuments.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Dokumen klinik tidak ditemukan.' });
      return;
    }
    const [removed] = db.clinicDocuments.splice(idx, 1);
    const safeStored = path.basename(removed.storedFilename);
    const resolved = path.resolve(CLINIC_DOCS_DIR, safeStored);
    if (resolved.startsWith(CLINIC_DOCS_DIR + path.sep) && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // ignore fs unlink failure
      }
    }
    saveDatabase(db);
    broadcastEvent('documents:updated', db.clinicDocuments);
    res.json({ deletedId: removed.id });
  });

  app.post('/api/screenings', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      jenis?: ScreeningType;
      patientId?: string;
      answers?: Record<string, string | boolean | number>;
      skor?: number;
      kesimpulan?: string;
      tingkatRisiko?: 'Rendah' | 'Sedang' | 'Tinggi';
      rekomendasi?: string;
    };
    const patient = db.patients.find((p) => p.id === body.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Pasien tidak ditemukan.' });
      return;
    }
    const now = new Date().toISOString();
    const screening: ClinicalScreening = {
      id: `scr-${crypto.randomUUID().slice(0, 8)}`,
      jenis: body.jenis || 'ptm',
      patientId: patient.id,
      patientName: patient.fullName,
      noRm: patient.noRm,
      petugas: req.user?.fullName || 'Petugas Skrining',
      tanggal: now.slice(0, 10),
      answers: body.answers || {},
      skor: Number(body.skor) || 0,
      kesimpulan: (body.kesimpulan || '').trim(),
      tingkatRisiko: body.tingkatRisiko || 'Rendah',
      rekomendasi: (body.rekomendasi || '').trim(),
      createdAt: now,
    };
    db.screenings.unshift(screening);
    saveDatabase(db);
    broadcastEvent('screenings:updated', db.screenings);
    res.status(201).json(screening);
  });

  // =========================================================================
  // MODUL ABSENSI KARYAWAN (MEDIS & NON-MEDIS)
  // =========================================================================
  app.post('/api/attendance/clock-in', requireAuth, (req, res) => {
    const db = loadDatabase();
    const body = req.body as {
      staffId?: string;
      shift?: AttendanceRecord['shift'];
      tanggal?: string;
      jamMasuk?: string;
      keterangan?: string;
    };
    const staff = db.staffMembers.find((s) => s.id === body.staffId);
    if (!staff) {
      res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return;
    }
    const now = new Date();
    const tanggal = body.tanggal || now.toISOString().slice(0, 10);
    const jamMasuk =
      body.jamMasuk && /^\d{2}:\d{2}$/.test(body.jamMasuk)
        ? body.jamMasuk
        : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const shift = body.shift || 'Pagi';

    const existingSame = db.attendanceLogs.find(
      (a) => a.staffId === staff.id && a.tanggal === tanggal && a.shift === shift
    );
    if (existingSame) {
      res.status(409).json({
        error: `${staff.nama} sudah tercatat absen masuk pada ${tanggal} (Shift ${shift}).`,
      });
      return;
    }

    const cutoffMap: Record<AttendanceRecord['shift'], string> = {
      Pagi: '08:15',
      Siang: '14:15',
      Malam: '21:15',
      'Full Day': '08:15',
    };
    const status: AttendanceStatus = jamMasuk > cutoffMap[shift] ? 'terlambat' : 'hadir';

    const rec: AttendanceRecord = {
      id: `att-${crypto.randomUUID().slice(0, 8)}`,
      tanggal,
      staffId: staff.id,
      nama: staff.nama,
      kategori: staff.kategori,
      profesi: staff.profesi,
      shift,
      jamMasuk,
      status,
      keterangan: (body.keterangan || '').trim() || undefined,
      syncedToFee: false,
      createdAt: now.toISOString(),
    };

    db.attendanceLogs.unshift(rec);
    saveDatabase(db);
    broadcastEvent('attendance:updated', db.attendanceLogs);
    res.status(201).json(rec);
  });

  app.patch('/api/attendance/:id/clock-out', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.attendanceLogs.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Catatan absensi tidak ditemukan.' });
      return;
    }
    const now = new Date();
    const { jamPulang } = (req.body || {}) as { jamPulang?: string };
    const finalOut =
      jamPulang && /^\d{2}:\d{2}$/.test(jamPulang)
        ? jamPulang
        : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    db.attendanceLogs[idx] = {
      ...db.attendanceLogs[idx],
      jamPulang: finalOut,
    };
    saveDatabase(db);
    broadcastEvent('attendance:updated', db.attendanceLogs);
    res.json(db.attendanceLogs[idx]);
  });

  app.post('/api/attendance', requireAuth, (req, res) => {
    const db = loadDatabase();
    const body = req.body as {
      staffId?: string;
      tanggal?: string;
      shift?: AttendanceRecord['shift'];
      status?: AttendanceStatus;
      jamMasuk?: string;
      jamPulang?: string;
      keterangan?: string;
    };
    const staff = db.staffMembers.find((s) => s.id === body.staffId);
    if (!staff) {
      res.status(404).json({ error: 'Pegawai tidak ditemukan.' });
      return;
    }
    const now = new Date();
    const rec: AttendanceRecord = {
      id: `att-${crypto.randomUUID().slice(0, 8)}`,
      tanggal: body.tanggal || now.toISOString().slice(0, 10),
      staffId: staff.id,
      nama: staff.nama,
      kategori: staff.kategori,
      profesi: staff.profesi,
      shift: body.shift || 'Pagi',
      jamMasuk: body.jamMasuk || '-',
      jamPulang: body.jamPulang || undefined,
      status: body.status || 'izin',
      keterangan: (body.keterangan || '').trim() || undefined,
      syncedToFee: false,
      createdAt: now.toISOString(),
    };
    db.attendanceLogs.unshift(rec);
    saveDatabase(db);
    broadcastEvent('attendance:updated', db.attendanceLogs);
    res.status(201).json(rec);
  });

  app.post('/api/attendance/:id/sync-fee', requireAuth, (req, res) => {
    const db = loadDatabase();
    const idx = db.attendanceLogs.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Catatan absensi tidak ditemukan.' });
      return;
    }
    const att = db.attendanceLogs[idx];
    const staff = db.staffMembers.find((s) => s.id === att.staffId);
    if (!staff) {
      res.status(404).json({ error: 'Data pegawai tidak ditemukan.' });
      return;
    }

    const existsFee = db.staffFeeLogs.find(
      (f) => f.staffId === att.staffId && f.tanggal === att.tanggal && f.shift === att.shift
    );
    let feeEntry = existsFee;
    if (!feeEntry) {
      const nowIso = new Date().toISOString();
      feeEntry = {
        id: `fee-${crypto.randomUUID().slice(0, 8)}`,
        tanggal: att.tanggal,
        staffId: staff.id,
        nama: staff.nama,
        kategori: staff.kategori,
        profesi: staff.profesi,
        shift: att.shift,
        jasaHarian: staff.jasaHarian,
        jumlahPasien: 0,
        jasaPerTindakan: staff.jasaPerTindakan,
        bonusLain: 0,
        totalJasa: staff.jasaHarian,
        catatan: `Dari Absensi (${att.jamMasuk}${att.jamPulang ? ` - ${att.jamPulang}` : ''})`,
        statusBayar: 'belum_dibayar',
        createdAt: nowIso,
      };
      db.staffFeeLogs.unshift(feeEntry);
    }

    db.attendanceLogs[idx] = { ...att, syncedToFee: true };
    saveDatabase(db);
    broadcastEvent('attendance:updated', db.attendanceLogs);
    broadcastEvent('staff:updated', { staffMembers: db.staffMembers, staffFeeLogs: db.staffFeeLogs });
    res.json({ attendance: db.attendanceLogs[idx], feeEntry });
  });

  // =========================================================================
  // MODUL AKUNTANSI, PAJAK & PENGGAJIAN KLINIK
  // =========================================================================
  app.post('/api/accounting/entries', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as {
      tanggal?: string;
      tipe?: AccountingEntryType;
      kategori?: AccountingCategory;
      deskripsi?: string;
      nominal?: number;
      metode?: AccountingEntry['metode'];
    };
    if (!body.deskripsi || body.deskripsi.trim().length < 2) {
      res.status(400).json({ error: 'Deskripsi transaksi wajib diisi.' });
      return;
    }
    const nominal = Math.max(0, Number(body.nominal) || 0);
    if (nominal <= 0) {
      res.status(400).json({ error: 'Nominal transaksi harus lebih dari 0.' });
      return;
    }
    const entry: AccountingEntry = {
      id: `acc-ent-${crypto.randomUUID().slice(0, 8)}`,
      tanggal: body.tanggal || new Date().toISOString().slice(0, 10),
      tipe: body.tipe || 'pengeluaran',
      kategori: body.kategori || 'Operasional & Utilitas',
      deskripsi: body.deskripsi.trim(),
      nominal,
      metode: body.metode || 'Tunai',
      petugas: req.user?.fullName || 'Petugas Keuangan',
      createdAt: new Date().toISOString(),
    };
    db.accountingEntries.unshift(entry);
    saveDatabase(db);
    broadcastEvent('accounting:updated', {
      accountingEntries: db.accountingEntries,
      taxSettings: db.taxSettings,
    });
    res.status(201).json(entry);
  });

  app.delete('/api/accounting/entries/:id', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const before = db.accountingEntries.length;
    db.accountingEntries = db.accountingEntries.filter((e) => e.id !== req.params.id);
    if (db.accountingEntries.length === before) {
      res.status(404).json({ error: 'Transaksi akuntansi tidak ditemukan.' });
      return;
    }
    saveDatabase(db);
    broadcastEvent('accounting:updated', {
      accountingEntries: db.accountingEntries,
      taxSettings: db.taxSettings,
    });
    res.json({ ok: true });
  });

  app.post('/api/accounting/sync-from-clinic', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const existingRefs = new Set(
      db.accountingEntries.map((e) => e.referensiId).filter(Boolean)
    );
    let addedCount = 0;

    for (const inv of db.invoices) {
      if (inv.status === 'lunas' && !existingRefs.has(inv.id)) {
        const entry: AccountingEntry = {
          id: `acc-ent-${crypto.randomUUID().slice(0, 8)}`,
          tanggal: (inv.paidAt || inv.createdAt).slice(0, 10),
          tipe: 'pemasukan',
          kategori: 'Layanan Klinik',
          deskripsi: `Kwitansi ${inv.noKwitansi} — ${inv.patientName} (${inv.penjamin})`,
          referensiId: inv.id,
          nominal: inv.totalTagihan,
          metode: inv.metodeBayar === 'Klaim BPJS' ? 'Transfer Bank' : inv.metodeBayar,
          petugas: inv.cashierName || req.user?.fullName || 'Kasir Klinik',
          createdAt: new Date().toISOString(),
        };
        db.accountingEntries.unshift(entry);
        existingRefs.add(inv.id);
        addedCount += 1;
      }
    }

    for (const fee of db.staffFeeLogs) {
      if (fee.statusBayar === 'dibayar' && !existingRefs.has(fee.id)) {
        const entry: AccountingEntry = {
          id: `acc-ent-${crypto.randomUUID().slice(0, 8)}`,
          tanggal: (fee.paidAt || fee.createdAt).slice(0, 10),
          tipe: 'pengeluaran',
          kategori: 'Gaji & Jasa Karyawan',
          deskripsi: `Jasa Harian ${fee.nama} (${fee.profesi} · Shift ${fee.shift})`,
          referensiId: fee.id,
          nominal: fee.totalJasa,
          metode: 'Transfer Bank',
          petugas: req.user?.fullName || 'Bendahara Klinik',
          createdAt: new Date().toISOString(),
        };
        db.accountingEntries.unshift(entry);
        existingRefs.add(fee.id);
        addedCount += 1;
      }
    }

    if (addedCount > 0) {
      saveDatabase(db);
      broadcastEvent('accounting:updated', {
        accountingEntries: db.accountingEntries,
        taxSettings: db.taxSettings,
      });
    }

    res.json({
      addedCount,
      accountingEntries: db.accountingEntries,
      taxSettings: db.taxSettings,
    });
  });

  app.put('/api/accounting/tax-settings', requireAuth, requireServerAdmin, (req, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<TaxSettings>;
    db.taxSettings = {
      npwpKlinik: body.npwpKlinik !== undefined ? body.npwpKlinik.trim() : db.taxSettings.npwpKlinik,
      namaWajibPajak:
        body.namaWajibPajak !== undefined
          ? body.namaWajibPajak.trim()
          : db.taxSettings.namaWajibPajak,
      pphFinalPersen:
        typeof body.pphFinalPersen === 'number'
          ? Math.max(0, Math.min(30, body.pphFinalPersen))
          : db.taxSettings.pphFinalPersen,
      pph21Persen:
        typeof body.pph21Persen === 'number'
          ? Math.max(0, Math.min(35, body.pph21Persen))
          : db.taxSettings.pph21Persen,
      ppnPersen:
        typeof body.ppnPersen === 'number'
          ? Math.max(0, Math.min(20, body.ppnPersen))
          : db.taxSettings.ppnPersen,
      updatedAt: new Date().toISOString(),
    };
    saveDatabase(db);
    broadcastEvent('accounting:updated', {
      accountingEntries: db.accountingEntries,
      taxSettings: db.taxSettings,
    });
    res.json(db.taxSettings);
  });

  const httpServer = http.createServer(app);
  activeHttpServerRef = httpServer;

  // =========================================================================
  // VITE / STATIC SPA FALLBACK
  // =========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: { server: httpServer },
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const appRoot = process.env.KLINIK_APP_ROOT || process.cwd();
    const distDir = path.resolve(appRoot, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Klinik Wijaya Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Klinik Wijaya server:', err);
  process.exit(1);
});
