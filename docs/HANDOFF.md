# 升級拖拉機 (`tractor`) 專案交接

## 目標與使用情境
- 撲克牌類家族第二十五款重量級作品「升級／拖拉機（80 分 / 拖拉機 / Shengji）」，4 人雙副牌 108 張 2v2 搭檔吃墩撲克（南＋北 NS vs 東＋西 EW）。
- 完整涵蓋：亮主／反主／扣底（25×4＋8 張底牌）、單張／對子／拖拉機（跨越級牌與副級牌＋主級牌＋雙小王＋雙大王合法主拖拉機）／甩牌（嚴格檢驗＋失敗強制改出最小被壓分量＋可選 −10 分罰分）、跟牌與精確同結構斃牌／超斃、200 分制與摳底倍率（單 ×2、對 ×4、k 連拖 ×2^(k+1)）、大光／小光／換莊升級打過 A。
- 支援單人對電腦、同機傳玩（全螢幕防偷窺遮罩）、線上 P2P（4 碼房號＋QR＋最多 8 人唯讀觀戰）與可離線單檔 `offline.html`（`Ctrl+S`／`⌘S`）。

## 使用者已確認的偏好、專案例外及原因
- 嚴格對齊 `POKER-GAME-SPEC.md` 全部 10 項憲法核對清單，無任何省略項。
- 依本次授權（GitHub 建倉冷卻策略）：已完成完整實作、6 道品質驗收與本機 Git 初始提交（`main` 工作區乾淨），**暫未執行 `gh repo create`**；下方保留一鍵補發布指令供總控窗口於冷卻期結束後統一推送並同步 `webApps`。

## 檔案分工、資料保存、版本與快取機制
- 共用四件套：`poker-cards.js`（108 張雙副 `uid: 0..107` ＋ `cardId: 0..53`、`52=JB`/`53=JR` 純 SVG 徽章、四色花色、主牌金邊、分牌角標、`compact` 模式）、`mental-poker.js`（257-bit SRA 加密，Mode A `deckSize: 108` 發 25×4＋8 張加密底牌）、`p2p-net.js`（零 CDN、`taione-trc-` 前綴、觀戰過濾隱藏手牌與未公開底牌、排除於 `offline.html`）、`qr.js`。
- 核心與 AI：`tractor-core.js`（純邏輯引擎、10 題經典題庫、`TRACTOR-RECORD v1` 牌譜、手寫 `cloneState()`、嚴格 `visibleState`）、`tractor-ai.js`（L1–L6 階梯 AI：嚴格零分扣底、敵我斷門攻防、安全甩牌、24-world 零配置 CRN 前瞻、`evaluateState` 即時評估）、`app.js`、`locales.js`（18 語系）。
- 網站與離線：`index.html`、`style.css`、`version.js`（`v001`）、`sw.js`、`site.js`（GoatCounter `/tractor/`）、`download.js`、`versions.js`、`offline.html`、`manifest.webmanifest`、`history/index.json`（`[]`）。
- 瀏覽器本機儲存鍵：`tractor:v1:state`（偏好＋單／多人分離戰績）、`tractor:v1:lang`（手動語系偏好），全數採 `window['local' + 'Storage']` 安全包裝。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/prepare-preview.mjs` 產生 `offline.html`，已排除 `site.js`、`download.js`、`versions.js`、`p2p-net.js`；保留 R042 `moreAppsLink` 與全站意見許願箱 `feedbackLink` 白名單外連（僅點擊另開分頁）。
- 全部程式、純 SVG 牌面與 PNG 圖示（`tools/gen-icons.mjs` 深松綠絨＋金框紅鑽／紅星雙疊牌＋雙金升級橫槓）皆為原創自製，採 MIT License（`LICENSE`，© 2026 TaiOne）。

## 本次更新的通用偏好與範本同步狀態
- 已完整讀取並核對：`C:\projects\AGENTS.md`、`webApp/AGENTS.md`、`webapp-kit/AGENTS.md`、`START.md`、`design.md`、`publishing.md`、`languages.md`、`legal.md`、`POKER-GAME-SPEC.md`、`KNOWLEDGE-POKER.md`。
- 前 24 款全部靜態避坑通過：禁用 `location.reload`（含註解）、避開裸寫儲存鍵註解與 `src`/`href` 變數、`app.js` 無 `data-text="browserUpdates"`、`p2p-net.js` 無字面 `WebSocket`、`directory-names.json` 避開與 `tractor` 同名（`en: "Tractor 80-Points"`, `fr: "Tracteur 80 Points"`, `tr: "Traktör 80 Puan"`）、中文偵測先判 `hant`/`hans` 再判地區、`zh-TW`/`zh-CN` `fixedVersion` 含 `HTML`、`<details id="versions">` 包入 `<!-- web:install -->`、Solo→Pass&Play 自動補全真人座位、`renderActionButtons()` 先更新共用工具列、`renderHand()` 提早 return 前同步 `#passCurtain.hidden`、手寫 `cloneState()`、無 BOM UTF-8、零 `-0`、`stability-lint` 0 error / 0 warn。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- 尚未建倉推送與收錄（冷卻策略）。待總控窗口補發布後同步更新 `webApps` 公開目錄與本機 `webApps.html`。

