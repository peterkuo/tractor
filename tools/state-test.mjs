// 1,000-Game Headless Stability & Invariant Stress Test for Tractor 80-Points
// Uses shared-invariants.mjs (KNOWN_BUGS #1~#28 coverage)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Invariants, runStressTest } from '../../webapp-kit/tools/shared-invariants.mjs';

const require = createRequire(import.meta.url);
const C = require('../tractor-core.js');
const AI = require('../tractor-ai.js');
const P2P = require('../p2p-net.js');

const SECRET_KEYS = [
  'hands', 'initialHands', 'initialBottom', 'bottom', 'actionLog',
  'seed', 'deck', 'cryptoProof', 'cardKeys', 'outerKey', 'participants',
  'processedReqIds', 'holeCards', 'hand', 'wall', 'stock', 'uraInd', 'rinshan', 'swapSelected'
];

const ALLOWED_STATES = ['bid', 'bury', 'chaodi', 'play', 'done'];

function countAllCards(state) {
  const uids = [];
  for (let s = 0; s < 4; s++) {
    for (const u of state.hands[s]) uids.push(u);
  }
  for (const u of state.bottom) uids.push(u);
  for (const e of state.currentTrick) {
    for (const u of e.uids) uids.push(u);
  }
  for (const tr of state.tricks) {
    for (const e of tr.plays) {
      for (const u of e.uids) uids.push(u);
    }
  }
  return uids;
}

