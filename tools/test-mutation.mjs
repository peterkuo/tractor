// Gate 4: Isolated Targeted Mutation Testing (12 P0/P1 Mutants -> Require 12/12 KILLED)
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT = resolve('.');
const origCore = readFileSync(join(ROOT, 'tractor-core.js'), 'utf8');
const origAI = readFileSync(join(ROOT, 'tractor-ai.js'), 'utf8');
const origMP = readFileSync(join(ROOT, 'mental-poker.js'), 'utf8');
const origP2P = readFileSync(join(ROOT, 'p2p-net.js'), 'utf8');
const origDiff = readFileSync(join(ROOT, 'tools/test-differential.mjs'), 'utf8');
const origProp = readFileSync(join(ROOT, 'tools/test-properties.mjs'), 'utf8');
const origCrypto = readFileSync(join(ROOT, 'tools/test-crypto-p2p.mjs'), 'utf8');

const MUTANTS = [
  { name: 'M01_WRONG_FIVE_POINTS', file: 'tractor-core.js', find: 'if (f === 4) return 5;', rep: 'if (f === 4) return 10;', test: 'test-differential.mjs' },
  { name: 'M02_SKIP_LEVEL_WRAP', file: 'tractor-core.js', find: 'return base > lvlBase ? base - 1 : base;', rep: 'return base;', test: 'test-differential.mjs' },
  { name: 'M03_TRUMP_OFF_LEVEL_RANK', file: 'tractor-core.js', find: 'if (f === levelFace) return s === trumpSuit ? 13 : 12;', rep: 'if (f === levelFace) return s === trumpSuit ? 13 : 10;', test: 'test-differential.mjs' },
  { name: 'M04_ALLOW_INVALID_FOLLOW_SUIT', file: 'tractor-core.js', find: "if (playInSuit.length !== n) return { ok: false, reason: 'must_follow_suit' };", rep: 'if (false) return { ok: false };', test: 'test-differential.mjs' },
  { name: 'M05_ALLOW_BROKEN_PAIR_FOLLOW', file: 'tractor-core.js', find: "if (handPS.pairs.length >= 1 && playPS.pairs.length < 1) {", rep: 'if (false) {', test: 'test-differential.mjs' },
  { name: 'M06_NON_PAIR_RUFF_ALLOWED', file: 'tractor-core.js', find: "if (leadPattern.type === 'pair') return tp.type === 'pair' ? tp : null;", rep: "if (leadPattern.type === 'pair') return tp;", test: 'test-differential.mjs' },
  { name: 'M07_DROP_THROW_PENALTY', file: 'tractor-core.js', find: 'if (state.rules.throwPenalty) {', rep: 'if (false) {', test: 'test-differential.mjs' },
  { name: 'M08_BAD_KOUDI_MULTIPLIER', file: 'tractor-core.js', find: "if (winPattern.type === 'pair') return 4;", rep: "if (winPattern.type === 'pair') return 2;", test: 'test-differential.mjs' },
  { name: 'M09_IGNORE_MUST_510K', file: 'tractor-core.js', find: 'if (mustPlay510K) {', rep: 'if (false) {', test: 'test-differential.mjs' },
  { name: 'M10_LEAK_BOTTOM_IN_VIS', file: 'tractor-core.js', find: "const revealBottom = state.phase === 'done' || state.bottomRevealed ||\n      (state.phase === 'bury' && viewerSeat === state.dealer);", rep: 'const revealBottom = true;', test: 'test-properties.mjs' },
  { name: 'M11_SKIP_SRA_SHUFFLE_CHECK', file: 'mental-poker.js', find: "errors.push('Shuffle tampering detected at stage ' + i);", rep: '/* suppressed */', test: 'test-crypto-p2p.mjs' },
  { name: 'M12_SPEC_LEAK_BOTTOM', file: 'p2p-net.js', find: "bottom: revealBottom ? (Array.isArray(msg.state.bottom) ? msg.state.bottom.slice() : []) : null", rep: 'bottom: msg.state.bottom', test: 'test-crypto-p2p.mjs' }
];

const work = mkdtempSync(join(tmpdir(), 'trc-mut-'));
let killed = 0;

try {
  for (const m of MUTANTS) {
    const dir = mkdtempSync(join(work, m.name + '-'));
    writeFileSync(join(dir, 'tractor-core.js'), origCore);
    writeFileSync(join(dir, 'tractor-ai.js'), origAI);
    writeFileSync(join(dir, 'mental-poker.js'), origMP);
    writeFileSync(join(dir, 'p2p-net.js'), origP2P);
    writeFileSync(join(dir, 'test-differential.mjs'), origDiff.replaceAll('../', './'));
    writeFileSync(join(dir, 'test-properties.mjs'), origProp.replaceAll('../', './'));
    writeFileSync(join(dir, 'test-crypto-p2p.mjs'), origCrypto.replaceAll('../', './'));

    const targetPath = join(dir, m.file);
    const src = readFileSync(targetPath, 'utf8').replaceAll('\r\n', '\n');
    assert.ok(src.includes(m.find), `Mutant pattern not found in ${m.file}: ${m.name}`);
    writeFileSync(targetPath, src.replace(m.find, m.rep));

    let failed = false;
    try {
      execFileSync(process.execPath, [join(dir, m.test)], { stdio: 'pipe', timeout: 20000 });
    } catch {
      failed = true;
    }
    if (failed) {
      killed++;
    } else {
      throw new Error(`SURVIVED MUTANT: ${m.name}`);
    }
  }
  console.log(`PASS mutation: ${killed}/${MUTANTS.length} KILLED (100%)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
