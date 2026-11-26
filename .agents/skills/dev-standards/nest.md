# NestJS 落地

先读 [SKILL.md](SKILL.md)「前后端统一约定」和 [backend.md](backend.md)。本节只说明 **Nest + Prisma** 如何落到文件。依赖均为公开包：`@nestjs/common`、`@nestjs/swagger`、`class-validator`、`class-transformer`、`@prisma/client`。

应用根目录是包根；monorepo 时是 `apps/<app>/`。多应用共用的拦截器、过滤器、Prisma 模块放 `libs/common`，由各应用引用，不在每个 app 里复制一份。业务模块与测试的对应关系见 [backend.md](backend.md) §2。

### 关于 `src/`（与官网 `nest new` 的差异）

Nest 默认把 **可编译的业务树** 放在 `src/`，包根只留 `nest-cli.json`、`tsconfig`、测试配置等。`src/` 的常见作用不仅是「多一层目录」，而是：

| 作用 | 说明 |
|------|------|
| **业务边界** | `main.ts`、`app.module.ts`、`modules/`、`common/` 都在 `src/` 下，与配置、脚本、生成物、夹具清晰分开 |
| **路径别名** | `tsconfig` 里 `@/*` → `src/*`（或 `@app/*`），import 稳定、不跟仓库根目录其它包混淆 |
| **构建入口** | `nest build` 默认以 `src` 为编译根，dist 镜像与源码树一致 |

**本 skill 默认（monorepo 的 `apps/<app>/`）**：业务树在 **`src/`**（`main.ts`、`app.module.ts`、`common/`、`modules/`）；包根留 `nest-cli.json`、`tsconfig`、`vitest.config.ts`、**`__test__/`**；Prisma Client 在 **`src/generated/`**（与 `src` 并列，镜像 `src/` 下路径）。`nest-cli.json` 的 `sourceRoot` 为 `src`；`tsconfig` 可设 `paths`：`@api/*` → `src/*`（别名名以 SDD 为准）。

**例外**：若本期 SDD 写明应用包根无 `src`（历史脚手架），以 SDD 为准；三层与 `dto/`/`vo/` 约定不变，仅整体少一层目录。

## 1. 和后端规范的对应

| [backend.md](backend.md) | Nest |
|--------------------------|------|
| 接入层 | `*.controller.ts` |
| 领域层 | `*.service.ts` |
| 数据访问层 | 默认注入 `PrismaService`；要替换实现时再写 `*.repository.ts` |
| 入参模型 | `dto/*.dto.ts` + `class-validator` |
| 出参模型 | `vo/*.vo.ts`：`@ApiProperty` 描述 `data`；领域层 `Promise<XxxVo>` 与组装字段一致 |
| 响应信封 | `main.ts` 注册全局拦截器与异常过滤器；Controller `return` 业务载荷 |
| 模块装配 | `*.module.ts` |

## 2. 目录

```text
apps/<app>/
├── nest-cli.json
├── tsconfig.json
├── vitest.config.ts
├── src/
│   ├── generated/               # Prisma Client（常 gitignore，须在 rootDir 内）
│   ├── main.ts
│   ├── app.module.ts
│   ├── common/
│   │   ├── dto/page-query.dto.ts
│   │   ├── dto/operation-result.dto.ts
│   │   ├── http/
│   │   ├── swagger/api-ok-response-wrapped.ts
│   │   ├── prisma/prisma.module.ts
│   │   └── utils/pagination.ts
│   └── modules/
│       ├── auth/              # 需要登录时：jwt-auth.guard、public、current-user 装饰器
│       └── <domain>/
│           ├── <domain>.module.ts
│           ├── <domain>.controller.ts
│           ├── <domain>.service.ts
│           ├── dto/
│           └── vo/
└── __test__/                  # 镜像 src/ 下路径，不进 dist
    ├── common/utils/pagination.test.ts
    └── modules/<domain>/<domain>.service.test.ts
```

业务代码只放在 `src/modules/<domain>/`。被测文件 `src/modules/user/user.service.ts` 对应测试 `__test__/modules/user/user.service.test.ts`（省略 `src/` 前缀，与 `src/` 内相对路径一致）。测试 import 业务模块时用相对路径 `../../src/...` 或 SDD 约定的 `@api/*` 别名。

### 2.1 复合领域：仍是一个 `XxxModule`，内部分子目录

当 `modules/<domain>/` 里文件超过一层可扫读（多条业务线、共享传输层、或多种接入层），**不要**拆成多个 Nest `Module` 注册进 `app.module`，除非子域要独立导出给其他应用。做法：

```text
modules/<domain>/
├── <domain>.module.ts          # 唯一装配：controllers / providers / exports
├── index.ts                    # 对外 re-export 领域服务（给其它模块 / MCP）
├── core/                       # 本子域共享、无 Nest 路由（客户端、加解密、枚举）
│   └── …
├── <facet-a>/                  # 一条业务线：controller + service + dto/
├── <facet-b>/
└── …
```

约定：

