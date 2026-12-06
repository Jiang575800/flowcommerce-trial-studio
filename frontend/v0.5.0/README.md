# FlowCommerce v0.5.0 前端联调版本

这里以提交 `40f80a1` 保存的 FlowCommerce v0.5.0 交付前端为基线。美国 Amazon「加权推荐」的前 5 名，从固定的 25 款商品中按当前五维权重产生。第 6 名起，从通过法规初筛的其余字段齐全商品中继续按同一权重排序，每页显示 20 款。换权重后从第 1 页重新排序。关键词检索仍可选择本地商品、美国站历史原表或后端仿真目录。`启动联调.mjs` 提供本机页面入口，并把接口与共用资源请求转给仓库后端。

从仓库根目录运行。后端已经在 `127.0.0.1:43220` 运行时，直接启动前端。首次安装后端依赖使用 `npm ci`，再用 `npm start` 启动后端。

```bash
node frontend/v0.5.0/启动联调.mjs
```

打开 [本机前端](http://127.0.0.1:43221/)。如果已有一个 `43221` 实例，继续使用它，或用 `FLOW_FRONTEND_PORT=43222` 在另一端口验收。浏览器本地数据按端口存储。运行已有环境中配置的后端时，研究库由后端配置决定。

## 联调数据与筛查

- 前端代理默认转发到后端 `43220`。后端使用其他端口时，启动前端时设置 `FLOW_BACKEND_PORT`。
- 本机同时具备 `.demo-data/us-market-complete-36285.sqlite` 和 `.demo-data/simulated-market-complete-36285.sqlite` 且未指定数据库路径时，默认使用 36,285 条字段齐全的样本。设置 `FLOW_MARKET_DATA_SCOPE=full` 可使用全量母表及对应的仿真库。`US_MARKET_HISTORICAL_DB_PATH` 可单独覆盖历史查询与评分的数据源。
- 联调可复用已有全量评分库。首次初始化且需要在样本和全量之间切换时，先运行 `FLOW_MARKET_DATA_SCOPE=full npm run demo:seed:scores`。如果已为样本单独创建了评分库，切到全量时通过 `SELECTION_SCORES_DB_PATH` 指定配套的全量评分库。
- 选品页的禁令核对调用 `POST /api/v1/compliance/import-bans/screen`。国家参数 `country` 支持 `US`、`GB`、`DE`、`AU`、`JP`，每国覆盖一条已登记规则。`includeDemo` 可单独显示仿真结果。核对官方文本需开启 `LEGAL_RESEARCH_MODE=live`，排除商品需要已核实的商品事实。仿真属性导入说明见 [[workspace/跨境电商黑客松/算法设计/后端验收/法规演示_随机属性_说明|法规演示资料]]。

交付原件与验收边界见 [[wiki/sources/FlowCommerce新版v0.5.0接收与联调核查.md|新版接收与联调核查]]。
