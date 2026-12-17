# FlowCommerce 出海试销台

**现网部署请读 [CloudBase 个人版交接与验收](docs/deployment/README.md)**。沿用原有云托管、网关和自动发布流程。拟光密钥留在服务端。请先核对云数据库、私有云存储和工作区付费授权。

本机默认用 `npm start` 打开预设商品。仅在本机联调历史市场数据库时，准备好数据后使用 `node local.mjs --historical-market`。该入口仅限本机回环地址。

[操作助手与选品顺序](guided/README.md) · [逐入口验收、冷启动与推荐分页实测](docs/verification/README.md)

## 上架与推广联调版

完整解压离线交付包后，在 Windows 或 macOS 上都双击 **00-START-HERE.html**。直接克隆本分支也有同名入口。无需填写 API Key。打开「投流工作台 → 投流配置 → 单商品」，选择演示商品，再点推广树里的「配置」。

投流工作台有「投流配置」「我的方案」「平台策略」「生成推广图」四个入口。单商品推广树的 TikTok 视频、图文、账号运营、达人合作、广告投放，以及 Amazon 详情页图文、广告投放、推广视频，共八个入口可进入对应编辑器。商品上架仍从原来的上架入口进入。

单商品推广导图中，勾选 TikTok Shop 或 Amazon 的推广方式，点击「生成所选素材」即可在本页查看成品。视频直接播放原片，TikTok 图文可横向滑动、鼠标横拖或用左右方向键和箭头翻页，原图在固定图框内完整展示。光标停在图卡上时，可用滚轮、触控板或按住图片上下拖动来滚动页面。手机上纵向滑动照常滚动页面。图卡下方的 Shop 商品条显示美国站英文短名，随后显示商品品牌、英文正文和该款商品的英文标签。翻页只切换图片，切换预览方式也不会自动对齐图片。Amazon A+ 以连续的商品详情页展示，点任意一张可放大并查看原始尺寸，关闭后回到原来的阅读位置。达人、账号运营和广告页签展示该商品对应平台的已存方案。「配置」打开可阅读和编辑的商品方案，「确认方案并加入监控」仍需单独操作。

此预览使用 Listing Studio v1.4.1 的 25 款商品示例，素材来自原交付包，不触发生成、发布或投放。每款含 3 张 TikTok 图卡和 3 张 Amazon A+ 成品图。图卡及方案归档在 `studio/promotion-previews/`，MP4 继续引用 `成片与分镜/media/`。图文预览使用的短名与标签在 `data/tiktok-photo-labels.json`，按原始商品 ASIN 对应。需要重新导入时，将两份原始 ZIP 放在同一目录，运行 `python3 scripts/import-promotion-previews.py "<原交付包目录>"`。

[26 款商品、52 条演示成片](成片与分镜/README.md)随代码提交。Amazon 和 TikTok 各 26 条，播放器直接读取 `成片与分镜/media/`，播放这些成片不依赖第三方链接。点击播放即可听到配乐，下载与播放使用同一个原始 MP4。校验清单包含文件大小、SHA-256 和 Git blob ID。竞品参考片库在分支中从原商品媒体地址播放，需要联网。完整离线 ZIP 自带 403 个去重后的参考 MP4。

根目录的 `index.html` 和 `studio/` 是本版工作台及其配套前端。双击入口可演示，开发者也可按下方说明运行 `npm start`。直接打开 Git 源码时，成片能播放；如需浏览器单击下载，可用本机开发服务，或先运行 `npm run studio:offline-downloads`。交付 ZIP 已经包含这些离线下载资源。


包含本机选品页面、FlowCommerce v0.5.0 联调前端和 Node.js 后端。美国站加权推荐的前 5 名由固定的 25 款商品按五维权重产生，第 6 名起对其余通过法规初筛的商品继续排序，每页展示 20 款。选品页也可查询历史商品和核对五国的单条进口规则。

## 本机启动

### 商品上架和推广中的视频

用 `npm start` 或生产构建启动工作台，从「商品中心 → 商品上架 → 切换商品」选择 FC-12 洗漱包，切到 Amazon 美国站，打开「视频分镜」。确认六镜分镜和制作计划后可播放 20 秒的 V1。播放、选镜和标记时间相互独立。填写审片意见后，回到分镜核对实际改动。此稿的配对修订只替换第 5 镜。接受并重新确认分镜及计划后可播放 V2。只有「采用成片」会改动详情页采用结果。两版原片随仓库提供，使用此案例无需模型密钥。

