# FlowCommerce v0.5.0 前端联调版本

选择美国、英国或新加坡及 Amazon 或 TikTok Shop 后，后端先按目标市场规则筛美国 Amazon 历史样本，再按权重展示结果。前五名优先从固定 25 款中挑选，其余字段完整的商品继续按权重分页。美国 Amazon 市场可单独检索历史关键词。`启动联调.mjs` 提供本机页面入口，并把接口与共用资源请求转给仓库后端。

从仓库根目录运行。后端已经在 `127.0.0.1:43220` 运行时，直接启动前端。首次安装后端依赖使用 `npm ci`，再用 `npm start` 启动后端。

```bash
node frontend/v0.5.0/启动联调.mjs
```

打开 [本机前端](http://127.0.0.1:43221/)。如果已有一个 `43221` 实例，继续使用它，或用 `FLOW_FRONTEND_PORT=43222` 在另一端口验收。浏览器本地数据按端口存储。运行已有环境中配置的后端时，研究库由后端配置决定。

## 联调数据与筛查

- 前端代理默认转发到后端 `43220`。后端使用其他端口时，启动前端时设置 `FLOW_BACKEND_PORT`。
- 本机同时具备 `.demo-data/us-market-complete-36285.sqlite` 和 `.demo-data/simulated-market-complete-36285.sqlite` 且未指定数据库路径时，默认使用 36,285 条字段齐全的样本。设置 `FLOW_MARKET_DATA_SCOPE=full` 可使用全量母表及对应的仿真库。`US_MARKET_HISTORICAL_DB_PATH` 可单独覆盖历史查询与评分的数据源。
- 联调可复用已有全量评分库。首次初始化且需要在样本和全量之间切换时，先运行 `FLOW_MARKET_DATA_SCOPE=full npm run demo:seed:scores`。如果已为样本单独创建了评分库，切到全量时通过 `SELECTION_SCORES_DB_PATH` 指定配套的全量评分库。
- 选品页通过 `POST /api/v1/selection/recommendations` 传入 `destinationMarket` 和 `destinationPlatform`。加权推荐区显示官方依据、按标题暂排的商品类型及数量。筛查以所选目的市场为准，平台用于标识本轮推荐范围。商品和历史价格来自同一份美国 Amazon 历史样本。

交付原件与验收边界见 [[wiki/sources/FlowCommerce新版v0.5.0接收与联调核查.md|新版接收与联调核查]]。
