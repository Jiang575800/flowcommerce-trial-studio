# 出海试销台操作助手

按根目录 README 初始化数据并运行 `npm start`。从首页进入选品研究，或访问 [选品研究](http://127.0.0.1:43220/#flow/research)。点右下角的「操作助手」，窄屏显示圆形星光按钮。

## 从商品依据开始

1. 在「补充商品依据」页面先保存手动修改。打开助手，点「填入模板」，把提示词改成「我想做美国amazon市场」并发送。也可直接输入「我想做美国亚马逊市场，优先看利润」。
2. 助手使用原选品页的筛选器和五维权重。联调版调用 `/api/v1/selection/recommendations`，显示数据月份、来源、初筛范围、历史展示价、候选 ASIN 和演示分数。首批名次取自优先样品池，其余商品继续排序。美国 Amazon 之外的目的地会标明缺少当地历史样本。
3. 点「选用这款商品」或发送「帮我选第二款」。助手复用原页面的历史商品导入和研究上下文，按 ASIN 区分历史商品与演示样品。核实商品资料后，再从助手或原页面进入货源与成本、商品上架和投流配置。没有实测的价格和库存仍需补充。不会自动询价、上架、创建广告或发送消息。
4. 手动操作仍可用。在商品资料页点「返回候选商品」，可进入同一推荐面板。要回到原商品，点「返回当前商品资料」。

`FLOW_PUBLIC_STATIC_DEMO=1` 的公开演示使用样品依据和演示评分，选中后需要在原页手动确认。直接打开 `index.html` 或运行 `node guided/serve.mjs 43231` 只读取本地样品目录，按标注的市场和平台筛选。两种入口均不会调用历史推荐接口。

## 其他流程

从「切换流程」和「步骤目录」选择操作。每步都有可编辑的提示词。填写模式可以调整原页面支持的演示参数，例如「采购 160 件」或「广告日预算改成 25 美元」。采购量需符合原表单的计价单位。可从助手撤销成本试算的单项修改。手动复核步骤可使用「请定位到上架平台」等指令查看原控件。助手使用本地规则校验整句，超出范围、单位不匹配或带有不支持操作的指令不会执行。

## 复核

`node --test guided/*.test.mjs` 验证指令与模板。浏览器脚本需要 Playwright 和 Chromium，可用 `npm install --no-save --package-lock=false playwright` 和 `npx playwright install chromium` 准备环境。已有 Chromium 时设置 `GUIDE_CHROMIUM` 为可执行文件路径。脚本使用独立浏览器上下文，不依赖现有登录。

用仿真模式启动联调服务，在另一个终端执行下列命令。

```sh
FLOW_NATIVE_COMMUNITY_MODE=simulation FLOW_NATIVE_SOURCING_MODE=simulation npm start
```

```sh
node guided/verify-research.cjs http://127.0.0.1:43220/
node guided/verify-routes.cjs http://127.0.0.1:43220/
```

第一项检查默认资料页、提示词、推荐来源、选品与下游交接、手动返回、单次模拟 503 后重试和不支持的市场。第二项在 1400×850 和 390×850 依次检查 17 个流程的入口、步骤和模板编辑。它不提交每一个步骤。

其他入口可另行复核。以下命令假定已在另一终端运行 `FLOW_PUBLIC_STATIC_DEMO=1 PORT=43222 npm start`。

```sh
node guided/verify-research.cjs http://127.0.0.1:43222/ static
node guided/verify-research.cjs "file://$PWD/index.html" offline
```