const adapter = {
  createGame(seed) {
    const rng = C.makeRng(seed * 2654435761 + 17);
    const variant = seed % 4;
    const rules = variant === 0
      ? { scoring: 'standard', mustPlay510K: false, allowChaoDi: false, allowNoTrump: true, throwPenalty: true }
      : variant === 1
        ? { scoring: 'single', mustPlay510K: false, allowChaoDi: false, allowNoTrump: true, throwPenalty: true }
        : variant === 2
          ? { scoring: 'standard', mustPlay510K: true, allowChaoDi: true, allowNoTrump: true, throwPenalty: true }
          : { scoring: 'standard', mustPlay510K: false, allowChaoDi: true, allowNoTrump: false, throwPenalty: false };
    const dealer = seed % 4;
    // Include level 12 (A) frequently so champion endgame branch is exercised
    const lv0 = seed % 7 === 0 ? 12 : (seed % 13);
    const lv1 = (seed + 3) % 7 === 0 ? 12 : ((seed + 5) % 13);
    return C.createRound({
      rng,
      rules,
      dealer,
      isFirstRound: seed % 5 === 0,
      levels: [lv0, lv1],
      roundNo: (seed % 99) + 1
    });
  },

  isGameOver(state) {
    return state.phase === 'done';
  },

  getCurrentActor(state) {
    return state.phase === 'bury' ? state.dealer : state.turnSeat;
  },

  getTotalResources(state) {
    return countAllCards(state).length;
  },

  generateRandomAction(state, actorId, rngSeed) {
    const rng = C.makeRng(rngSeed * 1103515245 + 12345);
    const hand = state.hands[actorId];

    if (state.phase === 'bid' || state.phase === 'chaodi') {
      const legal = C.getLegalBids(hand, state);
      const pick = legal[Math.floor(rng() * legal.length)];
      return { type: state.phase, seat: actorId, bid: { strength: pick.strength, suit: pick.suit } };
    }

    if (state.phase === 'bury') {
      const copy = hand.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
      }
      return { type: 'bury', seat: actorId, uids: copy.slice(0, C.BOTTOM_SIZE) };
    }

    // Play phase: lead (single / pair / tractor / occasional throw) or legal follow
    if (state.currentTrick.length === 0) {
      const bySuit = [[], [], [], [], []];
      for (const u of hand) bySuit[C.effectiveSuit(u, state.trumpSuit, state.levelFace)].push(u);
      const nonEmpty = bySuit.filter(g => g.length > 0);
      const suitCards = nonEmpty[Math.floor(rng() * nonEmpty.length)];
      const ps = C.extractPairsAndSingles(suitCards, state.trumpSuit, state.levelFace);
      const { tractors } = C.extractTractorsFromPairs(ps.pairs);

      const roll = rng();
      if (roll < 0.12 && tractors.length > 0) {
        return { type: 'play', seat: actorId, uids: tractors[0].uids.slice() };
      }
      if (roll < 0.25 && suitCards.length >= 2 && suitCards.length <= 5) {
        // Exercise throw validation & forced fallback + penalty branch!
        const pat = C.analyzePattern(suitCards, state.trumpSuit, state.levelFace);
        if (pat.valid && pat.type === 'throw') {
          return { type: 'play', seat: actorId, uids: suitCards.slice() };
        }
      }
      if (roll < 0.45 && ps.pairs.length > 0) {
        return { type: 'play', seat: actorId, uids: ps.pairs[0].uids.slice() };
      }
      const idx = Math.floor(rng() * suitCards.length);
      return { type: 'play', seat: actorId, uids: [suitCards[idx]] };
    }

    const follow = C.pickLegalFollowUids(hand, state.leadPattern, state.trumpSuit, state.levelFace);
    return { type: 'play', seat: actorId, uids: follow };
  },

  applyAction(state, action) {
    return C.applyAction(state, action);
  },

  simulateReconnectTakeover(state, actorId) {
    const prevEpoch = state.controllerEpoch | 0;
    const reqId = `takeover_${state.roundNo}_${state.seq}_${actorId}`;
    C.applyAction(state, { type: 'reconnect_takeover', seat: actorId, reqId });
    assert.equal(state.controllerEpoch, prevEpoch + 1, '[#3] controllerEpoch must increment on takeover');
    // Stale action carrying old controllerEpoch must be ignored!
    const before = C.serializeState(state);
    C.applyAction(state, {
      type: 'play',
      seat: actorId,
      uids: [state.hands[actorId]?.[0] ?? 0],
      controllerEpoch: prevEpoch
    });
    assert.equal(C.serializeState(state), before, '[#3] Action with stale controllerEpoch must be dropped');
    return state;
  },

  serialize(state) {
    return C.serializeState(state);
  },

  deserialize(raw) {
    return C.deserializeState(raw);
  },

  sanitizeStateForPlayer(state, actorId) {
    const vis = C.sanitizeStateForPlayer(state, actorId);
    // Explicitly verify forbidden private/internal keys are absent
    for (const k of ['hands', 'initialHands', 'initialBottom', 'actionLog', 'cryptoProof', 'processedReqIds', 'seed']) {
      assert.equal(k in vis, false, `[#8] sanitizeStateForPlayer leaked key: ${k}`);
    }
    if (state.phase !== 'done' && !state.bottomRevealed) {
      assert.equal(vis.bottom, null, '[#8] unrevealed bottom leaked during active round');
    }
    return vis;
  },

  deriveUIState(state, actorId) {
    const vis = C.buildVisibleState(state, actorId);
    C.computeCardTracker(vis);
    if (state.seq % 45 === 0 && state.phase === 'play' && state.hands[actorId].length > 0) {
      AI.evaluateState(vis, 4);
    }
    return vis;
  },

  checkCustomInvariants(state, expectedTotal) {
    // 1. Exact 108-card bijection & 200-point conservation
    const uids = countAllCards(state);
    assert.equal(uids.length, expectedTotal, 'Card count mismatch');
    assert.equal(new Set(uids).size, 108, 'Duplicate or missing uid in 108-card deck');
    let ptSum = 0;
    for (let i = 0; i < uids.length; i++) ptSum += C.pointsOf(uids[i]);
    assert.equal(ptSum, C.TOTAL_POINTS, 'Total card points must always equal 200');

    // 2. Non-negative integer defender points & pure JSON exposedVoids arrays
    assert.equal(Number.isInteger(state.defenderPoints) && state.defenderPoints >= 0, true, 'defenderPoints must be non-negative integer');
    assert.equal(Array.isArray(state.exposedVoids) && state.exposedVoids.length === 4, true, 'exposedVoids must be 4-element array');
    for (let s = 0; s < 4; s++) {
      assert.equal(Array.isArray(state.exposedVoids[s]), true, 'exposedVoids[s] must be plain JSON array (not Set)');
    }
    assert.equal(state.isRoundActive, state.phase !== 'done', 'isRoundActive must mirror phase !== done');

    // 3. Extreme endgame checks
    if (state.phase === 'done') {
      assert.equal(state.bottomRevealed, true, 'bottom must be revealed at round end');
      assert.equal(state.bottom.length, 8, 'bottom must have 8 cards at round end');
      assert.ok(state.hands.every(h => h.length === 0), 'all hands must be empty at round end');
      assert.ok(state.result && Number.isInteger(state.result.totalDefPts) && state.result.totalDefPts >= 0, 'invalid result.totalDefPts');
      assert.equal(Object.is(state.result.nsDelta, -0), false, 'nsDelta must not be -0');
      for (const lv of state.result.nextLevels) {
        assert.ok(Number.isInteger(lv) && lv >= 0 && lv <= 12, 'nextLevels out of [0..12]');
      }
    }
  },

  cleanup() {
    if (typeof global.gc === 'function') global.gc();
  }
};

