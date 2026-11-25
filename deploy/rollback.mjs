/**
 * 回退到指定备份 id
 * 在 deploy 目录：pnpm run rollback -- 20261112-104530
 * 列表：pnpm run rollback:list
 */
import { assertDocker } from './lib/docker-exec.mjs';
import { printBackupList, rollbackTo } from './lib/rollback.mjs';

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const positional = argv.filter((a) => !a.startsWith('--'));

const dryRun = flags.has('--dry-run');
const skipPreBackup = flags.has('--skip-pre-backup');

assertDocker();

if (!positional.length) {
  printBackupList();
  process.exit(0);
}

rollbackTo(positional[0], { dryRun, skipPreBackup });