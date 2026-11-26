# Docker 部署（离线打包 · Compose 运行）

面向 **局域网 / 内网 Windows Docker Desktop**（及同类环境）：开发机 `docker build` + `docker save` → U 盘拷整个 `deploy/` → 部署机 `docker load` + `compose up`。**默认不是** Kubernetes、也不是开发机 `docker compose up` 当日常 dev（日常仍用 `pnpm dev`）。

契约与兄弟项目 **data-hub**、**mold**、**part-complaint** 对齐；可拷贝片段见 [`knowledge/docker/`](knowledge/docker/)。**项目差异**（端口、必填密钥、是否挂外部网络）写在各仓 `deploy/README.md` 与 `deploy/.env.example`，本 skill 不复制全文。

## 1. 分工

| 位置 | 写什么 | 不写什么 |
|------|--------|----------|
| **本 skill** | 目录结构、打包/升级阶段、Dockerfile 与 nginx 契约、离线镜像策略、Secrets 边界 | 某一项目的 `HTTP_PORT`、业务主密钥字段名以外的运维细节 |
| **仓库 `deploy/`** | `pack.mjs`、`up.mjs` / `upgrade`、`docker-compose.yml`、` .env.example`、**`README.md`（操作清单）** | 业务 API 实现 |
| **仓库 `apps/*/.env.example`** | 本地开发变量说明 | 生产密钥（生产只进 `deploy/.env` → 打包进 `out/.env`） |
| **SDD 实施计划** | 本期是否新增部署文件、迁移是否在升级脚本里跑 | 不替代 `deploy/README.md` |

一句话：**skill 定形状，仓库 `deploy/README.md` 定按钮和密钥表。**

## 2. 目录契约

```text
<repo>/
├── apps/
│   ├── api/Dockerfile          # 构建上下文 = 仓库根目录
│   └── web/Dockerfile
│       └── nginx.conf          # 生产静态 + 反代 API（history fallback）
├── deploy/
│   ├── .env.example              # 提交；生产从 example 复制为 .env（不提交）
│   ├── .env                    # gitignore；打包时复制到 out/.env
│   ├── docker-compose.yml      # 模板；与 out 内副本一致
│   ├── pack.mjs                # 开发机：校验 → build 镜像 → save tar
│   ├── up.mjs 或 upgrade 脚本  # 部署机：load → compose up → 迁移/冒烟
│   ├── README.md               # 本项目部署说明书（必读）
│   ├── lib/                    # 可选：backup、rollback、docker-exec
│   ├── backups/                # gitignore；部署机本地备份
│   └── out/                    # gitignore；打包产物（随 U 盘走）
│       ├── <project>-images.tar
│       ├── docker-compose.yml
│       ├── .env
│       └── manifest.json       # 可选：commit、镜像列表、时间戳
└── package.json                # 根脚本：deploy:pack、upgrade（转调 deploy/）
```

| 规则 | 说明 |
|------|------|
| 拷到部署机的是 **整个 `deploy` 文件夹** | 含 `out/`；运维在 `deploy` 目录跑 Node 脚本，不必在部署机装 Git |
| `out/` 只放 **可运行最小集** | tar、compose、env；不要把源码 tree 当离线包（旧流程整仓拷贝仅遗留项目保留） |
| 镜像 tag 固定为 `:<project>-api:latest` 等 | `save` 与 compose 里 `image:` 一致；发版覆盖 tag，不靠 registry |
| Compose 名 `name: <project>` | 卷名、容器前缀可预期，避免与其他栈冲突 |

## 3. 打包流程（`pack.mjs`）

开发机前置：**Docker 已启**、**Node 已装**、已复制 `deploy/.env` 并填写**生产必填密钥**（脚本内 `assertEnv` 白名单校验，禁止占位符）。

推荐顺序（与 data-hub 一致，可按项目裁剪）：

