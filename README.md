# Tractor 80-Points

Static, zero-dependency, offline-capable **Tractor 80-Points (升級 / 拖拉機 / Shengji)** web app — a classic 4-player double-deck (108-card) 2v2 partnership trick-taking game built with vanilla HTML, CSS, JavaScript, and pure SVG cards.

- **Expected live URL (pending post-cooldown publish)**: `https://peterkuo.github.io/tractor/`
- **Public directory**: `https://peterkuo.github.io/webApps/`
- **License**: [MIT License](./LICENSE) (© 2026 TaiOne)

## Features

- **Full 108-Card Double-Deck Rules**:
  - Trump ladder: Big Joker (`JR`) > Little Joker (`JB`) > Trump level card > Off-suit level cards > Trump `A > K > ... > 2` (skipping the level rank), or No-Trump (`NT`) when declared with double jokers.
  - Bidding, reinforcing/over-bidding, dealer burying 8 bottom cards (33 → 25), and optional ChaoDi (re-bury).
  - Four complete patterns: **Single**, **Pair**, **Tractor** (2+ logically consecutive same-suit pairs, skipping the level rank, including off-suit level pair + trump level pair + `JB` pair + `JR` pair), and **Throw** (strict unbeaten verification; failed throw plays smallest blocked component with optional −10 pt penalty).
  - Strict following rules, exact-structure trump ruff / over-ruff, 200-point scoring (`5=5`, `10=10`, `K=10`), and final-trick bottom capture multipliers (Single `×2`, Pair `×4`, `k`-Tractor `×2^(k+1)`).
- **Modes & Mix-and-Match Seats**: Solo vs AI, Pass & Play (fullscreen anti-peek curtain), Online P2P (4-character room code, QR invites, up to 8 read-only spectators, 90s reconnect window, host-delegated AI transparency).
- **Mental Poker 257-bit SRA Encryption**: Double-deck `deckSize: 108` Mode A dealing (`25×4` private hands + `8` encrypted bottom cards decrypted only by the dealer after bidding) with post-round proof verification.
- **Human-Ceiling Lv.1–6 AI & Real-Time Evaluation (`◎ Eval`)**: Strict `visibleState` isolation (zero peeking), zero-allocation CRN simulation, tactical puzzles (10 curated cases), and duplicate 2v2 level calibration.
- **108-Card Tracker**: Displays remaining `0 / 1 / 2` double-deck card counts grouped by Trump Zone and side suits, highlighting remaining `5 / 10 / K` point cards and exposed voids.
- **Pure Casual Play**: Virtual points and levels only — no real money, deposits, or gambling.
- **18 Languages & Offline HTML**: Auto-detects primary browser language, supports 4 felt themes and 4-color colorblind-friendly suits, and exports a standalone `offline.html` via `Ctrl+S` / `⌘S` or Help.

## Install / Offline Usage

- **iPhone / iPad (Safari)**: Share → Add to Home Screen. Installed mode updates manually via Help → Check for updates and install.
- **Android (Chrome)**: Menu → Install app / Add to Home screen.
- **Offline HTML**: Press `Ctrl+S` / `⌘S` or use Help → Download offline HTML. Downloaded copies remain fixed at their saved version.

## Privacy

- All preferences, cumulative scoreboards, and saved records stay in your browser.
- Online page views (official GitHub Pages entry only) send a single anonymized count to GoatCounter (`https://taione.goatcounter.com/count?p=/tractor/&t=tractor`) with zero query/hash parameters or personal data.

## Development & Verification

```bash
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

I write under the pen name TaiOne, which sounds like Taiwan. Hope you enjoy these little tools.
