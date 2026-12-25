// Gate 1: Independent Reference Model Differential Tests for Tractor 80-Points (108-card double deck)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../tractor-core.js');

// Independent point counter (never calls C.pointsOf)
function refPoints(uids) {
  let s = 0;
  for (const u of uids) {
    const cid = u % 54;
    if (cid >= 52) continue;
    const f = cid % 13;
    if (f === 4) s += 5;
    else if (f === 9 || f === 12) s += 10;
  }
  return s;
}

// 1. Verify full 108-card deck sums to exactly 200 points
const fullDeck = C.makeDeck();
assert.equal(fullDeck.length, 108);
assert.equal(refPoints(fullDeck), 200);
assert.equal(C.sumPoints(fullDeck), 200);

// 2. Verify tractor adjacency across level card & trump cross-rank tractor!
// Playing 7s (levelFace = 6), trump = Spade (3)
const lvl7 = C.levelFaceOf(5);
assert.equal(lvl7, 6);
const p = s => C.parseUid(s);
// Side suit tractor skipping 7: D66 + D88
const tSkip = C.analyzePattern([p('D6a'), p('D6b'), p('D8a'), p('D8b')], 3, lvl7);
assert.equal(tSkip.type, 'tractor');
assert.equal(tSkip.tractorLen, 2);
// Cross-level trump tractor: SA(11) + H7(12) + S7(13) + JB(14) + JR(15) = 5-pair MEGA tractor!
const mega = C.analyzePattern([
  p('SAa'), p('SAb'), p('H7a'), p('H7b'), p('S7a'), p('S7b'), p('JBa'), p('JBb'), p('JRa'), p('JRb')
], 3, lvl7);
assert.equal(mega.type, 'tractor');
assert.equal(mega.tractorLen, 5);
// Two different off-suit level pairs (C77 + D77) are NOT a tractor (same rank 12!)
const notTr = C.analyzePattern([p('C7a'), p('C7b'), p('D7a'), p('D7b')], 3, lvl7);
assert.equal(notTr.type, 'throw');
// No-Trump tractor: C77 + JBJB + JRJR (level=0, JB=1, JR=2)
const ntTr = C.analyzePattern([p('C7a'), p('C7b'), p('JBa'), p('JBb'), p('JRa'), p('JRb')], 4, lvl7);
assert.equal(ntTr.type, 'tractor');
assert.equal(ntTr.tractorLen, 3);

// 3. Verify follow-suit, follow-pair, follow-tractor & exact trump ruff/over-ruff rules
const leadSingleC = C.analyzePattern([p('C9a')], 3, lvl7);
assert.equal(C.validateFollow([p('C3a'), p('D3a')], [p('D3a')], leadSingleC, 3, lvl7).ok, false, 'Must follow suit when holding lead suit!');
const leadPair = C.analyzePattern([p('C9a'), p('C9b')], 3, lvl7);
assert.equal(C.validateFollow([p('C3a'), p('C4a'), p('C5a'), p('C5b')], [p('C3a'), p('C4a')], leadPair, 3, lvl7).ok, false, 'Must follow pair when holding pair!');
assert.equal(C.validateFollow([p('C3a'), p('C4a'), p('C5a'), p('C5b')], [p('C5a'), p('C5b')], leadPair, 3, lvl7).ok, true);
assert.equal(C.validateFollow([p('C3a'), p('D3a'), p('D4a')], [p('D3a'), p('D4a')], leadPair, 3, lvl7).ok, false, 'Must exhaust remaining club!');
// Ruffing a pair with two non-pair trumps fails to beat the lead!
assert.equal(C.resolveTrick([
  { seat: 0, uids: [p('C9a'), p('C9b')] },
  { seat: 1, uids: [p('S3a'), p('S4a')] }
], leadPair, 3, lvl7), 0, 'Non-pair trump must NOT ruff a pair!');
// Ruffing a pair with a trump pair DOES win!
assert.equal(C.resolveTrick([
  { seat: 0, uids: [p('C9a'), p('C9b')] },
  { seat: 1, uids: [p('S3a'), p('S3b')] },
  { seat: 2, uids: [p('S8a'), p('S8b')] }
], leadPair, 3, lvl7), 2, 'Higher trump pair over-ruffs!');

// 4. Throw validation & failed throw penalty (-10 pts)
const stThrow = C.createRound({
  dealer: 0, levels: [0, 0],
  hands: [
    [p('CAa'), p('CAb'), p('C9a'), p('C3a')],
    [p('C10a'), p('D3a'), p('H3a'), p('S3a')],
    [p('D4a'), p('D5a'), p('H4a'), p('H5a')],
    [p('D6a'), p('D7a'), p('H6a'), p('H7a')]
  ],
  bottom: [p('S4a'), p('S5a'), p('S6a'), p('S7a'), p('S8a'), p('S9a'), p('S10a'), p('SJa')]
});
stThrow.trumpSuit = 3;
stThrow.phase = 'play';
stThrow.turnSeat = 0;
stThrow.leadSeat = 0;
const trRes = C.applyPlay(stThrow, 0, [p('CAa'), p('CAb'), p('C9a'), p('C3a')]);
assert.equal(trRes.throwFailed, true);
assert.equal(trRes.penaltyApplied, 10);
assert.equal(stThrow.defenderPoints, 10, 'Failed dealer throw grants +10 to defenders!');
assert.deepEqual(trRes.playUids, [p('C3a')], 'Forced to play smallest blocked single!');

