# 可选的独立 Linux 部署与离线检查

本页仅供已有独立 Linux 环境使用。当前云托管请按 [CloudBase 交接](README.md) 操作。

此方案使用 **一个常驻 Node 进程、一块独占持久盘、一个可信 HTTPS 入口**。旧版独立方案在本机 Linux amd64 断网容器做过核验。生产登录、私有 COS、供应商取图和账单留待云端授权。统一入口同时提供预设、商家新商品和后端 HTTP 生成。没有拟光凭据也能在已授权的工作区阅读、手改和导出。

## 1. 构建离线可验收的镜像

在与交接包相同提交的完整干净仓库根目录执行。包中提供 `docs/deployment`，不含源码或商家数据。先确认 Docker Engine、Buildx 和足够磁盘可用。跨架构运行时准备相应模拟器。构建阶段需要访问 Docker Hub、Debian 和 npm，运行验证完全断网。

```sh
git status --short
git rev-parse HEAD
REV=$(git rev-parse --short=12 HEAD)
IMAGE="flowcommerce:$REV"
docker buildx build --platform linux/amd64 --load \
  --build-arg NODE_IMAGE=node:24-bookworm-slim \
  -f docs/deployment/Dockerfile.prefetch -t "$IMAGE" .
sh docs/deployment/verify.sh "$IMAGE" amd64
```

上面复现本次 amd64 环境。普通网络可用 `docs/deployment/Dockerfile` 走标准 APT。预取版对照 APT 已签名索引的 SHA-256 并行取包，缺件由 APT 续传。两个文件对应的 `.dockerignore` 必须配套，构建上下文始终为仓库根。生产选择已审定且含安全修复的 Node 24 Bookworm 镜像，锁定架构与镜像摘要后再执行验收。arm64 验证命令如下。

```sh
docker buildx build --platform linux/arm64 --load \
  -f docs/deployment/Dockerfile -t "flowcommerce:$REV-arm64" .
sh docs/deployment/verify.sh "flowcommerce:$REV-arm64" arm64
```

- 镜像在 Linux 内执行 `npm ci --omit=dev --ignore-scripts --no-fund --no-audit` 和 `npm run build`。保留 optional 依赖，包含 sharp、ngrok 原生模块、transformers、COS SDK 等。TS 分组与 SQLite 使用 Node 24 内置能力。不要复制宿主依赖或把凭据写进构建参数。
- 必需系统包为 `ca-certificates ffmpeg fontconfig fonts-dejavu-core fonts-noto-cjk`。确认 ffprobe、libx264、AAC 及中文字体均可用。FFmpeg 原声移除、两段画面、透明双语字幕、循环音乐和完整解码由 `checks/media.mjs` 验证。
- 正式入口是 `node local.mjs`，由镜像 CMD 设置。构建时对 dist 做完整性检查后移除，直接使用含网关及后台队列的源码入口。原有增量发布器 `.github/automation/publish.py` 继承上一镜像，更新依赖不保证补齐系统包、用户、CMD 或权限。首次、架构/基础镜像、字体、FFmpeg、启动入口、原生依赖或权限变更时完整重建。发布器排除 docs，不能靠增量复制启用这里的 Dockerfile。现有发布流程未改，若继续沿用，需先核对其执行用户能否写 /app 及重装依赖，避免在只读生产实例安装。
- 验收脚本只创建唯一命名的临时容器与卷，退出时清理。预期看到 `PASS first`、`film.assemble+full decode`、`PASS restart` 和 `PASS business gateway`。最后一步使用临时占位配置，在禁网容器内检查合法计划、匿名/跨租户/未确认拒绝以及零订单。没有真实登录或扣费。可选 `FC_EVIDENCE=/path/to/output` 保存字幕抽帧。

## 2. 配置文件与无费用首检

Mac 验收标准为 `http://127.0.0.1:44179/`。仓库根执行 `npm start`。默认载入 26 款商品和 52 套平台方案，不需要历史选品母表、种子命令或功能开关。新商品从商品中心创建，保留自身资料。若已存在本地服务，先确认原进程已释放端口并等待任务结束，再重启加载代码和配置。Mac 未配置服务端环境变量时，从当前运行用户的 `~/Library/Application Support/FlowCommerce/credentials/niguang.json` 读取拟光凭据。Mac 在回环地址下也要控制预算，零费用检查请显式设为 0。

