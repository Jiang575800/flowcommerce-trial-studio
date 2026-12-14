# FlowCommerce 出海试销台

[操作助手与选品顺序](guided/README.md) · [逐入口验收、冷启动与推荐分页实测](docs/verification/README.md)

## 上架与推广联调版

完整解压离线交付包后，在 Windows 或 macOS 上都双击 **00-START-HERE.html**。直接克隆本分支也有同名入口。无需填写 API Key。打开「投流工作台 → 投流配置 → 单商品」，选择演示商品，再点推广树里的「配置」。

投流工作台有「投流配置」「我的方案」「平台策略」「生成推广图」四个入口。单商品推广树的 TikTok 视频、图文、账号运营、达人合作、广告投放，以及 Amazon 详情页图文、广告投放、推广视频，共八个入口可进入对应编辑器。商品上架仍从原来的上架入口进入。

单商品推广导图中，勾选 TikTok Shop 或 Amazon 的推广方式，点击「生成所选素材」即可在本页查看成品。视频直接播放原片，TikTok 图文可横向滑动、鼠标横拖或用左右方向键和箭头翻页，原图在固定图框内完整展示。光标停在图卡上时，可用滚轮、触控板或按住图片上下拖动来滚动页面。手机上纵向滑动照常滚动页面。图卡下方的 Shop 商品条显示美国站英文短名，随后显示演示署名、素材包里的英文正文和该款商品的英文标签。翻页只切换图片，切换预览方式也不会自动对齐图片。Amazon A+ 以连续的商品详情页展示，点任意一张可放大并查看原始尺寸，关闭后回到原来的阅读位置。达人、账号运营和广告页签展示该商品对应平台的已存方案。「配置」仍打开原编辑模块，「确认方案并加入监控」仍需单独操作。

此预览使用 Listing Studio v1.4.1 的 25 款商品示例，素材来自原交付包，不触发生成、发布或投放。每款含 3 张 TikTok 图卡和 3 张 Amazon A+ 成品图。图卡及方案归档在 `studio/promotion-previews/`，MP4 继续引用 `成片与分镜/media/`。图文预览使用的短名与标签在 `data/tiktok-photo-labels.json`，按原始商品 ASIN 对应。FlowCommerce Demo 是样品库的演示署名。需要重新导入时，将两份原始 ZIP 放在同一目录，运行 `python3 scripts/import-promotion-previews.py "<原交付包目录>"`。

[26 款商品、52 条演示成片](成片与分镜/README.md)随代码提交。Amazon 和 TikTok 各 26 条，播放器直接读取 `成片与分镜/media/`，播放这些成片不依赖第三方链接。点击播放即可听到配乐，下载与播放使用同一个原始 MP4。校验清单包含文件大小、SHA-256 和 Git blob ID。竞品参考片库在分支中从原商品媒体地址播放，需要联网。完整离线 ZIP 自带 403 个去重后的参考 MP4。

根目录的 `index.html` 和 `studio/` 是本版工作台及其配套前端。双击入口可演示，开发者也可按下方说明运行 `npm start`。直接打开 Git 源码时，成片能播放；如需浏览器单击下载，可用本机开发服务，或先运行 `npm run studio:offline-downloads`。交付 ZIP 已经包含这些离线下载资源。


包含本机选品页面、FlowCommerce v0.5.0 联调前端和 Node.js 后端。美国站加权推荐的前 5 名由固定的 25 款商品按五维权重产生，第 6 名起对其余通过法规初筛的商品继续排序，每页展示 20 款。选品页也可查询历史商品和核对五国的单条进口规则。

## 本机启动

### 商品上架和推广中的视频

在服务版工作台打开任一入口，现有商品会先显示随仓库附带的分镜与成片。选定商品、平台和入口后，可填写制作要求，选择参考图，设置 3–30 整秒的视频时长，再请 DeepSeek 撰写或修改分镜。Amazon 默认横屏 16:9，TikTok Shop 默认竖屏 9:16。确认逐镜内容后，点击生成，由拟光 NG-H3-DTO 制作成片。可以回来续查、播放、下载、提出修改或采纳版本。上架和推广分别保存修改记录。

