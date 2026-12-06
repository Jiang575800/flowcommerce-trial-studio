# FlowCommerce 出海试销台

包含本机选品页面、FlowCommerce v0.5.0 联调前端和 Node.js 后端。美国站选品可查询历史商品、按五维权重从 25 种固定商品中推荐 5 种，并进行五国单条进口规则核对。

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

历史商品来自 Asaniczka 的 [Amazon Products Dataset 2023，v17](https://www.kaggle.com/datasets/asaniczka/amazon-products-dataset-2023-1-4m-products)（DOI `10.34740/kaggle/ds/3798081`），发布者标注 [ODC Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/)。这里发布的是字段齐全的历史子集及衍生索引。市场分配、法规演示属性和五维基础分用于演示，标注为仿真或人工维护值。

[`.env.example`](.env.example) 列出运行配置。离线演示可直接使用仿真社区和货源。实时服务配置由各自的本机或部署环境注入。早期目录演示可另行运行 `npm run demo:seed` 初始化本机目录。
