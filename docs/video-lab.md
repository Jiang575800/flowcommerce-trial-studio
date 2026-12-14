# 视频制作模块使用与维护

## 运行边界

使用 Node.js 24，本地已验证 24.21.0。依赖由根目录的 package-lock.json 固定。使用 Node 自带的 TypeScript 类型擦除和 node:sqlite。FFmpeg、ffprobe 供拼接和媒体检测使用。完整检出后若尚无依赖，先在这个检出目录执行 `npm ci --ignore-scripts --cache .demo-data/cache`。

正常启动时只有 `FC_VIDEO_LAB_ENABLED=1` 才加载新界面与新服务。未设置或值为 0 时仍走原有 `studio/video-iteration.js` 和 `server/video-generation.mjs`。未设置时，共用审片组件也支持原有视频服务。显式设为 `0` 可同时恢复原播放器与原服务，设为 `1` 使用 Video Lab 和共用审片组件。切换后重启本地服务并刷新页面。直接打开本地离线 HTML 继续使用离线路径。公开模式与开发模式分别由 `FLOW_PUBLIC_STATIC_DEMO=1` 和 `0` 控制。开关变更后重启自己的 Node 进程并刷新页面。使用构建产物时，构建和运行进程要使用相同的开关，切换后需重新构建 HTML。

在视频 Worktree 运行以下命令即可在 127.0.0.1 的 43386 端口验收。此专用启动器清空模型凭据，使用公开模式，数据存放于 `.demo-data/video-preview/`。无需启动独立 Video Lab。

```sh
FC_VIDEO_LAB_ENABLED=1 node scripts/video-lab-preview.mjs
```

切换时只停止该命令对应的进程。在同一目录运行以下命令可恢复原功能。

```sh
FC_VIDEO_LAB_ENABLED=0 node scripts/video-lab-preview.mjs
```

再运行第一条命令即可恢复视频分支中的制作记录。停服前完成当前草稿保存。两套存储分别位于 `legacy/` 和 `production/`，后者包含 `lab.sqlite`、素材与视频文件。目录中的 `catalog.sqlite` 是独立的商品数据副本。常规 Node 服务可分别配置 `FLOW_VIDEO_DATA_DIR`、`FC_VIDEO_LAB_DATA_DIR` 和 `DEMO_DB_PATH`。同一制作目录只运行一个队列进程。保留原浏览器配置文件、HttpOnly 工作区 Cookie、应用工作区及原域名。清除站点数据或更换浏览器会进入另一工作区。备份时停服，完整复制专用数据目录，包含可能存在的 SQLite WAL 和相应素材文件。生产环境如需跨设备访问，应把浏览器工作区绑定到受认证的服务端租户。

## 业务路径与数据归属

| 范围 | 实现与约定 |
| --- | --- |
| 入口 | `frontend/monitor/compose-studio.mjs`、`server/video-http.mjs`、`build.mjs` 决定客户端与服务端路由。新请求使用 `/api/video-generation/lab/`。 |
| 资料 | `studio/engine.js` 的 `videoContext` 提供完整相册。`studio/video-iteration-model.js` 的 sampleContext 和 merchantContext 注入当前步骤的输入。`studio/video-lab/model.js` 负责事实、版本引用与原片时间线。供模型使用的输入只包含勾选的图片。 |
| 编辑 | `studio/video-lab/board.js`、`controller.js`、`studio.css` 负责镜头、字幕、锁、建议、版本、同步与草稿。浏览器即时备份尚未回写的编辑，服务端按 revision 比较并写入。历史分镜引用不可变 input，只有显式同步及保存才产生新的商品快照。 |
| 生产 | `server/video-lab/core/providers/` 保留四种策略、DeepSeek 多模态协议、OpenRouter 及拟光适配。`core/workflow/` 负责修订范围、版本、确认、分组、编译、试片与队列。制作设置仅使用后端凭据。拟光需要符合要求的公开 HTTPS 图片，不会自动发布本地图。 |
| 恢复 | `server/video-lab/service.mjs`、`production.mjs`、`library.mjs`、`core/storage/` 使用工作区、店铺、商品、变体、平台和用途定位数据。未提供店铺或变体 ID 时使用当前店铺或默认变体。试片在受父作用域约束的子项目执行。操作键、已提交计划、在途视觉指纹和订单状态共同拦截重发。已知任务恢复查询或下载，未确定下单结果时先核对原单。 |
| 审片 | `studio/video-lab/film.js` 与 `core/workflow/review.ts` 处理播放、标记、反馈和采纳。原片按帧追溯，生成片按实测片段关联候选镜头。新制作期间保留现有采纳。上架买家页与推广预览由 `studio/bridge.js`、`listing-merchant-view.js`、`tree.js`、`promotion-preview.js` 分别接入。 |