`npm start` 会读取本机 `.env` 中的 `NIGUANG_API_KEY`。云托管运行 `FLOW_PUBLIC_STATIC_DEMO=1 npm start` 时，在服务运行环境中注入同名 Secret，将 `FLOW_VIDEO_PUBLIC_ORIGIN` 设为可供拟光访问的 HTTPS 站点根地址，供其读取上传的图片和站内商品图。容器直接接收平台流量时，设置 `FLOW_LISTEN_HOST=0.0.0.0` 和平台分配的 `PORT`。GitHub Actions 部署作业可从仓库 Secret `NIGUANG_API_KEY` 读取密钥并配置到运行环境。

视频工作区按浏览器会话、入口、平台和商品保存。单实例 Node 服务将 SQLite、上传的参考图和成片保存于 `FLOW_VIDEO_DATA_DIR`（默认 `.demo-data/video-generation`）。云端需要给该目录挂载支持 SQLite 文件锁的持久卷，才能在容器重建后恢复草稿、任务和可下载的成片。同一工作区的所有请求应由同一存储实例处理。

迁移到自己的服务器时，先检出本仓库并安装依赖，再从已配好密钥的本地工作副本执行 `scp .env 用户@新服务器:/部署目录/.env`。在服务器上执行 `chmod 600 /部署目录/.env`，填入新站点的 `FLOW_VIDEO_PUBLIC_ORIGIN` 后，从部署目录运行 `npm start`。Docker 部署可通过 `--env-file /部署目录/.env` 注入同一份配置。需要带走历史任务和成片时，先停旧实例，再复制完整的 `FLOW_VIDEO_DATA_DIR`，并保留原站域名，以便原浏览器继续携带工作区会话。

### 启动开发服务

需要 Node.js 23.11 或更新的兼容版本和 Python 3。在仓库根目录运行：

```sh
npm ci
npm run demo:setup
npm run test:demo
FLOW_NATIVE_COMMUNITY_MODE=simulation FLOW_NATIVE_SOURCING_MODE=simulation npm start
```

已有工作库升级到此版本时，执行一次 `npm run demo:setup`。数据准备时生成美国 Amazon 默认权重的推荐顺序和前 20 款详情。命中且校验通过时，第一页最多 20 条直接读取这份派生数据。评分或数据源变更后，新请求自动按最新数据库重算。需要让下一次启动也复用新排序，可执行 `npm run demo:index`。详见[最新首查实测和失效条件](docs/verification/workspace-refresh.md)。

后端和工作台默认地址为 `http://127.0.0.1:43220/`。在另一个终端可启动 v0.5.0 联调页，默认地址为 `http://127.0.0.1:43221/`：

```sh
node frontend/v0.5.0/启动联调.mjs
```

## 数据和环境配置

首次初始化将 `data/` 内的四份 SQLite 样本复制到 `.demo-data/`，供运行和编辑使用。市场样本共有 **36,285 条商品**，包括美国 Amazon 历史商品、仿真市场分配和对应的五维评分。重复初始化会保留已有工作库。需要显式选用这一范围时，设置 `FLOW_MARKET_DATA_SCOPE=complete`。

随仓库发布的评分库已更新至修订 2。固定候选的五项人工演示基础分为 86–99，明细见 [25 款候选的五维分数](data/selection-recommendation-scores.json)。

