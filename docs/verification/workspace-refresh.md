# 投流与商品管理改版

## 从正常入口复核

| 入口 | 检查重点 |
| --- | --- |
| 投流工作台 → 投流配置 → 单商品 | 商品图、换图和目标市场位于同一组。勾选一种方式后，计数从 0 变为 1。独立的配置按钮进入原编辑器，取消勾选后计数恢复 |
| 投流配置 → 多商品 | 左侧目录和选中清单保留缩略图、SKU、价格。目录 26 款与监控 2 款分开统计。切换方式、键盘操作、设置预算、预览和保存 |
| 我的方案 | 空白时可直接开始单品或多品配置。保存后检查 JSON 导出、重开、市场恢复、撤销重开、草稿复用和刷新 |
| 平台策略、生成推广图 | 官方链接与平台说明按行对齐。返回配置，输入推广说明、保存、生成、编辑、切语言、返回，原预算和选择保持 |
| 商品管理 → 选品研究 | 联调默认商品依据、返回候选、第二页、重开依据。公开展示版保留模拟标记、暂缓商品和搜索 |
| 商品管理 → 货源与成本 | 两种入口在助手输入“我想做美国 Amazon 市场”，核对到达 `#flow/cost`。展示版改数量存试算，联调版展开长标题和切换费用组，切到英文仍保留关键词、手动报价输入 |
| 店铺管理 → 商品中心 | 默认清单与看图模式可切换。按 SKU 搜索、清空筛选、换商品、查看渠道状态、SKU 对话框返回焦点、进入投流 |

## 桌面布局和动效

这次只按电脑屏幕验收。暖白底色为 `#F7F6F2`，主文和主要按钮为 `#24241F`，品牌标识为 `#E6532D`。工作区保留一条页签基线。商品目录直接放在页面左侧，平台按行分组，右侧保留可核对的方案或预算。选品研究将市场、平台和权重移到侧栏，商品中心可在清单和大图间切换。沿用原生控件、路由、保存和焦点顺序。