1. **确保基础镜像本机存在**：`postgres:16`（或项目版本）、`node:*-alpine`、`nginx:*-alpine`。已存在则 **跳过 pull**（内网无法访问 Hub 时仍可打包）；不存在再 pull，失败则明示代理/镜像加速。
2. **（推荐）打包前门禁**：`pnpm run test`、`pnpm run build`（或项目约定的 lint + test）。避免坏包进 tar。
3. **Windows 可选**：打包前将 `TMP`/`TEMP` 指到仓库 `.cache/esbuild-tmp`，减轻杀毒占锁导致 Vite 构建 `Access is denied`。
4. **`docker build`**：上下文 **仓库根**；`-f apps/api/Dockerfile`、`-f apps/web/Dockerfile`；`--pull=false` 避免构建阶段访问 Hub。
5. **API 镜像冒烟（推荐）**：`docker run --rm <api:latest> node -e "require('reflect-metadata')"` 或执行项目 `smoke-api-image.mjs`，防 pnpm 工作区依赖未打进镜像。
6. **`docker save -o deploy/out/<project>-images.tar`**：列出 compose 用到的**全部**镜像（含 postgres、应用镜像）。
7. **复制** `deploy/docker-compose.yml`、`deploy/.env` → `out/`；可选写 `manifest.json`（`git rev-parse HEAD`、镜像列表、`createdAt`）。

根目录 `package.json` 暴露：

```json
"deploy:pack": "node deploy/pack.mjs"
```

部署机升级脚本名统一为 **`upgrade`** 或文档写死的 `node deploy/up.mjs`（mold 用 `update.mjs` 的遗留名保留，新仓优先 `upgrade`）。

## 4. Dockerfile 契约（pnpm monorepo · Nest API · Vite Web）

### 4.1 构建上下文

- **始终为仓库根**：`docker build -f apps/api/Dockerfile -t <project>-api:latest .`
- 多阶段：**build 阶段**装依赖并编译；**runtime 阶段**只拷 `dist`、`node_modules`、Prisma schema，非 root 用户跑 Node。

### 4.2 API（Nest + Prisma）

- `corepack enable` + `pnpm install --frozen-lockfile`；复制 `pnpm-lock.yaml`、`pnpm-workspace.yaml`、根 `package.json`、各 app `package.json`、`prisma/`。
- 构建前 `pnpm exec prisma generate`；构建 `pnpm --filter @<scope>/api run build`。
- 运行时 `WORKDIR` 指向 `apps/api`，`CMD ["node", "dist/main.js"]`（OpenSSL 旧算法需要时设 `NODE_OPTIONS`，与本地一致）。
- **不要在镜像里 baked `.env`**；运行时由 compose `env_file` + `environment` 注入。

### 4.3 Web（Vite + nginx）

- build 阶段：`pnpm install --frozen-lockfile --filter @<scope>/web...` + `pnpm --filter @<scope>/web run build`。
- runtime：`nginx:alpine` + `apps/web/nginx.conf` + `dist` → `/usr/share/nginx/html`。
- **开发期** Vite `proxy` 在 Docker 中**不生效**；生产由 **nginx 反代** `/api/` 到 `http://api:<PORT>`（与 [vue3.md](vue3.md) history 路由一致）。

### 4.4 nginx 必备

- `location /api/`（及项目需要的 `/oauth/`、`/mcp` 等）→ 反代 API 服务名（compose 里 `api`）。
- `location / { try_files $uri $uri/ /index.html; }` → Vue Router **history** 模式。

片段见 [`knowledge/docker/nginx.conf.snippet`](knowledge/docker/nginx.conf.snippet)。

## 5. Compose 契约（离线）

| 项 | 约定 |
|----|------|
| `pull_policy: never` | 部署机无外网，禁止 compose 拉 Hub |
| `image: <project>-*:latest` | 与 pack 时 tag、`docker save` 列表一致 |
| Postgres | 命名卷 `pgdata`，`name: <project>-pgdata` 防误删混用 |
| API `depends_on: postgres` | 升级脚本里 **等 PG 就绪** 再 `prisma migrate deploy` |
| Web `ports` | `${HTTP_PORT:-808x}:80`，端口写在 `deploy/.env` |
| 日志 | `json-file` + `max-size` / `max-file`（见 data-hub 默认 20m×5） |
| Linux 访问宿主机 | `extra_hosts: ["host.docker.internal:host-gateway"]`（MCP / 旁路服务） |

**禁止**日常更新时执行：`docker compose down -v`、`docker volume rm <project>-pgdata`、`docker volume prune`（会删库）。文档与脚本里写醒目警告。

