import fs from 'node:fs';
import path from 'node:path';
import { createBackup } from './backup.mjs';
import { postgresContainerRunning, run, runCapture } from './docker-exec.mjs';
import { backupDirForId, composePath, envPath, listBackupIds, outDir, readManifest } from './paths.mjs';

function resolveImagesTar(backupDir, manifest) {
  const primary = path.join(backupDir, 'ipqc-images.tar');
  if (manifest.hasImages && fs.existsSync(primary)) {
    return primary;
  }
  const bundle = path.join(backupDir, 'bundle-images.tar');
  if (fs.existsSync(bundle)) {
    return bundle;
  }
  return null;
}

function restoreDatabase(backupDir, manifest, { dryRun }) {
  const dumpPath = path.join(backupDir, 'pg_dump.sql');
  if (!manifest.hasDatabase || !fs.existsSync(dumpPath)) {
    console.warn('该备份不含数据库快照，跳过库恢复（仅回退镜像与 compose 配置）。');
    return;
  }

  if (!postgresContainerRunning()) {
    console.error('postgres 未运行，无法恢复数据库。请先 docker compose up -d postgres。');
    process.exit(1);
  }

  if (dryRun) {
    console.log('（dry-run）将停止 api/web 并导入 pg_dump.sql\n');
    return;
  }

  run('docker', ['compose', 'stop', 'api', 'web'], { cwd: outDir, allowFail: true });

  const sql = fs.readFileSync(dumpPath, 'utf8');
  const reset = runCapture(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'ipqc',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      'DROP DATABASE IF EXISTS ipqc WITH (FORCE);',
      '-c',
      'CREATE DATABASE ipqc OWNER ipqc;',
    ],
    { cwd: outDir },
  );
  if (reset.status !== 0) {
    console.error('重置数据库失败。');
    process.exit(1);
  }

  const restore = runCapture(
    'docker',
    ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'ipqc', '-d', 'ipqc', '-v', 'ON_ERROR_STOP=1'],
    { cwd: outDir, input: sql },
  );
  if (restore.status !== 0) {
    console.error('导入 pg_dump 失败。');
    console.error(restore.stderr || restore.stdout);
    process.exit(1);
  }
  console.log('\n✓ 数据库已恢复至备份时点\n');
}

/**
 * @param {string} backupId
 * @param {{ dryRun?: boolean; skipPreBackup?: boolean }} opts
 */
export function rollbackTo(backupId, { dryRun = false, skipPreBackup = false } = {}) {
  const backupDir = backupDirForId(backupId);
  if (!fs.existsSync(path.join(backupDir, 'manifest.json'))) {
    console.error(`未找到备份：${backupId}`);
    console.error('可用备份：');
    for (const id of listBackupIds()) {
      console.error(`  ${id}`);
    }
    process.exit(1);
  }

  const manifest = readManifest(backupId);
  console.log(`\n=== 回退到备份 ${backupId}（${manifest.createdAt}）===\n`);

  if (!skipPreBackup && !dryRun) {
    console.log('回退前自动备份当前状态…\n');
    createBackup({ reason: `pre-rollback-from-${backupId}` });
  }

  const imagesTar = resolveImagesTar(backupDir, manifest);
  if (imagesTar) {
    if (dryRun) {
      console.log(`（dry-run）docker load -i ${imagesTar}\n`);
    } else {
      run('docker', ['load', '-i', imagesTar], { cwd: backupDir });
    }
  } else {
    console.error('该备份没有可用的镜像 tar，无法回退镜像。');
    process.exit(1);
  }

  const srcCompose = path.join(backupDir, 'docker-compose.yml');
  const srcEnv = path.join(backupDir, '.env');
  if (!dryRun) {
    if (fs.existsSync(srcCompose)) {
      fs.copyFileSync(srcCompose, composePath);
    }
    if (fs.existsSync(srcEnv)) {
      fs.copyFileSync(srcEnv, envPath);
    }
  }

  restoreDatabase(backupDir, manifest, { dryRun });

  if (!dryRun) {
    run('docker', ['compose', 'up', '-d', '--pull', 'never', '--force-recreate', '--remove-orphans'], {
      cwd: outDir,
    });
    run('docker', ['compose', 'ps'], { cwd: outDir });
    console.log('\n✓ 回退完成。建议检查前端与 API 日志：pnpm run logs:api\n');
  }
}

export function printBackupList() {
  const ids = listBackupIds();
  if (!ids.length) {
    console.log('暂无备份（目录 deploy/backups/）。');
    return;
  }
  console.log('可用备份（新 → 旧）：\n');
  for (const id of ids) {
    const m = readManifest(id);
    const parts = [
      m.reason,
      m.hasDatabase ? '含库' : '无库',
      m.hasImages ? '含镜像' : '无镜像',
      `端口 ${m.httpPort}`,
    ];
    console.log(`  ${id}  ${m.createdAt}  (${parts.join(' · ')})`);
  }
  console.log('\n回退示例：pnpm run rollback -- <备份 id>\n');
}