// 5. Differential 200-pt scoring, KouDi multiplier & Must-Play 5/10/K verification
function refAdvance(cur, delta, must510k) {
  if (delta <= 0) return cur;
  const next = cur + delta;
  if (must510k) {
    for (const m of [3, 8, 11]) {
      if (cur < m && next >= m) return m;
    }
  }
  return Math.min(12, next);
}
for (let cur = 0; cur <= 12; cur++) {
  for (let d = 0; d <= 5; d++) {
    assert.equal(C.advanceLevel(cur, d, false), refAdvance(cur, d, false));
    assert.equal(C.advanceLevel(cur, d, true), refAdvance(cur, d, true));
  }
}
assert.equal(C.bottomCaptureMultiplier({ type: 'single' }), 2);
assert.equal(C.bottomCaptureMultiplier({ type: 'pair' }), 4);
assert.equal(C.bottomCaptureMultiplier({ type: 'tractor', tractorLen: 2 }), 8);
assert.equal(C.bottomCaptureMultiplier({ type: 'tractor', tractorLen: 3 }), 16);

// 6. ChaoDi (re-bury) variant test
const stChao = C.createRound({ rules: { allowChaoDi: true }, rng: C.makeRng(77), dealer: 0, levels: [0, 0] });
// Force seat 1 to hold double big jokers so chaoDi definitely triggers
stChao.hands[1][0] = 53; stChao.hands[1][1] = 107;
stChao.hands[0][0] = 1; // H/C 2
// Remove duplicate 53/107/1 from others
const fixedDeck = C.makeDeck().filter(u => u !== 53 && u !== 107 && u !== 1);
const h0 = [1, ...fixedDeck.slice(0, 24)];
const h1 = [53, 107, ...fixedDeck.slice(24, 47)];
const h2 = fixedDeck.slice(47, 72);
const h3 = fixedDeck.slice(72, 97);
const bot = fixedDeck.slice(97, 105);
const chaoGame = C.createRound({ rules: { allowChaoDi: true }, hands: [h0, h1, h2, h3], bottom: bot, dealer: 0, levels: [0, 0] });
C.applyBid(chaoGame, 0, { strength: 1, suit: 0 });
C.applyBid(chaoGame, 1, { strength: 0, suit: -1 });
C.applyBid(chaoGame, 2, { strength: 0, suit: -1 });
C.applyBid(chaoGame, 3, { strength: 0, suit: -1 });
assert.equal(chaoGame.phase, 'bury');
C.applyBury(chaoGame, 0, chaoGame.hands[0].slice(0, 8));
assert.equal(chaoGame.phase, 'chaodi', 'Allow ChaoDi must give seat 1 double-joker counter chance!');
assert.equal(chaoGame.turnSeat, 1);
C.applyBid(chaoGame, 1, { strength: 4, suit: 4 });
assert.equal(chaoGame.phase, 'bury');
assert.equal(chaoGame.dealer, 1);
assert.equal(chaoGame.trumpSuit, 4);

// 7. 2,000 full random games differential verification + Record v1 round-trip
const rng = C.makeRng(20261225);
let recordChecked = 0;
let kouDiCount = 0;
for (let g = 0; g < 2000; g++) {
  const scoring = g % 5 === 0 ? 'single' : 'standard';
  const mustPlay510K = g % 3 === 0;
  const st = C.createRound({ rules: { scoring, mustPlay510K, throwPenalty: true }, rng, dealer: g % 4, levels: [g % 12, (g + 2) % 12] });
  while (st.phase === 'bid' || st.phase === 'chaodi') {
    C.applyBid(st, st.turnSeat, { strength: 0, suit: -1 });
  }
  C.applyBury(st, st.dealer, st.hands[st.dealer].slice(0, 8));
  while (st.phase === 'play') {
    const s = st.turnSeat;
    const uids = st.currentTrick.length === 0
      ? [st.hands[s][0]]
      : C.pickLegalFollowUids(st.hands[s], st.leadPattern, st.trumpSuit, st.levelFace);
    C.applyPlay(st, s, uids);
  }
  assert.equal(st.phase, 'done');
  // Independently verify total points conservation (tricks + bottom == 200)
  const trickPts = st.tricks.reduce((a, tr) => a + refPoints(tr.plays.flatMap(p => p.uids)), 0);
  const botPts = refPoints(st.bottom);
  assert.equal(trickPts + botPts, 200, 'Total 200-pt conservation broken!');
  // Independently verify defender points
  let indepDef = st.penaltyToDef;
  const defTeam = 1 - C.teamOf(st.dealer);
  for (const tr of st.tricks) {
    if (C.teamOf(tr.winner) === defTeam) indepDef += refPoints(tr.plays.flatMap(p => p.uids));
  }
  assert.equal(st.defenderPoints, indepDef);
  if (st.result.capturedBottom) kouDiCount++;
  assert.ok(!Object.is(st.result.nsDelta, -0), 'Must never emit -0!');

  // Record v1 round-trip check on first 20 games
  if (g < 20) {
    const rec = C.serializeRecord(st);
    const replayed = C.parseRecord(rec);
    assert.equal(replayed.phase, 'done');
    assert.equal(replayed.result.totalDefPts, st.result.totalDefPts);
    assert.deepEqual(replayed.result.nextLevels, st.result.nextLevels);
    recordChecked++;
  }
}

console.log(`PASS differential: games=2000, kouDi=${kouDiCount}, records=${recordChecked}/20, tractors/ruff/throw/chaodi=OK`);
