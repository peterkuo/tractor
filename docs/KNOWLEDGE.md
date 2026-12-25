# 升級拖拉機 (`tractor`) 專案知識庫

> 遵循 `webapp-kit/docs/KNOWLEDGE.md` 四層黃金結構，與家族共享庫 `KNOWLEDGE-POKER.md` 互補（本檔僅收升級／拖拉機獨有決策與經驗）。

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

- **定位**：撲克牌類家族第 25 款重量級作品「升級／拖拉機（80 分 / 拖拉機，華人圈最經典 4 人雙副牌 108 張 2v2 搭檔吃墩撲克）」。
- **憲法底線**：100% 遵循 `POKER-GAME-SPEC.md` 全部 10 項核對清單（靈活 AI 補位、悔棋電腦隨時同意／真人同意制、Mental Poker 257-bit SRA 加密 `deckSize: 108` Mode A 發 25×4＋8 加密底牌僅莊家解密扣底、人類天花板 AI 零偷窺＋L1–L6 單調校準、`◎ 評估`、變體規則全鏈路同步、桌機單頁雙欄＋手機 4 輕分頁、純 SVG 四色花色、純休閒零賭博）。
- **發布策略（2026-12-25）**：因 GitHub 連續建倉冷卻期，本次完成全部測試、6 道品質驗收與本機 `main` 初始提交，**暫勿執行 `gh repo create`**，於 `docs/HANDOFF.md` 留存一鍵補發布指令。

## 💡 第二層：給人看的技術真相與決策依據

1. **為什麼「兩副牌 108 張雙主階梯」要特別區分 `uid` 與 `cardId`？**
   - 兩副牌每種牌有兩張相同點數花色（例如兩張 `JR` 大王、`H7` 紅心 7），若只用 `cardId: 0..53` 會無法辨識玩家選中哪一張或計算 108 張守恆。因此引擎內部一律操作 `uid: 0..107`（`cardId = uid % 54`），對牌面繪製、記牌表統計與對子／拖拉機識別時才歸併為 `cardId`。
2. **為什麼「不同花色副級牌對子（如 `♣77 + ♦77`）」不是拖拉機，而「`SA+SA + ♥77 + ♠77 + JB+JB + JR+JR`」是 5 連主拖拉機？**
   - 有主牌型下邏輯階梯為 `非級主牌 0..11 < 副花色級牌 12 < 主花色級牌 13 < JB 14 < JR 15`。相鄰必須滿足**嚴格 +1 階遞增**：兩組副級牌同在階 12，無法連成拖拉機；但 `A(11) → 副級(12) → 主級(13) → JB(14) → JR(15)` 每步皆為 +1，屬於合法 5 連主拖拉機！無主（NT）下階梯收斂為 `級牌 0 < JB 1 < JR 2`，同樣保持 `0-1-2` 嚴格相鄰。
3. **為什麼 L6 vs L5 一開始打平、後來拉開至 `+2.5 / 60.0%`？**
   - 初期 A/B 診斷發現兩個關鍵根因：(1) 簡化 rollout 的領牌策略只出單張、且前 3 家沒積極便宜贏墩，權重開到 `1.15` 反而把 `hScore` 扭曲掉；(2) `safe_throw` 與零雜訊跳躍全被放在 `L5`（導致 L5 vs L4 跳升 `+23.4` 分，L6 只剩微差）。重構後讓 L1–L5 呈現均勻人機認知階梯（`L2–L5` `+16.8 / +19.4 / +9.3 / +19.5`），並把 `zero-noise + exposedVoids 敵我斷門攻防 + 嚴格零分扣底 + 24-world CRN` 完整留給 L6（`P95=5.05ms`）。

## ⭐ 第三層：核心決策與踩坑解法

- **題庫 `pz-play-ruff-points` 順位檢核**：初始寫 `trickSetup` 兩張牌導致 `turnSeat = 3`（東家）而非南家；補齊第 3 家 `H3`（避開打 2 級牌 `H2`）後，南家成為第 4 家穩穩將吃 20 分。
- **`history/index.json` PowerShell 5.1 BOM 踩坑**：`Set-Content -Encoding UTF8` 會插入 UTF-8 BOM 造成 `JSON.parse` 失敗；統一改用 Node 無 BOM UTF-8 清理。
- **`offline.html` `p2p-net.js` 排除檢核正則**：`app.js` 內部參照 `P2P.PeerTransport`，不可用 `/PeerTransport/` 判斷是否誤打包 `p2p-net.js`，改查真正網路模組特徵 `/taione-trc-|wss:\/\/0\.peerjs|RTCPeerConnection/`。
- **`applyBury` 記錄 `buryUids` 至 `actionLog` 供 `TRACTOR-RECORD v1` 完整重播**：`buildVisibleState()` 嚴格過濾不傳遞 `actionLog` 或未公開 `bottom`，兼顧牌譜 100% 還原與 AI 零偷窺。
- **Mutation `M04_ALLOW_INVALID_FOLLOW_SUIT`**：於 `test-differential.mjs` 補上單張有該門卻墊異花色必遭拒絕的明確斷言，達成 `12/12 KILLED`。

## 📥 第四層：近期收件區

- 2026-12-25：`v001` 首版完成 `verify.mjs` 17/17、`stability-lint` 0/0、6 道品質驗收與本機 Git 初始提交；等待總控窗口於冷卻期結束後統一補建倉推送並同步 `webApps`／`webApps.html`。
