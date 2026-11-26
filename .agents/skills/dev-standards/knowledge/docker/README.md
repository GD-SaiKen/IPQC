# Docker 部署片段（拷贝到新仓库后改名）

规范说明见上级 [docker.md](../../docker.md)。本目录提供 **pnpm monorepo + Nest API + Vite/nginx Web + Postgres** 的最小模板；拷贝后全局替换：

- `<project>` → compose 名与镜像前缀（如 `data-hub`、`ipqc`）
- `@<scope>/api`、`@<scope>/web` → 实际 filter 名
- API 端口、健康检查路径、必填 `assertEnv` 键 → 按 `docs/项目-业务约定.md` 与 SDD

## 文件索引

| 文件 | 用途 |
|------|------|
| [api.Dockerfile.snippet](api.Dockerfile.snippet) | → `apps/api/Dockerfile` |
| [web.Dockerfile.snippet](web.Dockerfile.snippet) | → `apps/web/Dockerfile` |
| [nginx.conf.snippet](nginx.conf.snippet) | → `apps/web/nginx.conf` |
| [docker-compose.snippet.yml](docker-compose.snippet.yml) | → `deploy/docker-compose.yml`（删无关 env） |
| [pack.mjs.snippet](pack.mjs.snippet) | → `deploy/pack.mjs`（接项目 assertEnv、镜像列表） |
| [up.mjs.snippet](up.mjs.snippet) | → `deploy/up.mjs` 骨架 |

完整 **backup / rollback / smoke-api** 请从已落地项目 **data-hub** `deploy/lib/` 拷贝，不要在本 skill 长期维护多份脚本。

## 拷贝后根目录脚本

```json
"deploy:pack": "node deploy/pack.mjs",
"upgrade": "node deploy/up.mjs --no-backup"
```

`deploy/package.json` 可选：仅部署机脚本依赖时单独放 `type: module` 小包。

## `.gitignore` 建议追加

```gitignore
deploy/.env
deploy/out/
deploy/backups/
.cache/esbuild-tmp/
```