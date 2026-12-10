# 商品管理视觉改版

入口仍为 `index.html#flow/catalog`。下载完整仓库并解压后，可打开 `index.html`，从「商品管理 → 商品中心」进入；启动原有后端时，地址为 `http://127.0.0.1:43220/#flow/catalog`。

## 页面

- 商品图片卡片与选中商品详情并排显示；窄屏使用上下布局。
- 保留店铺、类目、关键词、价格排序，增加「待补资料」筛选。
- 商品数量、SKU 数量、基础资料完整度来自当前共享商品目录。
- 颜色和尺码均已填写时显示规格矩阵；没有记录时显示基础 SKU。
- 新增及商品 CSV 导入使用原表单；上架资料、投流及监控使用原入口。
- SKU 使用独立编辑弹窗，保存和导入继续经过 `Operations.tx` 的校验与并发控制。

## 数据与兼容

`studio/catalog-model.js` 提供只读数据视图，`studio/catalog-surface.js` 将新界面挂载到原生 flow ShadowRoot。`studio/bridge.js` 按依赖顺序加载二者，原始 `index.html` 不作重写。

商品 ID 使用 `Integration.catalog()` 的 canonical ID，通过 `flowId` 关联原始图片、品牌和平台。样品与自有商品的规格按来源隔离；未指定规格的基础 SKU 保留，避免改变历史订单含义。SKU 数量包含基础 SKU，不表示已经填写颜色或尺码。

缺失价格显示空值；不同币种排序先按币种分组，不进行隐式换算。内部规格「可用／停用」与平台发布状态分开。不会生成销量、库存、店铺同步或发布状态。

新增文件位于已有 `studio/` 资源目录，原 `build.mjs` 和资源路由会自动包含它们。样式局限于新页面与弹窗；保留原生新增、导入弹窗及其他页面。

## 验证

```sh
node --test tests/catalog-surface.test.mjs
node --check studio/catalog-model.js
node --check studio/catalog-surface.js
```

另已验证原生 HTML 组合与新增 JS、CSS、商品图片的资源路由。当前执行环境的浏览器预览通道不可用，桌面／手机实际渲染及真实浏览器文件下载、持久化交互仍需人工验收。
