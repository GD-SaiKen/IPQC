/**
 * 手动备份：数据库 pg_dump + 当前镜像 docker save + out 内 compose/.env
 * 在 deploy 目录：pnpm run backup
 */
import { createBackup } from './lib/backup.mjs';
import { assertDocker } from './lib/docker-exec.mjs';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');

assertDocker();
createBackup({ reason: 'manual', dryRun });