历史制作可在同一工作区恢复。商家自编分镜、其他商品、市场与推广用途按各自素材、权限和供应商配置处理。新视频工作区使用 `FC_VIDEO_LAB_DATA_DIR`（默认 `.demo-data/video-lab`），旧视频使用 `FLOW_VIDEO_DATA_DIR`（默认 `.demo-data/video-generation`）。保留两处数据，按[视频模块维护说明](docs/video-lab.md)配置持久存储及需要的服务。离线 HTML 无法提供服务器制作和审片功能。

### 推广方案

在「投流工作台 → 投流配置」打开商品和推广方式。广告、达人合作、账号运营和复盘可直接通读。选择「编辑」进入表单，保存后导图和多商品的「方案明细」随之更新。可单独复制英文素材，也可下载完整 Markdown。组合预算与单品计划分开保存。复盘使用商家导入的 CSV，投放前需核对商品与素材授权。

在「TikTok → 达人投放 → 配置」中，查看当前商品的 5 位推荐人选，选中一位达人和拍摄方向，点击「生成邀约方案」。核对佣金、寄样和交期，按需编辑英文邀约与任务书，再点「保存」。同一商品和平台可从「更换达人或拍摄方向 → 历史人选」找回对应草稿。当前流程不会发送消息、申请样品或发布广告。Amazon 站外定向约稿也可使用商品推荐、公开名单或手动录入，Creator Connections 仍为独立的公开活动。

