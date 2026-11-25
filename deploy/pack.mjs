import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCommand } from './run-command.mjs';
import { smokeApiImage } from './smoke-api-image.mjs';

const deployDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.dirname(deployDir);
const outDir = path.join(deployDir, 'out');
const envFile = path.join(deployDir, '.env');

/** Windows 下 esbuild 使用系统 %TEMP% 时易被杀毒/索引锁文件，导致 vite 构建报 Access is denied。 */
function useProjectTempDirIfWindows() {
  if (process.platform !== 'win32') {
    return;
  }
  const tmpDir = path.join(repoRoot, '.cache', 'esbuild-tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  process.env.TMP = tmpDir;
  process.env.TEMP = tmpDir;
}

function run(command, args, cwd = repoRoot) {
  runCommand(command, args, { cwd });
}

function dockerImageExists(ref) {
  const result = spawnSync('docker', ['image', 'inspect', ref], {
    cwd: repoRoot,
    stdio: 'ignore',
    shell: false,
  });
  return result.status === 0;
}

/** 能连 Hub 时更新；连不上但本机已有镜像则跳过 pull，避免国内网络直接失败。 */
function ensureDockerImage(ref) {
  if (dockerImageExists(ref)) {
    console.log(`\n本机已有镜像 ${ref}，跳过 docker pull（无需访问 Docker Hub）。\n`);
    return;
  }
  console.log(`\n本机没有 ${ref}，尝试 docker pull…\n`);
  const pull = spawnSync('docker', ['pull', ref], {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: false,
  });
  if (pull.status === 0) {
    return;
  }
  console.error(
    `\n拉取 ${ref} 失败（多为无法访问 registry-1.docker.io）。\n` +
      '请：开 VPN/代理并在 Docker Desktop → Settings → Resources → Proxies 配置；' +
      '或配置镜像加速后手动执行 docker pull ' +
      ref +
      '，再重新 pnpm run deploy:pack。\n',
  );
  process.exit(pull.status ?? 1);
}

function assertTokenKeyIfLedgerSyncEnabled(text) {
  const clientId = text.match(/^DATA_HUB_OAUTH_CLIENT_ID=(.*)$/m)?.[1]?.trim();
  if (!clientId) {
    return;
  }
  const m = text.match(/^DATA_HUB_TOKEN_KEY=(\S+)/m);
  if (!m?.[1]) {
    console.error('已配置 DATA_HUB_OAUTH_CLIENT_ID 时，deploy/.env 须填写 DATA_HUB_TOKEN_KEY（base64 32 字节）。');
    process.exit(1);
  }
  let keyBytes;
  try {
    keyBytes = Buffer.from(m[1], 'base64');
  } catch {
    console.error('DATA_HUB_TOKEN_KEY 不是合法的 base64。');
    process.exit(1);
  }
  if (keyBytes.length !== 32) {
    console.error(`DATA_HUB_TOKEN_KEY 解码后须为 32 字节，当前为 ${keyBytes.length} 字节。`);
    process.exit(1);
  }
}

function assertEnv() {
  if (!fs.existsSync(envFile)) {
    console.error('缺少 deploy/.env，请从 deploy/.env.example 复制并填写生产配置。');
    process.exit(1);
  }
  const text = fs.readFileSync(envFile, 'utf8');
  const pwd = text.match(/^AUTH_BOOTSTRAP_PASSWORD=(.*)$/m)?.[1]?.trim();
  if (!pwd || pwd === 'REPLACE_WITH_STRONG_PASSWORD') {
    console.error('deploy/.env 中 AUTH_BOOTSTRAP_PASSWORD 为空或仍为占位符，打包前请先填写。');
    process.exit(1);
  }
  assertTokenKeyIfLedgerSyncEnabled(text);
}

function writeManifest() {
  let commit = 'unknown';
  const rev = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false,
  });
  if (rev.status === 0 && rev.stdout?.trim()) {
    commit = rev.stdout.trim();
  }
  const manifest = {
    project: 'ipqc',
    commit,
    createdAt: new Date().toISOString(),
    images: ['postgres:16', 'ipqc-api:latest', 'ipqc-web:latest'],
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

assertEnv();
fs.mkdirSync(outDir, { recursive: true });

ensureDockerImage('postgres:16');
ensureDockerImage('node:22-alpine');
ensureDockerImage('nginx:1.27-alpine');

useProjectTempDirIfWindows();

console.log('\n=== 打包前校验：单元测试 + 本地构建 ===\n');
run('pnpm', ['run', 'test'], repoRoot);
run('pnpm', ['run', 'build'], repoRoot);

run('docker', [
  'build',
  '--pull=false',
  '-f',
  'apps/api/Dockerfile',
  '-t',
  'ipqc-api:latest',
  repoRoot,
]);
smokeApiImage('ipqc-api:latest');

run('docker', [
  'build',
  '--pull=false',
  '-f',
  'apps/web/Dockerfile',
  '-t',
  'ipqc-web:latest',
  repoRoot,
]);

const tarPath = path.join(outDir, 'ipqc-images.tar');
if (fs.existsSync(tarPath)) {
  fs.unlinkSync(tarPath);
}
run('docker', ['save', '-o', tarPath, 'postgres:16', 'ipqc-api:latest', 'ipqc-web:latest']);

fs.copyFileSync(path.join(deployDir, 'docker-compose.yml'), path.join(outDir, 'docker-compose.yml'));
fs.copyFileSync(envFile, path.join(outDir, '.env'));
writeManifest();

console.log('\n打包完成。产物目录：');
console.log(outDir);
console.log('\n请把整个 deploy 文件夹拷到 U 盘 / 部署机（例如 D:\\workspace\\IPQC\\deploy）。');
console.log('部署机：进入 deploy 目录后执行 pnpm run upgrade（见 deploy/README.md）');