// Gate 5: Mental Poker 257-bit SRA (deckSize: 108 Mode A 25x4 + 8 encrypted bottom) & P2P Adversarial Tests
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MP = require('../mental-poker.js');
const C = require('../tractor-core.js');
const P2P = require('../p2p-net.js');

const PLAYERS = ['S', 'W', 'N', 'E'];

// 1. Full 108-card SRA Mode A deal: 25 x 4 private hands + 8 encrypted bottom slots
const round = MP.runFullProtocol(PLAYERS, { deckSize: 108, handSize: 25 });
const hands = round.dealHands();
const allHandCards = PLAYERS.flatMap(p => hands[p]);
assert.equal(allHandCards.length, 100);
assert.equal(round.plan.publicStock.length, 8, 'Must reserve exactly 8 encrypted bottom slots!');

// Dealer-only bottom decryption (slots 100..107)
const bottomSlots = round.plan.publicStock;
const bundles = round.participants.map(p => C.releaseBottomKeyBundle(p, bottomSlots));
const lookup = MP.buildCardLookup(108);
const bottom = C.unsealBottomCards(MP, round.relockedDeck, bottomSlots, bundles, lookup);
assert.equal(bottom.length, 8);
const full108 = allHandCards.concat(bottom);
assert.equal(new Set(full108).size, 108, 'Full 108-card SRA deal must be an exact bijection with 0..107!');

// Verify bottom key bundle never leaks players' private hand slots
for (const b of bundles) {
  for (const pid of PLAYERS) {
    assert.ok(b.slots.every(sl => !round.plan.hands[pid].includes(sl)));
  }
}

// 2. Post-round proof verification
const proof = round.buildProofBundle();
const verified = MP.verifyProofBundle(proof);
assert.equal(verified.ok, true, 'Honest 108-card proof must verify!');
assert.equal(verified.deckOrder.length, 108);

// 3. Tamper detection (shuffle, relock, forged key)
const badShuffle = structuredClone(proof);
badShuffle.shuffleTranscript[1][0] = badShuffle.shuffleTranscript[1][1];
assert.equal(MP.verifyProofBundle(badShuffle).ok, false, 'Shuffle tampering MUST be detected!');

const badRelock = structuredClone(proof);
badRelock.relockTranscript[2][10] = badRelock.relockTranscript[2][11];
assert.equal(MP.verifyProofBundle(badRelock).ok, false, 'Relock tampering MUST be detected!');

const badKey = structuredClone(proof);
badKey.participants[0].cardKeys[0].d = '3';
assert.equal(MP.verifyProofBundle(badKey).ok, false, 'Forged key MUST be detected!');

// 4. Voluntary leave key handover for AI takeover
const p0 = round.participants[0];
const handOverSlots = round.plan.hands['S'].slice(0, 5);
const hb = MP.exportRemainingKeys(p0, handOverSlots);
const dest = { deckSize: 108, cardKeys: Array.from({ length: 108 }, () => ({ e: null, d: null })) };
MP.importSeatKeys(dest, hb);
for (const sl of handOverSlots) assert.equal(dest.cardKeys[sl].d, p0.cardKeys[sl].d);

// 5. P2P prefix, limits & strict spectator zero-leak filter
assert.equal(P2P.PEER_PREFIX, 'taione-trc-');
assert.equal(P2P.MAX_SPECTATORS, 8);
assert.equal(P2P.RECONNECT_WINDOW_MS, 90000);
assert.equal(P2P.normalizeRoomCode('tr-99!'), 'TR99');

assert.equal(P2P.filterForSpectator({ type: 'private_hand', cards: [0, 1] }), null);
assert.equal(P2P.filterForSpectator({ type: 'mp_hand_private', hand: [1, 2] }), null);
assert.equal(P2P.filterForSpectator({ type: 'mp_key_handover', keys: {} }), null);
assert.equal(P2P.filterForSpectator({ type: 'bottom_key_bundle', keys: {} }), null);
assert.equal(P2P.filterForSpectator({ type: 'mp_card_key', scope: 'private', d: 'abc' }), null);

const hiddenSync = P2P.filterForSpectator({ type: 'state_sync', state: { bottomRevealed: false, bottom: [1, 2, 3], hands: [[0]] } });
assert.equal(hiddenSync.state.bottom, null, 'Spectator sync MUST strip unrevealed bottom!');
assert.equal(hiddenSync.state.hands, null, 'Spectator sync MUST strip hands!');
const revealedSync = P2P.filterForSpectator({ type: 'state_sync', state: { bottomRevealed: true, bottom: [1, 2, 3] } });
assert.deepEqual(revealedSync.state.bottom, [1, 2, 3], 'Revealed bottom after round end is allowed!');

// 6. Replay/duplicate msgId rejection
const tr = new P2P.PeerTransport({ mode: 'local', roomCode: 'TR42', isHost: true });
assert.equal(tr._markSeen({ msgId: 'x-1' }), true);
assert.equal(tr._markSeen({ msgId: 'x-1' }), false);
tr.close();

console.log('PASS crypto-p2p: sra-108-modeA=OK, bottom-8-only-dealer=OK, tamper-3/3-caught=OK, prefix=taione-trc-, spec-zero-leak=OK');
