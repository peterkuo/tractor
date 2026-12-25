// Gate 3: Duplicate 2v2 Rotation AI Calibration (L1..L6) + P95 Latency Gate + 10/10 Puzzle Regression
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../tractor-core.js');
const AI = require('../tractor-ai.js');

const PAIRS = [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6]];
const DEALS_PER_PAIR = 100; // Duplicate 2v2: 100 deals * 2 seat-swapped legs = 200 full games per pair (1,000 total!)

function playFullDeal(hands, bottom, dealer, nsLv, ewLv, latBucket) {
  const st = C.createRound({
    rules: { scoring: 'standard', allowNoTrump: true, throwPenalty: true },
    dealer,
    levels: [0, 0],
    hands: hands.map(h => h.slice()),
    bottom: bottom.slice()
  });

  while (st.phase === 'bid' || st.phase === 'chaodi') {
    const s = st.turnSeat;
    const lv = C.teamOf(s) === 0 ? nsLv : ewLv;
    const vis = C.buildVisibleState(st, s);
    const t0 = performance.now();
    const bid = AI.chooseBid(vis, lv);
    latBucket[lv].push(performance.now() - t0);
    C.applyBid(st, s, bid);
  }
  while (st.phase === 'bury') {
    const s = st.dealer;
    const lv = C.teamOf(s) === 0 ? nsLv : ewLv;
    const vis = C.buildVisibleState(st, s);
    const t0 = performance.now();
    const bury = AI.chooseBury(vis, lv);
    latBucket[lv].push(performance.now() - t0);
    C.applyBury(st, s, bury);
  }
  while (st.phase === 'play') {
    const s = st.turnSeat;
    const lv = C.teamOf(s) === 0 ? nsLv : ewLv;
    const vis = C.buildVisibleState(st, s);
    const t0 = performance.now();
    const play = AI.choosePlay(vis, lv);
    latBucket[lv].push(performance.now() - t0);
    // Double check legality — L1..L6 must emit 0 illegal moves!
    if (st.currentTrick.length > 0) {
      const chk = C.validateFollow(st.hands[s], play, st.leadPattern, st.trumpSuit, st.levelFace);
      assert.equal(chk.ok, true, `Illegal follow by L${lv}: ${chk.reason}`);
    }
    C.applyPlay(st, s, play);
  }
  // Net score metric from NS perspective: positive favors NS!
  const dealerTeam = C.teamOf(st.dealer);
  const margin = 80 - st.result.totalDefPts; // >0 good for dealer, <0 good for defenders
  return dealerTeam === 0 ? margin : -margin;
}

function p95(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

const rng = C.makeRng(20261299);
const lat = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

for (const [lo, hi] of PAIRS) {
  let hiNet = 0;
  let wins = 0;
  let ties = 0;
  for (let d = 0; d < DEALS_PER_PAIR; d++) {
    const deck = C.shuffleDeck(rng);
    const { hands, bottom } = C.dealFromDeck(deck);
    const dealer = d % 4;
    const sA = playFullDeal(hands, bottom, dealer, hi, lo, lat);
    const sB = playFullDeal(hands, bottom, dealer, lo, hi, lat);
    const net = (sA - sB) / 2;
    hiNet += net;
    if (net > 0) wins++;
    else if (net === 0) ties++;
  }
  const avgDiff = hiNet / DEALS_PER_PAIR;
  const winRate = ((wins + ties * 0.5) / DEALS_PER_PAIR) * 100;
  console.log(`  L${hi} vs L${lo}: avgPtsDiff=${avgDiff.toFixed(1)}, dealWin=${winRate.toFixed(1)}%`);
  assert.ok(avgDiff >= 0, `Calibration inversion! L${hi} < L${lo} (${avgDiff.toFixed(1)})`);
}

// Verify P95 latencies
const p95Out = [];
for (let lv = 1; lv <= 6; lv++) {
  const v = Number(p95(lat[lv]).toFixed(2));
  p95Out.push(`L${lv}=${v}ms`);
  const cap = lv <= 5 ? 400 : 1000;
  assert.ok(v <= cap, `Latency exceeded L${lv}: ${v}ms > ${cap}ms`);
}

// Verify all 10 tactical puzzles align with L6 AI!
for (const pz of C.PUZZLES) {
  const { puzzle, state } = C.loadPuzzleState(pz.id);
  const vis = C.buildVisibleState(state, state.turnSeat);
  if (puzzle.type === 'bid') {
    const rec = AI.chooseBid(vis, 6);
    assert.equal(rec.strength, puzzle.expectedBid.strength, `Puzzle ${pz.id} bid strength mismatch`);
    assert.equal(rec.suit, puzzle.expectedBid.suit, `Puzzle ${pz.id} bid suit mismatch`);
  } else if (puzzle.type === 'bury') {
    const bury = AI.chooseBury(vis, 6);
    assert.equal(bury.length, 8);
    assert.equal(C.sumPoints(bury), 0, `Puzzle ${pz.id} expected 0-point safe bury, got ${C.sumPoints(bury)}`);
  } else {
    const play = AI.choosePlay(vis, 6);
    if (puzzle.acceptTrumpRuff) {
      assert.ok(play.every(u => C.isTrump(u, state.trumpSuit, state.levelFace)), `Puzzle ${pz.id} must ruff with trump!`);
    } else if (puzzle.preferPoints) {
      assert.ok(C.sumPoints(play) >= 10, `Puzzle ${pz.id} must feed points (K)!`);
    } else if (puzzle.expectTractor) {
      const pat = C.analyzePattern(play, state.trumpSuit, state.levelFace);
      assert.equal(pat.type, 'tractor', `Puzzle ${pz.id} must lead tractor!`);
    } else if (puzzle.expectSafeThrow) {
      const pat = C.analyzePattern(play, state.trumpSuit, state.levelFace);
      assert.ok(pat.type === 'throw' || pat.type === 'tractor', `Puzzle ${pz.id} must throw/lead combo!`);
    } else if (puzzle.expectKouDi) {
      assert.ok(play.every(u => C.cardIdOf(u) === 53), `Puzzle ${pz.id} must win KouDi with JR pair!`);
    }
  }
}

console.log(`PASS calibrate: 0-illegal=OK, puzzles=10/10, P95=[${p95Out.join(', ')}]`);