历史商品来自 Asaniczka 的 [Amazon Products Dataset 2023，v17](https://www.kaggle.com/datasets/asaniczka/amazon-products-dataset-2023-1-4m-products)（DOI `10.34740/kaggle/ds/3798081`），发布者标注 [ODC Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/)。这里发布的是字段齐全的历史子集及衍生索引。市场分配、法规演示属性和五维基础分用于演示，标注为仿真或人工维护值。

[`.env.example`](.env.example) 列出运行配置。离线演示可直接使用仿真社区和货源。实时服务配置由各自的本机或部署环境注入。

`data/catalog.sqlite` 是更新包的独立演示目录，包含 300 条和 3,000 条两个版本的商品记录及固定监控样例。这两个版本有重叠，不计入上述市场商品数。初始化后可直接使用 `/api/v1/catalog/metadata` 和 `/api/v1/monitoring/check`。已有工作库会保留，需要补齐缺少的演示版本时可运行 `npm run demo:seed` 和 `npm run demo:seed -- 3000`。

如需使用更新包的 1,426,337 条全量市场数据，请在本机解压，保留 `app/.demo-data/` 下的两份配套文件。在仓库根目录执行以下命令，将第一行换成实际目录。默认初始化仍使用精简库。

```sh
FULL_DIR="/path/to/app/.demo-data"
FLOW_MARKET_DATA_SCOPE=full \
US_MARKET_DB_PATH="$FULL_DIR/us-market.sqlite" \
SIMULATED_MARKET_DB_PATH="$FULL_DIR/simulated-market.sqlite" npm start
```

## 经营监控

启动工作台或 v0.5.0 联调页后，从原导航打开「监控」。两套入口和构建产物共用 `frontend/monitor/`，保留各自的选品页面。直接打开仓库里未经构建的 HTML 仍是旧版。修改单文件页面内的旧监控标记时，请同步检查 `compose.mjs`。

- 「原页面数据」保留演示标记。「公开零售数据」提供 UCI Online Retail 的 3,914 种商品，按原始日期及英镑展示。订单按发票去重，冲销不等于已结算退款。[来源、许可与处理口径](frontend/monitor/DATA_SOURCES.txt)
- 「我的店铺」读取本机业务记录。授权同步、风险流和后台定时任务需要另行接入。演示和公开数据不回填店铺账本。
- 变化分析默认比较相邻两周，下降超过 30% 时提示异常。缺失数据不补零。店铺可调整对比天数和阈值。
- 点击「检测最后一天的销量异常」时，仅提交 14 至 90 个连续日销量。服务用此前各日的三近邻平均距离做留一验证，以第 95 百分位为阈值。结果提示异常程度，无法确定原因。无需外部模型或密钥。

同源 JSON 接口均使用 POST，成功响应为 `{data: ...}`，不保存请求内容。

| 路径 | 请求示例 | 用途 |
| --- | --- | --- |
| `/api/monitor/report` | `{"mode":"public","productId":"all","start":"2011-11-01","end":"2011-11-30"}` | 公开历史汇总和逐日记录，可按商品、日期筛选。全店统计使用独立去重数据。 |
| `/api/monitor/diagnose` | `{"units":[5,6,5,5,6,4,5,5,6,4,5,6,5,1]}` | 返回近邻距离、阈值和异常标记。 |

原有 `/api/v1/monitoring/check` 继续提供固定仿真窗口对比。可运行 `node --test tests/demo-api/monitor-dashboard.test.mjs` 检查监控功能。

## 实时货源参考成本

同一个 `POST /api/v1/research/contexts/:id/plan` 接收 `{"selectionId":"<当前选择ID>","costMode":"live_reference"}`。后端核对当前实时供应快照、SKU、挂牌价、数量与起订量后，允许在单位待核的情况下计算参考货款。此请求不带 `options`。法规状态、快照当前性和价格摘要检查仍然适用。

返回的 `handoff.referenceCost` 包含 `currency`、`purchaseQuantity`、`purchaseUnit`、`listingPriceCny`、`merchandiseSubtotalCny`、`freightCny`、`taxCny` 和 `landedTotalCny`。参考货款等于挂牌价乘以本次报价适用数量，保留到分。单位缺失、费用缺失和无法得出的金额以 `null` 表示。挂牌价、SKU 或起订条件无法核对时，参考货款也为 `null`。回执保留实时来源、`needs_inputs` 和待补字段，完整方案列表为空。

研究详情在 `latestPlan.referenceCost` 保留回执，并在 `workflow.evaluation.referenceCost` 提供当前结果。快照刷新后不再将旧参考成本作为当前结果。仿真与存档快照不能调用此模式。省略 `costMode` 时沿用完整经营试算合同。

## 无历史商品引用的实时关键词研究

创建研究可传 `kind: "product_keyword"`、相同的 `query` 与 `productType`、适用采购数量 `purchaseQuantity` 及 `modes: {"community":"live","sourcing":"live"}`。随后仍通过原 `/community` 和 `/suppliers` 接口分别发起请求。词条可来自本地商品名称或用户补充的商品关键词。

此研究的市场与法规状态为 `not_assessed`，可查询公开知乎资料、1688 挂牌和参考货款。完整经营试算仍需建立带有效市场引用的研究。研究详情的 `workflow.community.evidence` 可回读当轮搜索摘录和回答摘要。另行校验的观点仍由 `workflow.community.claims` 返回。