| 项 | 写法 |
|----|------|
| 装配 | 只在根目录保留 `<domain>.module.ts`；子目录不再各建 `*.module.ts` |
| 接入层 | 每条业务线各自的 `*.controller.ts`；路由前缀按资源拆（例如 `erp` 与 `erp/source-sync`） |
| 子目录 `dto/` | 只放该子域的入参；跨子域常量 / 解析放 `core/`，不要叫 `dto` |
| 模块间引用 | 其它 `modules/*` 只 import 根 `index.ts` 或 `exports` 里的 Service，不钻子路径 |
| 子域互引 | 优先 `core/`；子目录之间允许依赖，但避免环（共享逻辑下沉 `core/`） |

参考：`data-hub` 的 `modules/erp/`（`core/`、`query/`、`source-sync/`、`dead-stock/`）。

## 3. Controller

`@Inject` 字段注入 Service。路由 `@Controller('<resources>')`，资源用复数；管理端加统一前缀时写成 `@Controller('admin/<resources>')`，全应用同一个前缀。

```typescript
@ApiTags('User')
@Controller('admin/users')
export class UserController {
  @Inject(UserService)
  private readonly userService: UserService;

  @Post()
  @ApiBody({ type: CreateUserDto })
  @ApiOkResponseWrapped(UserListItemVo)
  create(@Body() dto: CreateUserDto, @CurrentUserId() userId: number) {
    return this.userService.create(dto, userId);
  }

  @Get()
  @ApiOkResponseWrapped(UserListResponseVo)
  findAll(@Query() query: FindUserQueryDto) {
    return this.userService.findAll(query);
  }
}
```

