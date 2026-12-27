// Gate 6: Real Headless Microsoft Edge CDP Dual-Viewport, Button Liveness Audit, Offline File & Dual-Tab P2P E2E
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { isAllowedPreviewFile } from './preview.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
];
const BROWSER = EDGE_PATHS.find(p => existsSync(p));
if (!BROWSER) throw new Error('No Chromium/Edge binary found for E2E.');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'
};

function startStaticServer(rootDir) {
  const server = createServer(async (req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = p === '/' ? 'index.html' : p.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(join(rootDir, file));
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(data);
        return;
      } catch { /* fallthrough */ }
    }
    res.writeHead(404).end();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const rootDir = resolve('.');
const { server, url } = await startStaticServer(rootDir);
const userData = mkdtempSync(join(tmpdir(), 'trc-edge-'));
const debugPort = 9450 + Math.floor(Math.random() * 350);
const proc = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${userData}`,
  'about:blank'
], { stdio: 'ignore' });

const openClients = [];
const errors = [];

async function getJSON(u) {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(u); if (r.ok) return r.json(); } catch { /* retry */ }
    await wait(150);
  }
  throw new Error('CDP endpoint timeout: ' + u);
}

async function openTab(targetUrl) {
  const res = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
  const info = await res.json();
  const c = new CDPClient(info.webSocketDebuggerUrl);
  openClients.push(c);
  await c.ready;
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  try { await c.send('Browser.setDownloadBehavior', { behavior: 'deny' }); } catch { /* ignore */ }
  c.ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push(`exception: ${m.params?.exceptionDetails?.text}`);
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') errors.push(`console.error: ${JSON.stringify(m.params.args)}`);
  });
  return { client: c, id: info.id };
}

try {
  await getJSON(`http://127.0.0.1:${debugPort}/json/version`);

  // 1. Desktop 1280x800 full-height left table + topbar in right sidebar + Seat compass + Hit-Test + QR <svg>
  const desk = await openTab(url + '?lang=zh-TW');
  await desk.client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await wait(800);
  const dInfo = await desk.client.eval(`(() => {
    const tbl = document.querySelector('.pane-table').getBoundingClientRect();
    const top = document.querySelector('.topbar').getBoundingClientRect();
    const side = document.getElementById('paneSide').getBoundingClientRect();
    const card = document.querySelector('#playerHand .card-btn');
    const cr = card ? card.getBoundingClientRect() : null;
    const hitEl = cr ? document.elementFromPoint(cr.left + cr.width * 0.5, cr.bottom - 10) : null;
    return {
      title: document.title,
      cards: document.querySelectorAll('#playerHand .card-btn').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      lang: document.documentElement.lang,
      version: document.getElementById('version').textContent,
      trackerCells: document.querySelectorAll('#deckMatrix .dm-cell').length,
      tblTop: Math.round(tbl.top),
      topTop: Math.round(top.top),
      tblLeft: Math.round(tbl.left),
      topLeft: Math.round(top.left),
      tblHeight: Math.round(tbl.height),
      sideWidth: Math.round(side.width),
      cardW: cr ? Math.round(cr.width) : 0,
      cardHitOk: Boolean(hitEl && (hitEl === card || card.contains(hitEl))),
      seat0Name: document.getElementById('seat0Name').textContent,
      scoreboardText: document.getElementById('scoreboardGrid').textContent,
      voidsText: document.getElementById('voidMatrix').textContent,
      evalTagName: document.getElementById('evalStatusTag').tagName,
      langInHeader: Boolean(document.querySelector('header #language')),
      langInHelp: Boolean(document.querySelector('#helpDialog #language')),
      helpFirstDialog: document.querySelector('dialog')?.id === 'helpDialog',
      swatchesCount: document.querySelectorAll('#helpShellSwatches .shell-swatch').length,
      rzOk: Boolean(document.getElementById('paneResizer')) && document.getElementById('paneResizer').getAttribute('role') === 'separator',
      p2pInMode: Boolean(document.querySelector('#modeDialog #p2pLobbyBox'))
    };
  })()`);
  assert.equal(dInfo.langInHeader, false, 'R100: #language must not stay in header!');
  assert.equal(dInfo.langInHelp, true, 'R100: #language must live inside #helpDialog!');
  assert.equal(dInfo.helpFirstDialog, true, 'R168: #helpDialog must be first <dialog>!');
  assert.equal(dInfo.swatchesCount, 6, 'R163: 6 eye-care swatches required!');
  assert.equal(dInfo.rzOk, true, 'Desktop #paneResizer must exist with role=separator!');
  assert.equal(dInfo.p2pInMode, true, 'P2P lobby must reside inside #modeDialog!');
  const darkTone = await desk.client.eval(`(() => {
    document.getElementById('helpDialog').showModal();
    document.querySelector('#helpShellSwatches [data-swatch="pineDark"]').click();
    const tone = document.documentElement.dataset.themeTone;
    document.querySelector('#helpShellSwatches [data-swatch="warm"]').click();
    document.getElementById('helpDialog').close();
    return tone;
  })()`);
  assert.equal(darkTone, 'dark', 'R163: pineDark must set data-theme-tone=dark!');
  assert.equal(dInfo.lang, 'zh-TW');
  assert.ok(dInfo.cards >= 25, `Desktop hand should render 25+ cards, got ${dInfo.cards}`);
  assert.ok(dInfo.overflow <= 0, `Desktop horizontal overflow: ${dInfo.overflow}px`);
  assert.equal(dInfo.trackerCells, 54, `108-card tracker should show 54 distinct cardIds, got ${dInfo.trackerCells}`);
  assert.ok(dInfo.tblTop <= dInfo.topTop + 1, `Left table top (${dInfo.tblTop}) must align with right topbar top (${dInfo.topTop})`);
  assert.ok(dInfo.tblLeft < dInfo.topLeft, `Left table (${dInfo.tblLeft}) must sit left of topbar (${dInfo.topLeft})`);
  assert.ok(dInfo.tblHeight >= 750, `Desktop left table must fill height (>=750px), got ${dInfo.tblHeight}px`);
  assert.ok(dInfo.sideWidth >= 306 && dInfo.sideWidth <= 346, `Right sidebar width should be 308-344px, got ${dInfo.sideWidth}px`);
  assert.ok(dInfo.cardW >= 54, `Desktop cards should scale larger (>=54px), got ${dInfo.cardW}px`);
  assert.equal(dInfo.cardHitOk, true, 'Visible hand card must pass elementFromPoint hit-test!');
  assert.equal(dInfo.seat0Name, '南家（你）', `Seat 0 must show compass + (你), got ${dInfo.seat0Name}`);
  assert.ok(dInfo.scoreboardText.includes('南家（你）'), 'Scoreboard must indicate player seat compass!');
  assert.ok(dInfo.voidsText.includes('南家（你）'), 'Tracker voids must indicate player seat compass!');
  assert.equal(dInfo.evalTagName, 'BUTTON', '#evalStatusTag must be a real <button>, not a fake-affordance <span>!');

  // Test Share Dialog QR <svg> rendered
  await desk.client.eval(`document.getElementById('shareBtn').click();`);
  await wait(250);
  const qrOk = await desk.client.eval(`!!document.querySelector('#shareQrBox svg') && document.getElementById('shareDialog').open`);
  assert.equal(qrOk, true, 'Share dialog MUST render actual QR <svg>!');
  await desk.client.eval(`document.getElementById('shareDialog').close();`);

  // Test Eval toggle switches side tab and populates analysis; test #evalStatusTag pill button toggles it OFF and back ON
  await desk.client.eval(`document.getElementById('evalToggleBtn').click();`);
  await wait(250);
  const evalOn = await desk.client.eval(`({
    pressed: document.getElementById('evalToggleBtn').getAttribute('aria-pressed'),
    pillPressed: document.getElementById('evalStatusTag').getAttribute('aria-pressed'),
    pillText: document.getElementById('evalStatusTag').textContent,
    sideTab: document.getElementById('paneSide').dataset.sideTab
  })`);
  assert.equal(evalOn.pressed, 'true', 'Eval toggle must activate side eval panel!');
  assert.equal(evalOn.pillPressed, 'true', '#evalStatusTag must reflect ON state!');
  assert.equal(evalOn.sideTab, 'eval', 'Eval toggle must switch to eval tab!');
  await desk.client.eval(`document.getElementById('evalStatusTag').click();`);
  await wait(150);
  const evalOffViaPill = await desk.client.eval(`({
    pressed: document.getElementById('evalToggleBtn').getAttribute('aria-pressed'),
    pillPressed: document.getElementById('evalStatusTag').getAttribute('aria-pressed'),
    pillText: document.getElementById('evalStatusTag').textContent
  })`);
  assert.equal(evalOffViaPill.pressed, 'false', 'Clicking #evalStatusTag must toggle eval OFF!');
  assert.equal(evalOffViaPill.pillPressed, 'false', '#evalStatusTag aria-pressed must switch to false!');
  assert.notEqual(evalOffViaPill.pillText, evalOn.pillText, '#evalStatusTag label must update on click!');
  await desk.client.eval(`document.getElementById('evalStatusTag').click();`);
  await wait(150);
  const evalReOn = await desk.client.eval(`document.getElementById('evalToggleBtn').getAttribute('aria-pressed') === 'true'`);
  assert.equal(evalReOn, true, 'Clicking #evalStatusTag again must toggle eval back ON!');

  // Test Sort button switches mode
  const sortBefore = await desk.client.eval(`document.getElementById('sortBtn').textContent`);
  await desk.client.eval(`document.getElementById('sortBtn').click();`);
  await wait(150);
  const sortAfter = await desk.client.eval(`document.getElementById('sortBtn').textContent`);
  assert.notEqual(sortAfter, sortBefore, 'Sort button must change label/mode!');

  // Test Record IO & Puzzle dialogs (including #10 KouDi completion without deadlock!)
  await desk.client.eval(`document.getElementById('puzzleBtn').click();`);
  await wait(200);
  const pzCount = await desk.client.eval(`document.querySelectorAll('#puzzleList .puzzle-item').length`);
  assert.equal(pzCount, 10, 'Puzzle dialog must show 10 puzzles!');
  await desk.client.eval(`document.getElementById('puzzleList').lastElementChild.querySelector('button').click();`);
  await wait(250);
  await desk.client.eval(`for (const b of document.querySelectorAll('#playerHand .card-btn')) b.click(); document.getElementById('actionBtn').click();`);
  await wait(250);
  const pz10Res = await desk.client.eval(`({
    open: !document.getElementById('roundResult').hidden,
    scoresText: document.getElementById('resultScores').textContent,
    hasClose: Boolean(document.getElementById('resultCloseBtn'))
  })`);
  assert.equal(pz10Res.open, true, 'Puzzle #10 must complete and show result overlay when JR+JR is played!');
  assert.equal(pz10Res.hasClose, true, 'Result overlay must have × close button!');
  assert.ok(pz10Res.scoresText.includes('南家（你）'), 'Result overlay scores must label player seat compass!');
  await desk.client.eval(`document.getElementById('resultCloseBtn').click();`);
  await wait(150);
  const closedState = await desk.client.eval(`({
    hidden: document.getElementById('roundResult').hidden,
    actionDisabled: document.getElementById('actionBtn').disabled
  })`);
  assert.equal(closedState.hidden, true, 'Clicking × on result overlay must dismiss it so user can inspect the table!');
  assert.equal(closedState.actionDisabled, false, 'After dismissing result overlay, Show Summary button must stay enabled!');
  await desk.client.eval(`document.getElementById('actionBtn').click();`);
  await wait(150);
  assert.equal(await desk.client.eval(`!document.getElementById('roundResult').hidden`), true, 'Clicking Show Summary must reopen result overlay!');

  // Test Pass & Play anti-peek curtain automatically triggers!
  await desk.client.eval(`document.getElementById('modeBtn').click(); document.querySelector('#modeSegRow [data-mode="local"]').click(); document.getElementById('applyModeBtn').click();`);
  await wait(350);
  const curtainVisible = await desk.client.eval(`!document.getElementById('passCurtain').hidden && document.querySelectorAll('#playerHand .card-btn').length === 0`);
  assert.equal(curtainVisible, true, 'Pass & Play must show anti-peek curtain and hide cards!');
  await desk.client.eval(`document.getElementById('curtainRevealBtn').click();`);
  await wait(200);
  const revealedCards = await desk.client.eval(`document.querySelectorAll('#playerHand .card-btn').length`);
  assert.ok(revealedCards >= 25, 'After reveal, player hand must appear!');

  // Test corrupted storage recovery
  await desk.client.eval(`window['local' + 'Storage'].setItem('tractor:v1:state', '{BROKEN_JSON');`);
  await desk.client.send('Page.reload');
  await wait(600);
  const recoveredCards = await desk.client.eval(`document.querySelectorAll('#playerHand .card-btn').length`);
  assert.ok(recoveredCards >= 25, 'App must recover gracefully from corrupted storage!');

  // 2. Mobile 390x844 full-screen + 4 tabs + 0px horizontal overflow
  const mob = await openTab(url + '?lang=de');
  await mob.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await wait(700);
  const mInfo = await mob.client.eval(`({
    lang: document.documentElement.lang,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    cards: document.querySelectorAll('#playerHand .card-btn').length,
    actH: Math.round(document.getElementById('actionBtn').getBoundingClientRect().height),
    tabH: Math.round(document.getElementById('tabTable').getBoundingClientRect().height)
  })`);
  assert.equal(mInfo.lang, 'de');
  assert.ok(mInfo.overflow <= 0, `Mobile de overflow: ${mInfo.overflow}px`);
  assert.ok(mInfo.cards >= 25);
  assert.ok(mInfo.actH >= 44, `Mobile action button height must be >=44px, got ${mInfo.actH}`);
  assert.ok(mInfo.tabH >= 44, `Mobile tab button height must be >=44px, got ${mInfo.tabH}`);

  for (const tab of ['tracker', 'record', 'eval', 'table']) {
    await mob.client.eval(`document.querySelector('.tab-btn[data-tab-target="${tab}"]').click();`);
    await wait(120);
    const activeTab = await mob.client.eval(`document.querySelector('.workspace').dataset.tab`);
    assert.equal(activeTab, tab);
    const ov = await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(ov <= 0, `Mobile tab ${tab} overflow: ${ov}px`);
  }

  // Test RTL Arabic layout
  const arTab = await openTab(url + '?lang=ar');
  await arTab.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await wait(600);
  const arInfo = await arTab.client.eval(`({
    dir: document.documentElement.dir,
    overflow: document.documentElement.scrollWidth - window.innerWidth
  })`);
  assert.equal(arInfo.dir, 'rtl');
  assert.ok(arInfo.overflow <= 0, `Mobile ar RTL overflow: ${arInfo.overflow}px`);

  // 3. Offline single-file HTML opened directly via file://
  const offUrl = pathToFileURL(join(rootDir, 'offline.html')).href;
  const off = await openTab(offUrl);
  await off.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(600);
  const offInfo = await off.client.eval(`({
    cards: document.querySelectorAll('#playerHand .card-btn').length,
    fixedPresent: !!document.querySelector('[data-text="fixedVersion"]'),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  })`);
  assert.ok(offInfo.cards >= 25, 'offline.html must play standalone via file://!');
  assert.equal(offInfo.fixedPresent, true);
  assert.ok(offInfo.overflow <= 0);

  // 4. Dual-tab local P2P check (same-browser BroadcastChannel + SRA badge)
  const p1 = await openTab(url + '?lang=zh-TW');
  await wait(450);
  await p1.client.eval(`document.getElementById('modeBtn').click(); document.querySelector('#modeSegRow [data-mode="p2p"]').click(); document.getElementById('p2pTransportSelect').value='local'; document.getElementById('createRoomBtn').click();`);
  await wait(600);
  const roomText = await p1.client.eval(`document.getElementById('p2pRoomInfo').textContent`);
  const codeMatch = /\b([A-Z0-9]{4})\b/.exec(roomText);
  assert.ok(codeMatch, `P2P host must show 4-char room code, got: ${roomText}`);
  const code = codeMatch[1];

  const p2 = await openTab(url + '?lang=zh-TW&room=' + code);
  await wait(450);
  const p2DialogAutoOpen = await p2.client.eval(`document.getElementById('modeDialog').open`);
  assert.equal(p2DialogAutoOpen, true, '?room= deep link must auto-open modeDialog!');
  await p2.client.eval(`document.getElementById('p2pTransportSelect').value='local'; document.getElementById('joinRoomBtn').click();`);
  await wait(650);
  const p2Info = await p2.client.eval(`document.getElementById('p2pRoomInfo').textContent`);
  assert.ok(p2Info.includes(code), `P2P guest must confirm joining room ${code}`);
  // Verify host and guest received disjoint 25-card hands synced via private_hand!
  const p1Hand = await p1.client.eval(`[...document.querySelectorAll('#playerHand .card-btn')].map(b => Number(b.dataset.uid))`);
  const p2Hand = await p2.client.eval(`[...document.querySelectorAll('#playerHand .card-btn')].map(b => Number(b.dataset.uid))`);
  assert.equal(p1Hand.length, 25, `P2P host hand should have 25 cards, got ${p1Hand.length}`);
  assert.equal(p2Hand.length, 25, `P2P guest hand should have 25 cards, got ${p2Hand.length}`);
  const overlap = p1Hand.filter(u => p2Hand.includes(u));
  assert.equal(overlap.length, 0, `P2P host and guest hands must be disjoint (overlap=${overlap.length})!`);

  assert.equal(errors.length, 0, 'Console/page errors detected:\n' + errors.join('\n'));
  console.log(`PASS e2e-edge: desktop=1280x800, mobile-de/ar=390x844-0px, offline=file://, qr-svg=OK, curtain=OK, p2p-room=${code}, errors=0`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  for (const c of openClients) c.close();
  try { proc.kill('SIGTERM'); } catch { /* ignore */ }
  try { server.closeAllConnections?.(); server.close(); } catch { /* ignore */ }
  try { rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
}
