# IPQC 离线 Docker 部署（`deploy` 目录）

对齐 **dev-standards** `docker.md` 与兄弟项目 **data-hub** 的流程：开发机 `docker build` + `docker save` → **整个 `deploy` 文件夹**拷 U 盘 → 部署机 `docker load` + `compose up`。

| 项 | IPQC |
| --- | --- |
| 栈 | `postgres:16` + `ipqc-api` + `ipqc-web`（nginx 反代 `/api/`） |
| 默认 Web 端口 | **8086**（`HTTP_PORT`） |
| API 容器内端口 | **3006** |
| 数据库卷名 | `ipqc-pgdata`（**勿** `docker compose down -v`） |
| 打包前必填 | `deploy/.env` 中 `AUTH_BOOTSTRAP_PASSWORD`（非占位符） |
| 台账同步（可选） | 配置 `DATA_HUB_*` + `DATA_HUB_TOKEN_KEY`（见 `.env.example`） |
| 质量助手（可选） | 仅 **API** 读 `IPQC_AGENT_MODEL` / `IPQC_AGENT_API_KEY` / `IPQC_AGENT_BASE_URL`（见下文） |

产物在 **`deploy/out/`**（`ipqc-images.tar`、`docker-compose.yml`、`.env`、`manifest.json`）。运维脚本在 **`deploy/`** 根目录执行，不要只拷 `out`。

## 开发机：打包（有网、有 Docker）

1. 复制 `deploy/.env.example` → `deploy/.env`，填写 `AUTH_BOOTSTRAP_PASSWORD`；若对接 **data-hub** 共享盘同步，一并填写 `DATA_HUB_OAUTH_CLIENT_ID`、`IPQC_DATA_HUB_REDIRECT_URI`、`DATA_HUB_TOKEN_KEY` 等。
2. 仓库根目录：

```powershell
pnpm run deploy:pack
```

`deploy:pack` 会执行 `pnpm test`、`pnpm build`，构建 Docker 镜像并 `docker save` 到 `deploy/out/ipqc-images.tar`，同时对 API 镜像做依赖冒烟。

### 开发机本地烟测（可选）

```powershell
pnpm run deploy:pack
pnpm run upgrade
```

根目录 `upgrade` 带 `--no-backup`，避免反复备份占盘。正式部署机在 **`deploy` 目录**执行 `pnpm run upgrade`（默认升级前备份）。

## 部署机：一键升级

需 **Node.js** + **Docker Desktop**。在 **`deploy` 目录**：

```powershell
cd D:\workspace\IPQC\deploy
pnpm run upgrade
```

步骤：`docker load` → `compose up`（`pull_policy: never`）→ 等待 Postgres → `prisma migrate deploy` → 等待 `/api/auth/me` 可达。

| 执行位置 | 命令 | 升级前备份 |
| --- | --- | --- |
| 仓库根（开发机验 Docker） | `pnpm run upgrade` | 否 |
| `deploy` 目录（部署机） | `pnpm run upgrade` | 是 |

浏览器：`http://<本机IP>:<HTTP_PORT>/`（默认 **8086**）。

### 管理员账号

首次部署可任选其一：

- 使用 `AUTH_BOOTSTRAP_*`：库中无该手机号时，**首次成功登录**会自动开户（与本地开发一致）。
- 手动写入管理员：

```powershell
cd D:\workspace\IPQC\deploy\out
docker compose exec -T api node scripts/ensure-default-admin.cjs
```

### 对接 data-hub（共享盘同步）

在 `deploy/.env` 中设置：

- `DATA_HUB_API_ORIGIN` / `DATA_HUB_PUBLIC_ORIGIN`：部署机可访问的 data-hub 地址（同网段可用 `http://<主机>:8085`）。
- `IPQC_DATA_HUB_REDIRECT_URI`：须与 data-hub OAuth 客户端登记的回调一致，形如 `http://<IPQC主机>:8086/data/data-hub/callback`。
- `DATA_HUB_TOKEN_KEY`：base64 的 32 字节密钥，用于加密保存的 data-hub 刷新令牌。

`extra_hosts: host.docker.internal:host-gateway` 已配置，便于 API 访问宿主机上的 data-hub（按需填写 origin）。

### 质量助手（首件查数 / 分析 / 对策预览）

在 `deploy/.env` 中配置（**仅 `api` 服务读取**，勿写入 Web 镜像）：

| 变量 | 说明 |
| --- | --- |
| `IPQC_AGENT_MODEL` | Mastra 模型 ID，推荐 `provider/model`（如 `openai/gpt-4o-mini`）；仅写模型名时配合 `IPQC_AGENT_BASE_URL` 会自动按 `openai/<模型名>` 解析 |
| `IPQC_AGENT_API_KEY` | 大模型 API Key（OpenAI 兼容网关时必填） |
| `IPQC_AGENT_BASE_URL` | 可选，OpenAI 兼容 API 根路径（如企业内部网关 `https://…/v1`） |

未配置或不可达时：**登录与台账功能不受影响**；助手相关接口返回「未启用」提示。

助手事件流走 `GET /api/agent-runs/:id/events`。Web 容器内 nginx 对该路径 **关闭 proxy 缓冲**、`proxy_read_timeout` 为 **150s**（覆盖 15s 心跳与单轮 120s 上限），普通 `/api/` 与 Vue `history` 回退规则不变。详见 `apps/web/nginx.conf`。

打包时 `deploy:pack` 会对 API 镜像额外尝试 `import('@mastra/core')` 冒烟。

## 手工等价命令

```powershell
cd D:\workspace\IPQC\deploy\out
docker load -i ipqc-images.tar
docker compose up -d --pull never --force-recreate
```

## 更新发版

开发机 `pnpm run deploy:pack` → U 盘覆盖整个 `deploy` → 部署机 `cd deploy` → `pnpm run upgrade`。

**禁止**：`docker compose down -v`、`docker volume rm ipqc-pgdata`、`docker volume prune`（会删库）。

## 备份与回退

备份目录：`deploy/backups/`（建议 U 盘拷贝时带上，便于同机回退）。

```powershell
pnpm run backup
pnpm run rollback:list
pnpm run rollback -- <备份 id>
```

## 常用运维（在 `deploy` 目录）

| 命令 | 说明 |
| --- | --- |
| `pnpm run ps` | 查看 `out` 栈状态 |
| `pnpm run logs:api` | API 最近 100 行日志 |
| `pnpm run logs:web` | Web 最近 50 行日志 |
| `pnpm run down` | 停止容器（**不**删卷） |

## 目录结构

```text
deploy/
├── .env.example
├── .env                 # 本地/生产配置（gitignore）
├── docker-compose.yml
├── pack.mjs
├── up.mjs
├── README.md
├── lib/
├── out/                 # 打包产物（gitignore）
│   ├── ipqc-images.tar
│   ├── docker-compose.yml
│   ├── .env
│   └── manifest.json
└── backups/             # 部署机备份（gitignore）
```