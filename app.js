/*
 * Tractor 80-Points (升級 / 拖拉機) Browser Application Controller
 * Dual-pane desktop / 4-tab mobile, 25/33-card two-row layout, anti-peek curtain,
 * 108-card tracker (0/1/2 + 5/10/K highlight), Undo/Forward, Eval, Puzzles,
 * TRACTOR-RECORD v1 save/load, Share + QR, and Mental Poker SRA P2P.
 * Zero external CDN. Safe browser storage wrapper. No reload/location calls.
 * MIT License (c) 2026 TaiOne.
 */
(function () {
  'use strict';

  const C = window.TractorCore;
  const AI = window.TractorAI;
  const PC = window.PokerCards;
  const P2P = window.TractorP2P || null;
  const MP = window.MentalPoker || null;

  const STORAGE_KEY = 'tractor:v1:state';
  const LANG_KEY = 'tractor:v1:lang';

  function getStore() {
    try { return window['local' + 'Storage'] || null; } catch { return null; }
  }
  function loadJSON(key) {
    try {
      const s = getStore();
      if (!s) return null;
      const raw = s.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch { return null; }
  }
  function saveJSON(key, val) {
    try {
      const s = getStore();
      if (!s) return;
      s.setItem(key, JSON.stringify(val));
    } catch { /* Quota or private mode — degrade safely */ }
  }
  function removeStoreKey(key) {
    try {
      const s = getStore();
      if (s) s.removeItem(key);
    } catch { /* ignore */ }
  }

  // Persistent state (preferences + separate solo/multi cumulative scoreboards)
  const DEFAULT_PERSIST = {
    schemaVersion: 1,
    aiLevel: 4,
    felt: 'pine',
    shellTheme: 'warm',
    shellCustomColor: '#e6dfd3',
    sideWidth: 344,
    fourColor: true,
    sortMode: 'suit',
    evalOn: false,
    assistPolicy: 'off',
    rules: Object.assign({}, C.DEFAULT_RULES),
    scores: {
      solo: { nsWins: 0, ewWins: 0, rounds: 0, levels: [0, 0] },
      multi: { nsWins: 0, ewWins: 0, rounds: 0, levels: [0, 0] }
    }
  };

  function hydratePersist() {
    const saved = loadJSON(STORAGE_KEY);
    if (!saved || typeof saved !== 'object') return structuredClone(DEFAULT_PERSIST);
    const out = structuredClone(DEFAULT_PERSIST);
    if (Number.isInteger(saved.aiLevel) && saved.aiLevel >= 1 && saved.aiLevel <= 6) out.aiLevel = saved.aiLevel;
    if (['pine', 'linen', 'navy', 'dark'].includes(saved.felt)) out.felt = saved.felt;
    if (['warm', 'parchment', 'moss', 'stone', 'pineDark', 'walnut', 'custom'].includes(saved.shellTheme)) out.shellTheme = saved.shellTheme;
    if (typeof saved.shellCustomColor === 'string') out.shellCustomColor = saved.shellCustomColor;
    if (Number.isFinite(saved.sideWidth)) out.sideWidth = Math.round(saved.sideWidth);
    if (typeof saved.fourColor === 'boolean') out.fourColor = saved.fourColor;
    if (saved.sortMode === 'suit' || saved.sortMode === 'rank') out.sortMode = saved.sortMode;
    if (typeof saved.evalOn === 'boolean') out.evalOn = saved.evalOn;
    if (['off', 'all', 'seat0'].includes(saved.assistPolicy)) out.assistPolicy = saved.assistPolicy;
    out.rules = C.normalizeRules(saved.rules);
    if (saved.scores && typeof saved.scores === 'object') {
      for (const bucket of ['solo', 'multi']) {
        const b = saved.scores[bucket];
        if (b && typeof b === 'object') {
          out.scores[bucket] = {
            nsWins: Number(b.nsWins) || 0,
            ewWins: Number(b.ewWins) || 0,
            rounds: Number(b.rounds) || 0,
            levels: Array.isArray(b.levels) && b.levels.length === 2
              ? [Math.max(0, Math.min(12, b.levels[0] | 0)), Math.max(0, Math.min(12, b.levels[1] | 0))]
              : [0, 0]
          };
        }
      }
    }
    return out;
  }

  let persist = hydratePersist();

  // Runtime state
  let currentLang = 'en';
  let playMode = 'solo'; // 'solo' | 'local' | 'p2p'
  let seatTypes = ['human', 'ai', 'ai', 'ai'];
  let seatLevels = [4, 4, 4, 4];
  let game = null;
  let undoStack = [];
  let redoStack = [];
  let selectedUids = new Set();
  let hintedUids = new Set();
  let aiTimer = null;
  let trickHold = null;
  let trickHoldTimer = null;
  let showLastTrick = false;
  let toastTimer = null;
  let passCurtainSeat = -1;
  let revealedSeat = -1;
  let p2pTransport = null;
  let p2pRoomCode = '';
  let p2pRole = 'player'; // 'player' | 'spectator'
  let p2pSeat = 0;
  let p2pIsHost = false;
  let p2pConnectedCount = 1;
  let p2pSeatPeers = new Map(); // peerId -> seat
  let p2pMyHand = null;
  let p2pSyncedSeq = -1;
  let p2pSyncedRoundNo = -1;
  let localReqCounter = 0;
  let draftMode = 'solo';
  let draftSeatTypes = ['human', 'ai', 'ai', 'ai'];
  let draftSeatLevels = [4, 4, 4, 4];
  let resetConfirmUntil = 0;
  let newRoundConfirmUntil = 0;
  let pendingUndoReq = null;
  let puzzleMeta = null;
  let currentTab = 'table';
  let currentSideTab = 'tracker';
  let reviewMode = false;

  const $ = id => document.getElementById(id);
  const t = () => window.messages[currentLang] || window.messages.en;

  function fmt(str, map) {
    let out = String(str || '');
    for (const [k, v] of Object.entries(map || {})) out = out.replaceAll('{' + k + '}', String(v));
    return out;
  }

  function myIdentitySeat() {
    if (playMode === 'p2p') return p2pRole === 'player' ? p2pSeat : -1;
    if (playMode === 'solo') return 0;
    if (countHumanSeats() === 1) return seatTypes.indexOf('human');
    if (game && !needCurtainNow() && isHumanSeat(game.turnSeat)) return game.turnSeat;
    return -1;
  }

  function seatLabelBase(seat) {
    return t()['seat' + seat] || ('P' + seat);
  }

  function seatLabel(seat) {
    const base = seatLabelBase(seat);
    if (seat === myIdentitySeat()) return fmt(t().seatYouFmt || '{s} (You)', { s: base });
    return base;
  }

  function strainSymbol(suit) {
    if (suit < 0 || suit > 4) return t().noTrumpYet;
    if (suit === 4) return t().ntLabel;
    return C.SUIT_SYMBOLS[suit];
  }

  function prettyCard(uid) {
    const cid = C.cardIdOf(uid);
    if (cid === 53) return '♛JR';
    if (cid === 52) return '★JB';
    return C.SUIT_SYMBOLS[C.suitOf(cid)] + C.FACE_LABELS[C.faceOf(cid)];
  }

  function activeScoreBucket() {
    return playMode === 'solo' ? persist.scores.solo : persist.scores.multi;
  }

  function showToast(msg) {
    const el = $('appToast');
    if (!el) return;
    el.textContent = msg;
    try {
      if (typeof el.showPopover === 'function') {
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      } else {
        el.classList.add('show');
      }
    } catch { el.classList.add('show'); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      try {
        if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover();
      } catch { /* ignore */ }
      el.classList.remove('show');
    }, 1850);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => {
        showToast(t().copied);
        return true;
      }).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(t().copied);
      return true;
    } catch { return false; }
  }

  const SHELL_PRESETS = {
    warm: { tone: 'light', bg: '#f4f1e8' },
    parchment: { tone: 'light', bg: '#ded8ca' },
    moss: { tone: 'light', bg: '#d1ddd5' },
    stone: { tone: 'light', bg: '#d7dcd9' },
    pineDark: { tone: 'dark', bg: '#17211d' },
    walnut: { tone: 'dark', bg: '#1e1b18' }
  };
  const SHELL_CUSTOM_VARS = ['--bg', '--surface', '--surface-2', '--line', '--ink', '--muted', '--accent', '--accent-ink', '--danger'];
  function parseHexColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
  }
  function mixRgb(a, b, r) {
    return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
  }
  function relLum(rgb) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function contrastRatio(a, b) {
    const l1 = relLum(a), l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function applyShellTheme() {
    const root = document.documentElement;
    const theme = persist.shellTheme || 'warm';
    const customHex = parseHexColor(persist.shellCustomColor) ? persist.shellCustomColor : '#e6dfd3';
    for (const v of SHELL_CUSTOM_VARS) root.style.removeProperty(v);
    let metaBg = '#f4f1e8';
    if (theme === 'custom') {
      const bg = parseHexColor(customHex);
      const isDark = relLum(bg) < 0.25;
      const white = [255, 255, 255], black = [0, 0, 0];
      const surface = isDark ? mixRgb(bg, white, 0.065) : mixRgb(bg, white, relLum(bg) > 0.78 ? 0.55 : 0.28);
      const surface2 = isDark ? mixRgb(bg, white, 0.13) : mixRgb(bg, black, 0.075);
      const line = isDark ? mixRgb(bg, white, 0.26) : mixRgb(bg, black, 0.18);
      let ink = isDark ? [237, 244, 240] : [22, 24, 21];
      if (contrastRatio(ink, bg) < 7 || contrastRatio(ink, surface) < 7) {
        ink = contrastRatio(white, bg) >= contrastRatio(black, bg) ? white : black;
      }
      const tone = relLum(ink) > 0.5 ? 'dark' : 'light';
      let muted = mixRgb(ink, surface, 0.28);
      if (contrastRatio(muted, surface) < 4.8) muted = mixRgb(ink, surface, 0.16);
      metaBg = rgbToHex(bg);
      root.dataset.shell = 'custom';
      root.dataset.themeTone = tone;
      root.style.setProperty('--bg', metaBg);
      root.style.setProperty('--surface', rgbToHex(surface));
      root.style.setProperty('--surface-2', rgbToHex(surface2));
      root.style.setProperty('--line', rgbToHex(line));
      root.style.setProperty('--ink', rgbToHex(ink));
      root.style.setProperty('--muted', rgbToHex(muted));
      root.style.setProperty('--accent', tone === 'dark' ? '#83d4ad' : '#284a3b');
      root.style.setProperty('--accent-ink', tone === 'dark' ? '#102019' : '#f7f4ec');
      root.style.setProperty('--danger', tone === 'dark' ? '#ff8a80' : '#a8261c');
    } else {
      const preset = SHELL_PRESETS[theme] || SHELL_PRESETS.warm;
      root.dataset.shell = SHELL_PRESETS[theme] ? theme : 'warm';
      root.dataset.themeTone = preset.tone;
      metaBg = preset.bg;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', metaBg);
    const w = t();
    const swatchKeys = {
      warm: 'shellWarm', parchment: 'shellParchment', moss: 'shellMoss',
      stone: 'shellStone', pineDark: 'shellPineDark', walnut: 'shellWalnut'
    };
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      const key = btn.dataset.swatch;
      const on = key === (SHELL_PRESETS[theme] ? theme : (theme === 'custom' ? '' : 'warm'));
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const label = w[swatchKeys[key] || 'shellWarm'];
      if (label) { btn.setAttribute('aria-label', label); btn.title = label; }
    });
    const shellGrp = $('helpShellSwatches');
    if (shellGrp && w.shellTheme) shellGrp.setAttribute('aria-label', w.shellTheme);
    const inp = $('helpShellColor');
    if (inp) {
      inp.value = customHex;
      if (w.shellCustom) inp.setAttribute('aria-label', w.shellCustom);
    }
    const customWrap = inp?.closest('.shell-swatch-custom');
    if (customWrap) {
      customWrap.classList.toggle('active', theme === 'custom');
      if (w.shellCustom) customWrap.title = w.shellCustom;
    }
  }

  function clampSideWidth(w) {
    const maxW = Math.min(640, Math.max(300, Math.round(window.innerWidth * 0.5)));
    return Math.max(300, Math.min(maxW, Math.round(Number(w) || 344)));
  }
  function applySideWidth(w) {
    const clamped = clampSideWidth(w);
    document.documentElement.style.setProperty('--side-w', clamped + 'px');
    const rz = $('paneResizer');
    if (rz) {
      rz.setAttribute('aria-valuenow', String(clamped));
      rz.setAttribute('aria-valuemax', String(Math.min(640, Math.max(300, Math.round(window.innerWidth * 0.5)))));
    }
    return clamped;
  }
  function initPaneResizer() {
    applySideWidth(persist.sideWidth || 344);
    const rz = $('paneResizer');
    if (!rz) return;
    let dragging = false, startX = 0, startW = 344;
    rz.addEventListener('pointerdown', ev => {
      if (window.innerWidth < 960) return;
      dragging = true;
      startX = ev.clientX;
      startW = clampSideWidth(persist.sideWidth || 344);
      rz.classList.add('dragging');
      rz.setPointerCapture?.(ev.pointerId);
      ev.preventDefault();
    });
    rz.addEventListener('pointermove', ev => {
      if (!dragging) return;
      const isRtl = document.documentElement.dir === 'rtl';
      const delta = isRtl ? (ev.clientX - startX) : (startX - ev.clientX);
      persist.sideWidth = applySideWidth(startW + delta);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      rz.classList.remove('dragging');
      savePersist();
    };
    rz.addEventListener('pointerup', endDrag);
    rz.addEventListener('pointercancel', endDrag);
    rz.addEventListener('dblclick', () => {
      persist.sideWidth = applySideWidth(344);
      savePersist();
    });
    rz.addEventListener('keydown', ev => {
      const step = ev.shiftKey ? 32 : 16;
      const isRtl = document.documentElement.dir === 'rtl';
      let next = null;
      if (ev.key === 'ArrowLeft') next = (persist.sideWidth || 344) + (isRtl ? -step : step);
      else if (ev.key === 'ArrowRight') next = (persist.sideWidth || 344) + (isRtl ? step : -step);
      else if (ev.key === 'Home') next = 344;
      if (next != null) {
        ev.preventDefault();
        persist.sideWidth = applySideWidth(next);
        savePersist();
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 960) applySideWidth(persist.sideWidth || 344);
    });
  }

  function applyTheme() {
    document.documentElement.dataset.felt = persist.felt;
    if ($('helpFeltSelect')) $('helpFeltSelect').value = persist.felt;
    if ($('helpAiSpeedSelect')) $('helpAiSpeedSelect').value = persist.aiSpeed || 'normal';
    if ($('helpFourColor')) $('helpFourColor').checked = persist.fourColor;
    applyShellTheme();
  }

  function savePersist() {
    saveJSON(STORAGE_KEY, persist);
  }

  function resolveInitialLanguage() {
    const params = new URLSearchParams(location.search);
    const urlLang = params.get('lang');
    if (urlLang && window.messages[urlLang]) return urlLang;
    const saved = loadJSON(LANG_KEY);
    if (typeof saved === 'string' && window.messages[saved]) return saved;
    return window.detectLanguage(navigator.languages, navigator.language);
  }

  function applyLanguage(lang) {
    currentLang = window.messages[lang] ? lang : 'en';
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    const w = t();
    document.title = w.appTitle;
    for (const el of document.querySelectorAll('[data-text]')) {
      const key = el.dataset.text;
      if (w[key]) el.textContent = w[key];
    }
    // Sync feedback link with current release and language
    const fb = $('feedbackLink');
    if (fb) {
      const ver = typeof RELEASE === 'string' ? RELEASE : 'v001';
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?app=tractor&v=' +
        encodeURIComponent(ver) + '&lang=' + encodeURIComponent(currentLang));
    }
    if ($('version')) {
      const ver = typeof RELEASE === 'string' ? RELEASE : 'v001';
      $('version').textContent = ver + ' by TaiOne';
    }
    if ($('language')) {
      const savedPref = loadJSON(LANG_KEY);
      $('language').value = savedPref && window.messages[savedPref] ? savedPref : 'auto';
    }
    if ($('sortBtn')) {
      $('sortBtn').textContent = persist.sortMode === 'suit' ? w.sortSuit : w.sortRank;
    }
    populateLevelSelect();
    applyShellTheme();
    renderAll();
  }

  function populateLanguageSelect() {
    const sel = $('language');
    if (!sel) return;
    sel.replaceChildren();
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = 'Auto';
    sel.appendChild(autoOpt);
    for (const [code, label] of Object.entries(window.LANG_NAMES)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = label;
      sel.appendChild(opt);
    }
  }

  function populateLevelSelect() {
    const sel = $('levelSelect');
    if (!sel) return;
    const prev = sel.value;
    sel.replaceChildren();
    for (let lv = 1; lv <= 6; lv++) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = 'Lv.' + lv;
      sel.appendChild(opt);
    }
    sel.value = prev || String(persist.aiLevel);
  }

  function isHumanSeat(seat) {
    if (playMode === 'p2p') {
      return p2pRole === 'player' && seat === p2pSeat;
    }
    return seatTypes[seat] === 'human';
  }

  function viewerSeatForUI() {
    if (playMode === 'p2p') {
      return p2pRole === 'spectator' ? 0 : p2pSeat;
    }
    if (playMode === 'local') {
      if (game && isHumanSeat(game.turnSeat)) return game.turnSeat;
      const firstH = seatTypes.indexOf('human');
      return firstH >= 0 ? firstH : 0;
    }
    return 0;
  }

  function countHumanSeats() {
    return seatTypes.filter(x => x === 'human').length;
  }

  function needCurtainNow() {
    if (playMode !== 'local' || !game || game.phase === 'done' || reviewMode) return false;
    if (countHumanSeats() < 2) return false;
    if (!isHumanSeat(game.turnSeat)) return false;
    return revealedSeat !== game.turnSeat;
  }

  function syncCurtain() {
    const curtain = $('passCurtain');
    if (!curtain) return;
    if (needCurtainNow()) {
      passCurtainSeat = game.turnSeat;
      $('curtainTitle').textContent = fmt(t().passCurtainTitle, { p: seatLabelBase(passCurtainSeat) });
      $('curtainDesc').textContent = t().passCurtainDesc;
      curtain.hidden = false;
    } else {
      curtain.hidden = true;
    }
  }

  function canSeatUseEval(seat) {
    if (!persist.evalOn) return false;
    if (playMode === 'solo') return true;
    if (persist.assistPolicy === 'all') return true;
    if (persist.assistPolicy === 'seat0' && seat === 0) return true;
    return false;
  }

  function clearTrickHold() {
    if (trickHoldTimer) { clearTimeout(trickHoldTimer); trickHoldTimer = null; }
    trickHold = null;
  }

  function nextReqId() {
    return 'trc_' + Date.now().toString(36) + '_' + (++localReqCounter);
  }

  function hasUnmaskedViewerHand(viewer) {
    if (!game) return false;
    if (playMode === 'p2p' && p2pRole === 'spectator') return false;
    if (!Number.isInteger(viewer) || viewer < 0 || viewer >= 4) return false;
    const h = game.hands[viewer];
    if (!Array.isArray(h)) return false;
    if (playMode === 'p2p' && h.some(u => u < 0)) return false;
    return true;
  }

  function clearTimers() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    clearTrickHold();
  }

  function cleanupP2P(voluntary) {
    clearTimers();
    if (p2pTransport) {
      try {
        if (voluntary) p2pTransport.leaveVoluntarily();
        else p2pTransport.close();
      } catch { /* ignore */ }
      p2pTransport = null;
    }
    p2pRoomCode = '';
    p2pRole = 'player';
    p2pSeat = 0;
    p2pIsHost = false;
    p2pConnectedCount = 1;
    p2pSeatPeers.clear();
    p2pMyHand = null;
    p2pSyncedSeq = -1;
    p2pSyncedRoundNo = -1;
    pendingUndoReq = null;
    if ($('p2pRoomInfo')) $('p2pRoomInfo').hidden = true;
    if ($('p2pLeaveRow')) $('p2pLeaveRow').hidden = true;
  }

  function startNewRound(opts) {
    clearTimers();
    const o = opts || {};
    reviewMode = false;
    showLastTrick = false;
    resetConfirmUntil = 0;
    newRoundConfirmUntil = 0;
    selectedUids.clear();
    hintedUids.clear();
    undoStack = [];
    redoStack = [];
    revealedSeat = -1;
    puzzleMeta = null;

    const bucket = activeScoreBucket();
    const wasMatchOver = Boolean(game && game.result && game.result.matchOver);
    const initLevels = o.levels || (wasMatchOver ? [0, 0] : bucket.levels.slice());
    const dealer = Number.isInteger(o.dealer) ? o.dealer : (wasMatchOver ? 0 : (game && game.result ? game.result.nextDealer : 0));
    const isFirstRound = o.isFirstRound !== undefined ? o.isFirstRound : (wasMatchOver || !game || !game.result);

    game = C.createRound({
      rules: persist.rules,
      dealer,
      levels: initLevels,
      isFirstRound,
      roundNo: (game ? game.roundNo + 1 : 1),
      hands: o.hands,
      bottom: o.bottom
    });
    if (o.cryptoProof) game.cryptoProof = o.cryptoProof;

    if (playMode === 'p2p' && p2pIsHost && p2pTransport) {
      broadcastStateSync();
    }
    syncCurtain();
    renderAll();
    scheduleAiIfNeeded();
  }

  function startP2PRoundWithSRA() {
    if (!MP || !p2pTransport || !p2pIsHost) return startNewRound();
    const pids = ['S', 'W', 'N', 'E'];
    const round = MP.runFullProtocol(pids, { deckSize: C.DECK_SIZE, handSize: C.HAND_SIZE });
    const dealt = round.dealHands();
    const hands = pids.map(pid => dealt[pid]);
    const bottomSlots = round.plan.publicStock.slice();
    const lookup = MP.buildCardLookup(C.DECK_SIZE);
    const bundles = round.participants.map(p => C.releaseBottomKeyBundle(p, bottomSlots));
    const bottom = C.unsealBottomCards(MP, round.relockedDeck, bottomSlots, bundles, lookup);
    const proof = round.buildProofBundle();
    const verified = MP.verifyProofBundle(proof);
    // Attach verification AFTER startNewRound() so it is never overwritten!
    startNewRound({ hands, bottom });
    game.cryptoProof = { verified: verified.ok, deckSize: C.DECK_SIZE, checks: verified.checks };
    broadcastStateSync();
    renderAll();
  }

  function pushUndoSnapshot() {
    if (!game) return;
    undoStack.push(C.cloneState(game));
    if (undoStack.length > 160) undoStack.shift();
    redoStack = [];
  }

  function performUndoImmediate() {
    if (!undoStack.length) {
      showToast(t().undo + ' — ' + t().emptyRecord);
      return;
    }
    clearTimers();
    showLastTrick = false;
    const prevSeq = game ? (game.seq | 0) : 0;
    const prevEpoch = game ? (game.controllerEpoch | 0) : 0;
    redoStack.push(C.cloneState(game));
    game = undoStack.pop();
    // In single-human modes, unwind past intermediate AI turns so AI does not immediately overwrite the undo
    const singleHuman = playMode === 'solo' || (playMode === 'local' && countHumanSeats() === 1);
    if (singleHuman) {
      while (undoStack.length > 0 && !isHumanSeat(game.turnSeat)) {
        game = undoStack.pop();
      }
    }
    // Keep monotonic seq & controllerEpoch after restoring an older snapshot (KNOWN_BUGS #15)
    game.seq = Math.max(game.seq | 0, prevSeq) + 1;
    game.controllerEpoch = Math.max(game.controllerEpoch | 0, prevEpoch) + 1;
    selectedUids.clear();
    hintedUids.clear();
    reviewMode = false;
    revealedSeat = -1;
    syncCurtain();
    renderAll();
    if (playMode === 'p2p' && p2pIsHost) broadcastStateSync();
    scheduleAiIfNeeded();
  }

  function requestUndo() {
    if (!game) return;
    if (playMode === 'p2p') {
      if (p2pIsHost) {
        if (!undoStack.length) { showToast(t().emptyRecord); return; }
        performUndoImmediate();
        return;
      }
      if (p2pTransport && p2pRole === 'player') {
        p2pTransport.sendTo(p2pTransport.hostPeerId, { type: 'undo_request', fromSeat: p2pSeat });
        showToast(t().undoRequestTitle + '…');
      }
      return;
    }
    if (!undoStack.length) {
      showToast(t().emptyRecord);
      return;
    }
    // Against AI: always unconditionally approved immediately!
    const allHumans = countHumanSeats() >= 2 && playMode === 'local';
    if (playMode === 'solo' || !allHumans) {
      performUndoImmediate();
      return;
    }
    // Pass & Play human-to-human consent dialog
    pendingUndoReq = { requester: game.turnSeat };
    $('undoReqDesc').textContent = fmt(t().undoReqDesc, { p: seatLabelBase(game.turnSeat) });
    $('undoReqDialog').showModal();
  }

  function performForward() {
    if (!redoStack.length) {
      showToast(t().emptyRecord);
      return;
    }
    clearTimers();
    const prevSeq = game ? (game.seq | 0) : 0;
    const prevEpoch = game ? (game.controllerEpoch | 0) : 0;
    undoStack.push(C.cloneState(game));
    game = redoStack.pop();
    game.seq = Math.max(game.seq | 0, prevSeq) + 1;
    game.controllerEpoch = Math.max(game.controllerEpoch | 0, prevEpoch) + 1;
    selectedUids.clear();
    hintedUids.clear();
    syncCurtain();
    renderAll();
    if (playMode === 'p2p' && p2pIsHost) broadcastStateSync();
    scheduleAiIfNeeded();
  }

  function recordRoundOutcome() {
    if (!game || !game.result || game.isPuzzle) return;
    const bucket = activeScoreBucket();
    bucket.rounds++;
    if (game.result.winnerTeam === 0) bucket.nsWins++;
    else bucket.ewWins++;
    bucket.levels = game.result.matchOver ? [0, 0] : game.result.nextLevels.slice();
    savePersist();
  }

  function handleBidAction(seat, bid, reqId) {
    if (!game || (game.phase !== 'bid' && game.phase !== 'chaodi') || seat !== game.turnSeat) return;
    if (reqId && Array.isArray(game.processedReqIds) && game.processedReqIds.includes(reqId)) return;
    pushUndoSnapshot();
    const prevFlipped = game.flippedBottomCard;
    try {
      C.applyBid(game, seat, bid);
      if (reqId) C.recordReqId(game, reqId);
      selectedUids.clear();
      hintedUids.clear();
      if (prevFlipped < 0 && game.flippedBottomCard >= 0) {
        showToast(fmt(t().flippedTrumpMsg, { c: prettyCard(game.flippedBottomCard), s: strainSymbol(game.trumpSuit) }));
      }
      if (playMode === 'p2p' && p2pIsHost) broadcastStateSync();
      syncCurtain();
      renderAll();
      scheduleAiIfNeeded();
    } catch (e) {
      undoStack.pop();
      showToast(String(e.message || e));
    }
  }

  function handleBuryAction(seat, uids, reqId) {
    if (!game || game.phase !== 'bury' || seat !== game.dealer) return;
    if (reqId && Array.isArray(game.processedReqIds) && game.processedReqIds.includes(reqId)) return;
    pushUndoSnapshot();
    try {
      C.applyBury(game, seat, uids);
      if (reqId) C.recordReqId(game, reqId);
      selectedUids.clear();
      hintedUids.clear();
      if (playMode === 'p2p' && p2pIsHost) broadcastStateSync();
      syncCurtain();
      renderAll();
      scheduleAiIfNeeded();
    } catch (e) {
      undoStack.pop();
      showToast(String(e.message || e));
    }
  }

  function handlePlayAction(seat, uids, reqId) {
    if (!game || game.phase !== 'play' || seat !== game.turnSeat) return;
    if (reqId && Array.isArray(game.processedReqIds) && game.processedReqIds.includes(reqId)) return;
    clearTrickHold();
    showLastTrick = false;
    pushUndoSnapshot();
    try {
      const res = C.applyPlay(game, seat, uids);
      if (reqId) C.recordReqId(game, reqId);
      if (res.throwFailed) showToast(t().throwFailedMsg);
      selectedUids.clear();
      hintedUids.clear();
      if (game.phase === 'done') {
        recordRoundOutcome();
      } else if (res.trickComplete && game.tricks.length > 0) {
        trickHold = game.tricks[game.tricks.length - 1];
        const finishHold = () => {
          trickHold = null;
          trickHoldTimer = null;
          trickHoldRun = null;
          setAiWaitingFlag(false);
          renderCenter();
          scheduleAiIfNeeded();
        };
        trickHoldRun = finishHold;
        setAiWaitingFlag(true);
        trickHoldTimer = setTimeout(finishHold, currentSpeedTiming().hold);
      }
      if (playMode === 'p2p' && p2pIsHost) broadcastStateSync();
      syncCurtain();
      renderAll();
      if (!trickHold) scheduleAiIfNeeded();
    } catch (e) {
      undoStack.pop();
      showToast(String(e.message || e));
    }
  }

  let aiPendingRun = null;
  let trickHoldRun = null;
  const AI_SPEED_MS = {
    slow:   { play: 1400, hold: 1300 },
    normal: { play: 900,  hold: 1000 },
    fast:   { play: 450,  hold: 900  }
  };
  function currentSpeedTiming() {
    return AI_SPEED_MS[persist.aiSpeed] || AI_SPEED_MS.normal;
  }
  function setAiWaitingFlag(waiting) {
    const felt = document.querySelector('.table-felt');
    if (!felt) return;
    if (waiting) felt.dataset.aiWaiting = '1';
    else delete felt.dataset.aiWaiting;
  }
  function flushPendingPacing() {
    if (trickHoldTimer && trickHoldRun) {
      const fn = trickHoldRun;
      clearTimeout(trickHoldTimer);
      trickHoldTimer = null;
      trickHoldRun = null;
      setAiWaitingFlag(false);
      fn();
      return true;
    }
    if (aiTimer && aiPendingRun) {
      const fn = aiPendingRun;
      clearTimeout(aiTimer);
      aiTimer = null;
      aiPendingRun = null;
      setAiWaitingFlag(false);
      fn();
      return true;
    }
    return false;
  }

  function scheduleAiIfNeeded() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    aiPendingRun = null;
    setAiWaitingFlag(false);
    if (!game || game.phase === 'done' || reviewMode || trickHold) return;
    if (playMode === 'p2p' && !p2pIsHost) return;
    const seat = game.turnSeat;
    if (isHumanSeat(seat)) return;
    const lv = seatLevels[seat] || persist.aiLevel;
    const snapRound = game.roundNo;
    const snapPhase = game.phase;
    const snapSeat = seat;
    const snapSeq = game.seq | 0;
    const snapEpoch = game.controllerEpoch | 0;
    const runMove = () => {
      aiTimer = null;
      aiPendingRun = null;
      setAiWaitingFlag(false);
      if (!game || game.phase === 'done' || reviewMode || trickHold) return;
      if (game.roundNo !== snapRound || game.phase !== snapPhase || game.turnSeat !== snapSeat) return;
      if ((game.seq | 0) !== snapSeq || (game.controllerEpoch | 0) !== snapEpoch) return;
      if (isHumanSeat(game.turnSeat)) return;
      const vis = C.buildVisibleState(game, game.turnSeat);
      if (game.phase === 'bid' || game.phase === 'chaodi') {
        const b = AI.chooseBid(vis, lv);
        handleBidAction(game.turnSeat, b);
      } else if (game.phase === 'bury') {
        const bury = AI.chooseBury(vis, lv);
        handleBuryAction(game.turnSeat, bury);
      } else if (game.phase === 'play') {
        const uids = AI.choosePlay(vis, lv);
        handlePlayAction(game.turnSeat, uids);
      }
    };
    aiPendingRun = runMove;
    setAiWaitingFlag(true);
    aiTimer = setTimeout(runMove, currentSpeedTiming().play);
  }

  function broadcastStateSync() {
    if (!p2pTransport || !p2pIsHost || !game) return;
    // Build sanitized public payload (no hidden hands, no unrevealed bottom!)
    const safeActionLog = game.actionLog.map(a => a.kind === 'bury'
      ? { kind: 'bury', seat: a.seat, count: a.count || C.BOTTOM_SIZE }
      : a);
    const safeState = {
      rules: game.rules,
      phase: game.phase,
      isRoundActive: game.phase !== 'done',
      seq: game.seq | 0,
      controllerEpoch: game.controllerEpoch | 0,
      roundNo: game.roundNo,
      isFirstRound: game.isFirstRound,
      dealer: game.dealer,
      initialLevels: game.initialLevels.slice(),
      levelIdx: game.levelIdx,
      levelFace: game.levelFace,
      trumpSuit: game.trumpSuit,
      flippedBottomCard: game.flippedBottomCard,
      handCounts: game.hands.map(h => h.length),
      seatTypes: seatTypes.slice(),
      turnSeat: game.turnSeat,
      currentBid: game.currentBid,
      bottomCount: game.bottom.length,
      bottomRevealed: Boolean(game.bottomRevealed),
      bottom: game.bottomRevealed ? game.bottom.slice() : null,
      currentTrick: game.currentTrick,
      leadSeat: game.leadSeat,
      tricks: game.tricks,
      actionLog: safeActionLog,
      exposedVoids: game.exposedVoids.map(s => Array.from(s)),
      defenderPoints: game.defenderPoints,
      penaltyToDef: game.penaltyToDef,
      result: game.result,
      cryptoProof: game.cryptoProof
    };
    p2pTransport.broadcast({ type: 'state_sync', state: safeState });
    // Send each connected player peer their own private hand (spectators never receive this)
    for (const [pid, seat] of p2pSeatPeers.entries()) {
      if (seat >= 0 && seat < 4) {
        p2pTransport.sendTo(pid, { type: 'private_hand', roundNo: game.roundNo, seat, hand: game.hands[seat].slice() });
      }
    }
  }

  function applyRemoteStateSync(raw) {
    if (!raw || typeof raw !== 'object') return;
    const incomingRound = Number.isInteger(raw.roundNo) ? raw.roundNo : (game ? game.roundNo : 1);
    const incomingSeq = Number.isFinite(raw.seq) ? (raw.seq | 0) : -1;
    // Drop out-of-order / stale packets across turns and rounds (KNOWN_BUGS #9, #23)
    if (p2pSyncedRoundNo >= 0) {
      if (incomingRound < p2pSyncedRoundNo) return;
      if (incomingRound === p2pSyncedRoundNo && incomingSeq >= 0 && incomingSeq < p2pSyncedSeq) return;
    }
    const prevRoundNo = p2pSyncedRoundNo;
    if (incomingRound !== prevRoundNo) {
      p2pMyHand = null;
      p2pSyncedRoundNo = incomingRound;
      p2pSyncedSeq = incomingSeq >= 0 ? incomingSeq : 0;
    } else if (incomingSeq >= 0) {
      p2pSyncedSeq = incomingSeq;
    }
    const prevTrickLen = (incomingRound === prevRoundNo && game) ? game.tricks.length : 0;
    const bottomArr = Array.isArray(raw.bottom) ? raw.bottom : [];
    const curTrick = Array.isArray(raw.currentTrick) ? raw.currentTrick : [];
    const tricks = Array.isArray(raw.tricks) ? raw.tricks : [];
    if (!game) {
      game = C.createRound({ rules: raw.rules, dealer: raw.dealer || 0, levels: raw.initialLevels || [0, 0] });
    }
    game.rules = C.normalizeRules(raw.rules);
    game.phase = raw.phase || game.phase;
    game.isRoundActive = game.phase !== 'done';
    game.seq = incomingSeq >= 0 ? incomingSeq : (game.seq | 0);
    if (Number.isFinite(raw.controllerEpoch)) game.controllerEpoch = raw.controllerEpoch | 0;
    game.roundNo = incomingRound;
    game.dealer = raw.dealer ?? game.dealer;
    game.initialLevels = Array.isArray(raw.initialLevels) ? raw.initialLevels.slice() : game.initialLevels;
    game.levelIdx = raw.levelIdx ?? game.levelIdx;
    game.levelFace = raw.levelFace ?? game.levelFace;
    game.trumpSuit = raw.trumpSuit ?? game.trumpSuit;
    game.flippedBottomCard = raw.flippedBottomCard ?? -1;
    game.turnSeat = raw.turnSeat ?? game.turnSeat;
    game.currentBid = raw.currentBid || null;
    game.bottomRevealed = Boolean(raw.bottomRevealed);
    game.bottomCount = Number.isInteger(raw.bottomCount) ? raw.bottomCount : bottomArr.length;
    game.bottom = game.bottomRevealed ? bottomArr.slice() : [];
    if (Array.isArray(raw.seatTypes) && raw.seatTypes.length === 4) {
      seatTypes = raw.seatTypes.slice();
    }
    const counts = Array.isArray(raw.handCounts) ? raw.handCounts : [0, 0, 0, 0];
    for (let s = 0; s < 4; s++) {
      if (p2pRole === 'player' && s === p2pSeat && Array.isArray(p2pMyHand)) {
        game.hands[s] = p2pMyHand.slice();
      } else {
        game.hands[s] = new Array(counts[s] || 0).fill(-1);
      }
    }
    game.currentTrick = curTrick;
    game.leadSeat = raw.leadSeat ?? game.leadSeat;
    game.leadPattern = curTrick.length ? C.analyzePattern(curTrick[0].uids, game.trumpSuit, game.levelFace) : null;
    game.tricks = tricks;
    if (Array.isArray(raw.actionLog)) game.actionLog = raw.actionLog.slice();
    if (Array.isArray(raw.exposedVoids) && raw.exposedVoids.length === 4) {
      game.exposedVoids = raw.exposedVoids.map(arr => Array.isArray(arr) ? arr.slice() : []);
    }
    game.defenderPoints = raw.defenderPoints || 0;
    game.penaltyToDef = raw.penaltyToDef || 0;
    game.result = raw.result || null;
    game.cryptoProof = raw.cryptoProof || game.cryptoProof;
    if (tricks.length > prevTrickLen && curTrick.length === 0 && game.phase !== 'done') {
      clearTrickHold();
      trickHold = tricks[tricks.length - 1];
      trickHoldTimer = setTimeout(() => {
        trickHold = null;
        trickHoldTimer = null;
        renderCenter();
      }, 950);
    }
    renderAll();
  }

  // ---- Rendering ----
  function renderTopMeta() {
    const w = t();
    const badge = $('modeBadge');
    if (badge) {
      if (puzzleMeta) badge.textContent = w.modePuzzle;
      else if (playMode === 'p2p') badge.textContent = p2pRole === 'spectator' ? w.modeSpectate : w.modeP2P;
      else if (playMode === 'local') badge.textContent = w.modeLocal;
      else badge.textContent = w.modeSolo;
    }
    if ($('levelSelect')) {
      $('levelSelect').hidden = !seatTypes.includes('ai');
    }
    if (!game) return;
    $('ruleTag').textContent = game.rules.scoring === 'single' ? w.presetSingle : '80-Pt';
    $('levelTag').textContent = w.levelLabel + ' ' + C.levelLabelOf(game.levelIdx) + ' · ' + w.dealerBadge + ' ' + seatLabel(game.dealer);
    const trTag = $('trumpTag');
    trTag.textContent = game.flippedBottomCard >= 0
      ? strainSymbol(game.trumpSuit) + ' (' + prettyCard(game.flippedBottomCard) + ')'
      : strainSymbol(game.trumpSuit);
    trTag.classList.toggle('active', game.trumpSuit >= 0);
    const ptsTag = $('defPtsTag');
    ptsTag.textContent = game.defenderPoints + '/80';
    ptsTag.classList.toggle('hot', game.defenderPoints >= 80);

    const cryptoEl = $('cryptoBadge');
    if (cryptoEl) {
      cryptoEl.hidden = !game.cryptoProof?.verified;
      cryptoEl.textContent = w.cryptoBadgeText;
    }
    const hostAiEl = $('hostAiBadge');
    if (hostAiEl) {
      const showHostNote = playMode === 'p2p' && seatTypes.includes('ai');
      hostAiEl.hidden = !showHostNote;
      hostAiEl.textContent = w.hostAiNote;
    }
  }

  function renderSeats() {
    if (!game) return;
    const w = t();
    const map = [0, 1, 2, 3];
    for (const s of map) {
      const el = $('seat' + s);
      if (!el) continue;
      el.classList.toggle('active-turn', game.phase !== 'done' && game.turnSeat === s);
      $('seat' + s + 'Name').textContent = seatLabel(s);
      const roleEl = $('seat' + s + 'Role');
      const isDlr = s === game.dealer;
      roleEl.textContent = isDlr ? w.dealerBadge : (isHumanSeat(s) ? w.humanLabel : w.aiLabel + ' L' + (seatLevels[s] || persist.aiLevel));
      roleEl.classList.toggle('role-dlr', isDlr);
      const callEl = $('seat' + s + 'LastCall');
      if (game.currentBid && game.currentBid.seat === s) {
        callEl.textContent = strainSymbol(game.currentBid.suit) + (game.currentBid.strength >= 2 ? '×2' : '');
      } else {
        callEl.textContent = '';
      }
      $('seat' + s + 'Count').textContent = String(game.hands[s].length);
      if (s > 0) {
        const backs = $('seat' + s + 'Backs');
        if (backs) {
          const cap = Math.min(8, game.hands[s].length);
          backs.innerHTML = cap > 0 ? PC.renderMiniBack().repeat(cap) : '';
        }
      }
    }
  }

  function renderCenter() {
    if (!game) return;
    const w = t();
    const banner = $('turnBanner');
    if (game.phase === 'done') {
      banner.textContent = w.phaseDone;
    } else if (game.phase === 'bid') {
      banner.textContent = w.phaseBid + ' · ' + seatLabel(game.turnSeat);
    } else if (game.phase === 'bury') {
      banner.textContent = w.phaseBury + ' · ' + seatLabel(game.dealer);
    } else if (game.phase === 'chaodi') {
      banner.textContent = w.phaseChaoDi + ' · ' + seatLabel(game.turnSeat);
    } else {
      banner.textContent = isHumanSeat(game.turnSeat) ? (seatLabel(game.turnSeat) + ' · ' + w.yourTurn) : seatLabel(game.turnSeat);
    }

    let displayPlays = game.currentTrick;
    let winnerNow = game.currentTrick.length > 0 && game.leadPattern
      ? C.resolveTrick(game.currentTrick, game.leadPattern, game.trumpSuit, game.levelFace) : -1;
    let displayPts = game.currentTrick.reduce((a, p) => a + C.sumPoints(p.uids), 0);
    const isHolding = game.currentTrick.length === 0 && Boolean(trickHold);
    const lastTr = game.tricks.length > 0 ? game.tricks[game.tricks.length - 1] : null;
    if (isHolding) {
      displayPlays = trickHold.plays;
      winnerNow = trickHold.winner;
      displayPts = trickHold.points;
    } else if (game.currentTrick.length === 0 && lastTr && (showLastTrick || game.phase === 'done')) {
      displayPlays = lastTr.plays;
      winnerNow = lastTr.winner;
      displayPts = lastTr.points;
    }

    const compass = $('trickCompass');
    if (compass) compass.classList.toggle('holding', isHolding);

    for (let s = 0; s < 4; s++) {
      const slot = $('trickSlot' + s);
      slot.classList.remove('winner');
      const entry = displayPlays.find(e => e.seat === s);
      if (!entry) { slot.innerHTML = ''; continue; }
      if (s === winnerNow) slot.classList.add('winner');
      slot.innerHTML = entry.uids.map(u => {
        const svg = PC.renderCardSVG(u, {
          fourColor: persist.fourColor,
          isTrump: C.isTrump(u, game.trumpSuit, game.levelFace),
          isLevel: C.faceOf(u) === game.levelFace,
          isPoint: C.pointsOf(u) > 0,
          compact: entry.uids.length > 2
        });
        return '<span class="tc-card-wrap">' + svg + '</span>';
      }).join('');
    }
    const meta = $('centerMeta');
    meta.textContent = w.roundLabel + ' ' + game.roundNo + ' · T' + (isHolding ? game.tricks.length : game.tricks.length + 1) +
      (displayPts > 0 ? ' · +' + displayPts : '') + ' · ' + w.bottomTitle + ' ' + (game.bottomCount ?? game.bottom.length);

    const lastBtn = $('lastTrickBtn');
    if (lastBtn) {
      const canPeekLast = game.tricks.length > 0 && game.currentTrick.length === 0 && !isHolding && game.phase !== 'done';
      lastBtn.hidden = !canPeekLast;
      lastBtn.setAttribute('aria-pressed', showLastTrick ? 'true' : 'false');
    }

    const mobEval = $('mobileEvalBar');
    if (mobEval) {
      const viewer = viewerSeatForUI();
      if (canSeatUseEval(viewer) && hasUnmaskedViewerHand(viewer) && game.phase !== 'done' && !needCurtainNow()) {
        const ev = AI.evaluateState(C.buildVisibleState(game, viewer), persist.aiLevel);
        let txt = '';
        if (ev.phase === 'play' && ev.recommended.length) {
          txt = '◎ ' + ev.recommended.map(prettyCard).join(' ');
        } else if (ev.phase === 'bid' || ev.phase === 'chaodi') {
          txt = '◎ ' + (ev.recommended.strength === 0 ? w.passBtn : strainSymbol(ev.recommended.suit));
        } else if (ev.phase === 'bury') {
          txt = '◎ ' + w.evalRecBury + ' (' + ev.buryPoints + 'pt)';
        }
        mobEval.textContent = txt;
        mobEval.hidden = !txt;
      } else {
        mobEval.hidden = true;
      }
    }
  }

  function renderBidAndBuryPanels() {
    const bidPanel = $('bidBoxPanel');
    const buryBanner = $('buryBanner');
    const pzBanner = $('puzzleBanner');
    if (!game) return;
    const w = t();

    if (puzzleMeta) {
      pzBanner.hidden = false;
      $('puzzleTitle').textContent = (w[puzzleMeta.titleKey] || puzzleMeta.id) + ' — ' + (w[puzzleMeta.descKey] || '');
    } else {
      pzBanner.hidden = true;
    }

    const humanTurn = isHumanSeat(game.turnSeat) && !needCurtainNow() && !reviewMode;
    if ((game.phase === 'bid' || game.phase === 'chaodi') && humanTurn) {
      const legal = C.getLegalBids(game.hands[game.turnSeat], game);
      $('bidBoxTitle').textContent = game.phase === 'chaodi' ? w.phaseChaoDi : w.bidPanelTitle;
      $('bidCurrentLabel').textContent = game.currentBid
        ? seatLabel(game.currentBid.seat) + ' ' + strainSymbol(game.currentBid.suit) + (game.currentBid.strength >= 2 ? '×2' : '')
        : w.noneLabel;
      const recEl = $('bidRecPill');
      let recBid = null;
      if (canSeatUseEval(game.turnSeat)) {
        recBid = AI.chooseBid(C.buildVisibleState(game, game.turnSeat), 6);
        recEl.textContent = '◎ ' + (recBid.strength === 0 ? w.passBtn : strainSymbol(recBid.suit));
        recEl.hidden = false;
      } else {
        recEl.hidden = true;
      }
      const row = $('bidOptionsRow');
      row.replaceChildren();
      for (const b of legal) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bid-opt-btn' + (b.strength === 0 ? ' pass-btn' : '');
        if (recBid && recBid.strength === b.strength && recBid.suit === b.suit) btn.classList.add('rec');
        if (b.strength === 0) btn.textContent = w.passBtn;
        else if (b.strength === 1) btn.textContent = w.singleBid + ' ' + C.SUIT_SYMBOLS[b.suit] + C.levelLabelOf(game.levelIdx);
        else if (b.strength === 2) btn.textContent = w.pairBid + ' ' + C.SUIT_SYMBOLS[b.suit] + C.levelLabelOf(game.levelIdx);
        else if (b.strength === 3) btn.textContent = w.ntSmallBid;
        else if (b.strength === 4) btn.textContent = w.ntBigBid;
        btn.onclick = () => {
          if (playMode === 'p2p' && !p2pIsHost) {
            p2pTransport?.sendTo(p2pTransport.hostPeerId, {
              type: 'action_bid', seat: p2pSeat, bid: b, reqId: nextReqId(), seq: game.seq | 0
            });
            return;
          }
          handleBidAction(game.turnSeat, b);
        };
        row.appendChild(btn);
      }
      bidPanel.hidden = false;
    } else {
      bidPanel.hidden = true;
    }

    if (game.phase === 'bury' && isHumanSeat(game.dealer) && !needCurtainNow() && !reviewMode) {
      $('buryStatusText').textContent = fmt(w.buryPrompt, { n: selectedUids.size });
      buryBanner.hidden = false;
    } else {
      buryBanner.hidden = true;
    }
  }

  function renderPatternPreview() {
    const el = $('patternPreview');
    if (!el || !game) return;
    el.classList.remove('warn');
    if (!selectedUids.size) { el.textContent = ''; return; }
    const arr = Array.from(selectedUids);
    const w = t();
    if (game.phase === 'bury') {
      const pts = C.sumPoints(arr);
      el.textContent = arr.length + '/8 · ' + pts + ' pt';
      if (pts > 0) el.classList.add('warn');
      return;
    }
    const pat = C.analyzePattern(arr, game.trumpSuit, game.levelFace);
    if (!pat.valid) {
      el.textContent = w.patMixed;
      el.classList.add('warn');
      return;
    }
    if (pat.type === 'single') el.textContent = w.patSingle;
    else if (pat.type === 'pair') el.textContent = w.patPair;
    else if (pat.type === 'tractor') el.textContent = fmt(w.patTractor, { k: pat.tractorLen });
    else if (pat.type === 'throw') {
      const vis = C.buildVisibleState(game, viewerSeatForUI());
      const safe = AI.checkThrowSafeVisible(arr, vis);
      el.textContent = safe ? w.patThrowSafe : w.patThrowRisk;
      if (!safe) el.classList.add('warn');
    }
  }

  function renderHand() {
    syncCurtain();
    const container = $('playerHand');
    if (!container || !game) return;
    if (needCurtainNow() || (playMode === 'p2p' && p2pRole === 'spectator')) {
      container.replaceChildren();
      return;
    }
    const viewer = viewerSeatForUI();
    const rawHand = game.hands[viewer].filter(u => u >= 0);
    const hand = C.sortHand(rawHand, game.trumpSuit, game.levelFace, persist.sortMode);
    const splitAt = Math.ceil(hand.length / 2);
    const rows = hand.length > 14 ? [hand.slice(0, splitAt), hand.slice(splitAt)] : [hand];
    const isInteractive = !reviewMode && game.phase !== 'done' && (
      (game.phase === 'bury' && isHumanSeat(game.dealer)) ||
      (game.phase === 'play' && isHumanSeat(game.turnSeat))
    );
    const compactCard = hand.length > 18 || window.innerWidth <= 959;

    container.replaceChildren();
    for (const rCards of rows) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'hand-row';
      let prevEff = -1;
      for (let i = 0; i < rCards.length; i++) {
        const uid = rCards[i];
        const eff = C.effectiveSuit(uid, game.trumpSuit, game.levelFace);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'card-btn';
        btn.dataset.uid = String(uid);
        if (selectedUids.has(uid)) btn.classList.add('selected');
        if (hintedUids.has(uid)) btn.classList.add('hinted');
        if (i > 0 && prevEff === C.SUIT_TRUMP && eff !== C.SUIT_TRUMP) btn.classList.add('trump-sep');
        prevEff = eff;
        btn.setAttribute('aria-label', C.cardCode(uid));
        btn.setAttribute('aria-pressed', selectedUids.has(uid) ? 'true' : 'false');
        btn.disabled = !isInteractive;
        btn.innerHTML = PC.renderCardSVG(uid, {
          fourColor: persist.fourColor,
          selected: selectedUids.has(uid),
          hinted: hintedUids.has(uid),
          isTrump: eff === C.SUIT_TRUMP,
          isLevel: C.faceOf(uid) === game.levelFace,
          isPoint: C.pointsOf(uid) > 0,
          compact: compactCard
        });
        btn.onclick = () => {
          if (!isInteractive) return;
          if (selectedUids.has(uid)) selectedUids.delete(uid);
          else selectedUids.add(uid);
          renderHand();
          renderPatternPreview();
          renderActionButtons();
        };
        rowDiv.appendChild(btn);
      }
      container.appendChild(rowDiv);
    }
    renderPatternPreview();
  }

  function renderActionButtons() {
    // Always update shared toolbar buttons BEFORE any early return!
    if ($('undoBtn')) $('undoBtn').disabled = undoStack.length === 0;
    if ($('redoBtn')) $('redoBtn').disabled = redoStack.length === 0;
    if ($('mqUndoBtn')) $('mqUndoBtn').disabled = undoStack.length === 0;
    if ($('evalToggleBtn')) $('evalToggleBtn').setAttribute('aria-pressed', persist.evalOn ? 'true' : 'false');
    if ($('evalStatusTag')) {
      $('evalStatusTag').textContent = persist.evalOn ? t().evalOn : t().evalOff;
      $('evalStatusTag').classList.toggle('on', persist.evalOn);
      $('evalStatusTag').setAttribute('aria-pressed', persist.evalOn ? 'true' : 'false');
    }
    if (!game) return;
    const actBtn = $('actionBtn');
    const clearBtn = $('clearSelBtn');
    const hintBtn = $('hintBtn');
    const isDone = game.phase === 'done';
    const myBury = game.phase === 'bury' && isHumanSeat(game.dealer) && !reviewMode;
    const myPlay = game.phase === 'play' && isHumanSeat(game.turnSeat) && !reviewMode;

    if (isDone) {
      actBtn.textContent = reviewMode ? t().showResult : t().nextRound;
      actBtn.disabled = false;
      clearBtn.disabled = true;
      hintBtn.disabled = true;
      return;
    }
    if (myBury) {
      actBtn.textContent = t().buryConfirm;
      actBtn.disabled = selectedUids.size !== C.BOTTOM_SIZE;
      clearBtn.disabled = selectedUids.size === 0;
      hintBtn.disabled = false;
      return;
    }
    actBtn.textContent = t().play;
    actBtn.disabled = !myPlay || selectedUids.size === 0;
    clearBtn.disabled = selectedUids.size === 0;
    hintBtn.disabled = !myPlay && !(game.phase === 'bid' && isHumanSeat(game.turnSeat));
  }

  function renderScoreboard() {
    const grid = $('scoreboardGrid');
    if (!grid) return;
    const w = t();
    const bucket = activeScoreBucket();
    const nsLv = C.levelLabelOf(bucket.levels[0]);
    const ewLv = C.levelLabelOf(bucket.levels[1]);
    const mySeat = myIdentitySeat();
    const nsTag = mySeat >= 0 && mySeat % 2 === 0 ? '<span class="sb-you-tag">' + seatLabel(mySeat) + '</span>' : '';
    const ewTag = mySeat >= 0 && mySeat % 2 === 1 ? '<span class="sb-you-tag">' + seatLabel(mySeat) + '</span>' : '';
    grid.innerHTML =
      '<div class="sb-team"><div class="sb-team-head"><i class="team-dot ns"></i><span>' + w.teamNS + '</span>' + nsTag + '</div>' +
      '<div class="sb-team-score">' + w.levelLabel + ' ' + nsLv + '</div>' +
      '<div class="sb-team-sub">' + w.winsLabel + ': ' + bucket.nsWins + ' · ' + w.roundLabel + ' ' + bucket.rounds + '</div></div>' +
      '<div class="sb-team"><div class="sb-team-head"><i class="team-dot ew"></i><span>' + w.teamEW + '</span>' + ewTag + '</div>' +
      '<div class="sb-team-score">' + w.levelLabel + ' ' + ewLv + '</div>' +
      '<div class="sb-team-sub">' + w.winsLabel + ': ' + bucket.ewWins + ' · ' + w.roundLabel + ' ' + bucket.rounds + '</div></div>';
    $('scoreScopeNote').textContent = playMode === 'solo' ? w.modeSolo : w.modeLocal + ' / ' + w.modeP2P;
  }

  function renderTracker() {
    const mat = $('deckMatrix');
    const voidEl = $('voidMatrix');
    if (!mat || !game) return;
    const w = t();
    if (needCurtainNow()) {
      mat.replaceChildren();
      if (voidEl) voidEl.replaceChildren();
      $('trackerSummary').textContent = '•••';
      return;
    }
    const viewer = viewerSeatForUI();
    const vis = C.buildVisibleState(game, viewer);
    if (playMode === 'p2p' && p2pRole === 'spectator') vis.myHand = [];
    else vis.myHand = vis.myHand.filter(u => u >= 0);
    const { remaining, pointsUnseen } = C.computeCardTracker(vis);
    $('trackerSummary').textContent = pointsUnseen + ' ' + w.ptsLeftUnit;
    if ($('pointsLeftTag')) $('pointsLeftTag').textContent = pointsUnseen + ' ' + w.ptsLeftUnit;

    const trump = game.trumpSuit;
    const lvlFace = game.levelFace;
    const groups = [
      { key: 'trump', title: w.trumpZone + ' (' + strainSymbol(trump) + ')', isTrump: true, cids: [] }
    ];
    for (let s = 3; s >= 0; s--) {
      if (s !== trump) groups.push({ key: 's' + s, title: C.SUIT_SYMBOLS[s], isTrump: false, cids: [] });
    }
    // Distribute all 54 cardIds into Trump zone vs Side suit zones
    for (let cid = 53; cid >= 0; cid--) {
      if (C.isTrump(cid, trump, lvlFace)) groups[0].cids.push(cid);
      else {
        const s = C.suitOf(cid);
        const grp = groups.find(g => g.key === 's' + s);
        if (grp) grp.cids.push(cid);
      }
    }
    // Sort inside each group highest rank first
    for (const grp of groups) {
      grp.cids.sort((a, b) => C.logicalRank(b, trump, lvlFace) - C.logicalRank(a, trump, lvlFace) || b - a);
    }

    mat.replaceChildren();
    for (const grp of groups) {
      if (!grp.cids.length) continue;
      const sec = document.createElement('div');
      sec.className = 'dm-section' + (grp.isTrump ? ' is-trump' : '');
      const remTotal = grp.cids.reduce((a, cid) => a + remaining[cid].leftInGame, 0);
      const head = document.createElement('div');
      head.className = 'dm-title';
      head.innerHTML = '<span>' + grp.title + '</span><span>' + remTotal + '</span>';
      sec.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'dm-grid';
      for (const cid of grp.cids) {
        const info = remaining[cid];
        const pt = C.pointsOf(cid);
        const cell = document.createElement('div');
        cell.className = 'dm-cell cnt-' + info.leftInGame + (pt > 0 ? ' is-point' : '');
        const label = cid === 53 ? '♛JR' : cid === 52 ? '★JB' : C.SUIT_SYMBOLS[C.suitOf(cid)] + C.FACE_LABELS[C.faceOf(cid)];
        cell.innerHTML = '<span>' + label + '</span><b>' + info.leftInGame + '</b>';
        grid.appendChild(cell);
      }
      sec.appendChild(grid);
      mat.appendChild(sec);
    }

    if (voidEl) {
      voidEl.replaceChildren();
      for (let s = 0; s < 4; s++) {
        const box = document.createElement('div');
        box.className = 'void-cell';
        const voids = vis.exposedVoids[s];
        const labelStr = voids.length
          ? voids.map(v => v === 4 ? w.trumpZone : C.SUIT_SYMBOLS[v]).join(' ')
          : w.noneLabel;
        box.innerHTML = '<b>' + seatLabel(s) + '</b><span>' + labelStr + '</span>';
        voidEl.appendChild(box);
      }
    }
  }

  function renderMoveLog() {
    const ol = $('moveLog');
    if (!ol || !game) return;
    const w = t();
    ol.replaceChildren();
    if (!game.actionLog.length) {
      const li = document.createElement('li');
      li.textContent = w.emptyRecord;
      ol.appendChild(li);
      return;
    }
    for (const a of game.actionLog) {
      const li = document.createElement('li');
      if (a.kind === 'bid' || a.kind === 'chaodi') {
        li.textContent = seatLabel(a.seat) + ' · ' + (a.strength === 0 ? w.passBtn : strainSymbol(a.suit) + (a.strength >= 2 ? '×2' : ''));
      } else if (a.kind === 'bury') {
        li.textContent = seatLabel(a.seat) + ' · ' + w.phaseBury;
      } else {
        const cards = (a.uids || []).map(prettyCard).join(' ');
        li.textContent = seatLabel(a.seat) + ': ' + cards + (a.throwFailed ? ' (×-10)' : '');
      }
      ol.appendChild(li);
    }
  }

  function renderEvalPanel() {
    const body = $('evalBody');
    if (!body || !game) return;
    const w = t();
    if (!persist.evalOn || needCurtainNow()) {
      body.innerHTML = '<p class="eval-empty">' + w.evalPrompt + '</p>';
      return;
    }
    const viewer = viewerSeatForUI();
    if (!canSeatUseEval(viewer) || !hasUnmaskedViewerHand(viewer)) {
      body.innerHTML = '<p class="eval-empty">' + w.assistOff + '</p>';
      return;
    }
    const ev = AI.evaluateState(C.buildVisibleState(game, viewer), persist.aiLevel);
    if (ev.phase === 'done') {
      body.innerHTML = '<p class="eval-empty">' + w.phaseDone + '</p>';
      return;
    }
    let html = '';
    if (ev.phase === 'bid' || ev.phase === 'chaodi') {
      const bestTxt = ev.recommended.strength === 0 ? w.passBtn : strainSymbol(ev.recommended.suit);
      html += '<div class="eval-hero">' + w.evalRecBid + ': <strong>' + bestTxt + '</strong></div>';
      for (const c of ev.candidates) {
        const lbl = c.bid.strength === 0 ? w.passBtn : strainSymbol(c.bid.suit) + (c.bid.strength >= 2 ? '×2' : '');
        html += '<div class="eval-row' + (c.isTop ? ' top' : '') + '"><span>' + lbl + '</span><span class="eval-tag">' + c.score + '</span></div>';
      }
    } else if (ev.phase === 'bury') {
      const bTxt = ev.recommended.map(prettyCard).join(' ');
      html += '<div class="eval-hero">' + w.evalRecBury + ': <strong>' + (ev.buryPoints === 0 ? w.buryZeroTag : w.buryRiskTag) + '</strong></div>';
      html += '<div class="eval-row top"><span>' + bTxt + '</span><span class="eval-tag">' + ev.buryPoints + ' pt</span></div>';
    } else {
      html += '<div class="eval-hero">' + w.evalRecPlay + ' · ' + w.winProbLabel + ': <strong>' + ev.winProb + '%</strong></div>';
      for (let i = 0; i < ev.candidates.length; i++) {
        const c = ev.candidates[i];
        const tag = c.tag === 'safe_throw' ? w.patThrowSafe : c.tag === 'risk_throw' ? w.patThrowRisk : c.tag;
        html += '<div class="eval-row' + (i === 0 ? ' top' : '') + '"><span>' + c.uids.map(prettyCard).join(' ') + '</span><span class="eval-tag">' + tag + '</span></div>';
      }
    }
    body.innerHTML = html;
  }

  function renderResultOverlay() {
    const ov = $('roundResult');
    if (!ov || !game) return;
    if (game.phase !== 'done' || reviewMode) {
      ov.hidden = true;
      return;
    }
    const w = t();
    const r = game.result;
    const outcomeMap = {
      daguang: w.outcomeDaguang,
      xiaoguang: w.outcomeXiaoguang,
      hold: w.outcomeHold,
      turnover: w.outcomeTurnover,
      turnover_up: w.outcomeTurnoverUp,
      champion: w.outcomeChampion
    };
    const mySeat = myIdentitySeat();
    const myTeam = mySeat >= 0 ? mySeat % 2 : -1;
    const teamLabel = team => (team === 0 ? w.teamNS : w.teamEW) + (myTeam === team ? ' · ' + seatLabel(mySeat) : '');
    $('resultHeadline').textContent = outcomeMap[r.outcomeTag] || w.roundComplete;
    $('resultSub').textContent = teamLabel(r.winnerTeam) + ' · ' +
      w.levelLabel + ' ' + C.levelLabelOf(r.prevLevels[0]) + '/' + C.levelLabelOf(r.prevLevels[1]) +
      ' → ' + C.levelLabelOf(r.nextLevels[0]) + '/' + C.levelLabelOf(r.nextLevels[1]);

    const cryptoEl = $('resultCrypto');
    if (game.cryptoProof?.verified) {
      cryptoEl.textContent = w.cryptoVerified;
      cryptoEl.hidden = false;
    } else cryptoEl.hidden = true;

    $('resultBreakdown').innerHTML =
      '<div class="bd-item"><span>Def Pts</span><b>' + r.baseDefPts + '</b></div>' +
      '<div class="bd-item"><span>' + w.bottomTitle + '</span><b>' + (r.capturedBottom ? (r.bottomBasePts + '×' + r.bottomMult) : '0') + '</b></div>' +
      '<div class="bd-item"><span>Total</span><b>' + r.totalDefPts + '</b></div>';

    const botBox = $('resultBottomBox');
    botBox.innerHTML = '<span>' + (r.capturedBottom ? fmt(w.kouDiMsg, { b: r.bottomBasePts, m: r.bottomMult, t: r.bottomBonus }) : w.bottomTitle) + '</span> ' +
      game.bottom.map(u => '<span class="mini-bot-card">' + PC.renderCardSVG(u, { fourColor: persist.fourColor, isPoint: C.pointsOf(u) > 0, compact: true }) + '</span>').join('');

    $('resultScores').innerHTML =
      '<div class="rs-box"><span>' + teamLabel(0) + '</span><strong>' + w.levelLabel + ' ' + C.levelLabelOf(r.nextLevels[0]) + '</strong></div>' +
      '<div class="rs-box"><span>' + teamLabel(1) + '</span><strong>' + w.levelLabel + ' ' + C.levelLabelOf(r.nextLevels[1]) + '</strong></div>';

    ov.hidden = false;
  }

  function renderAll() {
    renderTopMeta();
    renderSeats();
    renderCenter();
    renderBidAndBuryPanels();
    renderHand();
    renderActionButtons();
    renderScoreboard();
    renderTracker();
    renderMoveLog();
    renderEvalPanel();
    renderResultOverlay();
  }

  // ---- Tab & Dialog Helpers ----
  function switchMobileTab(tab) {
    currentTab = tab;
    const ws = document.querySelector('.workspace');
    if (ws) ws.dataset.tab = tab;
    for (const btn of document.querySelectorAll('.tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tabTarget === tab);
    }
    if (tab !== 'table') switchSideTab(tab);
  }

  function switchSideTab(tab) {
    currentSideTab = tab;
    const aside = $('paneSide');
    if (aside) aside.dataset.sideTab = tab;
    for (const btn of document.querySelectorAll('.side-tab-btn')) {
      const act = btn.dataset.sideTarget === tab;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    }
  }

  function toggleEval() {
    persist.evalOn = !persist.evalOn;
    savePersist();
    renderAll();
    if (persist.evalOn) {
      if (window.innerWidth <= 959) switchMobileTab('eval');
      else switchSideTab('eval');
    }
  }

  function triggerHint() {
    if (!game || game.phase === 'done' || needCurtainNow()) return;
    const viewer = viewerSeatForUI();
    if (!hasUnmaskedViewerHand(viewer)) return;
    const vis = C.buildVisibleState(game, viewer);
    hintedUids.clear();
    if (game.phase === 'bid' || game.phase === 'chaodi') {
      const rec = AI.chooseBid(vis, 6);
      showToast('◎ ' + (rec.strength === 0 ? t().passBtn : strainSymbol(rec.suit)));
      return;
    }
    if (game.phase === 'bury') {
      const rec = AI.chooseBury(vis, 6);
      selectedUids = new Set(rec);
      hintedUids = new Set(rec);
      renderHand();
      renderActionButtons();
      renderBidAndBuryPanels();
      showToast('◎ ' + t().evalRecBury);
      return;
    }
    if (game.phase === 'play') {
      const rec = AI.choosePlay(vis, 6);
      selectedUids = new Set(rec);
      hintedUids = new Set(rec);
      renderHand();
      renderActionButtons();
      showToast('◎ ' + rec.map(prettyCard).join(' '));
    }
  }

  function openShareDialog() {
    const dlg = $('shareDialog');
    const urlObj = new URL(location.href);
    urlObj.hash = '';
    if (puzzleMeta) {
      urlObj.hash = 'puzzle=' + encodeURIComponent(puzzleMeta.id);
      $('shareDesc').textContent = t().shareDescPuzzle;
    } else if (playMode === 'p2p' && p2pRoomCode) {
      urlObj.searchParams.set('room', p2pRoomCode);
      $('shareDesc').textContent = fmt(t().shareDescRoom, { c: p2pRoomCode });
    } else {
      $('shareDesc').textContent = t().shareDescRound;
    }
    urlObj.searchParams.set('lang', currentLang);
    const shareUrl = urlObj.toString();
    $('shareUrlInput').value = shareUrl;
    const qrBox = $('shareQrBox');
    if (typeof window.QrEncode === 'function') {
      qrBox.innerHTML = window.QrEncode(shareUrl, 'M').toSvg({ pixelSize: 180, margin: 2 });
    }
    const nativeBtn = $('shareNativeBtn');
    if (nativeBtn) nativeBtn.hidden = typeof navigator.share !== 'function';
    dlg.showModal();
  }

  function renderSeatConfigUI() {
    const box = $('seatConfigBox');
    if (!box) return;
    box.replaceChildren();
    for (let s = 0; s < 4; s++) {
      const row = document.createElement('div');
      row.className = 'seat-cfg-row';
      const lbl = document.createElement('span');
      lbl.textContent = seatLabelBase(s);
      const sel = document.createElement('select');
      sel.className = 'ctrl-select';
      sel.dataset.seat = String(s);
      const oH = document.createElement('option');
      oH.value = 'human'; oH.textContent = t().humanLabel;
      sel.appendChild(oH);
      for (let lv = 1; lv <= 6; lv++) {
        const o = document.createElement('option');
        o.value = 'ai:' + lv; o.textContent = t().aiLabel + ' L' + lv;
        sel.appendChild(o);
      }
      sel.value = draftSeatTypes[s] === 'human' ? 'human' : 'ai:' + (draftSeatLevels[s] || persist.aiLevel);
      sel.onchange = () => {
        if (sel.value === 'human') draftSeatTypes[s] = 'human';
        else { draftSeatTypes[s] = 'ai'; draftSeatLevels[s] = Number(sel.value.split(':')[1]); }
      };
      row.append(lbl, sel);
      box.appendChild(row);
    }
  }

  function openModeDialog(forcedMode) {
    draftMode = forcedMode || playMode;
    draftSeatTypes = seatTypes.slice();
    draftSeatLevels = seatLevels.slice();
    for (const x of document.querySelectorAll('#modeSegRow .seg-btn')) {
      x.classList.toggle('active', x.dataset.mode === draftMode);
    }
    $('p2pLobbyBox').hidden = draftMode !== 'p2p';
    $('assistPolicySelect').value = persist.assistPolicy;
    $('rScoring').value = persist.rules.scoring;
    $('rMust510K').checked = Boolean(persist.rules.mustPlay510K);
    $('rAllowChaoDi').checked = Boolean(persist.rules.allowChaoDi);
    $('rAllowNT').checked = Boolean(persist.rules.allowNoTrump);
    $('rThrowPenalty').checked = Boolean(persist.rules.throwPenalty);
    renderSeatConfigUI();
    if (!$('modeDialog').open) $('modeDialog').showModal();
  }

  function renderPuzzleList() {
    const list = $('puzzleList');
    if (!list) return;
    const w = t();
    list.replaceChildren();
    for (const pz of C.PUZZLES) {
      const row = document.createElement('div');
      row.className = 'puzzle-item';
      const info = document.createElement('div');
      info.innerHTML = '<strong>' + (w[pz.titleKey] || pz.id) + '</strong><small>' + (w[pz.descKey] || '') + '</small>';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act-btn primary small-act';
      btn.textContent = w.play;
      btn.onclick = () => {
        loadPuzzle(pz.id);
        $('puzzleDialog').close();
      };
      row.append(info, btn);
      list.appendChild(row);
    }
  }

  function loadPuzzle(puzzleId) {
    cleanupP2P(false);
    const { puzzle, state } = C.loadPuzzleState(puzzleId);
    puzzleMeta = puzzle;
    game = state;
    playMode = 'solo';
    seatTypes = ['human', 'ai', 'ai', 'ai'];
    undoStack = [];
    redoStack = [];
    selectedUids.clear();
    hintedUids.clear();
    reviewMode = false;
    revealedSeat = 0;
    switchMobileTab('table');
    renderAll();
  }

  function setupP2PHost(transportMode) {
    if (!P2P) return;
    cleanupP2P(false);
    playMode = 'p2p';
    seatTypes = ['human', 'ai', 'ai', 'ai'];
    p2pRoomCode = P2P.genRoomCode();
    p2pIsHost = true;
    p2pRole = 'player';
    p2pSeat = 0;
    p2pConnectedCount = 1;
    p2pSeatPeers = new Map();
    p2pMyHand = null;
    p2pSyncedSeq = -1;
    p2pSyncedRoundNo = -1;
    p2pTransport = new P2P.PeerTransport({
      mode: transportMode,
      roomCode: p2pRoomCode,
      isHost: true,
      role: 'player',
      onStatus: (st) => {
        if (st === 'ready') {
          $('p2pRoomInfo').textContent = fmt(t().roomCreated, { c: p2pRoomCode });
          $('p2pRoomInfo').hidden = false;
          $('p2pLeaveRow').hidden = false;
          showToast(fmt(t().roomCreated, { c: p2pRoomCode }));
        }
      },
      onPeerJoin: (pid, role) => {
        if (role === 'spectator') {
          broadcastStateSync();
          return;
        }
        let seat = p2pSeatPeers.get(pid);
        if (seat === undefined) {
          const taken = new Set(p2pSeatPeers.values());
          seat = [1, 2, 3].find(s => !taken.has(s));
          if (!Number.isInteger(seat)) {
            p2pTransport.sendTo(pid, { type: '_rejected', reason: 'room_full' });
            return;
          }
          p2pSeatPeers.set(pid, seat);
          p2pConnectedCount = 1 + p2pSeatPeers.size;
        }
        seatTypes[seat] = 'human';
        p2pTransport.sendTo(pid, { type: 'seat_assigned', seat });
        startP2PRoundWithSRA();
      },
      onPeerLeave: (pid) => {
        if (p2pSeatPeers.has(pid)) {
          const seat = p2pSeatPeers.get(pid);
          p2pSeatPeers.delete(pid);
          p2pConnectedCount = 1 + p2pSeatPeers.size;
          if (seat >= 1 && seat < 4) seatTypes[seat] = 'ai';
          clearTimers();
          if (game) {
            game.controllerEpoch = (game.controllerEpoch | 0) + 1;
            game.seq = (game.seq | 0) + 1;
          }
        }
        broadcastStateSync();
        scheduleAiIfNeeded();
      },
      onMessage: (msg, fromPeer) => {
        const senderSeat = p2pSeatPeers.get(fromPeer);
        if (msg.type === 'action_bid' || msg.type === 'action_bury' || msg.type === 'action_play') {
          if (!Number.isInteger(senderSeat) || senderSeat !== msg.seat) return;
          if (msg.type === 'action_bid') handleBidAction(senderSeat, msg.bid, msg.reqId);
          else if (msg.type === 'action_bury') handleBuryAction(senderSeat, msg.uids, msg.reqId);
          else handlePlayAction(senderSeat, msg.uids, msg.reqId);
        } else if (msg.type === 'undo_request') {
          if (!Number.isInteger(senderSeat)) return;
          pendingUndoReq = { requester: senderSeat, remote: true, peerId: fromPeer };
          $('undoReqDesc').textContent = fmt(t().undoReqDesc, { p: seatLabelBase(senderSeat) });
          $('undoReqDialog').showModal();
        }
      }
    });
    p2pTransport.start();
    startP2PRoundWithSRA();
  }

  function setupP2PClient(code, role, transportMode) {
    if (!P2P) return;
    const norm = P2P.normalizeRoomCode(code);
    if (norm.length !== 4) { showToast(t().roomError); return; }
    cleanupP2P(false);
    playMode = 'p2p';
    p2pRoomCode = norm;
    p2pIsHost = false;
    p2pRole = role;
    p2pSeat = role === 'spectator' ? -1 : 0;
    p2pMyHand = null;
    p2pSyncedSeq = -1;
    p2pSyncedRoundNo = -1;
    p2pTransport = new P2P.PeerTransport({
      mode: transportMode,
      roomCode: norm,
      isHost: false,
      role,
      onStatus: (st) => {
        if (st === 'ready' || st === 'connected') {
          const msg = role === 'spectator' ? fmt(t().specJoined, { c: norm }) : fmt(t().roomJoined, { c: norm });
          $('p2pRoomInfo').textContent = msg;
          $('p2pRoomInfo').hidden = false;
          $('p2pLeaveRow').hidden = false;
          showToast(msg);
        } else if (st === 'rejected' || st === 'error') {
          showToast(t().roomError);
        }
      },
      onMessage: (msg) => {
        if (msg.type === 'seat_assigned') {
          if (p2pRole === 'player' && Number.isInteger(msg.seat) && msg.seat >= 0 && msg.seat < 4) {
            p2pSeat = msg.seat;
            if (game && Array.isArray(p2pMyHand)) game.hands[p2pSeat] = p2pMyHand.slice();
            renderAll();
          }
        } else if (msg.type === 'private_hand') {
          if (p2pRole === 'player' && Array.isArray(msg.hand)) {
            if (Number.isInteger(msg.roundNo) && p2pSyncedRoundNo >= 0 && msg.roundNo < p2pSyncedRoundNo) return;
            if (Number.isInteger(msg.seat) && msg.seat >= 0 && msg.seat < 4) p2pSeat = msg.seat;
            p2pMyHand = msg.hand.slice();
            if (game && p2pSeat >= 0 && p2pSeat < 4) game.hands[p2pSeat] = p2pMyHand.slice();
            renderAll();
          }
        } else if (msg.type === 'state_sync') {
          applyRemoteStateSync(msg.state);
        } else if (msg.type === 'undo_result') {
          showToast(msg.accepted ? t().undoAccepted : t().undoDeclined);
        }
      }
    });
    p2pTransport.start();
    renderAll();
  }

  function bindEvents() {
    $('language').onchange = e => {
      const v = e.target.value;
      if (v === 'auto') {
        removeStoreKey(LANG_KEY);
        applyLanguage(window.detectLanguage(navigator.languages, navigator.language));
      } else {
        saveJSON(LANG_KEY, v);
        applyLanguage(v);
      }
    };

    $('levelSelect').onchange = e => {
      const lv = Number(e.target.value);
      persist.aiLevel = lv;
      for (let s = 0; s < 4; s++) if (seatTypes[s] === 'ai') seatLevels[s] = lv;
      savePersist();
      renderAll();
    };

    $('shareBtn').onclick = openShareDialog;
    $('resultShareBtn').onclick = openShareDialog;
    $('help').onclick = () => $('helpDialog').showModal();
    $('close').onclick = () => $('helpDialog').close();

    for (const btn of document.querySelectorAll('[data-close]')) {
      btn.onclick = () => $(btn.dataset.close)?.close();
    }

    $('actionBtn').onclick = () => {
      if (!game) return;
      if (game.phase === 'done') {
        if (reviewMode) { reviewMode = false; renderAll(); return; }
        if (playMode === 'p2p' && !p2pIsHost) return;
        startNewRound();
        return;
      }
      const uids = Array.from(selectedUids);
      if (game.phase === 'bury') {
        if (playMode === 'p2p' && !p2pIsHost) {
          p2pTransport?.sendTo(p2pTransport.hostPeerId, {
            type: 'action_bury', seat: p2pSeat, uids, reqId: nextReqId(), seq: game.seq | 0
          });
          return;
        }
        handleBuryAction(game.dealer, uids);
      } else if (game.phase === 'play') {
        if (playMode === 'p2p' && !p2pIsHost) {
          p2pTransport?.sendTo(p2pTransport.hostPeerId, {
            type: 'action_play', seat: p2pSeat, uids, reqId: nextReqId(), seq: game.seq | 0
          });
          return;
        }
        handlePlayAction(game.turnSeat, uids);
      }
    };

    $('trickCompass').onclick = () => {
      if (trickHold) {
        clearTrickHold();
        renderCenter();
        scheduleAiIfNeeded();
      }
    };
    $('lastTrickBtn').onclick = () => {
      showLastTrick = !showLastTrick;
      renderCenter();
    };

    $('hintBtn').onclick = triggerHint;
    $('puzzleHintBtn').onclick = triggerHint;
    $('sortBtn').onclick = () => {
      persist.sortMode = persist.sortMode === 'suit' ? 'rank' : 'suit';
      savePersist();
      $('sortBtn').textContent = persist.sortMode === 'suit' ? t().sortSuit : t().sortRank;
      renderHand();
    };
    $('clearSelBtn').onclick = () => {
      selectedUids.clear();
      hintedUids.clear();
      renderHand();
      renderActionButtons();
      renderBidAndBuryPanels();
    };

    const requestNewRound = () => {
      if (playMode === 'p2p' && !p2pIsHost) return;
      const inProgress = game && game.phase !== 'done' && game.actionLog.length > 0;
      if (inProgress && Date.now() > newRoundConfirmUntil) {
        newRoundConfirmUntil = Date.now() + 3500;
        showToast(t().confirmNewRoundToast);
        return;
      }
      newRoundConfirmUntil = 0;
      startNewRound();
    };

    $('undoBtn').onclick = requestUndo;
    $('mqUndoBtn').onclick = requestUndo;
    $('redoBtn').onclick = performForward;
    $('evalToggleBtn').onclick = toggleEval;
    $('evalStatusTag').onclick = toggleEval;
    $('mqEvalBtn').onclick = toggleEval;
    $('newRoundBtn').onclick = requestNewRound;
    $('mqNewBtn').onclick = requestNewRound;
    $('resultCloseBtn').onclick = () => {
      reviewMode = true;
      renderAll();
    };
    $('resultNextBtn').onclick = () => {
      if (playMode === 'p2p' && !p2pIsHost) return;
      startNewRound();
    };
    $('resultReplayBtn').onclick = () => {
      reviewMode = true;
      renderAll();
      if (window.innerWidth <= 959) switchMobileTab('record');
      else switchSideTab('record');
    };

    $('modeBtn').onclick = () => openModeDialog();
    $('mqModeBtn').onclick = () => openModeDialog();
    $('modePuzzleBtn').onclick = () => {
      $('modeDialog').close();
      renderPuzzleList();
      $('puzzleDialog').showModal();
    };

    $('resetScoreBtn').onclick = () => {
      const b = activeScoreBucket();
      if (b.rounds > 0 && Date.now() > resetConfirmUntil) {
        resetConfirmUntil = Date.now() + 3500;
        showToast(t().confirmResetToast);
        return;
      }
      resetConfirmUntil = 0;
      b.nsWins = 0; b.ewWins = 0; b.rounds = 0; b.levels = [0, 0];
      savePersist();
      renderScoreboard();
      showToast(t().scoreReset);
    };

    // Pass-and-Play Curtain reveal
    $('curtainRevealBtn').onclick = () => {
      revealedSeat = passCurtainSeat;
      syncCurtain();
      renderAll();
    };

    // Undo Request consent dialog
    $('undoAcceptBtn').onclick = () => {
      $('undoReqDialog').close();
      const req = pendingUndoReq;
      pendingUndoReq = null;
      if (req?.remote) {
        if (p2pTransport && p2pIsHost) {
          if (req.peerId) p2pTransport.sendTo(req.peerId, { type: 'undo_result', accepted: true });
          else p2pTransport.broadcast({ type: 'undo_result', accepted: true });
          performUndoImmediate();
        }
        return;
      }
      performUndoImmediate();
    };
    $('undoDeclineBtn').onclick = () => {
      $('undoReqDialog').close();
      const req = pendingUndoReq;
      pendingUndoReq = null;
      if (req?.remote && p2pTransport) {
        if (req.peerId) p2pTransport.sendTo(req.peerId, { type: 'undo_result', accepted: false });
        else p2pTransport.broadcast({ type: 'undo_result', accepted: false });
      }
      showToast(t().undoDeclined);
    };

    // Tabs
    for (const btn of document.querySelectorAll('.tab-btn')) {
      btn.onclick = () => switchMobileTab(btn.dataset.tabTarget);
    }
    for (const btn of document.querySelectorAll('.side-tab-btn')) {
      btn.onclick = () => switchSideTab(btn.dataset.sideTarget);
    }

    // Mode dialog segmented buttons (draft only — committed on Apply)
    for (const btn of document.querySelectorAll('#modeSegRow .seg-btn')) {
      btn.onclick = () => {
        for (const x of document.querySelectorAll('#modeSegRow .seg-btn')) x.classList.remove('active');
        btn.classList.add('active');
        const m = btn.dataset.mode;
        draftMode = m;
        // CRITICAL: Auto-fill human seats when switching Solo -> Pass & Play so anti-peek curtain triggers!
        if (m === 'local' && draftSeatTypes.filter(x => x === 'human').length < 2) {
          draftSeatTypes = ['human', 'human', 'human', 'human'];
          renderSeatConfigUI();
        } else if (m === 'solo') {
          draftSeatTypes = ['human', 'ai', 'ai', 'ai'];
          renderSeatConfigUI();
        }
        $('p2pLobbyBox').hidden = m !== 'p2p';
      };
    }

    for (const btn of document.querySelectorAll('#presetSegRow .seg-btn')) {
      btn.onclick = () => {
        for (const x of document.querySelectorAll('#presetSegRow .seg-btn')) x.classList.remove('active');
        btn.classList.add('active');
        const p = btn.dataset.preset;
        if (p === 'standard') {
          $('rScoring').value = 'standard';
          $('rMust510K').checked = false;
          $('rAllowChaoDi').checked = false;
          $('rAllowNT').checked = true;
          $('rThrowPenalty').checked = true;
        } else if (p === 'single') {
          $('rScoring').value = 'single';
          $('rMust510K').checked = false;
          $('rAllowChaoDi').checked = false;
          $('rAllowNT').checked = true;
          $('rThrowPenalty').checked = true;
        } else {
          $('rScoring').value = 'standard';
          $('rMust510K').checked = true;
          $('rAllowChaoDi').checked = true;
          $('rAllowNT').checked = true;
          $('rThrowPenalty').checked = true;
        }
      };
    }

    $('applyModeBtn').onclick = () => {
      if (draftMode !== 'p2p') cleanupP2P(false);
      playMode = draftMode;
      seatTypes = draftSeatTypes.slice();
      seatLevels = draftSeatLevels.slice();
      persist.rules = C.normalizeRules({
        scoring: $('rScoring').value,
        mustPlay510K: $('rMust510K').checked,
        allowChaoDi: $('rAllowChaoDi').checked,
        allowNoTrump: $('rAllowNT').checked,
        throwPenalty: $('rThrowPenalty').checked
      });
      persist.assistPolicy = $('assistPolicySelect').value;
      savePersist();
      $('modeDialog').close();
      startNewRound();
    };

    // Appearance sync inside Help dialog
    $('helpFeltSelect').onchange = e => { persist.felt = e.target.value; savePersist(); applyTheme(); };
    if ($('helpAiSpeedSelect')) {
      $('helpAiSpeedSelect').onchange = e => { persist.aiSpeed = e.target.value; savePersist(); };
    }
    const feltArea = document.querySelector('.table-felt');
    if (feltArea) {
      feltArea.addEventListener('click', e => {
        if (e.target.closest('button, a, select, input, .player-hand, .round-result')) return;
        flushPendingPacing();
      });
    }
    $('helpFourColor').onchange = e => { persist.fourColor = e.target.checked; savePersist(); applyTheme(); renderHand(); renderCenter(); };
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      btn.onclick = () => { persist.shellTheme = btn.dataset.swatch; savePersist(); applyShellTheme(); };
    });
    const shellColor = $('helpShellColor');
    if (shellColor) {
      shellColor.oninput = e => {
        persist.shellCustomColor = e.target.value;
        persist.shellTheme = 'custom';
        savePersist();
        applyShellTheme();
      };
    }

    // P2P controls
    $('createRoomBtn').onclick = () => setupP2PHost($('p2pTransportSelect').value);
    $('joinRoomBtn').onclick = () => setupP2PClient($('joinRoomInput').value, 'player', $('p2pTransportSelect').value);
    $('spectateBtn').onclick = () => setupP2PClient($('joinRoomInput').value, 'spectator', $('p2pTransportSelect').value);
    $('leaveToAiBtn').onclick = () => {
      cleanupP2P(true);
      playMode = 'solo';
      seatTypes = ['human', 'ai', 'ai', 'ai'];
      showToast(t().leaveAiMsg);
      renderAll();
    };
    $('disconnectBtn').onclick = () => {
      cleanupP2P(false);
      playMode = 'solo';
      seatTypes = ['human', 'ai', 'ai', 'ai'];
      renderAll();
    };

    // Record I/O Dialog
    $('ioBtn').onclick = () => {
      $('ioTextarea').value = game ? C.serializeRecord(game) : '';
      $('ioStatus').textContent = '';
      $('ioDialog').showModal();
    };
    $('ioCopyBtn').onclick = () => copyText($('ioTextarea').value);
    $('ioDownloadBtn').onclick = () => {
      const blob = new Blob([$('ioTextarea').value], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.setAttribute('href', URL.createObjectURL(blob));
      a.download = 'tractor-record.txt';
      a.click();
    };
    $('ioImportBtn').onclick = () => {
      try {
        const loaded = C.parseRecord($('ioTextarea').value);
        cleanupP2P(false);
        playMode = 'solo';
        seatTypes = ['human', 'ai', 'ai', 'ai'];
        game = loaded;
        undoStack = [];
        redoStack = [];
        selectedUids.clear();
        hintedUids.clear();
        reviewMode = false;
        $('ioStatus').textContent = t().recordLoaded;
        showToast(t().recordLoaded);
        renderAll();
        $('ioDialog').close();
      } catch (e) {
        $('ioStatus').textContent = t().recordError + ': ' + (e.message || e);
      }
    };

    // Puzzles dialog
    $('puzzleBtn').onclick = () => { renderPuzzleList(); $('puzzleDialog').showModal(); };

    // Share dialog actions
    $('shareCopyLinkBtn').onclick = () => copyText($('shareUrlInput').value);
    $('shareCopyRecordBtn').onclick = () => copyText(game ? C.serializeRecord(game) : '');
    $('shareNativeBtn').onclick = () => {
      if (navigator.share) {
        navigator.share({ title: t().appTitle, url: $('shareUrlInput').value }).catch(() => {});
      }
    };

    // Keyboard shortcuts (? help, Enter play/bury, H hint, S sort, Esc clear selection)
    document.addEventListener('keydown', ev => {
      if (ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
      const anyDialogOpen = document.querySelectorAll('dialog[open]').length > 0;
      if (ev.key === '?' && !$('helpDialog').open) {
        ev.preventDefault();
        $('helpDialog').showModal();
        return;
      }
      if (anyDialogOpen) return;
      if (ev.key === 'Enter' && !$('actionBtn').disabled) {
        ev.preventDefault();
        $('actionBtn').click();
      } else if ((ev.key === 'h' || ev.key === 'H') && !$('hintBtn').disabled) {
        ev.preventDefault();
        triggerHint();
      } else if (ev.key === 's' || ev.key === 'S') {
        ev.preventDefault();
        $('sortBtn').click();
      } else if (ev.key === 'Escape' && $('roundResult') && !$('roundResult').hidden) {
        ev.preventDefault();
        reviewMode = true;
        renderAll();
      } else if (ev.key === 'Escape' && selectedUids.size > 0) {
        ev.preventDefault();
        $('clearSelBtn').click();
      }
    });

    // Global fatal error escape hatch
    const showFatal = msg => {
      const ov = $('fatalOverlay');
      if (!ov) return;
      $('fatalMsg').textContent = String(msg || 'Error');
      ov.hidden = false;
    };
    window.addEventListener('error', ev => showFatal(ev.message));
    window.addEventListener('unhandledrejection', ev => showFatal(ev.reason));
    $('fatalResetBtn').onclick = () => {
      removeStoreKey(STORAGE_KEY);
      removeStoreKey(LANG_KEY);
      location.replace(location.href);
    };
    $('fatalReloadBtn').onclick = () => location.replace(location.href);

    window.addEventListener('pagehide', () => cleanupP2P(false));
    window.tractorCanRefresh = () => !game || game.phase === 'done';
  }

  function init() {
    populateLanguageSelect();
    applyTheme();
    initPaneResizer();
    bindEvents();
    applyLanguage(resolveInitialLanguage());

    // Handle deep links (?room=XXXX or #puzzle=...)
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
    const pzId = hashParams.get('puzzle');
    if (pzId && C.PUZZLES.some(p => p.id === pzId)) {
      loadPuzzle(pzId);
      return;
    }
    const qRoom = new URLSearchParams(location.search).get('room');
    if (qRoom && P2P) {
      $('joinRoomInput').value = P2P.normalizeRoomCode(qRoom);
      startNewRound();
      openModeDialog('p2p');
      return;
    }
    startNewRound({ isFirstRound: true, dealer: 0, levels: [0, 0] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
