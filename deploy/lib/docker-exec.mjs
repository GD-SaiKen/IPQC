import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { envPath, outDir } from './paths.mjs';

export function run(command, runArgs, { cwd = outDir, allowFail = false, stdio = 'inherit', dryRun = false } = {}) {
  const line = [command, ...runArgs].join(' ');
  console.log(`\n> ${line}\n`);
  if (dryRun) {
    return { status: 0, stdout: '' };
  }
  const result = spawnSync(command, runArgs, {
    cwd,
    stdio,
    shell: false,
  });
  if (!allowFail && result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  return result;
}

export function runCapture(command, runArgs, { cwd = outDir, input } = {}) {
  return spawnSync(command, runArgs, {
    cwd,
    encoding: 'utf8',
    shell: false,
    input,
  });
}

export function dockerImageExists(ref) {
  const r = spawnSync('docker', ['image', 'inspect', ref], { stdio: 'ignore', shell: false });
  return r.status === 0;
}

export function composePsQuiet(service) {
  const r = runCapture('docker', ['compose', 'ps', '-q', service], { cwd: outDir });
  if (r.status !== 0) {
    return '';
  }
  return (r.stdout || '').trim().split('\n').filter(Boolean)[0] || '';
}

export function postgresContainerRunning() {
  return Boolean(composePsQuiet('postgres'));
}

export function assertDocker() {
  const v = runCapture('docker', ['version'], { cwd: outDir });
  if (v.status !== 0) {
    console.error('未检测到 Docker，请先安装并启动 Docker Desktop。');
    process.exit(1);
  }
}

export function readHttpPortFromFile(envFilePath) {
  if (!fs.existsSync(envFilePath)) {
    return '8086';
  }
  const text = fs.readFileSync(envFilePath, 'utf8');
  const m = text.match(/^HTTP_PORT=(\d+)/m);
  return m ? m[1] : '8086';
}

export async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

export async function waitFor(label, testFn, { timeoutMs = 120_000, intervalMs = 2_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (testFn()) {
      console.log(`\n✓ ${label}\n`);
      return;
    }
    await sleep(intervalMs);
  }
  console.error(`\n超时：${label}（${timeoutMs / 1000}s 内未就绪）。`);
  run('docker', ['compose', 'ps'], { cwd: outDir, allowFail: true });
  run('docker', ['compose', 'logs', 'api', '--tail', '80'], { cwd: outDir, allowFail: true });
  process.exit(1);
}

export function postgresReady() {
  const r = runCapture(
    'docker',
    ['compose', 'exec', '-T', 'postgres', 'pg_isready', '-U', 'ipqc', '-d', 'ipqc'],
    { cwd: outDir },
  );
  return r.status === 0;
}

/** 在 API 镜像中执行 `prisma migrate deploy`（依赖 Postgres 已就绪） */
export function runPrismaMigrateDeploy({ dryRun = false } = {}) {
  run(
    'docker',
    [
      'compose',
      'run',
      '--rm',
      '--no-deps',
      '-T',
      'api',
      'node',
      '/app/node_modules/prisma/build/index.js',
      'migrate',
      'deploy',
      '--schema',
      '/app/prisma/schema.prisma',
    ],
    { cwd: outDir, dryRun },
  );
}

const AUTH_ME_READY_EXIT = 'process.exit(r.status===401||r.status===200||r.ok?0:1)';

/** 在部署机本机请求经 Web 反代的 /auth/me（与真实访问路径一致） */
function apiReadyViaHost() {
  const port = readHttpPortFromFile(envPath);
  const script = `const t=setTimeout(()=>process.exit(1),8000);fetch('http://127.0.0.1:${port}/api/auth/me').then(r=>{clearTimeout(t);${AUTH_ME_READY_EXIT}}).catch(()=>process.exit(1))`;
  const r = runCapture(process.execPath, ['-e', script], { cwd: outDir });
  return r.status === 0;
}

/** 在 API 容器内直连 3006（Web 未就绪时的回退） */
function apiReadyViaExec() {
  const script = `const t=setTimeout(()=>process.exit(1),8000);fetch('http://127.0.0.1:3006/api/auth/me').then(r=>{clearTimeout(t);${AUTH_ME_READY_EXIT}}).catch(()=>process.exit(1))`;
  const r = runCapture('docker', ['compose', 'exec', '-T', 'api', 'node', '-e', script], { cwd: outDir });
  return r.status === 0;
}

export function apiReady() {
  if (apiReadyViaHost()) {
    return true;
  }
  return apiReadyViaExec();
}