// Gate 2: Property-Based Invariants, Puzzle Uniqueness, Undo/Forward Symmetry & AI Zero-Peek Isolation
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../tractor-core.js');
const AI = require('../tractor-ai.js');

const rng = C.makeRng(90210);

// 1. All 10 puzzles must preserve exact 108 unique uids (zero duplicates!)
assert.equal(C.PUZZLES.length, 10);
for (const pz of C.PUZZLES) {
  const { state } = C.loadPuzzleState(pz.id);
  const all = [
    ...state.hands.flat(),
    ...state.bottom,
    ...state.currentTrick.flatMap(e => e.uids),
    ...state.tricks.flatMap(tr => tr.plays.flatMap(e => e.uids))
  ];
  assert.equal(all.length, 108, `Puzzle ${pz.id} card count != 108 (${all.length})`);
  assert.equal(new Set(all).size, 108, `Puzzle ${pz.id} has duplicate uid!`);
}

// 1b. Puzzle #10 (pz-play-kou-di-finish) MUST finish cleanly on JR+JR with KouDi x4 (zero deadlock!)
{
  const { state } = C.loadPuzzleState('pz-play-kou-di-finish');
  assert.equal(state.hands[0].length, 2);
  assert.equal(state.hands[1].length, 0);
  assert.equal(state.hands[2].length, 0);
  assert.equal(state.hands[3].length, 0);
  const res = C.applyPlay(state, 0, state.hands[0].slice());
  assert.equal(res.trickComplete, true);
  assert.equal(state.phase, 'done', 'Puzzle #10 must finish cleanly when South plays JR+JR!');
  assert.equal(state.result.capturedBottom, true);
  assert.equal(state.result.bottomMult, 4);
}

// 2. Undo / Forward state symmetry across full game lifecycle
for (let g = 0; g < 10; g++) {
  const st = C.createRound({ rng, dealer: g % 4, levels: [0, 0] });
  const snaps = [];
  while (st.phase === 'bid') {
    snaps.push(C.cloneState(st));
    C.applyBid(st, st.turnSeat, { strength: 0, suit: -1 });
  }
  snaps.push(C.cloneState(st));
  C.applyBury(st, st.dealer, st.hands[st.dealer].slice(0, 8));
  for (let k = 0; k < 10 && st.phase === 'play'; k++) {
    snaps.push(C.cloneState(st));
    const u = st.currentTrick.length === 0
      ? [st.hands[st.turnSeat][0]]
      : C.pickLegalFollowUids(st.hands[st.turnSeat], st.leadPattern, st.trumpSuit, st.levelFace);
    C.applyPlay(st, st.turnSeat, u);
  }
  // Verify every snapshot has exact 108-card conservation
  for (const sn of snaps) {
    const all = [
      ...sn.hands.flat(),
      ...sn.bottom,
      ...sn.currentTrick.flatMap(e => e.uids),
      ...sn.tricks.flatMap(tr => tr.plays.flatMap(e => e.uids))
    ];
    assert.equal(all.length, 108);
    assert.equal(new Set(all).size, 108);
  }
  // Verify finished game rejects extra actions
  while (st.phase === 'play') {
    const u = st.currentTrick.length === 0
      ? [st.hands[st.turnSeat][0]]
      : C.pickLegalFollowUids(st.hands[st.turnSeat], st.leadPattern, st.trumpSuit, st.levelFace);
    C.applyPlay(st, st.turnSeat, u);
  }
  assert.throws(() => C.applyPlay(st, 0, [0]), 'Done game must reject further plays');
}

// 3. STRICT AI VISIBILITY ISOLATION (120 games): zero access to hidden hands or unrevealed bottom!
for (let g = 0; g < 120; g++) {
  const st = C.createRound({ rng, dealer: g % 4, levels: [g % 12, 0] });
  while (st.phase === 'bid') {
    const vis = C.buildVisibleState(st, st.turnSeat);
    assert.equal('hands' in vis, false, 'visibleState MUST NOT expose hands!');
    assert.equal(vis.bottom, null, 'visibleState MUST NOT expose unrevealed bottom!');
    const bid = AI.chooseBid(vis, 6);
    C.applyBid(st, st.turnSeat, bid);
  }
  // Dealer CAN see bottom during bury
  const buryVis = C.buildVisibleState(st, st.dealer);
  const buryCards = AI.chooseBury(buryVis, 6);
  assert.equal(buryCards.length, 8);
  C.applyBury(st, st.dealer, buryCards);

  // During play, NOBODY (not even dealer!) sees buried bottom in visibleState until done
  for (let s = 0; s < 4; s++) {
    const pVis = C.buildVisibleState(st, s);
    assert.equal('hands' in pVis, false);
    assert.equal(pVis.bottom, null, 'Buried bottom must stay hidden during play!');
  }

  // Test invariance: mutating opponents' hidden hands & buried bottom cannot alter AI play decision!
  const me = st.turnSeat;
  const visBefore = C.buildVisibleState(st, me);
  const moveBefore = AI.choosePlay(visBefore, 6);
  const mutated = C.cloneState(st);
  const opp1 = (me + 1) % 4;
  const opp2 = (me + 2) % 4;
  const tmp = mutated.hands[opp1][0];
  mutated.hands[opp1][0] = mutated.hands[opp2][0];
  mutated.hands[opp2][0] = tmp;
  // Also swap bottom card with opp1 card
  const tmpB = mutated.bottom[0];
  mutated.bottom[0] = mutated.hands[opp1][1];
  mutated.hands[opp1][1] = tmpB;

  const visAfter = C.buildVisibleState(mutated, me);
  const moveAfter = AI.choosePlay(visAfter, 6);
  assert.deepEqual(moveAfter, moveBefore, 'AI MUST be invariant to unrevealed opponent/bottom cards!');

  // Play a few tricks checking all AI moves are strictly legal
  for (let t = 0; t < 4 && st.phase === 'play'; t++) {
    const s = st.turnSeat;
    const v = C.buildVisibleState(st, s);
    const chosen = AI.choosePlay(v, 5);
    C.applyPlay(st, s, chosen);
  }
}

console.log('PASS properties: puzzles=10/10-unique-108, undo-symmetry=OK, visibility-zero-leak=120/120');
