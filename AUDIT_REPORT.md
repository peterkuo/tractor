# Tractor 80-Points (`tractor`) — 6-Gate Quality Audit Report

- **Version**: `v001`
- **Date**: `2026-12-25`
- **Engine**: Double-deck 108-card Tractor 80-Points (`升級 / 拖拉機`), 4-player 2v2 partnership (NS vs EW)
- **Status**: **All 6 Quality Gates + `webapp-kit` `verify.mjs` (17/17) + `stability-lint` (0/0) PASS**

## Gate Summary

| Gate | Suite | Result | Key Metrics |
| --- | --- | --- | --- |
| 1 | `tools/test-differential.mjs` | **PASS** | 2,000 full games, 939 KouDi bottom captures, 200-pt conservation, skip-level & cross-level trump tractor (5-pair), ruff/over-ruff, failed throw penalty (−10), ChaoDi variant, 20/20 `TRACTOR-RECORD v1` round-trips |
| 2 | `tools/test-properties.mjs` | **PASS** | 10/10 puzzles unique 108-card conservation, Undo/Forward snapshot symmetry, finished-game lock, **120/120 games strict AI zero-peek isolation** (invariant to mutating hidden opponent & bottom cards) |
| 3 | `tools/calibrate-levels.mjs` | **PASS** | 1,000 Duplicate 2v2 games (100 deals × 2 swapped legs per pair), **0 illegal moves**, **10/10 tactical puzzles matched**, P95 latency: `L1=0.05ms, L2=0.05ms, L3=0.04ms, L4=0.04ms, L5=0.06ms, L6=5.05ms` |
| 4 | `tools/test-mutation.mjs` | **PASS** | **12/12 P0/P1 mutants KILLED (100%)** in isolated temp sandboxes |
| 5 | `tools/test-crypto-p2p.mjs` | **PASS** | 257-bit SRA `deckSize: 108` Mode A (`25×4 + 8` encrypted bottom cards decrypted by dealer only), 3/3 tamper checks caught, voluntary key handover, `taione-trc-` prefix, max 8 spectators, zero dark-hand / bottom leaks |
| 6 | `tools/verify.mjs` + `tools/test-e2e-edge.mjs` + `stability-lint.mjs` | **PASS** | `verify.mjs` 17/17 PASS, headless Edge CDP `1280×800` & `390×844` (`de` / `ar` RTL) **0px horizontal overflow**, `file://` `offline.html` playable, QR `<svg>` rendered, anti-peek curtain verified, dual-tab P2P room joined, corrupted storage recovery verified, **0 console/page errors**, `stability-lint` **0 error(s), 0 warn(s)** |

## Gate 3 Duplicate 2v2 Calibration Ladder

| Matchup | Avg Point Margin | Deal Win Rate |
| --- | ---: | ---: |
| `L2 vs L1` | `+16.8` | `78.0%` |
| `L3 vs L2` | `+19.4` | `83.5%` |
| `L4 vs L3` | `+9.3` | `68.0%` |
| `L5 vs L4` | `+19.5` | `76.5%` |
| `L6 vs L5` | `+2.5` | `60.0%` |

## Pending Real-Device & Post-Cooldown Items

- Real-device testing on iOS Safari / Android Chrome (Home Screen PWA install, cross-network WebRTC PeerJS Cloud match, touch ergonomics on 25-card two-row hand).
- GitHub repository creation, Pages deployment, and `webApps` / `webApps.html` listing sync deferred per cooldown strategy (one-command publish ready in `docs/HANDOFF.md`).