Linux 主机由运维在项目根执行以下首次初始化。示例使用标准 Docker 用户映射，若启用用户命名空间，按实际容器 UID 映射授权。已有文件请保留并核对。

```sh
sudo install -d -m 0750 -o root -g 1000 /etc/flowcommerce /etc/flowcommerce/credentials
sudo test -f /etc/flowcommerce/runtime.env || sudo install -m 0600 docs/deployment/runtime.example /etc/flowcommerce/runtime.env
sudo test -f /etc/flowcommerce/credentials/niguang.json || sudo install -o 1000 -g 1000 -m 0400 docs/deployment/FlowCommerce-Niguang.example.json /etc/flowcommerce/credentials/niguang.json
sudoedit /etc/flowcommerce/runtime.env
```

- 首检填写站点源和独享的身份签名密钥，保持累计预算 0、引用存储 none，按第 3–4 节启动并接入可信入口。先运行第 1 节的断网验证可独立检查容器，无需任何实际账号。
- 运维收到单独安全交付的 JSON 后，用受控文件替换空模板，Linux 宿主及容器内路径均为 **/etc/flowcommerce/credentials/niguang.json**，文件属主 UID 1000、权限 0400。唯一必要字段为字符串 `NIGUANG_API_KEY`。本独立方案建议只读挂载文件，避免经过前端或镜像。文件缺失、格式错误或值为空时生成不可用，操作提示「暂未配置生成服务，仍可编辑与导出」。进程启动时读取，更换前先排空旧任务并备份账本，更换后重建容器。服务状态只反映本地准备情况，不验证凭据余额或有效期。
- 通过登录后的站点依次检查选品依据、商品中心、FC-12 上架两版视频与第五镜、A+ 成品、FC-22 TikTok Shop 预算、达人多选、14 条排期及导出。FC-26 为自有商品，未提供的评分或进价不应虚构。打开预设无新订单。新增商品请在独立验收卷检查保存、重开和编辑。1688 的 `ALI_1688_AK` 是单独的货源依赖，未配置会影响实时查货，不影响预设、上架及推广。

## 3. 业务环境配置

只读挂载凭据目录，存放拟光和可选的 COS 短期授权。模板随本目录提供。请勿在仓库、脚本、命令行、镜像或日志保存真实值。配置部署时，请将 `runtime.env` 的读取权限限制在部署账号，必要时由该账号执行下方 Docker 命令。

|变量|业务设置与限制|
|---|---|
|`FC_RUNTIME`、`PORT`|网关使用 `gateway`，默认监听 8080，按平台端口同步调整映射。生产容器使用同一业务入口。|
|`FC_PUBLIC_ORIGIN`|规范化的单个 HTTPS 源，包含必要端口，不带路径和尾斜杠。入口保留原浏览器 Origin。|
|`FC_IDENTITY_SECRET`|可信登录网关与 FC 独享的随机密钥，建议至少 32 个随机字节编码为文本。由密钥管理服务注入。|
|`FC_CREATION_BUDGET_CNY`|生产需设置经批准的正数人民币累计额度。样例为 0。共享队列按微元预留，已付、待结算与未知结果均占用，重启保留。不会每日重置。价格变化须复核预留规则，并在拟光端设置独立硬额度。多份数据库不共享这一控制。测试授权不能用于生产。|
|`FC_INFLIGHT_VIDEO / IMAGE / TEXT / GLOBAL`|完整变量名见样例。默认上限分别 6、6、4、12。文字和识图共享 4，按供应商额度向下调整。429 会暂时降低相应并发。建议首次联调各设 1。|
|`FC_REF_STORAGE`|`none` 仅提供不依赖公网参考图的能力。`cos` 启用私有 COS 视频参考图。业务网关不会回退个人 ngrok。|
|`FC_COS_BUCKET`、`FC_COS_REGION`、`FC_COS_PREFIX`|完整桶名带 APPID，地域例如 `ap-guangzhou`。独立前缀默认 `fc/refs`，无前后斜杠。|
|`FC_COS_CREDENTIAL_FILE`|JSON 字段 `SecretId`、`SecretKey`、`SecurityToken`、`ExpiredTime`。临时令牌的过期时间是 Unix 秒。文件优先，每次发布、清理重新读取。外部轮换器通过角色或 STS 获取和更新，应用不会自动申请角色。|
|备用环境变量|清除文件路径后才使用 `FC_COS_ID`、`FC_COS_SECRET`、`FC_COS_TOKEN`、`FC_COS_EXPIRES`。长期密钥不推荐，若使用则省略临时令牌及过期字段。|
|`FC_COS_TTL_SECONDS`|签名上限 600 至 86400 秒，默认 3600。上限过短时视频会在发单前被阻断。|
|目录|`FC_CREATION_DIR=/app/.demo-data/creation` 保存 creation.sqlite、WAL、media、任务和账本。旧视频目录见样例。`TMPDIR=/tmp`、`XDG_CACHE_HOME=/tmp/fc-cache` 仅作临时处理与字体缓存。只读根文件系统下须给临时盘留出并发下载、解码、字幕、合成所需空间。|

