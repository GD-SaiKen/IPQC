import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const deployDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const outDir = path.join(deployDir, 'out');
export const backupsDir = path.join(deployDir, 'backups');

export const tarPath = path.join(outDir, 'ipqc-images.tar');
export const composePath = path.join(outDir, 'docker-compose.yml');
export const envPath = path.join(outDir, '.env');

export const IMAGE_REFS = ['postgres:16', 'ipqc-api:latest', 'ipqc-web:latest'];

export function ensureBackupsDir() {
  fs.mkdirSync(backupsDir, { recursive: true });
}

export function makeBackupId(date = new Date()) {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${y}${mo}${d}-${h}${mi}${s}`;
}

export function backupDirForId(id) {
  return path.join(backupsDir, id);
}

export function listBackupIds() {
  ensureBackupsDir();
  return fs
    .readdirSync(backupsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(backupsDir, e.name, 'manifest.json')))
    .map((e) => e.name)
    .sort()
    .reverse();
}

export function readManifest(id) {
  const p = path.join(backupDirForId(id), 'manifest.json');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}