| 阅读的设计与源码 | 本项目采用的做法 |
| --- | --- |
| [Linear 的层级处理](https://linear.app/now/behind-the-latest-design-refresh) 和 [Vercel Geist 页签](https://vercel.com/geist/tabs) | 取消页头独立白框。页签使用下划线，保留方向键和焦点提示。切换时读取前后位置，用位移和缩放移动指示线 |
| [Radix Themes 分段选择器 CSS](https://github.com/radix-ui/themes/blob/main/packages/radix-ui-themes/src/components/segmented-control.css) | 模式开关共享底色，单独移动选中标记，点击目标保持原位 |
| [shadcn/ui Item 组件](https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/new-york-v4/ui/item.tsx) 和 [Medusa 商品详情](https://github.com/medusajs/medusa/blob/develop/packages/admin/dashboard/src/routes/products/product-detail/product-detail.tsx) | 清单按缩略图、名称、描述和尾部操作对齐。商品详情和主清单并排 |
| [Motion 布局过渡](https://motion.dev/docs/react-layout-animations) | 保留现有 JS 与 CSS，动效只改合成属性。切页 220 ms，单品和多品标记 200 ms，勾选 160 ms，摘要 180 ms。无新增动画框架 |

### 浏览器实测

Chromium 158 在联调入口从首页进选品，再进入投流。下表为控件顶部距浏览器视口顶部的 CSS 像素。每档均检查预算在推广方式右侧，确认按钮下沿在首屏内，中英文菜单和助手互不遮挡，主工作区无横向溢出。

| 桌面尺寸 | 多品首个推广方式 | 日预算 | 确认方案 |
| --- | ---: | ---: | ---: |
| 1280 × 800 | 364 | 279 | 640 |
| 1366 × 768 | 364 | 279 | 640 |
| 1440 × 900 | 378 | 318 | 754 |
| 1920 × 1080 | 378 | 318 | 754 |

- 联调 1366 × 900 单品首个配置按钮两轮实测为 370 和 372 px。核对了八个编辑入口、单品和多品切换、三种语言、预算保留、推广图生成编辑和返回、方案保存、重开与导出。展示构建 1366 × 900 从首页进入单品、多品、生成推广图、我的方案和平台策略，实测五个视图横向溢出均为 0。
- 浏览器实际记录 180 ms 入场动画，单品 4 个元素，多品 8 个，方案 2 个，策略 1 个，推广图 2 个。勾选、改商品和过滤均未重播入场。另测了局部勾选、摘要、键盘换页和模式切换。减少动态效果下这些动画均为 0。滚动 900 px 时，单品和多品商品列表均无节点替换。滚动后页头仍覆盖下方商品。
- 从 `#flow/research` 分别发出“把美国站 Amazon 上适合试销的商品整理给我”和“帮我整理一下美区 Amazon 的推荐商品”，两者均展示当前候选，等待用户选款。否定和询问不触发选品。“我想做美国 Amazon 市场”自动进入货源与成本。两个入口实际首选 B0BR15BWFM，手动换成 B01ETS3HGC 后，上架与投流仍为美国 Amazon。联调注入上下文 503 后停留在选品，重试成功。
- 公开展示构建使用演示样品和模拟评分，以上助手检查没有调用推荐 API。联调使用 2023 年 9 月美国 Amazon 历史快照，实时询价和社区服务采用模拟模式。私有预览只包含展示构建，未上传商家数据库。
- 商品中心在 1366、1440、1920 宽度复测清单、大图和第二款商品，键盘关闭大图后焦点回到打开按钮。成本页在 1366 和 1920 宽度验证报价、语言切换和草稿。选品研究核对了中英文、权重切换、暂缓清单、搜索和历史分页。

Playwright 可用环境变量 `CHROMIUM_PATH` 指定浏览器。选品脚本接收本地站点地址，分别对启动后的联调服务和已在本地托管的展示构建执行。联调检查会通过正常应用流程写入测试研究记录，请用本地演示库。

```sh
export CAMPAIGN_DESKTOP_ONLY=1
node scripts/check-campaign-desktop.cjs
node scripts/check-campaign-workspace.cjs
node scripts/check-campaign-plans.cjs
node scripts/check-campaign-motion.cjs
node scripts/check-campaign-scroll.cjs
node scripts/check-guided-selection.cjs http://127.0.0.1:43220
node scripts/check-guided-selection.cjs http://127.0.0.1:8256
node --test --test-concurrency=2
npm run build
```

## 首查与失效

已有工作库先运行一次 `npm run demo:setup`，单独更新索引可执行 `npm run demo:index`。同一个 SQLite 事务内按既有国家筛查、固定优先池、分数与排序规则生成 ASIN 顺序及第一页 20 款的返回字段，原子写入评分库旁的派生文件。只适用于美国 Amazon 历史推荐、默认权重或其等效显式权重、第一页每页 1 到 20 条。服务启动不预查。

读取时核对两库文件身份、时间戳、权限、事务旁文件、权重、评分修订和实现及规则文件摘要。前后两次核对数据库状态，首查校验完整索引。命中时不执行商品 SQL，按页长返回独立对象。后续页只读取对应 ASIN 的详情。换库、改分、非默认权重、规则更改、未准备或索引校验失败交给实时查询，旧修订仍返回冲突，失败不会返回旧页。回退全表计算不适用 5 ms 目标。

### 同条件实测

对照提交 `bf424134367b0d3ad7d27297a5502c2bf416390a`。Node 24.24.0，两版共享同一对 SQLite 文件。历史母表 36,285 条，保留 36,244 条，修订 2，首选 B0BR15BWFM。新索引 390,812 字节，本轮准备耗时 439 ms。每版每项 10 轮，先基线再改版交替，均为新进程单次调用，无推荐预热，未清空系统文件缓存。函数计时不含 Node 启动与模块导入。HTTP 计时含首个本机连接、服务处理和接收完整响应，不含服务启动或网页渲染。

| 独立运行 | 改前中位 ms | 改后中位 ms | 改后范围 ms | 低于 5 ms |
| --- | ---: | ---: | ---: | ---: |
| 首次 5 条 | 8.425 | 3.130 | 2.431–8.253 | 9/10 |
| 前端同权重首次 20 条 | 8.826 | 3.084 | 2.313–3.597 | 10/10 |
| 本机首次 POST，20 条 | 30.801 | 22.066 | 18.891–28.011 | 0/10 |

最终十轮的服务端处理时间中位为 4.881 ms，改前 14.390 ms。全新服务启动中位从 822.869 ms 到 786.536 ms。函数与 HTTP 共 30 对业务响应摘要逐一匹配，只有 HTTP 随机请求编号不参与对比。原始数据见[改前](first-page/final/before.jsonl)和[改后](first-page/final/after.jsonl)。

另保留两轮时序不同的完整结果，避免把 5 ms 误读为服务保证。与浏览器测试并行时，[改后](first-page/high-load/after.jsonl) 5 条、20 条中位分别 6.270 和 5.726 ms，[同期基线](first-page/high-load/before.jsonl)分别 19.165 和 21.178 ms。另一轮开始时构建尚在收尾，[改后](first-page/overlap/after.jsonl)中位 3.016 和 2.969 ms，[基线](first-page/overlap/before.jsonl)和原始极值也随附。

### 复核命令

```sh
npm run demo:setup
node scripts/summarize-recommendation-cold.mjs docs/verification/first-page/final
node --test tests/demo-api/recommendation-cache.test.mjs tests/demo-api/selection-ranking-http.test.mjs
```

复跑双版本时，用两个已装好依赖的检出目录，以下命令在新版项目根目录以 Bash 执行。为避免改动工作库，先将已关闭的两个数据库复制到临时目录，两版都在副本旁生成自己的索引。只切换索引，不切换数据库。旧索引无法直接用于新版。

```bash
set -e
current="$PWD"
old="$(cd ../flow-bf42413 && pwd)"
out="$(mktemp -d)"
cp .demo-data/{us-market-complete-36285,selection-scores}.sqlite "$out/"
export US_MARKET_HISTORICAL_DB_PATH="$out/us-market-complete-36285.sqlite"
export SELECTION_SCORES_DB_PATH="$out/selection-scores.sqlite"
export RUNS=1
idx="$SELECTION_SCORES_DB_PATH.us-amazon.rank"
(cd "$old" && npm run demo:index)
cp "$idx" "$out/old.rank"
npm run demo:index
cp "$idx" "$out/new.rank"
for round in {1..10}; do
  cp "$out/old.rank" "$idx"
  (cd "$old" && node "$current/scripts/bench-recommendation-cold.mjs") >> "$out/before.jsonl"
  cp "$out/new.rank" "$idx"
  node scripts/bench-recommendation-cold.mjs >> "$out/after.jsonl"
done
node scripts/summarize-recommendation-cold.mjs "$out"
```