```sh
docker volume create fc-business-data
docker run -d --name fc-business --init --restart unless-stopped \
  --read-only --cap-drop ALL --security-opt=no-new-privileges \
  --tmpfs /tmp:rw,mode=1777,size=2g --stop-timeout 360 \
  -p 127.0.0.1:18081:8080 -v fc-business-data:/app/.demo-data \
  --env-file /etc/flowcommerce/runtime.env \
  --mount type=bind,src=/etc/flowcommerce/credentials,dst=/etc/flowcommerce/credentials,readonly \
  "$IMAGE"
curl -fsS http://127.0.0.1:18081/healthz
```

启动前把配置改成业务值。空卷继承镜像中 node 用户的目录权限，已有绑定目录需预先检查 UID/GID 1000 读写权限。确认服务只向可信入口开放，TLS 在该入口终止。代理允许必要的图片请求体，FC 创作请求上限 18,000,000 字节，单份原图小于 12,000,000 字节。支持 Range、GET、HEAD、POST、PUT。避免代理自动重放写请求。

## 4. 登录与费用授权对接

由服务器同事在可信入口实现登录系统适配。对每个 `/api/creation/v1/` 请求，先删除外部传入的 `X-FC-Assertion`，验证登录会话、租户成员关系、来源与角色权限，再由网关逐请求签名。禁止前端持有签名密钥。下面示例接收登录系统核实的权限，不从浏览器参数取身份。路径按转发到 FC 的原始 pathname 计算，大小写及斜杠必须相同。

```js
import { createHmac } from 'node:crypto'

export function assertion(method, pathname, identity, secret) {
  const payload = Buffer.from(JSON.stringify({
    aud: 'flowcommerce', tenant: identity.tenantId, sub: identity.userId,
    exp: Math.floor(Date.now() / 1000) + 30, permissions: identity.creationPermissions
  })).toString('base64url')
  const signature = createHmac('sha256', secret)
    .update([method.toUpperCase(), pathname, payload].join('\n')).digest('base64url')
  return payload + '.' + signature
}
```

- tenant 与 sub 仅允许 1 至 100 位英文字母、数字、点、下划线、连字符。有效期最多 90 秒，服务器时钟需要同步。工作区按租户及用户隔离。`creation:read` 为基础，编辑和初始化工作区需要 `creation:write`，生成还要 `creation:spend`、本次确认和足额预算。涉及图片另需材料使用授权。
- 使用已授权业务身份请求 `GET /api/creation/v1/status`。返回 ready、generation、video、worker 等布尔状态，必要时附缺项代码。未签名应返回 401，缺少相应权限为 403。就绪检查覆盖本地写入、后台心跳及必要配置，不会联系模型，也不证明真实 COS 权限有效。
- 浏览器只确认范围和总预计时间。按订单保存费用、耗时和状态。提交超时且受理不明时保留预留，先核对原单。存在上游任务号时继续查询。下载失败优先重取原结果，后期失败使用原件，只有明确缺失并重新确认才补做。生产网关关闭旧视频写入口。

## 5. 私有 COS 与网络

