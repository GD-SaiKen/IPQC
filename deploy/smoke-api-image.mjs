import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 打包后验证 API 镜像在运行目录下能解析 Nest 运行时依赖（pnpm 工作区链在 apps/api/node_modules）。
 */
export function smokeApiImage(imageRef = 'ipqc-api:latest') {
  const checks = [
    { label: 'reflect-metadata', code: "require('reflect-metadata')" },
    { label: '@nestjs/core', code: "require('@nestjs/core')" },
    { label: '@nestjs/platform-express', code: "require('@nestjs/platform-express')" },
    { label: 'express', code: "require('express')" },
    { label: 'cookie-parser', code: "require('cookie-parser')" },
    { label: '@prisma/client', code: "require('@prisma/client')" },
    {
      label: '@mastra/core',
      code: "import('@mastra/core').then(() => console.log('mastra ok'))",
    },
  ];

  for (const { label, code } of checks) {
    const line = `docker run --rm --entrypoint node ${imageRef} -e ${JSON.stringify(code)}`;
    console.log(`\n> 镜像冒烟：${label}\n> ${line}\n`);
    const dockerArgs = ['run', '--rm', '--entrypoint', 'node', imageRef];
    if (label === '@mastra/core') {
      dockerArgs.push('--input-type=module', '-e', code);
    } else {
      dockerArgs.push('-e', code);
    }
    const result = spawnSync('docker', dockerArgs, { stdio: 'inherit', shell: false });
    if (result.status !== 0) {
      console.error(
        `\nAPI 镜像冒烟失败：无法在容器内加载 ${label}。请检查 apps/api/Dockerfile 是否复制了 apps/api/node_modules。\n`,
      );
      process.exit(result.status ?? 1);
    }
  }
  console.log('\n✓ API 镜像依赖冒烟通过\n');
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  smokeApiImage();
}