# FlowCommerce 出海试销台

包含本机选品页面、FlowCommerce v0.5.0 联调前端和 Node.js 后端。美国站加权推荐的前 5 名由固定的 25 款商品按五维权重产生，第 6 名起对其余通过法规初筛的商品继续排序，每页展示 20 款。选品页也可查询历史商品和核对五国的单条进口规则。

## 本机启动

需要 Node.js 23.11 或更新的兼容版本和 Python 3。在仓库根目录运行：

```sh
npm ci
npm run demo:setup
npm run test:demo
FLOW_NATIVE_COMMUNITY_MODE=simulation FLOW_NATIVE_SOURCING_MODE=simulation npm start
```

后端和工作台默认地址为 `http://127.0.0.1:43220/`。在另一个终端可启动 v0.5.0 联调页，默认地址为 `http://127.0.0.1:43221/`：

```sh
node frontend/v0.5.0/启动联调.mjs
```

## 数据和环境配置

首次初始化将 `data/` 内的三份 SQLite 样本复制到 `.demo-data/`，供运行和编辑使用。样本共有 **36,285 条商品**，包括美国 Amazon 历史商品、仿真市场分配和对应的五维评分。重复初始化会保留已有工作库。需要显式选用这一范围时，设置 `FLOW_MARKET_DATA_SCOPE=complete`。

随仓库发布的评分库已更新至修订 2。固定候选的五项人工演示基础分为 86–99，明细见 [25 款候选的五维分数](data/selection-recommendation-scores.json)。

历史商品来自 Asaniczka 的 [Amazon Products Dataset 2023，v17](https://www.kaggle.com/datasets/asaniczka/amazon-products-dataset-2023-1-4m-products)（DOI `10.34740/kaggle/ds/3798081`），发布者标注 [ODC Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/)。这里发布的是字段齐全的历史子集及衍生索引。市场分配、法规演示属性和五维基础分用于演示，标注为仿真或人工维护值。

[`.env.example`](.env.example) 列出运行配置。离线演示可直接使用仿真社区和货源。实时服务配置由各自的本机或部署环境注入。早期目录演示可另行运行 `npm run demo:seed` 初始化本机目录。

## 实时货源参考成本

同一个 `POST /api/v1/research/contexts/:id/plan` 接收 `{"selectionId":"<当前选择ID>","costMode":"live_reference"}`。后端核对当前实时供应快照、SKU、挂牌价、数量与起订量后，允许在单位待核的情况下计算参考货款。此请求不带 `options`。法规状态、快照当前性和价格摘要检查仍然适用。

返回的 `handoff.referenceCost` 包含 `currency`、`purchaseQuantity`、`purchaseUnit`、`listingPriceCny`、`merchandiseSubtotalCny`、`freightCny`、`taxCny` 和 `landedTotalCny`。参考货款等于挂牌价乘以本次报价适用数量，保留到分。单位缺失、费用缺失和无法得出的金额以 `null` 表示。挂牌价、SKU 或起订条件无法核对时，参考货款也为 `null`。回执保留实时来源、`needs_inputs` 和待补字段，完整方案列表为空。

研究详情在 `latestPlan.referenceCost` 保留回执，并在 `workflow.evaluation.referenceCost` 提供当前结果。快照刷新后不再将旧参考成本作为当前结果。仿真与存档快照不能调用此模式。省略 `costMode` 时沿用完整经营试算合同。

## 无历史商品引用的实时关键词研究

创建研究可传 `kind: "product_keyword"`、相同的 `query` 与 `productType`、适用采购数量 `purchaseQuantity` 及 `modes: {"community":"live","sourcing":"live"}`。随后仍通过原 `/community` 和 `/suppliers` 接口分别发起请求。词条可来自本地商品名称或用户补充的商品关键词。

此研究的市场与法规状态为 `not_assessed`，可查询公开知乎资料、1688 挂牌和参考货款。完整经营试算仍需建立带有效市场引用的研究。研究详情的 `workflow.community.evidence` 可回读当轮搜索摘录和回答摘要。另行校验的观点仍由 `workflow.community.claims` 返回。