1. 在目标地域创建私有桶或受限前缀，禁止公共读与列目录。应用身份仅授予指定前缀对象的 `cos:PutObject`、`cos:GetObject`、`cos:DeleteObject`。授权策略、短期身份与桶策略需同时允许。使用独立测试前缀并配置生命周期过期清理，开启版本控制时另检查历史版本清理规则。
2. SDK 写入采用同地域默认域名，核对腾讯云内网解析及实际路由。给供应商的链接固定为 `https://<bucket-appid>.cos.<region>.myqcloud.com/...` 的签名 GET。云外应能通过公网 HTTPS 读该单个对象。禁止把仅内网可达的域名、工作台地址、Cookie 或长期访问密钥交给模型。检查防盗链、地域、DNS、时钟、网络出口和签名查询参数未被改写。
3. 只有下单前发布本次授权 JPEG。按工作区摘要、任务摘要及随机名隔离。按输入顺序校验 MIME、Content-Length 和 SHA-256。不同订单独立授权，重复释放安全。签名与临时链接不参与版本或指纹。订单终态、失败及重启均通过持久化记录回收，未知状态最多保留到期，另配生命周期兜底。
4. 视频授权期按服务端独立安全窗口核算，覆盖执行、下载余量及多图校验。缩短页面估时不会缩短最低授权窗口。按最早的链接过期点核对，临时凭据还要有额外 60 秒。时间不够先更新凭据或调整签名上限。已提交任务不能靠另发链接续期。
5. 允许服务端访问 `api.niguang.net`、供应商实际下载域名及对应 COS 地域域名的 HTTPS。开发回环环境可以单独注入 `NGROK_AUTHTOKEN`。开发用 `FC_LOCAL_COS_PROXY=1` 仅兼容指定 COS 域名的本机代理解析，生产网关禁止使用。参考生图使用 gpt-image-2 和 Base64，视频使用短期 URL。
6. 真实云验收另行授权。先用合成 JPEG 在测试前缀核对私有上传、匿名签名 GET、摘要、撤销、过期和清理，再从独立外网核对。最后获批限额后只做一个短组，检查供应商实际取图、轮询、成片和删除。严禁记录完整授权链接、请求头或图片正文。

参考 [COS Node.js SDK](https://cloud.tencent.com/document/product/436/11459)、[预签名授权](https://cloud.tencent.com/document/product/436/36162)、[默认域名与访问网络](https://cloud.tencent.com/document/faq/436/56556)。

## 6. 持久化与升级

|环境|必须具备的条件|
|---|---|
|CVM 或单机 Docker|一个常驻 FC 实例独占一个能可靠加锁的本地块存储文件系统。挂载 /app/.demo-data，保留 WAL、数据库与素材。重建容器后检查原稿与任务。|
|CloudBase 云托管|先核对 linux/amd64、端口、HTTPS、入口签名、容器生命周期、后台 CPU、最小实例数和持久盘锁语义。自动缩容、休眠或跨节点漂移会打断队列。条件不具备时让 CloudBase 做无状态入口，转发给单机有状态服务。多实例生产需另行实现共享数据库、队列与媒体存储。|
|COS、CFS 和临时盘|COS 适用于对象传输，当前适配器只管理临时参考图。跨主机 CFS 或 COS 挂载不承载本项目的 SQLite WAL。不要把数据库放入临时容器层。|

**升级**　停止新任务，等待在途订单收敛，核对未结算项。记录当前镜像摘要和配置版本，停止旧容器后对整个卷做一致快照，确认可恢复。先在独立卷验证新镜像，再将原盘交给唯一新实例。确认健康、身份、稿件、媒体摘要和任务后恢复入口。

**回滚**　暂停写入，保留失败实例日志及新卷快照。核对升级后的新增订单和支出。停止新实例，恢复旧镜像与配置。数据库不兼容时使用一致快照在独立卷恢复，先对账并隔离旧队列再允许提交，防止重放已付订单。严禁新旧实例同时写同一卷。日志使用 `docker logs --tail 100 fc-business` 或平台标准输出，仅保留状态、耗时、脱敏标识。日志采集端应过滤凭据与查询串。

|现象|先检查|
|---|---|
|健康检查 404 或 503|入口是否为 gateway 的 PORT、存储权限、进程心跳、配置完整性与短期授权。|
|Origin 403 或身份 401|HTTPS 源、端口、转发路径、签名有效期、服务器时钟、角色权限和同源请求。|
|生成不可用或 429|身份权限、固定 JSON 路径、密钥权限、账户额度和队列并发。等待服务端给出的冷却时间。|
|文字方框或字幕缺失|`fc-list :lang=zh-cn`、字体包、字体缓存权限、FFmpeg 解码及 /tmp 空间。|
|取图失败、HTML 或提前过期|私有桶地域和权限、签名时间、STS 剩余时长、防盗链与公网路由。先核对原单。|
|订单未知、后台停滞|核对原上游订单、唯一工作进程、卷挂载和平台缩容。禁止自动补发。|