- 列表用 `@Query()`，主键用 `@Param('id', ParseIntPipe)`。
- 方法只 `return` Service 的结果，不组装 `{ code, data, msg }`。
- `@ApiOkResponseWrapped(VoClass)` 让 Swagger 展示成功信封内的 `data`。实现放在 `common/swagger/api-ok-response-wrapped.ts`：`ApiExtraModels` + `ApiOkResponse`，schema 含 `code`、`message`、`msg`、`data`（`$ref` 指向 VO）。**遗留契约**（与 Python `success_response` 一致：`message: success`、`msg: 操作成功`）用第二参数 `legacy: true`；类或方法上同时标 `@LegacyContract()`，与全局拦截器一致。新 REST 资源用默认信封（见 [SKILL.md](SKILL.md)）。OpenAPI 的 `$ref` 见 [@nestjs/swagger](https://docs.nestjs.com/openapi/operations)。
- 探针等裸 JSON：`@SkipResponseWrap()`，**不加** `@ApiOkResponseWrapped`。

`XxxModule` 只注册本模块的 Controller 与 Service。其它模块要用时 `exports: [XxxService]`。

## 4. Service

文件顶部声明查询字段，列表与详情分开，响应里不出现密码：

```typescript
const USER_LIST_SELECT = {
  id: true,
  userName: true,
  nickName: true,
  status: true,
  createTime: true,
} as const satisfies Prisma.UserSelect;
```

- 列表：`getPagination(query)` 得到 `page`、`pageSize`、`skip`、`take`，再 `count` + `findMany`（可放在 `$transaction`）。
- 唯一约束：捕获 `Prisma.PrismaClientKnownRequestError` 且 `code === 'P2002'`，按字段映射成中文后 `throw new BadRequestException(msg)`。
- 软删：`updateMany({ where: { id, delFlag: 0 }, data: { delFlag: 1, updateBy: userId } })`，`count === 0` 则 `NotFoundException`。
- 部分更新：只保留 `!== undefined` 的字段；一个可写字段都没有则 `BadRequestException('没有可更新的字段')`。
- Service 里对 DTO 使用 `import type`。

`getPagination` 放在 `common/utils/pagination.ts`：`page` 默认 1，`pageSize` 默认 10 且不超过 100，`skip` 超过上限（如 100000）则 `BadRequestException`。规则与 [SKILL.md](SKILL.md) 的分页参数一致。

## 5. 入参与出参（`dto/` 与 `vo/`）

分工见 [backend.md](backend.md) §3.1。文件一律在 **子目录** `dto/`、`vo/`，后缀 **`.dto.ts` / `.vo.ts`**，文件名 **kebab-case**（如 `login-result.vo.ts`）。

| 位置 | 写法 |
|------|------|
| `common/dto/page-query.dto.ts` | `page = 1`、`pageSize = 10`，`@IsInt` `@Min` `@Max(100)`，`@Type(() => Number)` |
| `dto/create-*.dto.ts` | `class-validator` + `@ApiProperty` |
| `dto/update-*.dto.ts` | `extends PartialType(CreateXxxDto)`（从 `@nestjs/swagger` 引入） |
| `dto/find-*-query.dto.ts` | `extends PageQueryDto`，筛选项 `@IsOptional` + `@ApiPropertyOptional` |
| `vo/*.vo.ts` | **class** + 每个字段 `@ApiProperty` / `@ApiPropertyOptional`；嵌套用 `type: () => ChildVo`；JSON 字段 **camelCase** |
| `vo/*-list-response.vo.ts` | `list`、`total`、`page`、`pageSize`（与 [SKILL.md](SKILL.md) 一致；遗留分页若仍用 `size` 单独建 VO 或在 SDD 注明） |
| `common/dto/operation-result.dto.ts` | 写操作结果：`{ id, updated }` / `{ id, deleted }` / `{ ok: true }` |

领域层 `private toXxxOut(entity): XxxVo` 显式返回类型；敏感列不出现在 VO 与 Prisma `select` 中。时间范围用 ISO 字符串（`@IsDateString`）。结束时间不早于开始时间时，在 DTO 上用自定义 `ValidatorConstraint`。

## 6. 入口：信封只包一次

`main.ts`：

```typescript
app.useGlobalFilters(new HttpExceptionFilter());
app.useGlobalInterceptors(new ApiResponseInterceptor());
app.useGlobalPipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    transformOptions: { enableImplicitConversion: true },
  }),
);
```

`ApiResponseInterceptor`：若返回值已含 `code`、`data`、`msg`、`message` 则原样透出；否则按元数据包装——**`@LegacyContract()`** → `{ code: 200, data, message: 'success', msg: '操作成功' }`；默认新 REST → `{ code: 200, data, msg: 'success', message: '操作成功' }`（与 [SKILL.md](SKILL.md)）。方法上可用 `@SuccessMessage('创建成功')` 覆盖 `message` / `msg`。

`HttpExceptionFilter`（`@Catch()`）按 [SKILL.md](SKILL.md) 写失败信封：

- `HttpException`：HTTP 状态即 `code`，`msg` 用上表英文标识。异常文案（数组则用 `'; '` 拼成一条）写入 **`message`**。`data` 为 `null`。
- 领域代码抛中文：`throw new BadRequestException('用户名已存在')`，过滤器把它放到 `message`，`msg` 仍是 `bad_request`。
- `PrismaClientKnownRequestError`：`P2002` → 409 / `conflict`，`P2025` → 404 / `not_found`，`P2003` / `P2000` → 400 / `bad_request`。`message` 用中文，不带 SQL。
- 其它异常：500，`msg` 为 `internal_error`，`message` 为「服务器繁忙，请稍后重试」，堆栈只写日志。
- 日志里的 query、body 去掉 `password`、`token`、`authorization`、`cookie`。

## 7. 鉴权

需要登录时，根模块注册全局守卫：

```typescript
{ provide: APP_GUARD, useClass: JwtAuthGuard }
```

`JwtAuthGuard` 继承 `AuthGuard('jwt')`。`@Public()` 用 `SetMetadata('isPublic', true)`，守卫里 `Reflector.getAllAndOverride` 为真则放行。Swagger 这类没有控制器方法的路径才用路径白名单，业务接口一律用 `@Public()`。

当前用户从 `request.user` 读取，做成参数装饰器 `@CurrentUserId()`，取不到则 `UnauthorizedException`。登录、刷新令牌的 Cookie 只写在 auth 的 Controller 里。

## 8. 数据（Prisma）

| 项 | 约定 |
|----|------|
| Schema / 迁移 | 仓库根 `prisma/schema.prisma`、`prisma/migrations/`；monorepo 共用一套库时 schema **不进** `apps/<app>/` |
| Prisma 7 配置 | 根目录 `prisma.config.ts` 声明 `datasource.url`（环境变量）；schema 里 **不写** `url` |
| Client 生成 | `generator` 默认输出到 `apps/<app>/src/generated/prisma`（与 `rootDir: src` 一致）；亦可 SDD 指定包根 `generated/` 并放宽 `rootDir`。须 **gitignore**；CI/本地先 `prisma generate` 再 `build` |
| 运行时 | `PrismaService extends PrismaClient`，`PrismaModule` 全局导出；无 `DATABASE_URL` 时允许探针降级，但须在 `onModuleInit` 跳过 `$connect`，业务路由按 SDD 返回 503 或集成测试 `overrideProvider` |
| 驱动适配器 | Prisma 7 构造 `PrismaClient` 时传 `{ adapter }`（如 `@prisma/adapter-pg` + `pg.Pool`）；派生类构造函数内 **先 `super(...)` 再访问 `this`** |
| 物理列名 | Prisma 字段 camelCase + `@map` / `@@map` 对齐库表 snake_case |
| 领域查询 | 列表/详情在 Service 顶部 `as const satisfies Prisma.XxxSelect`，禁止 `select *` 带出密码哈希 |
| Repository | 仅当要替换存储实现或抽象共享接口时再建 `*.repository.ts`；默认领域层直调 `this.prisma` |

软删字段 `delFlag`（0 正常，1 已删），审计字段 `createBy`、`updateBy`。密码用 `bcrypt` 或 `bcryptjs`。生产不用 `db push` / reset，结构变更只走 `prisma migrate deploy`。

Docker：迁移在 **升级脚本**里对 API 镜像执行 `prisma migrate deploy`；镜像构建阶段只 `prisma generate`。见 [docker.md](docker.md) §6。

[Prisma 与 Nest](https://www.prisma.io/docs/orm/more/help-and-troubleshooting/prisma-and-nestjs)。