// Extra standalone contract assertions for spectator isolation, P2P filter, and post-end idempotency
{
  const s0 = adapter.createGame(777);
  s0.cryptoProof = { verified: true, deckSize: 108, participants: [{ outerKey: { d: 'secret' } }] };
  const specVis = C.sanitizeStateForPlayer(s0, -1);
  assert.deepEqual(specVis.myHand, [], 'Spectator (-1) must receive empty myHand');
  assert.equal('cryptoProof' in specVis, false, 'cryptoProof must not appear in visibleState');
  assert.equal(specVis.cryptoVerified, true, 'cryptoVerified boolean should be exposed');
  Invariants.checkInfoIsolation(specVis, -1, SECRET_KEYS);

  // P2P standalone filterForSpectator without relying on globalThis.MentalPoker
  assert.equal(P2P.filterForSpectator({ type: 'action_bury', seat: 0, uids: [0, 1, 2, 3, 4, 5, 6, 7] }), null);
  assert.equal(P2P.filterForSpectator({ type: 'mp_card_key', scope: 'private', d: 'abc' }), null);
  const filteredSync = P2P.filterForSpectator({
    type: 'state_sync',
    state: {
      bottomRevealed: false,
      bottom: [1, 2],
      hands: [[0]],
      initialHands: [[0]],
      initialBottom: [1],
      actionLog: [{ kind: 'bury', seat: 0, count: 8, buryUids: [1, 2, 3, 4, 5, 6, 7, 8] }],
      cryptoProof: { verified: true, deckSize: 108, participants: [{ d: 'secret' }] }
    }
  });
  assert.equal(filteredSync.state.bottom, null);
  assert.equal(filteredSync.state.hands, null);
  assert.equal(filteredSync.state.initialHands, null);
  assert.equal(filteredSync.state.initialBottom, null);
  assert.equal('buryUids' in filteredSync.state.actionLog[0], false);
  assert.equal('participants' in filteredSync.state.cryptoProof, false);

  // Post-round duplicate reqId must NOT throw (#15)
  const ended = adapter.createGame(888);
  while (ended.phase !== 'done') {
    const actor = adapter.getCurrentActor(ended);
    const act = adapter.generateRandomAction(ended, actor, 888 + ended.seq);
    C.applyAction(ended, { ...act, reqId: `final_${ended.seq}` });
  }
  const lastReq = ended.processedReqIds[ended.processedReqIds.length - 1];
  const rawBefore = C.serializeState(ended);
  const afterDup = C.applyAction(ended, { type: 'play', seat: 0, uids: [0], reqId: lastReq });
  assert.equal(C.serializeState(afterDup), rawBefore, '[#15] Duplicate reqId after done must return unchanged state');
}

runStressTest(adapter, {
  games: 1000,
  maxActionsPerGame: 220,
  baseSeed: 42,
  allowedStates: ALLOWED_STATES,
  allowNegativeChips: false,
  maxHeapGrowthMB: 50,
  secretKeys: SECRET_KEYS,
  label: 'tractor'
});
