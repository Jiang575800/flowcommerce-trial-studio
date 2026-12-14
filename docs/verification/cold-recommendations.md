# 美国 Amazon 首次推荐 · bf42413 历史基线

本文保留只存排序时的旧数据。[最新版本的首查记录](workspace-refresh.md)包含前 20 款详情、代码变更和复测方法。

## 如何启用

按原安装流程执行 `npm run demo:setup`。已有工作库升级时也执行一次。脚本保留已有数据库，按原有规则补齐未初始化的评分，写入 `.demo-data/selection-scores.sqlite.us-amazon.rank`。也可以用 `npm run demo:index` 单独重建当前环境指定的索引。索引文件随工作库保留，无须每次启动都生成。

本次准备 36,285 条历史记录，筛查后保留 36,244 条，评分修订号 2。一次建索引实测 349 ms，文件 363,117 字节。准备耗时在数据初始化阶段支付。启动服务不打开推荐数据库，不调用排序，也不预先查询第一页。

## 首次请求实测

基线为 `e6596d2a447affce11bdab7599b646ef777dab02`。Node.js 24.24.0 使用同一对 SQLite 文件交替跑十轮新旧版本。每轮每种请求都另起进程，各查询一次，无预热，没有清空操作系统文件缓存。各列单位为毫秒。此前提交的 281.707 ms 是另一次抽样，本表直接对比本轮同条件结果。

| 请求 | 改前中位 | 改后中位 | 改后范围 | 30 ms 以内 |
| --- | ---: | ---: | ---: | ---: |
| 首次调用 recommendSelection，每页 5 条 | 352.67 | **9.80** | 7.70–17.03 | 10/10 |
| 首次调用，前端显式权重，每页 20 条 | 331.14 | **10.19** | 7.81–16.97 | 10/10 |
| 全新服务，首个本机 HTTP POST，每页 20 条 | 488.43 | **34.75** | 27.04–64.76 | 5/10 |

- 函数计时包括打开、校验、读取、组装与关闭数据库。HTTP 计时从客户端发起请求到读取完响应，含新连接、传输及进程调度。服务端处理阶段中位 12.92 ms，响应头 `Server-Timing` 中的 `selection` 从接收完正文计至生成响应字节。完整 HTTP 往返没有稳定低于 30 ms。
- 服务启动时间单列，进程创建到本机服务可接收请求的中位数为改前 1,179.98 ms、改后 853.29 ms。时间受机器负载影响。首查结果不能替代网页首屏或公网延迟。
- 30 对响应业务内容摘要一致。只移除了 HTTP 响应中的随机 requestId，另保留含该字段的完整字节摘要。首款均为 B0BR15BWFM。
- [基线记录](cold/before.jsonl)和[最终记录](cold/after.jsonl)每三行对应一轮。另保留[中间版本基线](cold/intermediate-before.jsonl)及[中间版本结果](cold/intermediate-after.jsonl)。中间版本解码整串编号，首次 5 条中位 10.00 ms，HTTP 中位 30.27 ms。最终版只解码本页，HTTP 耗时仍会波动。

## 复用与失效

1. 生成时使用现有目的地筛查、可售字段过滤、固定池前五及全表加权顺序，原子替换索引。文件保存筛查统计和定宽 ASIN，不保存完整商品资料。
2. 新进程首查仍在同一个 SQLite 事务中读取版本并绑定数据库。默认 US / amazon 和等效的显式权重 30 / 20 / 25 / 15 / 10 可复用同一顺序。请求的实际页码和每页条数决定读取哪些商品详情。
3. 摘要绑定数据集、两库身份及时间、评分修订、筛选条件、权重、法规版本、目的地规则、候选池和排序代码。换库、改分、规则变化、缺失或损坏的文件都会回退到现场计算。旧评分修订仍返回 409。不同权重等条件使用原有排序，WAL 或大于 10 万行的库继续不使用该索引。
4. 未建索引或索引失效时，第一次现场排序仍需全表工作。后续同条件翻页复用进程内顺序。可在修改评分或更新数据后重建磁盘索引，HTTP 读请求不重写它。

## 复核

```sh
npm run demo:setup
node scripts/summarize-recommendation-cold.mjs
RUNS=10 node scripts/bench-recommendation-cold.mjs > /tmp/cold-local.jsonl
node --test tests/demo-api/recommendation-cache.test.mjs tests/demo-api/selection-ranking-http.test.mjs
```

需要同条件重测新旧版本时，使用两个已装好依赖的检出目录。以下在当前目录运行，`../flow-e6596d2` 指基线检出。基准脚本从当前工作目录加载被测应用。

```sh
current="$PWD"
old="$(cd ../flow-e6596d2 && pwd)"
out="$(mktemp -d)"
export US_MARKET_HISTORICAL_DB_PATH="$current/.demo-data/us-market-complete-36285.sqlite"
export SELECTION_SCORES_DB_PATH="$current/.demo-data/selection-scores.sqlite"
export RUNS=1
npm run demo:index
for round in {1..10}; do
  (cd "$old" && node "$current/scripts/bench-recommendation-cold.mjs") >> "$out/before.jsonl"
  node scripts/bench-recommendation-cold.mjs >> "$out/after.jsonl"
done
node scripts/summarize-recommendation-cold.mjs "$out"
```

## 独立界面预览

预览站使用 `FLOW_PUBLIC_STATIC_DEMO=1` 对应的展示资料和模拟评分，未部署 SQLite、工作库、密钥或真实店铺服务。生成静态目录可运行 `node scripts/build-presentation.mjs "$PWD/preview" --compact`，输出路径须为空。线上预览为减小体积还指定了 `--media-base`，指向公开仓库原提交的成片目录。视频播放依赖外链可用性。预览站不能测量上表中的联调数据库性能。