## 按商品维护素材

1. 在 `server/video-lab/materials/index.json` 以 FlowCommerce 内部商品键定位单品清单。FC-12 用 `demo-B08JTPNQP1`，原 ASIN 为 `B08NC27SNG`。单品文件为 `server/video-lab/materials/fc12.json`。修改前保留旧文件与历史提交，新增版本用新文件名。
2. 商品共用资料在 `defaults`，稳定事实使用 `fact_id`。平台用 `amazon` 或 `tiktok`，用途用 `listing` 或 `promotion`。四个组合均可独立设置 `revision`、`target`、`creative`、`defaults`、`order`、`films`。业务记录优先，初始清单只提供入口内容。已存快照和工作草稿不随清单刷新而改写。
3. 替换 Amazon 上架分镜时，更新 `amazon.listing`。也可把 `revision`、`target`、`creative` 置于同目录一个有版本的 JSON 文件中，在该组合配置 `storyFile` 指向它。外部文件的字段优先。TikTok Shop 上架使用 `tiktok.listing`，推广分别使用 `amazon.promotion` 与 `tiktok.promotion`。未配独立分镜的入口读取本平台原片镜头。勿将 Amazon 上架首稿复制到其他组合。
4. `creative.shots` 包含 `shot_id`、`duration_ms`、`reference_ids`、`fact_ids`、`beats`、`join_next` 等完整字段，详见 `contracts/schemas.ts` 与 `contracts/creative.ts`。动作从 0 毫秒开始，顺序递增。末镜衔接为 `free`。当前生成协议采用整秒镜长。原片按原始帧数保留，派生制作方案时明确提示整秒调整。字幕在 `creative.subtitles`，每条的 `cue_id`、`shot_id`、`in_ms`、`out_ms`、`text` 以本镜起点计时，不能超过镜长。
5. 相册原图复用 `data/fc12-listing-sources.json` 指向的 `studio/thumbs/p121.jpg` 至 `p125.jpg` 以及 `p126.png` 至 `p129.png`。在 `album` 记录 `file`、`asset_id`、`revision`、`role` 和 `sha256`，单独维护默认选择序列 `order`。已有图片按素材标识、版本、文件摘要去重，不能按数组顺序匹配。图像内容变化时分配新版本，更新哈希和商品相册登记。更新同一素材时保留稳定标识，全新图片分配新标识，并同步相关镜头引用。新图必须在当前商品相册中可选。原图避免原位覆盖。
6. 现有原片、分镜和封面仍由 `studio/data.js` 的 `films.products[原ASIN].platforms[平台]`、`成片与分镜/media/`、`posters/`、`shots/` 提供。添加新视频可放入 `studio/video-lab/materials/<SKU>/<版本>/`，将 MP4、封面和缩略图一同提交。把新的成片描述加入对应组合的 `films` 首位，旧版本保留在数组中。每个对象包含相对仓库根的 `src`、`poster`、`music` 和本片独立的 `shots`。每镜包含 `shot_id`、`title`、`action`、`start`、`end`、`caption`、`thumb`，起止值为成片时间轴上的秒数。可加 `sha256` 固定文件。镜头切点来自对应剪辑记录，不能凭时长反推。服务端 `catalogue.mjs` 用 ffprobe 检测媒体并检查时间与哈希，不要求修改前端。要同时更新编辑稿，另行更新这个组合的 `creative`。
7. 现有原片直接使用内嵌音轨与字幕。若只更换音乐或需要把字幕固定进画面，当前应在授权的剪辑流程输出含音轨与字幕的新版 MP4，再按上一步登记。只改 `music` 字段只会更新曲目信息。新生成流程支持字幕预览，`core/media/files.ts` 拼接的是画面流。后续字幕样式、音乐、音量和动作音效的接口见 `contracts/finishing.ts`，尚未实现该混音与字幕烧录步骤。