**Windows Docker**：不要用 `net use` 盘符给容器 bind；**不要在容器内 mount CIFS**。共享盘由应用在进程内 SMB 读（data-hub 模式）或业务规定的其它方式，见项目 SDD。

## 6. 部署机升级（`upgrade` / `up.mjs`）

在 **`deploy` 目录**（不是 `out`）：

1. 检查 `out/` 内 tar、compose、`.env` 齐全。
2. **（生产默认）升级前备份**：`pg_dump`、当前镜像 tar、`out` 配置副本 → `deploy/backups/<时间戳>/`。
3. `docker load -i out/<project>-images.tar`。
4. `cd out && docker compose up -d --pull never --force-recreate --remove-orphans`。
5. 等 Postgres 健康后，在 API 容器内 **`prisma migrate deploy`**（或项目等价命令）。
6. 等 API 健康（`/api/health` 或项目路径）；首次部署文档写 **bootstrap 管理员** 命令。

开发机本地验 Docker：`pnpm run deploy:pack` 后 `pnpm run upgrade -- --no-backup`（避免反复 save 占盘）。

## 7. Secrets 与环境变量

| 规则 | 说明 |
|------|------|
| `deploy/.env` **不提交** | `.env.example` 只写键名、注释、占位符 |
| 打包复制 **同一份** 到 `out/.env` | 部署机不再手改键名，只改值时回开发机重打包或按 README 手改并留痕 |
| 与 `apps/api/.env` 分工 | 本地开发各自 `.env`；生产统一走 compose 注入 |
| 主密钥类变量 | 启动时校验非空、非占位、长度/ base64（见 pack 内 `assertEnv`） |
| **禁止**把真实密钥写进 Dockerfile、镜像层、SDD 正文 | 示例用 `REPLACE_*` |

新增配置项时：**同步** `apps/api/.env.example`、`deploy/.env.example`、`deploy/docker-compose.yml` 的 `environment`（若需在容器内可见）。

## 8. 与 Git / 发版的关系

- 打包默认基于 **本地 `main` 当前提交**（或文档约定的发版分支）；可选 `--sync-remote` 与 `origin/main` 快进对齐（见 [engineering.md](engineering.md) §6）。
- `manifest.json` 记录 `commit` / `commitFull`，便于部署机核对版本。
- 回滚：靠 `deploy/backups` + `rollback` 脚本或 README 手工步骤，**不是** `git checkout` 在部署机上操作。

## 9. Go / 单二进制 / Flutter

| 栈 | Docker 要点 |
|----|----------------|
| **Go** | 多阶段：`golang` build → `distroless` 或 `alpine`；迁移用 Job 或 upgrade 脚本 `migrate` 子命令 |
| **仅静态前端** | 单 `web` 镜像 + 可选无 API 的 compose |
| **Flutter Web** | `flutter build web` 进 nginx 镜像；移动 / 桌面发版不走本套 compose |

细节仍遵守本节离线 tar + compose 形状；Dockerfile 按语言惯例，**不**套用 Node 片段。

## 10. 实现与审查自检

- [ ] `deploy/README.md` 存在且与当前 compose 端口、密钥表一致  
- [ ] `deploy:pack` 可在开发机端到端产出 `out/<project>-images.tar`  
- [ ] API/Web Dockerfile 构建上下文为仓库根；Web 含 history fallback  
- [ ] compose 全服务 `pull_policy: never`；卷有稳定 `name:`  
- [ ] 升级脚本含 migrate（若用 Prisma）且文档警告勿 `down -v`  
- [ ] 新增 env 已进 `.env.example` 与 compose `environment`  
- [ ] SDD 实施计划列出本期是否改 deploy，未改则不动 compose 避免漂移  

## 11. 验证

| 阶段 | 命令 / 动作 |
|------|----------------|
| 打包前门禁 | 根目录 `pnpm run test`、`pnpm run build`（若 pack 已内置可只跑 pack） |
| 本地 Docker 烟测 | `pnpm run deploy:pack` → `pnpm run upgrade -- --no-backup` → 浏览器 + health |
| 部署机 | 按 `deploy/README.md` 跑 `upgrade`；查 `docker compose ps`、API 日志 |

canonical 参考实现：**data-hub** `deploy/`、`apps/*/Dockerfile`；带 git 快进与 manifest 的变体见 **mold** `deploy/pack.mjs`。