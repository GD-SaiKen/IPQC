import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  IMAGE_REFS,
  backupDirForId,
  composePath,
  ensureBackupsDir,
  envPath,
  makeBackupId,
  outDir,
  tarPath,
} from './paths.mjs';
import { dockerImageExists, postgresContainerRunning, readHttpPortFromFile, runCapture } from './docker-exec.mjs';

/**
 * @param {{ reason?: string; id?: string; dryRun?: boolean }} opts
 * @returns {string | null} 备份目录 id
 */
export function createBackup({ reason = 'manual', id, dryRun = false } = {}) {
  ensureBackupsDir();
  const backupId = id ?? makeBackupId();
  const dir = backupDirForId(backupId);

  if (fs.existsSync(dir)) {
    console.error(`备份目录已存在：${dir}`);
    process.exit(1);
  }

  console.log(`\n=== 创建备份 ${backupId}（${reason}）===\n`);
  console.log(`目录：${dir}\n`);

  if (dryRun) {
    console.log('（dry-run：不写入文件）\n');
    return backupId;
  }

  fs.mkdirSync(dir, { recursive: true });

  const imagesPresent = IMAGE_REFS.filter((ref) => dockerImageExists(ref));
  const backupTar = path.join(dir, 'ipqc-images.tar');
  let hasImages = false;

  if (imagesPresent.length) {
    const save = runCapture('docker', ['save', '-o', backupTar, ...imagesPresent], { cwd: outDir });
    if (save.status === 0 && fs.existsSync(backupTar)) {
      hasImages = true;
      console.log(`已导出镜像：${imagesPresent.join(', ')}`);
    } else {
      console.warn('镜像导出失败或未完成（可能磁盘空间不足）。');
      if (fs.existsSync(backupTar)) fs.unlinkSync(backupTar);
    }
  } else {
    console.warn('本机未找到 ipqc 相关镜像，跳过 docker save。');
  }

  if (fs.existsSync(tarPath)) {
    fs.copyFileSync(tarPath, path.join(dir, 'bundle-images.tar'));
    console.log('已复制 out/ipqc-images.tar → bundle-images.tar');
  }

  let hasDatabase = false;
  const dumpPath = path.join(dir, 'pg_dump.sql');

  if (postgresContainerRunning()) {
    const fd = fs.openSync(dumpPath, 'w');
    try {
      const dump = spawnSync(
        'docker',
        ['compose', 'exec', '-T', 'postgres', 'pg_dump', '-U', 'ipqc', '-d', 'ipqc', '--no-owner', '--no-acl'],
        { cwd: outDir, stdio: ['ignore', fd, 'pipe'], encoding: 'utf8' },
      );
      const size = fs.existsSync(dumpPath) ? fs.statSync(dumpPath).size : 0;
      if (dump.status === 0 && size > 0) {
        hasDatabase = true;
        console.log(`已导出 PostgreSQL（pg_dump，${(size / 1024 / 1024).toFixed(1)} MB）。`);
      } else {
        console.warn(
          `数据库导出失败（pg_dump 退出码 ${dump.status ?? 'null'}，${(dump.stderr || '').trim().slice(0, 200) || '无错误输出'}）。`,
        );
        fs.rmSync(dumpPath, { force: true });
      }
    } finally {
      fs.closeSync(fd);
    }
  } else {
    console.warn('postgres 容器未运行，跳过数据库备份。');
  }

  if (fs.existsSync(composePath)) {
    fs.copyFileSync(composePath, path.join(dir, 'docker-compose.yml'));
  }
  if (fs.existsSync(envPath)) {
    fs.copyFileSync(envPath, path.join(dir, '.env'));
  }

  const envForPort = fs.existsSync(path.join(dir, '.env')) ? path.join(dir, '.env') : envPath;
  const manifest = {
    id: backupId,
    createdAt: new Date().toISOString(),
    reason,
    httpPort: readHttpPortFromFile(envForPort),
    hasDatabase,
    hasImages,
    imageRefs: imagesPresent,
    files: {
      imagesTar: hasImages ? 'ipqc-images.tar' : null,
      bundleTar: fs.existsSync(path.join(dir, 'bundle-images.tar')) ? 'bundle-images.tar' : null,
      database: hasDatabase ? 'pg_dump.sql' : null,
    },
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(`\n✓ 备份完成：${backupId}\n`);
  return backupId;
}