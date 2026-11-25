import { spawnSync } from 'node:child_process';

const WIN_SCRIPT_CMDS = new Set(['pnpm', 'npm', 'npx']);

/**
 * 在 deploy 脚本里拉起子进程（Windows 上 pnpm 等为 .cmd，须走 shell）。
 */
export function runCommand(command, args, { cwd } = {}) {
  const line = [command, ...args].join(' ');
  console.log(`\n> ${line}\n`);

  const base = { cwd, stdio: 'inherit', env: process.env };
  const result =
    process.platform === 'win32' && WIN_SCRIPT_CMDS.has(command)
      ? spawnSync(line, { ...base, shell: true })
      : spawnSync(command, args, { ...base, shell: false });

  if (result.error) {
    console.error(`\n命令执行失败：${result.error.message}\n`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}