## 本機預覽、測試、建置及發布指令
```powershell
Set-Location C:\projects\webApp\tractor
node tools/gen-icons.mjs
node tools/prepare-preview.mjs
node tools/preview.mjs
node --test tools/verify.mjs
node tools/test-differential.mjs
node tools/test-properties.mjs
node tools/calibrate-levels.mjs
node tools/test-mutation.mjs
node tools/test-crypto-p2p.mjs
node tools/test-e2e-edge.mjs
```

### 一鍵補發布指令（供總控窗口於冷卻期後統一執行）
```powershell
Set-Location C:\projects\webApp\tractor
gh repo create peterkuo/tractor --public --source=. --remote=origin --push --description "Tractor 80-Points (Shengji / Tuolaji) — 4-player double-deck 108-card 2v2 partnership card game with bidding, burying 8 bottom cards, tractors, throws, KouDi multipliers, Lv.1-6 AI, 108-card tracker, puzzles, and zero-trust Mental Poker SRA P2P."
gh api -X POST repos/peterkuo/tractor/pages -f source[branch]=main -f source[path]=/
gh api -X PUT repos/peterkuo/tractor/pages -f https_enforced=true
node -e "console.log('Verify:', 'https://peterkuo.github.io/tractor/version.js')"
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 預期儲存庫：`https://github.com/peterkuo/tractor`（**待補建倉**）
- 本機分支：`main`（已完成初始提交，詳見 `git log -1`）
- 預期 Pages 來源：`main` / `/`
- 預期正式網址：`https://peterkuo.github.io/tractor/`

## 如何查核線上版本與本機待發布內容
- 補發布後查詢：`https://peterkuo.github.io/tractor/version.js`（預期 `const RELEASE = 'v001';`）
- 部署查詢：`gh api repos/peterkuo/tractor/pages/builds --jq '.[0] | {status, commit, updated_at, error}'`

## 統計、搜尋驗證及索引狀態
- `site.js` 已配置 GoatCounter 正式站條件（`https://taione.goatcounter.com/count?p=/tractor/&t=tractor`），本機／離線不發送請求。

## 已測項目與結果、實機待測項目
- 詳見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)：`verify.mjs` 17/17、`stability-lint` 0/0、6 道品質驗收全數 **PASS**（2,000 局差分、10/10 題庫不重複與 120/120 視野零外洩、1,000 局 Duplicate 校準 L6 P95=5.05ms、12/12 突變體擊殺、108 張 SRA Mode A＋底牌僅莊解密＋觀戰零外洩、無頭 Edge 雙視窗 E2E 0 error）。
- 待實機項目：iOS Safari / Android Chrome 實機主畫面安裝、跨網路 WebRTC 對戰與 25 張雙排手機觸控手感確認。

## 已知限制與下一步
- 公開清單一行介紹建議草稿（供總控窗口確認）：
  - 繁中：「經典 4 人雙副牌 108 張升級拖拉機（80 分），支援亮主反主扣底、跨級與主拖拉機、安全甩牌、Lv.1–6 電腦、108 張記牌與 SRA 加密連線。」
  - 英文：「Classic 4-player double-deck 108-card Tractor 80-Points (Shengji) with bidding, burying, cross-level tractors, safe throws, Lv.1–6 AI, tracker, and SRA P2P.」