| 入口 | 可用数据与范围 |
| --- | --- |
| 商品推荐 | 26 款商品各有 5 人，全库共 130 个不同的 TikTok 账号。默认载入商品名单，展示粉丝、拍摄建议、主页和公开作品或来源。浏览、切换、选人和生成草稿都不消耗 SocialCrawl 积分。 |
| 实时搜索 | 需要更多人选时打开，按品名和现有商品词生成可编辑的搜索短语。确认词组和预计积分后点「搜索匹配达人」，才会从 SocialCrawl 查询近一个月的 TikTok 作品。最多展示 12 人，跳过本商品已推荐的账号。无需 TikTok Shop 卖家授权。 |
| 公开名单 | 9 类共 36 个公开账号，供美国受众选人参考。粉丝和均播为 [Modash](https://www.modash.io/find-influencers/tiktok/united-states/travel) 与 [Creator River](https://www.creatorriver.com/influencers/tiktok/tech/us) 榜单的历史约数，分类页链接和日期随名单显示。建议场景用于构思脚本，联系前需确认近期作品、可邀资格和合作意向。 |
| 输入账号、核对主页 | 服务端 `POST /api/creators/profiles` 接受 `handles` 数组，一次 1 至 6 个 @账号。通过 [TikTok oEmbed](https://developers.tiktok.com/docs/en/embed-creator-profiles/) 核对已知账号和昵称，成功结果缓存 15 分钟。未返回的主页标为待核对，手动账号不会补造粉丝量。 |
| 达人广场 | 美国站 TikTok Shop 本机服务使用 `POST /api/creators/search`，按账号或昵称检索，留空浏览，每页 12 个账号。带货视频均播来自[官方达人广场](https://partner.tiktokshop.com/docv2/page/search-creators-in-creator-marketplace-202608)近 30 天数据，和公开榜单的视频均播分开显示。 |

使用达人广场需为 TikTok Shop 应用开通 `seller.creator_marketplace.read` 并取得美国站卖家授权。在本机服务环境中配置 `TIKTOK_SHOP_APP_KEY`、`TIKTOK_SHOP_APP_SECRET`、`TIKTOK_SHOP_ACCESS_TOKEN`、`TIKTOK_SHOP_CIPHER`，重启 `npm start`。仅本机回环地址直连可使用这组凭据。访问令牌过期后需更新。公开部署与离线 HTML 不读取店铺授权，离线仍可浏览名单并手动填写账号。请勿将凭据写入前端或版本库。

#### 商品推荐的依据与更新

名单以目录中的稳定商品 ID 关联，在 `studio/promotion/creator-picks-*.js` 中按家居、宠物与美甲、旅行、汽车与打印、文教与手作分组维护。逐项保留来源和对应账号。2026 年 12 月 16 日按品类、使用场景和公开作品整理，并通过 TikTok oEmbed 核对账号。公开粉丝和均播是收录时可见的参考数值，榜单统计周期可能不同，均播缺失时省略。旅行洗漱包等有可核对作品的候选沿用当日检索记录。来源包括 [TokRanks](https://tokranks.com/all/creators/country/us/tag/elementaryteacher)、[Modash](https://www.modash.io/find-influencers/tiktok/united-states/diy)、[Feedspot](https://creators.feedspot.com/crochet_tiktok_influencers/) 和 [Crevideo](https://crevideo.com/tiktok/through.the.whiskers)。

名单的拍摄建议按商品和账号方向编写，不代表达人使用过本商品或确认合作。静态名单无法逐人验证近期作品的全部表现，联系前请复查近期互动、受众、竞品关系与合作资格。更新时运行 `node --test tests/creator-picks.test.mjs`，并可在本机启动后运行 `node tests/creator-picks.browser.mjs http://127.0.0.1:44236` 核对切换和草稿。

#### 按需使用 SocialCrawl 实时搜索

1. [注册 SocialCrawl](https://www.socialcrawl.dev/auth/register)，打开 **Dashboard → API Keys → Create Key**。可将密钥命名为 `flowcommerce-local` 并单独设置积分上限。按[密钥说明](https://www.socialcrawl.dev/docs/authentication)，新账户有 100 个赠送积分。密钥只在本机使用，请勿粘贴到聊天、商品关键词或代码里。
2. 在 Mac 的访达中双击 [配置达人搜索.command](scripts/配置达人搜索.command)，按终端提示粘贴并回车。输入时不显示字符。脚本将密钥写入仓库根目录下已被 Git 忽略的 `.env.socialcrawl`，权限为 `600`。文件为本机明文，请勿分享。也可在服务端环境变量或 `.env` 中设置 `SOCIALCRAWL_API_KEY` 并重启服务，这两处的非空值优先于脚本配置。
3. 打开本机服务的「达人合作 → 实时搜索」。若页面已经打开，保存脚本配置后点「重新检查」，无需重启。此操作只确认已设置密钥，实际权限与余额在查询时核验。可修改自动生成的短语，保留 1 至 5 个。前两组建议用商品词和同义词，优先搜索高赞作品，后三组可写使用场景，按相关度搜索。无法推断商品词时，请填入当地常用的产品名。
4. 点击「搜索匹配达人」。根据匹配分、相关作品、发布日期与互动表现选择一人，选定拍摄方向后点「生成邀约方案」。邀约引用该达人的一条作品，保存后可从「历史人选」恢复。该作品不会自动成为已授权素材。

搜索只向第三方提交关键词、市场和检索条件。服务端 `POST /api/creators/discover` 将去重后的每个短语交给 [TikTok 视频搜索](https://www.socialcrawl.dev/platforms/tiktok/search)，每词一页，使用[强制刷新](https://www.socialcrawl.dev/docs/response-schema)，不自动重试。按[标准查询价格](https://www.socialcrawl.dev/blog/tiktok-video-search-api)预计每个词 1 积分。界面展示可确认的实际消耗，发生超时或取消时请以服务商记录为准。同一页面返回同一款商品时可查看带时间的上次结果，重新搜索才会再次请求。公开部署和离线文件不使用这份本机密钥。

评审环境如需开启实时搜索，可在 HTTPS 应用的服务端单独配置 `SOCIALCRAWL_DEMO_API_KEY`，仅同源请求可调用。建议为它单独设置积分上限，并仅对评委开放站点。启用后，能访问该站点的访客都可能消耗这份额度。同源检查不能代替访问控制。未配置时商品推荐照常可用。离线 HTML 支持浏览商品推荐和生成邀约，不提供实时搜索。

合并重复作品和作者后，按以下顺序筛选。人数按首次未通过的条件统计，最多展示 12 位，合格人数不足时只显示实际通过的人选。

- 排除疑似品牌自营、店铺和工厂账号。结合账号名、品牌标签和自营销售文案判断，单独提及其他品牌或挂购物链接仍可入选。识别可能误判，联系前请核对主页。
- 保留 1,000 至 500,000 粉丝的账号，缺少有效粉丝数时跳过。
- 本次返回的相关作品中，至少一半需同时满足播放量 ≥500、点赞数 ≥10、点赞率（点赞数除以播放量）≥1%。展示其中得分最高的一条。播放量、点赞数和点赞率均为该作品的数据。

匹配分综合商品或场景相关性（最高 50 分，单纯场景匹配最高 35 分）、作品新鲜度（10 分）、作品登记地区（6 分）、播放量（10 分）、点赞率（15 分）、不同文案的合格作品数量（6 分）和多组词覆盖（3 分）。分数用于比较本次候选，无法证明受众所在地、成交额、可邀资格或合作意向。

浏览器回归使用独立的本机服务、Playwright 和 Chromium。将 `ACCEPTANCE_DIR` 设为仓库外的证据目录，执行 `node tests/promotion-reports.browser.mjs http://127.0.0.1:44121/` 和 `node tests/creator-discovery.browser.mjs http://127.0.0.1:44121/`，端口换成实际服务端口。后者使用模拟的上游响应，不需要密钥或积分。可通过 `PLAYWRIGHT_MODULE` 和 `VIDEO_LAB_CHROMIUM` 指定本机依赖。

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
