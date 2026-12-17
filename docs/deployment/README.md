# FlowCommerce · CloudBase 个人版交接

当前站点继续用原有云托管服务、网关、访问方式及 8080 端口。运行文件按[已有发布流程](../../.github/automation/README.md)从上次验收的镜像增量更新。无需另购服务器、挂载独占持久盘或单独配置原生 COS。可选的[独立 Linux 部署](LINUX.md)和同目录的 Dockerfile、runtime.example、verify.sh 不参与本次云托管发布。

## 合并前在现有环境核对

1. 在该环境的云数据库中新建私有文档集合 `fc_creation`，已有集合先核实用途和结构。仅服务端可读写，客户端禁止直连。给 `seq` 建升序普通索引。运行身份需要查询、按 ID 读取、写入及[数据库事务](https://docs.cloudbase.net/database/transaction)权限。不要手工创建 `head` 或填写 `seq`。
2. 使用现有的[云存储](https://docs.cloudbase.net/storage/sdk)。确认 `fc-private/` 和 `fc-temporary/` 禁止匿名读写，服务端能上传、下载、获取临时链接及清理临时对象。原有业务目录的访问规则保持不变。给 `fc-temporary/` 单独配置一天后清理的兜底规则，覆盖实例在上传后意外退出的情况。不要对 `fc-private/` 设置自动过期。
3. 按下表核对**云托管服务的运行环境变量**，沿用现有值。模板见 [根目录 .env.example](../../.env.example)。GitHub 发布环境中的同名变量不会自动写进运行容器。发布脚本会沿用并核对运行配置，切勿将真实密钥放进 Git、前端、公开日志或 PR。
4. 核对现有镜像能运行 Node 24、安装生产依赖和写入临时目录，并保留原有的启动命令与网关。增量发布器检测到锁文件变化会执行 `npm ci --omit=dev --ignore-scripts --no-fund --no-audit`。保留可选依赖。Linux x64 和 arm64 缺少系统 FFmpeg 或 FFprobe 时，程序会使用锁定的对应平台二进制。合成字幕需要可用字体。

| 服务端配置 | 设置及检查 |
| --- | --- |
| `CLOUDBASE_ENV_ID` | 与现网数据库和云存储所在环境一致。运行环境已提供正确的 `TCB_ENV`、`CLOUDBASE_ENV` 或 `CLOUD_BASE_ENV_ID` 时可复用。优先读取左列变量。上线前在工作区接口确认实际启用了云端存储。 |
| CloudBase 运行身份 | 优先复用[云托管的 SDK 鉴权](https://docs.cloudbase.net/api-reference/webv4/quick-start/nodejs)。若环境需要单独授权，使用该环境支持的服务端 SDK 配置，如 `CLOUDBASE_APIKEY`。GitHub 发布用的 `CLOUDBASE_API_KEY` 单独保管，不拿来给应用下发。 |
| `FC_PUBLIC_ORIGIN` | 直连 HTTPS 代理时建议设为站点的完整 HTTPS 源，末尾不带斜杠。沿用原网关时由网关检查浏览器来源。 |
| `NIGUANG_API_KEY` | 拟光服务端密钥。云端仅读取环境变量。未设置仍可阅读、手改和导出。 |
| `FC_CREATION_BUDGET_CNY` | 人民币累计预算。云端默认 0。首次检查保留 0，核实供应商额度后按批准额度配置。订单按已扣金额或保守预留计入，额度不会按天自动重置。 |
| `FC_INFLIGHT_GLOBAL`、`FC_INFLIGHT_VIDEO` | 可按实例资源下调并发。初次验证可分别设为 2 和 1，先检查视频合成峰值内存和临时空间。 |

服务能识别环境 ID 时会自动启用云端存储。希望缺少环境 ID 时直接停止启动，可显式指定 `FC_RUNTIME=cloudbase`。云端读写失败会返回错误，不会把业务记录转存到容器磁盘。请勿套用独立 Linux 的 `FC_RUNTIME=gateway`、`FC_CREATION_DIR` 或 `FC_REF_STORAGE` 配置。

## 付费授权

保留现网的浏览器工作区。可访问页面的访客能阅读并保存自己的草稿，获得付费授权前不能调用拟光。预置文案直接作为首版。手工编辑、预览影响范围和查看版本不创建模型订单。

1. 让指定使用人在同一浏览器、同一站点下打开 `/api/creation/v1/workspace`，将 `workspace` 的 64 位摘要交给有权限的管理员。不要传递 Cookie。管理员需要独立核实使用人身份和工作区。
2. 管理员在私有集合 `fc_creation` 中新增一条记录。文档 ID 为 `grant-` 接摘要的前 24 个字符。`owner` 为完整摘要字符串，`spend` 为布尔值 `true`，`expires` 为约定截止时间的 Unix 毫秒整数。不要填 `seq`。到期、删除授权或把 `spend` 改为 `false` 后，未提交给模型的排队任务也会复核授权。已被供应商接收的订单仍可能产生费用。
3. 同一工作区重新请求 `/api/creation/v1/workspace`，配置和预算齐备时 `authorized` 应为 `true`。再核对 `/api/creation/v1/status` 的 `ready`、`generation` 和 `video`。这里的能力状态无法代替一次真实的临时链接取图检查。
4. 已接入可信身份代理的环境可以继续使用原有的签名身份及 `creation:read`、`creation:write`、`creation:spend` 权限。代理必须先清除客户端自带的身份头。默认公网网关会剥离该头，使用上面的工作区授权即可。

浏览器工作区依赖同站点的 HttpOnly Cookie，清除站点数据、换浏览器或更换域名会失去原入口。不要用授权摘要作为登录凭证。需要跨设备访问时应先接入稳定身份并安排数据迁移。

## 数据和更新

- 版本、草稿、任务和审批记录写入云数据库。大记录存入 `fc-private/records/`，图片、音乐及成片存入 `fc-private/assets/`，下载时核对摘要。临时转码文件随处理结束清理。保留原有浏览器业务资料和本机开发数据，本次没有自动导入旧 SQLite 或其他浏览器的草稿。
- 工作进程在事务中领取任务，模型调用前保存提交标记。受理状态不明时暂停自动重发，先查供应商订单。审核通过后才把建议写成新版本。实例启动和新请求会唤醒队列。若[实例缩容至零](https://docs.cloudbase.net/run/deploy/configuring/autoscaling/about-instance-autoscaling)，后台轮询和清理可能推迟到下一次唤醒。
- 视频只为本次已授权的 JPEG 申请 HTTPS 临时地址。提交前检查匿名取图、摘要、顺序和剩余有效期。下载开始、任务终止或链接超时后清理临时对象。访问失败、链接不符合要求时不提交视频订单。
- 升级前核对当前环境 ID、存储路径、工作区访问与未完成订单。数据库和云文件应使用同一个恢复时间点。若已有数据保护策略，先验证能恢复。回退应用版本时保留集合和文件，旧镜像可能无法展示新记录。不要删除集合或手改游标来消除报错。
- 当前读模型适用于小规模试销。冷启动要分页载入创作记录，媒体按需下载。关注云数据库读写量、集合规模、临时空间及内存，尤其在多人同时生成视频时。

## 合并与验收

- [ ] 本地运行 `python3 -B -m unittest discover -s .github/automation`（Python 3.11 或更新版本）、`node --test` 和 `npm run build`。云数据库与云存储自动化测试使用模拟服务，未操作生产数据。
- [ ] 本机启动预览后，用 Playwright 执行 tests/creator-picks.browser.mjs、tests/creator-discovery.browser.mjs、tests/outreach.browser.mjs 和 tests/creation-chains.browser.mjs，传入本机预览地址。多人勾选属于历史版本的界面，现版使用单选及独立的邀约审核。
- [ ] 配置模板属于人工审查路径。确认上述运行条件后，通过普通合并提交合入 `main`。定时工作流启用时会重新跑测试、构建及增量发布。保留原有网关与配置。部署负责人可以先使用现有工作流的 `dry_run` 演练。
- [ ] 在云端检查 `/healthz`、预设商品与推广页。另查 `/api/creation/v1/workspace`，确认返回摘要。用同一浏览器手改一份内容并保存，切换实例或更新版本后重新打开，确认历史、素材和任务仍在。另一浏览器不得读到该工作区的记录。
- [ ] 选 FC-13 的一个达人和方向，确认 UI 只有原有字段及 AI 操作。保存后先核对首版。无授权时不得下单。有预算和授权后，用“AI 修改”填写意见，或用“重新生成”留空重写。核对影响范围，确认后才调用拟光。拒绝不覆盖原稿，接受后刷新仍保留。使用另一个人选时内容应隔离。
- [ ] 用一张获准测试的参考图检查临时链接，核验有效期内可匿名读取、删除后无法读取、私有原件不公开。需要真实视频下单时另核实授权与费用。核对 FC-12 两版预置视频、字幕字体和合成结果。
- [ ] 更新后核对发布标记、云托管版本、100% 流量、原环境变量、原挂载和端口。记录测试结果和脱敏错误，禁止记录链接签名、Cookie 或密钥。