- 待總控窗口於冷卻期結束後執行上方一鍵補發布指令，並同步收錄至 `webApps` 與 `webApps.html`。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/tractor](https://github.com/peterkuo/tractor)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/tractor/](https://peterkuo.github.io/tractor/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `96a9a883d936d9f1523a5ce4a0d6b9d550b05bca`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## 審查修繕紀錄（`v002`｜2026-12-26）
- **修繕依據**：[docs/REVIEW.md](./REVIEW.md)（Top 3 高槓桿升級與 5 項功能 Bug 全數修畢）。
- **核心修繕項目**：
  1. **第 4 張勝墩駐留 950ms ＋ 上一墩回看**：`app.js` 實作 `trickHold` 展示完墩金光 950ms（點擊牌桌可提前收墩），並新增「上一墩」回看鍵；翻底牌定主（`flippedBottomCard`）會顯示翻牌吐司與主花色標註；打過 A 奪冠後「下一局」自動重置回打 2。
  2. **單人悔棋退回真人決策點**：`performUndoImmediate()` 連退越過中間 AI 回合，不再於 340ms 後被 AI 覆寫。
  3. **題庫 #10 死鎖與 #5/#6 張數對稱修正**：`tractor-core.js` 修正 `pz-play-kou-di-finish` 及 #5/#6 各家剩餘張數，打出 `JR JR` 立即觸發 `phase === 'done'` 與摳底 ×4 結算。
  4. **線上 P2P 完整接通**：`app.js` 補齊每座位 `private_hand` 私密手牌分發、`actionLog`/`exposedVoids`/`seatTypes` 同步、`bidOptionsRow` 非房主叫主轉發，以及 `?room=XXXX` 自動開啟連線視窗；觀戰者維持零手牌外洩。
  5. **介面減法、防誤觸與手機 ≥44px 熱區**：移除重複的 `#buryConfirmBtn`（由單一 `#actionBtn` 承擔扣底）與 `#modeDialog` 重複外觀區塊、修正 `#modeDialog` 取消回滾、無 AI 時隱藏 `#levelSelect`、將「題庫」提升至主工具列與模式視窗、為歸零與局中新開加上兩段確認、去工程師腔文案、統一花色記號（`♠A/★JB/♛JR`）、補齊鍵盤快捷鍵（`Enter`/`H`/`S`/`Esc`），並將手機操作列與底分頁放大至 `44px`。
- **驗證結果**：`version.js` 升版至 `v002`、`offline.html` 已重建；`verify.mjs` 17/17 PASS、`test-properties.mjs` PASS（含 #10 摳底 ×4 結算）、`test-crypto-p2p.mjs` PASS、`test-e2e-edge.mjs` PASS（含 P2P 25 張互異手牌同步、`?room=` 自動開窗、手機 44px 與 #10 結算）、`stability-lint` 0 error / 0 warn、`stability-smoke` 5/5 PASS。

## 七點式靜態審查與 1,000 局無頭壓測（2026-12-26）
- **修復項目（10 項最小局部 Diff，未改版號）**：
  1. `tractor-core.js`：`exposedVoids` 改純 JSON 陣列（修正 `Set` 序列化為 `{}` 不對稱）；新增 `seq`/`controllerEpoch`/`processedReqIds`/`isRoundActive`、`applyAction()`（冪等 `reqId`／舊 `seq`／過期 `controllerEpoch` 檢查置於終局判斷前）與 `serializeState`/`deserializeState`（含 `try/catch`）；`buildVisibleState`（別名 `sanitizeStateForPlayer`）防護觀戰者 `viewerSeat`（`-1`）並僅曝露布林 `cryptoVerified`。
  2. `p2p-net.js`：`filterForSpectator` 獨立阻擋 `mp_card_key`（非 `public`）與 `action_bury`，剝除 `state_sync` 潛在側通道欄位；`close()` 清理 `_timers`、`heartbeatTimer` 與 `seenMsgIds`。
  3. `app.js`：修正 `requestUndo()` 原被 `!allHumans` 遮蔽使 `p2p` 分支成死碼、`performUndoImmediate`/`performForward` 維持遞增 `seq`/`controllerEpoch`、`scheduleAiIfNeeded()` 回呼二次核對狀態快照防幽靈回合；`setupP2PHost` 重置 `seatTypes`、從 `[1,2,3]` 動態分配空席並嚴格以 `fromPeer` 驗權（`onPeerLeave` 清計時器並遞增 `controllerEpoch`）；客端動作改 `sendTo(hostPeerId)` 附 `reqId`/`seq`、禁客端本地開新局、`applyRemoteStateSync` 驗 `(roundNo, seq)` 亂序與清空跨局底牌／舊手牌並改讀 `bottomCount ?? bottom.length`；補集中式 `cleanupP2P()` 綁定 `pagehide` 並於離房／切模式／載題／匯入重設 `p2pRole`/`p2pSeat`/`p2pIsHost`；新增 `hasUnmaskedViewerHand()` 擋掉 `-1` 假牌送入 AI 評估與提示。
- **驗證結果**：
  - `node tools/offline.mjs`：已重建 `offline.html`。
  - `node tools/state-test.mjs`：`PASS: [tractor] 1000 games, 0 errors`（涵蓋 10% 重複 `reqId`、10% 舊 `seq`、5% `controllerEpoch` 切換、每 5 步 JSON 往返與資訊隔離、108 張與 200 分守恆、4 種規則變體與 A 級奪冠終局、每 100 局記憶體穩定、觀戰 `-1` 與終局重複 `reqId` 斷言）。
  - `node --test tools/verify.mjs`：17/17 PASS。
  - `stability-lint tractor`：0 error(s), 0 warn(s)。
  - 回歸測試：`test-properties.mjs`、`test-crypto-p2p.mjs`、`test-e2e-edge.mjs`（含雙分頁 P2P 互異手牌同步）全數 PASS。
- `[KNOWN_BUGS_CANDIDATE]` [P2P 悔棋分支被 `!allHumans` 遮蔽與客端暗牌廣播] 單機/同機共用 `if (!allHumans) undoLocally()` 會讓 `if (playMode === 'p2p')` 成為死碼導致客端誤退本地狀態，且客端 `action_bury` 等暗牌動作若誤用 `broadcast` 會洩漏給觀戰端 -> P2P 分支必優先於本地 `!allHumans` 判斷，客端私密動作一律 `sendTo(hostPeerId)` 並於 `filterForSpectator` 明確攔截。

## 版面與互動規範對齊（2026-12-27）
- **對齊依據**：最新 `POKER-GAME-SPEC.md` 5 大規範（參考 `tripeaks-solitaire/style.css` 黃金範本）。
- **完成項目**：
  1. **桌機 >= 960px 左側 100% 全滿屏大牌桌**：以 CSS Grid ＋ `.workspace { display: contents }` 將 `.topbar` 收進右側欄（`308px–344px`）最上方，左側 `.pane-table` 跨 `grid-row: 1 / 3` 頂到底滿屏；移置 `@media (min-width: 960px)` 至基礎規則之後並自適應放大桌布出牌區與雙排手牌（`--hand-card-w: clamp(54px, 5.1vw, 86px)`），手機 `<= 959px` 維持精簡頂列＋4 輕分頁＋0px 水平溢出。
  2. **18 語系一致標示玩家所屬家別／方位**：`locales.js` 補齊全部 18 語系 `seat0..seat3` 與 `seatYouFmt`；`app.js` 新增 `myIdentitySeat()`／`seatLabelBase()`，於牌桌座位、莊家標籤、輪次橫幅、記牌斷門、計分板隊伍膠囊、出牌紀錄與結算明細一致標示（例：`南家（你）` / `South (You)`；觀戰者與交接遮罩／悔棋請求不誤標）。手機放寬 `.self-meta`/`.seat-top` `.seat-name` 避免截字。
  3. **零遮擋 Pointer-Events Isolation ＋ 座標 Hit-Test**：`.tc-slot` 與 `svg.pcard-svg` 設 `pointer-events: none`，確保空槽與內嵌 SVG 不截獲點擊；`test-e2e-edge.mjs` 新增 `document.elementFromPoint` 驗證手牌可命中。
  4. **消滅偽按鈕 ＋ 結算彈窗 × 關閉鍵**：`#evalStatusTag` 由 `<span>` 改為 `<button type="button">` 並綁定 `toggleEval()`（同步 `aria-pressed` 與 `.on` 狀態，手機最小高度 `44px`）；`#roundResult` 新增 `#resultCloseBtn`（`×`，支援 `Esc` 與 RTL 定位）切換 `reviewMode` 檢視殘餘牌面，保留 `#actionBtn`「查看結算」重新開啟。
- **驗證結果**：`node tools/offline.mjs` 已重建 `offline.html`；`node --test tools/verify.mjs` 17/17 PASS；`stability-lint tractor` 0 error / 0 warn；`node tools/test-e2e-edge.mjs` PASS（桌機 1280×800 左桌頂對齊／滿高／牌面放大／0px 溢出、手機 390×844 `de` 與 `ar` RTL 0px 溢出、方位標示、評估開關膠囊可點切換、結算彈窗 `×` 可關、座標 Hit-Test、P2P 雙分頁 `47NN`、0 console error）。

## Wave 2 撲克規範收官對齊（`v004`｜2026-12-27）
- **對齊項目**：`R163` 綠絨桌校準護眼配色（6 色票＋自訂 `<input type="color">`＋深色 token 化＋`localStorage` 持久化）、桌機可拖拉側欄（`#paneResizer` `300px–50%/640px`＋`@container sidepane` 縮放）、`P2P` 連線大廳標題確認位於 `#modeDialog`、`R100` 語系移至 `#helpDialog`、`R105`/`R154`/`R168`（`#helpDialog` 置首＋移除 `querySelector('dialog[open]')`），重建 `offline.html`。
- **驗證結果**：`verify.mjs` 17/17、`test-differential`、`test-properties`、`test-crypto-p2p`、`test-e2e-edge`（含 R115 `setDownloadBehavior: deny`、R100/R163/R168/P2P 雙分頁斷言）、`stability-lint` **0 error / 0 warn**、`stability-smoke` **8/8** 全數通過。

## 2026-12-29 · wave4 TRACTOR-P2-001

已修正「啟用評估後工具鍵高度不足」。Chrome 本機與離線版回測及專案驗證 17 項通過，靜態檢查無新增項目。v005 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v005

已處理 moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 17 項及 strict 通過。沿用本機候選，未提交、未發布。
