# 商品管理

商品管理保留五个原生入口。地址片段与原项目一致，访问 `index.html#flow/catalog` 可进入商品中心。使用 `node local.mjs` 启动项目时也可从相同片段进入。

| 页面 | 地址片段 | 主要操作 |
| --- | --- | --- |
| 选品研究 | `#flow/research` | 查看候选商品、比较评分权重、管理试销清单 |
| 货源与成本 | `#flow/cost` | 比较供应商、选择报价、查看每件商品的到货成本 |
| 商品中心 | `#flow/catalog` | 筛选商品、查看颜色与尺码、编辑或导入 SKU |
| 商品上架 | `#flow/fc-listing` | 选择商品和平台，编辑资料、文案、图片与详情页 |
| 仓储管理 | `#flow/warehouse` | 查看核实库存、到发货预测、单据和流水 |

五个入口使用同一套原生导航和键盘操作。界面以原项目的黑白灰为主色，图表和分区沿用天蓝、杏色、淡紫、珊瑚等辅助色。商品中心在桌面并排显示目录和详情，在窄屏切换视图。商品上架使用原有编辑流程和各平台各自的草稿。

`studio/bridge.js` 负责加载。导航和选品在 `product-section.*`，成本、仓储及原生商品表单在 `product-operations.*`，上架在 `product-workspace.*`，商品中心在 `catalog-surface.*`。图表读取当前筛选、报价与库存记录。

`studio/catalog-model.js` 通过 `Integration.catalog()` 关联商品与图片，保留样品和自有商品的来源。规格保存经过原有 `Operations.tx` 校验。未指定颜色和尺码的基础 SKU 会保留，缺失价格显示为空，不同币种分别排序。

商品数据与交互的回归检查可运行 `node --test tests/catalog-surface.test.mjs tests/operations-table-scroll.test.mjs`。
