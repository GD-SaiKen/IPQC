/**
 * 部署机一键更新：load 离线镜像 + 强制用新镜像重建容器 + 等待数据库与 API 就绪。
 * 在 deploy 目录执行：pnpm run upgrade
 */
import fs from 'node:fs';
import { createBackup } from './lib/backup.mjs';
import {
  assertDocker,
  apiReady,
  postgresReady,
  readHttpPortFromFile,
  run,
  runPrismaMigrateDeploy,
  waitFor,
} from './lib/docker-exec.mjs';
import { composePath, envPath, outDir, tarPath } from './lib/paths.mjs';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const skipLoad = args.has('--skip-load');
/** 部署机默认升级前备份；开发机在仓库根目录 pnpm run upgrade 会传入 --no-backup */
const skipBackup =
  !args.has('--backup') &&
  (args.has('--no-backup') || process.env.IPQC_UPGRADE_NO_BACKUP === '1');

function assertOutBundle() {
  const missing = [];
  if (!fs.existsSync(tarPath)) missing.push('ipqc-images.tar');
  if (!fs.existsSync(composePath)) missing.push('docker-compose.yml');
  if (!fs.existsSync(envPath)) missing.push('.env');
  if (missing.length) {
    console.error(
      `缺少部署产物（${missing.join('、')}）。\n` +
        `请确认路径：${outDir}\n` +
        '开发机请先 pnpm run deploy:pack，再把整个 deploy 文件夹拷到本机。',
    );
    process.exit(1);
  }
}

assertDocker();
assertOutBundle();

console.log('=== IPQC 部署 / 更新 ===');
console.log(`工作目录：${outDir}`);
if (dryRun) console.log('（dry-run：只打印命令，不执行）\n');

if (!skipBackup) {
  createBackup({ reason: 'pre-upgrade', dryRun });
} else {
  console.log('\n跳过升级前备份（开发机本地验证或未启用备份；部署机请在 deploy 目录执行 pnpm run upgrade）\n');
}

if (!skipLoad) {
  run('docker', ['load', '-i', tarPath], { cwd: outDir, dryRun });
} else {
  console.log('\n跳过 docker load（--skip-load）\n');
}

run(
  'docker',
  ['compose', 'up', '-d', '--pull', 'never', '--force-recreate', '--remove-orphans'],
  { cwd: outDir, dryRun },
);

if (!dryRun) {
  await waitFor('PostgreSQL 已就绪', postgresReady);
  console.log('\n应用数据库迁移（prisma migrate deploy）…\n');
  runPrismaMigrateDeploy({ dryRun });
  await waitFor('API 已就绪', apiReady, { timeoutMs: 180_000 });
  run('docker', ['compose', 'ps'], { cwd: outDir });
} else {
  console.log('\n（dry-run）将在 Postgres 就绪后执行 prisma migrate deploy\n');
  runPrismaMigrateDeploy({ dryRun: true });
}

const port = readHttpPortFromFile(envPath);
console.log('\n部署完成。');
console.log(`前端：http://<本机IP>:${port}/`);
console.log(
  '首次部署建议确保管理员：cd out && docker compose exec -T api node scripts/ensure-default-admin.cjs',
);
console.log('（亦可在首次登录时用 AUTH_BOOTSTRAP_* 自动开户）');
console.log('日常检查：pnpm run ps / pnpm run logs:api（在 deploy 目录）');
console.log('备份与回退：pnpm run backup / pnpm run rollback:list / pnpm run rollback -- <id>');
console.log('\n勿执行 docker compose down -v 或删除卷 ipqc-pgdata，否则会丢库。\n');