## FC-12 美国站两轮制作

在隔离预览中打开店铺管理 → 商品上架 → 切换商品 → FC-12 → Amazon → 视频分镜。首次审阅六镜 V1，确认后查看计划并提交制作。审片时可以改写或清空首次提供的提包建议。记录意见仅返回分镜，仍要获取建议、决定是否接受、再次确认并提交制作。切换成片只改变审片对象，点击采用才更新详情页。

- `server/video-lab/editions.mjs` 仅在 `FLOW_PUBLIC_STATIC_DEMO=1` 与 `FC_VIDEO_LAB_ENABLED=1` 同时满足时启用本地来源。`materials/editions.json` 中的商品键、原 ASIN、SKU、平台、用途、市场必须逐项相同。`FC_LISTING_EDITIONS_ENABLED=0` 并重启可单独恢复通用 Video Lab。恢复开关后原工作区的两轮记录仍在。生产模式、推广、其他商品与 TikTok 继续使用原有流程。
- `server/video-lab/materials/fc12-us-listing/case.json` 用 `revision.from_version` 和 `to_version` 指定版本，用 `shot_id` 对齐 `source_storyboard`、`film.shots` 和 `suggested_thumb_ms`。同目录 `media/V1.mp4` 和 `media/V2.mp4` 保留原始音轨和画面。服务端核验 ffprobe 元数据、SHA-256、时长和分镜切点。浏览器只请求当前工作区已经成功制作的成片。不要把该目录加入静态资源映射。
- 实际选镜、审片原文、时间与最终提交要求分开保存。按两份完整分镜计算差异，仅 S5 有变化。锁定会阻止应用。时间区间左闭右开，按媒体时间定位 13.50 至 16.50 秒，S4 和 S6 分别保持 2500 和 3500 毫秒。成片已含字幕和音乐，无需再合成。手动编辑的分镜可以保存，内容无法对应完整成片时会阻止错误绑定。
- `revision` 参与项目隔离。替换时保留原目录与版本记录，新建独立目录和版本号，更新入口并校验每份分镜、成片摘要、切点、选帧与测试。相册和商品事实依旧来自商品上架与 `fc12.json`。恢复先前的入口即可使用对应的工作成果。已提交的本地任务按分镜去重，刷新时接续。文件缺失或不匹配时，修复来源再重试原任务，禁止改走外部生成服务。

在隔离服务运行时执行以下浏览器检查。需要可导入的 Playwright，或通过 `PLAYWRIGHT_MODULE` 指定入口文件。可用 `ACCEPTANCE_DIR` 指定仓库以外的截图目录。

```sh
node tests/video-lab/listing-editions.browser.mjs http://127.0.0.1:43386/
node tests/video-lab/switch.browser.mjs
```

第二条命令自行启动子进程，分别检查界面开关和来源开关，并复查旧草稿、采纳记录和任务计数。回归原始 11 镜成片的 `film-review.browser.mjs` 与 `film-frames.browser.mjs` 时，用 `FC_LISTING_EDITIONS_ENABLED=0` 启动对应的预览进程。

## 回归与合并

在视频目录执行以下命令。独立浏览器检查需要本地 Playwright 和 Chromium，可通过 `VIDEO_LAB_PLAYWRIGHT` 与 `VIDEO_LAB_CHROMIUM` 指定路径。

```sh
mkdir -p .demo-data/tmp
TMPDIR="$PWD/.demo-data/tmp" node --test tests/*.test.mjs tests/demo-api/*.test.mjs tests/video-lab/*.test.ts
TMPDIR="$PWD/.demo-data/tmp" node tests/video-lab/switch.browser.mjs
```

后续更新首稿时需同时更新 `tests/video-lab/fc12.test.ts` 的规范化内容摘要和相关断言。制作方案、原片来源、采纳与草稿需要分别验证。未来合并前先保存当时最新商品资料提交，再建整合分支，保留视频分支的独立合并提交。若需要单独撤销该次合并，先核实其第一父提交是整合分支，再对该合并提交执行 `git revert -m 1`。不要把整合分支重置到旧商品基线。
