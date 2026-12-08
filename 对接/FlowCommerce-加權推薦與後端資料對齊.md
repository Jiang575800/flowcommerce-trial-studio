# FlowCommerce：加權推薦、資料來源與前後端對齊

日期：2026-12-06（Asia/Macau）  
適用：圖片中的「加權推薦」＋目前基本前端 HTML  
後端：[Jiang575800/flowcommerce-trial-studio](https://github.com/Jiang575800/flowcommerce-trial-studio)  
審查分支：`codex/backend-main`  
固定提交：`0d2e4466a4071d613a457b782c80ecc294c9df1f`

本文先盤點和提出對接合同，沒有修改遠端 GitHub，也沒有把後端接入或覆寫目前 HTML。已下載的關鍵原始碼以 Git blob SHA 校驗；原始碼、測試回執和資料取證保存在本文件旁的審查目錄。

## 1. 先看結論

圖片中的功能對應 **POST /api/v1/selection/recommendations**。它從固定 25 個 ASIN 中按五項權重取前 5，不是搜尋整個商品庫，也不是即時全網選品。

必須分開四種東西：

| 層次 | 實際含義 | 不應如何展示 |
|---|---|---|
| 歷史商品 | Amazon 美國站 2023-09 歷史標題、價格、評價數等 | 不能叫當前售價或即時銷量 |
| 固定候選池 | 人工挑選的 25 種代表商品及其圖片連結 | 不能叫全庫最好的 25 款 |
| 五維評分 | ASIN 雜湊生成的預填演示分／人工維護分 | 不能宣稱已用真實市場和成本推導 |
| 加權排序 | 使用資料庫的五維分數與使用者權重計算 | 推薦分高不等於有利潤或已通過合規 |

你現在的基本前端是可離線的單檔版本：內嵌原有商品、素材與監控展示，但沒有載入 GitHub 新版推薦連接層。只有同名欄位或畫面並不代表已經接上此接口。

## 2. 後端有哪些相關檔案

以下均相對於倉庫根目錄，連結固定在本次提交。

| 檔案 | 職責 |
|---|---|
| [selection-ranking-http.mjs](https://github.com/Jiang575800/flowcommerce-trial-studio/blob/0d2e4466a4071d613a457b782c80ecc294c9df1f/server/demo-api/selection-ranking-http.mjs) | 五個評分／推薦接口、方法、同源、64 KiB 正文及錯誤回應 |
| [selection-ranking.mjs](https://github.com/Jiang575800/flowcommerce-trial-studio/blob/0d2e4466a4071d613a457b782c80ecc294c9df1f/server/demo-api/selection-ranking.mjs) | 權重、篩選、排序、分頁、推薦回傳 |
| [selection-recommendation-pool.mjs](https://github.com/Jiang575800/flowcommerce-trial-studio/blob/0d2e4466a4071d613a457b782c80ecc294c9df1f/server/demo-api/selection-recommendation-pool.mjs) | 固定 25 個 ASIN、中文商品類型、對應圖片與 Amazon 連結 |
| [selection-score-store.mjs](https://github.com/Jiang575800/flowcommerce-trial-studio/blob/0d2e4466a4071d613a457b782c80ecc294c9df1f/server/demo-api/selection-score-store.mjs) | SQLite 評分庫、預填、修訂、批次更新及審計 |
| server/demo-api/us-market.mjs | 美國歷史商品檢索、價格分位數、關鍵詞與市場摘要 |
| server/demo-api/market-product.mjs | 母表選擇、商品來源引用、來源／規則／屬性摘要驗證 |
| server/demo-api/simulated-market.mjs | US／JP、Amazon／TikTok Shop 仿真分區檢索 |
| server/demo-api/research-context.mjs | 從商品引用建立凍結研究上下文 |
| server/demo-api/supplier-research.mjs | 貨源快照、候選、單位與選擇 |
| server/demo-api/research-plan.mjs | 凍結選擇核對、完整成本方案與 live_reference 參考貨款 |
| server/demo-api/selection.mjs | 另一條舊版經營評估，不等於這次五維排序 |
| server/demo-api/monitoring.mjs | 凍結前後窗口比較，不是目前前端所需的每日報表服務 |
| frontend/v0.5.0/native-backend.mjs | 圖片中推薦卡片的載入、驗證、展示及研究連接 |
| scripts/setup-demo-data.py | 將公開資料樣本複製至工作資料夾，保留已有工作庫 |

不要整份覆蓋目前前端的 native-backend 模組：你這份 HTML 已有其他版本的商品、素材、倉儲與監控狀態，需抽取適配器逐項整合。

## 3. 資料庫與來源

### 3.1 倉庫提供的三個 SQLite

| 路徑 | Git 樹記錄大小 | 用途 |
|---|---:|---|
| data/us-market-complete-36285.sqlite | 25,001,984 bytes | 欄位較齊全的歷史商品子集與檢索索引 |
| data/simulated-market-complete-36285.sqlite | 2,760,704 bytes | 同一母表的仿真市場／平台分配 |
| data/selection-scores.sqlite | 2,359,296 bytes | ASIN 對應五維分數、預算及修訂審計 |

README 宣告樣本為 36,285 件。這不是 36,285 件即時商品，更不是三個資料庫各有互不重複的 36,285 件。分配庫及評分庫引用同一母表。

**驗證界線：** 上述大小來自 Git 樹；評分庫已完整下載並校驗；完整母表與分配庫下載在本輪未成功完成，沒有把 README 數量冒充本輪 SQL COUNT 實測值。後續團隊應執行第 15 節 SQL 核對。來源 SHA、工作庫與實際查詢範圍以運行時 metadata 為準。

原始來源為 Amazon Products Dataset 2023 v17，2023-09 美國站樣本。參見倉庫 README 的 Kaggle 與 ODC Attribution License 1.0 來源標示。圖像、商品連結仍為外部資源，離線或網址失效時須顯示缺圖，不能替換成其他商品圖片。

### 3.2 母表結構

`scripts/seed-us-market.py` 建立：

- `market_products`：id、asin、title、category_id、price_cents、stars、reviews、purchase_signal。
- `market_categories`：id、name。
- `market_terms`、`market_postings`：標題詞倒排索引。
- `market_snapshot`：version、row_count、category_count、products_sha256、categories_sha256。

儲存價格是整數美分，接口轉為美元；不要前端再除 100。零／空的部分評價與購買信號在 API 顯示 null，不應改為 0。

母表沒有獨立保存通用商品圖片欄位；固定推薦的 imageUrl 由 25 項候選池補充。全庫排序不保證有圖片。完整 11 欄的來源選樣說明，不等於目前 API 為每件商品返回 11 欄。

沒有：自店訂單、逐日業績、顏色／尺碼 SKU 銷量、實時庫存、真實採購成本、完整競品廣告花費、評論正文全集。`purchaseSignal` 只是歷史公開購買標籤，不是你店鋪的精確訂單數。

### 3.3 評分庫結構

| 表 | 主要欄位與用途 |
|---|---|
| selection_score_meta | dataset_key、revision、seeded；綁定母表和全庫修訂 |
| selection_scores | asin、demand、competition、margin、supply、content、mode、revision、updated_at、required_budget_cny |
| selection_score_audit | revision、asin、previous_json、next_json、updated_at、note |

`mode` 僅為 simulation 或 manual；人工備貨預算與五維分數不同。只更新預算時，全庫修訂會增加，但商品 scoreSource 不一定變成人工分數。

### 3.4 運行資料範圍

- 預設工作評分庫：`.demo-data/selection-scores.sqlite`，可用 `SELECTION_SCORES_DB_PATH` 指定。
- 母表及仿真庫需是一對匹配來源，不能把舊大庫的評分配到新子集。
- `FLOW_MARKET_DATA_SCOPE=complete` 選用 complete 檔案。
- `FLOW_MARKET_DATA_SCOPE=full` 不使用自動 complete 範圍；名稱 full 不等於已下載全量。
- 未明示範圍、未指定來源路徑且 complete 配對存在時，程式可自動選 complete。
- `US_MARKET_HISTORICAL_DB_PATH` 可另指定歷史母表；`US_MARKET_DB_PATH`、`SIMULATED_MARKET_DB_PATH` 亦影響選擇。
- 啟動後必須讀取 `datasetKey`、snapshot 及實際 rowCount，不能只看檔名判斷。

## 4. 演算法與圖中分數如何對齊

維度順序固定為 demand／competition／margin／supply／content，中文為市場需求／競爭機會／盈利空間／供應可行性／內容潛力；五項都是越高越好，「競爭機會」不是競爭強度。

| 預設 | 需求 | 機會 | 盈利 | 供應 | 內容 |
|---|---:|---:|---:|---:|---:|
| amazon | 30 | 20 | 25 | 15 | 10 |
| tiktok_shop | 20 | 15 | 25 | 15 | 25 |

TikTok 權重預設不代表 TikTok 商品來源已受支援；目前 rank/recommend 的資料覆蓋仍是 US＋amazon＋historical。

預填演示分：對 ASIN 計算 SHA-256，取前五個位元組，每維 `40 + byte % 46`，得到 40–85。這是可重現的演示初始化，不是市場預測模型。

總分 `sum(scores[k] * weights[k] / 100)`。後端用百分之一整數單位減少浮點誤差，先用未捨入值排序，再按商品評分 revision 降序、ASIN 升序打破平手；展示總分四捨五入至兩位。

先核對來源及法規，再作類目／關鍵詞／ASIN／預算篩選，對保留者排序，最後分頁；不允許高分繞過排除或待核。

**已從已校驗評分庫對齊截圖。** 初始SHA演示分的分裝瓶是73.10，但目前資料庫該商品是人工修訂1：70／83／81／78／65，按30／20／25／15／10計算為76.05。截圖用的是人工維護分，不是初始化演示分。

本輪完整取回評分庫，Git blob SHA為`8959ad74dbdcc5fcec175f2d3e2cb36101734469`，已比對一致並以只讀SQL查詢：共36,285行，其中manual 25行、simulation 36,260行，審計25行；全庫revision=1，seeded=0。seeded=0不代表沒有資料，實際須核對行數；初始化可補缺並更新標記。

**所有36,285行的required_budget_cny均為NULL。** 因此對這份未補預算的工作庫呼叫rank且帶budgetCny上限，商品會按未知預算策略排除；不應把空結果誤判為後端沒有商品，也不能用USD歷史價填補。固定recommendations不接受預算參數，仍可正常展示。

從人工評分庫重算的前五名（不冒充本輪完整母表HTTP回應）：

| 順位 | ASIN | 商品 | 總分 |
|---|---|---|---:|
| 1 | B0BR15BWFM | 硅胶旅行分装瓶套装 | 76.05 |
| 2 | B01ETS3HGC | Letter 纸用热封塑封膜袋 | 71.80 |
| 3 | B083TBNCT6 | 无胶静电玻璃隐私贴膜 | 70.25 |
| 4 | B0BQHV84H6 | 木质壁挂悬浮置物架 | 68.70 |
| 5 | B0C2Y97NXH | 纸板猫抓板 | 68.55 |


團隊需要一起提供：請求 weights、返回 datasetKey、scoreRevision、每件 scores、contributions、scoreSource、未捨入分與截圖時間。不要為了讓數字相同而把截圖數字寫死。

## 5. 五個推薦／評分接口

所有成功回應直接包含業務欄位與 requestId，**沒有統一 data 外層**。錯誤通常為 `{requestId,code,message,field?}`。接口不接受 URL query；有 Origin 時必須同源。正文上限 64 KiB。

| 方法與路徑 | 請求 | 用途 |
|---|---|---|
| GET /api/v1/selection/score-metadata | 無 query、無 body | 維度、預設、來源、修訂、類目、限制 |
| POST /api/v1/selection/recommendations | weights 或 weightPresetId | 固定 25 選 5 |
| POST /api/v1/selection/rank | 見下一節 | 全來源候選篩選與分頁排序 |
| POST /api/v1/selection/scores/read | asins 陣列，1–100 個唯一大寫十位 ASIN | 讀分數與人工預算 |
| PUT /api/v1/selection/scores | items、expectedRevision?、note? | 批次人工維護及審計 |

### 5.1 固定推薦

```json
{"weights":{"demand":30,"competition":20,"margin":25,"supply":15,"content":10}}
```

也可提交 `{"weightPresetId":"amazon"}`。weights 存在時使用自訂值；不要發送 query、categoryId、budgetCny、pageSize、market、platform，固定接口會拒絕未知參數。

每維 0–100、最多兩位小數、五項鍵完整，合計必須精確為 100。不要把 30% 傳成 0.3 或字串 "30"。

返回 `pool.id`、`pool.count=25`，以及 5 個 items。每件有 rank、asin、productType、title、imageUrl、url、price、currency、score、unroundedScore、scores、contributions、scoreSource、requiredBudgetCny、legal、selectionRef。

回應亦帶 snapshot、datasetKey、scoreRevision、scoring、legalScreening、budgetScreening、filters、pagination、limitations。`pagination.accessibleTotal=5`、hasMore=false；不要以這個欄位推算全庫只有 5 件。

候選來源哈希不匹配：409 SELECTION_RECOMMENDATION_SOURCE_MISMATCH；保留商品不足五件：409 SELECTION_RECOMMENDATION_INSUFFICIENT。失敗時保留之前結果但標記過期，不能造五張卡補齊。

### 5.2 全庫排序

```json
{
  "market":"US","platform":"amazon","sourceMode":"historical",
  "query":"packing cube","budgetCny":3000,
  "weights":{"demand":30,"competition":20,"margin":25,"supply":15,"content":10},
  "page":1,"pageSize":20
}
```

可選：categoryId、asins、ruleVersion、productFacts、scoreRevision。未設預算時省略 budgetCny；設預算後，requiredBudgetCny=null 的商品會被排除，不是把歷史售價當備貨成本。

每頁最多100，結果窗口前10000。後續頁帶上一頁 scoreRevision；收到409 SELECTION_SCORE_REVISION_MISMATCH 時清除舊分頁並從第一頁載入，不拼接新舊排名。

不支援範圍返回422 UNSUPPORTED_SELECTION_MARKET。中文詞有固定映射，未覆蓋中文在 rank 中可返回空候選及提示；它呼叫 resolveQuery，不等於 us-market 的可選模型翻譯 resolveSearchQuery。不可宣稱所有中文詞均可智能搜尋。

### 5.3 人工修改

```json
{
  "expectedRevision":0,"note":"補充已核對的備貨預算",
  "items":[{"asin":"B0BR15BWFM","requiredBudgetCny":2500}]
}
```

可以在 items 每件附部分 scores，值最多兩位小數；requiredBudgetCny 可為 null。一次最多100件，note 最多300字。expectedRevision 是全庫修訂，應先讀 metadata／scores/read 再填，不要永遠寫0。衝突409 SELECTION_SCORE_REVISION_CONFLICT 時要求重讀，不要自動強制覆寫。

更新接口沒有在本模組內提供登入／角色權限；目前服務預設綁127.0.0.1。團隊若部署公開服務，必須補管理員授權及跨租戶隔離，同源檢查不能代替權限。

## 6. 前端欄位映射

| 現有畫面／模型 | 後端欄位 | 對齊要求 |
|---|---|---|
| 商品名稱 | productType／title | 中文類型作短標題，原始刊登 title 保留 |
| 平台商品編號 | asin | 保存於 platformProductIds，不能拿來覆寫其他平台 SKU |
| 內部商品 ID | 前端自行產生 | 穩定映射；同一 ASIN 不因權重改變再新增商品 |
| 商品圖 | imageUrl | 固定池才保證補圖；來源缺圖顯示待補 |
| 商品連結 | url | 驗證 https、網域及 ASIN；新分頁加 noopener |
| 卡片價格 | price＋currency | USD 歷史展示價，與 CNY 成本分開 |
| 推薦總分 | score | 後端權威結果，不再套本地演示分重算 |
| 五維條形圖 | scores | 固定 key 映射，不能以物件位置猜測 |
| 各維貢獻 | contributions | 與後端總分和未捨入值對照 |
| 評分來源 | scoreSource.mode/revision/updatedAt | simulation 與 manual 均不能自動標示真實算法 |
| 備貨初估 | requiredBudgetCny | 人工值／未知；不等於完整成本公式 |
| 法規狀態 | legal.status | not_flagged 只代表當前規則未標記 |
| 研究引用 | selectionRef 全物件 | 原樣保存，不能僅剩 ASIN |
| 資料版本 | datasetKey、snapshot、scoreRevision | 隨結果保存，匯出亦帶上 |

推薦載入器原碼會建立 `native-history-${asin}` 這種 ID。你目前總站已有 trial／flow 識別，需先維護一張映射表，再選擇內部 ID；禁止依名稱自動配對或覆蓋相同名稱商品。

建議保存在原 Operations／Integration 的明確擴充欄位，包含 remoteRef、sourceMetadata、scores、scoreRevision、productFacts 及 factsDigest；需要變更結構時版本化遷移，保留舊鍵。

## 7. 保留你現有選品操作，但統一資料來源

1. 保留現有候選卡片、多選、估算彈窗、貨源比較及總站布局。
2. 推薦25選5和關鍵詞／全庫結果分開標題與結果容器。圖片中類目和預算只作用本地樣例，不要讓使用者誤以為固定池也受篩選。
3. 若想「同一套類目、搜尋、預算都能影響推薦」，改調 rank；若仍限制25池，rank 可帶固定池25個asins。這是新行為，不要偷偷改舊 recommendations 合同。
4. 調權重以 debounce＋AbortController 發請求；結果附 request generation token，過期回應不得覆蓋新市場／新權重結果。
5. 使用者勾選狀態按穩定 ID 保存，不能因推薦排名換了就清空清單。
6. 演示模式沿用原資料；後端模式使用 metadata／接口；失敗時可讓使用者主動切回演示，但不能靜默把演示當後端成功。
7. 多商品進貨源時，每件保存自己 selectionRef／contextId／snapshotId；共用總預算不能重複算成每件預算。

## 8. 從推薦接入研究、貨源與成本

呼叫順序：metadata → recommendations 或 rank → 使用者確認商品 → 建立 context → community／suppliers → supplier-selection → plan → GET context 回讀。

建立研究：POST `/api/v1/research/contexts`。

```json
{
  "query":"原始英文標題中的檢索詞",
  "productType":"明確中文商品類型",
  "selectionRef":"這裡替換為該商品完整 selectionRef 物件",
  "purchaseQuantity":120,
  "modes":{"community":"simulation","sourcing":"simulation"}
}
```

上例 selectionRef 字串只作位置提示，不能直接作合法請求。真正物件含 sourceAsin、market、platform、sourceMode、sourceVersion、ruleVersion、factsDigest；仿真模式另有 simulationVersion。

query 必須真的命中所選 ASIN。固定推薦使用中文 productType，但研究檢索可以從原英文 title 抽前幾個有效詞；不能直接拿未支援的中文類型查詢並假定仍能找到該 ASIN。前端原碼已有 marketQuery 與 query/productType 分離方式。

商品屬性以 productFacts 另傳，更新後 factsDigest／ruleVersion 可能變動，舊引用會409，必須重新初篩。not_flagged 不等於完整合規；needs_review／excluded 不得因高分而跳過。

貨源相關現有接口：

| 路徑（均在 /api/v1/research/contexts/:id 下） | 請求重點 |
|---|---|
| POST /community | 按原 community 合同，live／recorded／simulation 分開 |
| POST /suppliers | tags、refresh；返回凍結快照與候選 |
| POST /supplier-selection | candidateId、snapshotId、unitConversion、可選 quoteUnitConfirmation |
| POST /plan | selectionId 及該模式接受的計價參數 |
| GET context | context、stages、selection、latestPlan、workflow、missingInputs |

單位待核可依新合同發 `{"selectionId":"目前ID","costMode":"live_reference"}`，不帶 options。只接受當前即時來源，回傳 handoff.referenceCost；不是完整利潤方案。挂牌價、適用數量或SKU核對不過則金額仍可能null。仿真／存檔不能當即時參考貨款。

成本必須區分：歷史USD售價、CNY採購價、銷售包裝、採購計價單位、兌換比率、數量、MOQ、階梯價、運費、稅費與固定支出。不得以 requiredBudgetCny 或歷史 retail price 代替完整成本。

## 9. 其他算法不能混在一起

| 模組 | 它解決的問題 | 與圖中分數關係 |
|---|---|---|
| selection/rank | 預填五維商品排序 | 本次主要接口 |
| selection/evaluate | 舊演示目錄、成本、物流、政策門檻的經營評估 | 欄位／預設／商品ID不同，不直接相加或平均 |
| research/product-plan、contexts/:id/plan | 成本與多情境試銷計畫 | 選貨後才有足夠輸入，不是推薦分來源 |
| monitoring/check | 固定期間前後指標與Listing差異 | 不能拆成每日銷量或變體業績 |
| import-ban-screen | 五國各一條登記進口規則的正文核對 | 不是五國完整法規通關結論 |

import-ban-screen 中存在限定時間的 using_preverified_rule 降級，前端需展示來源狀態與 verifiedAsOf，不能把舊正文核實當作本次成功聯網。本文不作商品法律通過判定。

目前基本前端的監控原頁面演示與 UCI 歷史交易仍是獨立來源，不能把 Amazon 商品目錄／purchaseSignal 填進監控業績。

## 10. 目前前端與後端的缺口

| 優先 | 問題 | 前端能做 | 需後端／團隊確認 |
|---|---|---|---|
| P0 | 單檔沒有新版推薦連接器 | 抽取API適配、接現有卡片 | 同源部署地址與啟動配置 |
| P0 | 截圖使用人工修訂評分 | 顯示revision及每維分數 | 已對齊倉庫修訂1；仍需核對使用者實際工作庫與API回應 |
| P0 | 商品ID不一致 | 明確ID／ASIN／SKU映射 | 公開datasetKey、樣例與錯誤合同 |
| P0 | file:// 跨源呼叫 | 使用同源HTTP前端；保留單檔離線版 | 不接受Origin:null直接當已授權 |
| P1 | 缺真實五維算法 | 保留來源標示與手動維護 | 定義每維輸入、公式、樣本和更新頻率 |
| P1 | 全庫商品缺圖片 | 缺圖提示，不套別品圖 | 若要完整圖庫，新增受來源約束imageUrl字段 |
| P1 | 備貨預算大量可能未知 | 展示未知及補充入口 | 給出計價來源、幣種、商品規格與更新合同 |
| P1 | GB／SG／其他平台推薦 | 不假裝換標籤就適用 | 真正擴充scopes、資料與規則 |
| P1 | 暴露人工改分接口 | 日常頁不自動PUT | 部署時角色權限、審計與租戶隔離 |
| P1 | 缺每日／變體／活動自動監控 | 保留本地和演示來源 | 提供獨立報表與監控採集接口，不能拿固定窗口代替 |
| P2 | 全量加權查詢性能 | debounce、取消與分頁 | 測量本地掃描耗時，按資料版本／條件緩存 |

## 11. 建議大家交換的最小資料包

- 後端 commit、啟動方式、Node／Python版本、端口及同源配置。
- 母表／仿真庫／評分庫的各自檔案SHA256、datasetKey、rowCount、categories、scoreRevision。
- metadata、固定推薦、rank第一／第二頁、scores/read、409、422、缺預算、空候選各一份真實JSON。
- 每張卡的ASIN、中文類型、英文標題、來源月份、價格幣種、圖片及來源URL。
- 五項原分、權重、貢獻、總分、source mode、商品revision與全庫revision。
- 同一商品的 selectionRef、productFacts、contextId、snapshotId、candidateId、selectionId、handoff。
- 來源模式：歷史／仿真／存檔／即時／人工，及哪些欄位缺失。不要只給一張可開啟網頁。

## 12. 對接實作步驟

1. 凍結目前HTML和使用者備份；本文件不要求先改布局。
2. 在獨立開發服務中啟動後端，勿占用使用者目前端口。
3. 先呼叫metadata，核對資料庫與範圍，再打固定推薦接口。
4. 以原始JSON建契約測試，不在元件內散落欄位猜測或 data/result/items 多層亂試。
5. 前端抽一個純映射函式，保留完整原始結果；與卡片、多選和估算適配。
6. 再接rank、分頁與修訂；決定固定推薦和搜尋的篩選作用範圍。
7. 由選中商品建立context，跑到貨源、選擇、plan和GET回讀，核對ID鏈。
8. 按原Operations版本儲存並驗證刷新、匯出、還原；不清舊資料。
9. 缺後端能力保持「待接入」，另列責任人，不以新增靜態頁代替。

## 13. 驗收清單

- [ ] metadata中的scope、datasetKey、scoredProductCount和母表數一致。
- [ ] 固定候選25個唯一ASIN／商品類型，正常回應5件。
- [ ] 使用相同scores、weights與revision重現截圖；若不同列出差異。
- [ ] 五權重缺項、負值、字串、小數超精度、合計不是100均處理。
- [ ] 已選商品不隨排序刷新丟失，不按名稱串錯商品。
- [ ] rank分類／query／budget／ASIN條件正確，固定推薦不誤稱受同一篩選。
- [ ] 預算未知與零分開；CNY預算與USD售價不相加。
- [ ] 分頁帶scoreRevision；過期409重置，無新舊頁混合。
- [ ] scores/read、人工更新及審計；並發更新409可恢復。
- [ ] 法規待核及排除不能靠改分通過，not_flagged文案準確。
- [ ] 圖片與URL屬同一ASIN，缺圖與外部失效不套其他商品圖。
- [ ] 完整selectionRef傳到context，query實際匹配該ASIN。
- [ ] sourceVersion／factsDigest／snapshot失效時拒絕舊成本。
- [ ] 多商品、多市場、來源模式不互覆寫。
- [ ] 斷線、非JSON、400/403/409/422/503與逾時有明確狀態。
- [ ] 後端推薦和人工改分不影響原素材、客服、監控及備份。

## 14. 本輪驗證與限制

已完成：固定提交的關鍵原碼／Git樹核對、接口與資料契約盤點；原固定25選5測試1項通過；排序與評分庫測試16項在Windows隔離副本中通過。

原測試直接執行曾因 python3 不存在、Windows禁止 `?` 檔名而失敗。只在 `.portable.test.mjs` 副本改用python及合法檔名，後端原碼不變。Node為本機22.18.0；README要求23.11或更新相容版本，因此這不代表已完成正式部署環境驗收。

完整git clone及母表、分配庫傳輸中斷；評分庫已用分段下載取回，合併後Git blob SHA一致，完成只讀SQL核對。本輪沒有宣稱全庫實際運行、所有API通過、真實1688／模型／平台授權已驗證。測試使用隔離fixture，不是36,285件母表的完整HTTP驗收；另已完成公開評分庫SQL核對。

## 15. 團隊本機核對SQL

以只讀模式開啟資料庫，先確認實際表結構再執行：

```sql
-- 歷史母表
SELECT * FROM market_snapshot;
SELECT COUNT(*) AS products, COUNT(DISTINCT asin) AS unique_asins FROM market_products;
SELECT COUNT(*) AS categories FROM market_categories;
-- 評分庫
SELECT * FROM selection_score_meta;
SELECT mode, COUNT(*) FROM selection_scores GROUP BY mode;
SELECT COUNT(*) FROM selection_scores WHERE required_budget_cny IS NULL;
SELECT * FROM selection_scores WHERE asin='B0BR15BWFM';
SELECT * FROM selection_score_audit ORDER BY revision DESC LIMIT 20;
```

將三庫SHA256、上述輸出與同一時間的metadata回應一起交接。資料庫初始化會保留已存在工作庫，更新了data/不代表正在使用的.demo-data/已更新；這是團隊看到不同分數的優先排查點。

## 16. 可交給前後端同事的提示詞

請以本文件固定commit及目前HTML為基準，保留現有設計、多選、估算、貨源、素材及監控。先以metadata確認datasetKey、scoreRevision及US Amazon historical範圍，接入recommendations到原卡片；完整保存scores、contributions、scoreSource、selectionRef及來源月份。固定25選5只傳weights／weightPresetId，搜尋、類目、預算另接rank，不自行向舊接口添加參數。對齊response直接欄位，處理400/403/409/422/503，不用演示回應冒充成功。選中商品按穩定內部ID映射ASIN，再建立研究context並接貨源與成本；不按名稱配對、不填假成本、不丟失來源與快照版本。先交付請求／回應證據、欄位對照、資料庫版本及驗收結果，缺資料或新算法由後端明確補合同，不以改UI補缺口。


## 附錄：固定25種商品的現存人工評分

以下由已校驗評分庫讀取，總分使用Amazon預設；不是自動算法產生的真實市場分。

| ASIN | 商品類型 | 需求 | 機會 | 盈利 | 供應 | 內容 | 總分 |
|---|---|---:|---:|---:|---:|---:|---:|
| B0BR15BWFM | 硅胶旅行分装瓶套装 | 70 | 83 | 81 | 78 | 65 | 76.05 |
| B01ETS3HGC | Letter 纸用热封塑封膜袋 | 77 | 63 | 78 | 82 | 43 | 71.80 |
| B083TBNCT6 | 无胶静电玻璃隐私贴膜 | 69 | 71 | 82 | 61 | 57 | 70.25 |
| B0BQHV84H6 | 木质壁挂悬浮置物架 | 72 | 78 | 45 | 79 | 84 | 68.70 |
| B0C2Y97NXH | 纸板猫抓板 | 72 | 71 | 53 | 88 | 63 | 68.55 |
| B01MRTO9BB | 双面手动指甲锉 | 53 | 67 | 78 | 84 | 68 | 68.20 |
| B01L8GHB7O | 汽车内饰拆卸工具套装 | 86 | 66 | 44 | 76 | 61 | 67.50 |
| B0C3VY1LJT | 可伸缩窗帘杆 | 64 | 78 | 60 | 75 | 60 | 67.05 |
| B09ZXG1VPJ | 手持便携标签打印机 | 52 | 83 | 74 | 61 | 60 | 65.85 |
| B07K6DKPTS | 旅行西装收纳袋 | 73 | 73 | 50 | 68 | 59 | 65.10 |
| B09T2WTXBX | 皮卡货斗弹力固定网 | 60 | 87 | 46 | 84 | 56 | 65.10 |
| B07QR4Q42L | 12V 车载便携轮胎充气泵 | 69 | 65 | 54 | 55 | 90 | 64.45 |
| B071LDMFSS | 仿真常春藤装饰藤条 | 72 | 56 | 59 | 60 | 78 | 64.35 |
| B09WDDGP2V | 窗挂猫吊床 | 48 | 83 | 77 | 38 | 75 | 63.45 |
| B0BCR2YTCL | 猫砂防带出垫 | 41 | 73 | 69 | 83 | 52 | 61.80 |
| B0BWFGX6GF | 抬高式陶瓷猫碗 | 64 | 62 | 64 | 51 | 56 | 60.85 |
| B0BHN38BHX | 8×10 英寸相框 | 66 | 63 | 51 | 60 | 64 | 60.55 |
| B0BZP4FRMR | 入门玩偶钩针材料包 | 46 | 66 | 79 | 50 | 59 | 60.15 |
| B08JTPNQP1 | 可挂式旅行洗漱包 | 54 | 64 | 66 | 54 | 62 | 59.80 |
| B099JXQN6K | 1.75 mm PLA／PLA+ 3D 打印线材 | 59 | 47 | 61 | 44 | 82 | 57.15 |
| B01J8DLGU2 | 数显胎压计 | 66 | 38 | 48 | 81 | 55 | 57.05 |
| B00WX4737Y | 彩色铅笔套装 | 68 | 40 | 50 | 50 | 74 | 55.80 |
| B07L9QG8JT | RFID 屏蔽斜挎包 | 43 | 65 | 55 | 65 | 47 | 54.10 |
| B0BYD7KFFQ | 不锈钢循环猫饮水机 | 56 | 42 | 50 | 48 | 89 | 53.80 |
| B07569ZT5K | 18×18 英寸装饰抱枕套 | 47 | 48 | 47 | 67 | 62 | 51.70 |
