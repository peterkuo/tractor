/*
 * Shared pure-SVG poker card renderer & double-deck 108-card model (uid 0..107 -> cardId 0..53).
 * Card ID:
 *   0..51: suit = Math.floor(id / 13) (0=C, 1=D, 2=H, 3=S), face = id % 13 (0=A..12=K)
 *   52: Little Joker (JB — never use SJ, which collides with Spade J id=49)
 *   53: Big Joker (JR)
 * Double deck (Tractor 80-Points):
 *   uid 0..107 -> cardId = uid % 54, deckIdx = uid < 54 ? 0 : 1
 * Optional opts: { fourColor, selected, hinted, faceDown, isTrump, isLevel, isPoint, compact }
 * Zero external dependencies. MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const SUIT_CODES = ['C', 'D', 'H', 'S'];
  const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'];
  const FACE_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const CARD_SMALL_JOKER = 52;
  const CARD_BIG_JOKER = 53;

  function toCardId(id) {
    if (id >= 54 && id < 108) return id - 54;
    return id;
  }

  function deckIndexOf(uid) {
    return uid >= 54 ? 1 : 0;
  }

  function makeUid(cardId, deckIdx) {
    return (deckIdx ? 54 : 0) + cardId;
  }

  function suitOf(id) {
    const c = toCardId(id);
    if (c === CARD_SMALL_JOKER || c === CARD_BIG_JOKER) return -1;
    return (c / 13) | 0;
  }

  function faceOf(id) {
    const c = toCardId(id);
    if (c === CARD_SMALL_JOKER) return 13;
    if (c === CARD_BIG_JOKER) return 14;
    return c % 13;
  }

  function makeCard(suit, face) { return suit * 13 + face; }

  function isJoker(id) {
    const c = toCardId(id);
    return c === CARD_SMALL_JOKER || c === CARD_BIG_JOKER;
  }

  function cardCode(id) {
    const c = toCardId(id);
    if (c === CARD_SMALL_JOKER) return 'JB';
    if (c === CARD_BIG_JOKER) return 'JR';
    if (c < 0 || c > 51) return '??';
    return SUIT_CODES[suitOf(c)] + FACE_LABELS[faceOf(c)];
  }

  function uidCode(uid) {
    return cardCode(uid) + (uid >= 54 ? 'b' : 'a');
  }

  function cardLabel(id) {
    const c = toCardId(id);
    if (c === CARD_SMALL_JOKER) return '★JB';
    if (c === CARD_BIG_JOKER) return '♛JR';
    if (c < 0 || c > 51) return '?';
    return SUIT_SYMBOLS[suitOf(c)] + FACE_LABELS[faceOf(c)];
  }

  function parseCard(str) {
    if (typeof str !== 'string') return -1;
    const raw = str.trim();
    if (raw === '小王' || raw === '小鬼') return CARD_SMALL_JOKER;
    if (raw === '大王' || raw === '大鬼') return CARD_BIG_JOKER;
    const s = raw.toUpperCase().replace('♣', 'C').replace('♦', 'D').replace('♥', 'H').replace('♠', 'S').replace('★', '').replace('♛', '');
    if (s === 'JB' || s === 'XW' || s === 'JOKER-S' || s === 'JOKER-B' || s === 'SMALL') return CARD_SMALL_JOKER;
    if (s === 'JR' || s === 'DW' || s === 'JOKER-R' || s === 'BIG') return CARD_BIG_JOKER;
    if (s.length < 2) return -1;
    const sc = SUIT_CODES.indexOf(s[0]);
    if (sc !== -1) {
      const f = FACE_LABELS.indexOf(s.slice(1));
      if (f !== -1) return makeCard(sc, f);
    }
    const scEnd = SUIT_CODES.indexOf(s[s.length - 1]);
    if (scEnd !== -1) {
      const f = FACE_LABELS.indexOf(s.slice(0, -1));
      if (f !== -1) return makeCard(scEnd, f);
    }
    return -1;
  }

  function parseUid(str) {
    if (typeof str !== 'string') return -1;
    const raw = str.trim();
    const m = /^(.+?)([ab])$/i.exec(raw);
    if (m) {
      const cid = parseCard(m[1]);
      if (cid === -1) return -1;
      return makeUid(cid, m[2].toLowerCase() === 'b' ? 1 : 0);
    }
    return parseCard(raw);
  }

  function suitColor(suit, fourColor) {
    if (fourColor) {
      return ['#1f7a4c', '#1e62a8', '#c0392b', '#22201d'][suit];
    }
    return suit === 1 || suit === 2 ? '#b83227' : '#22201d';
  }

  function jokerColor(id, fourColor) {
    const c = toCardId(id);
    if (c === CARD_BIG_JOKER) return '#b83227';
    return fourColor ? '#2c4f73' : '#2a3742';
  }

  function suitPath(suit) {
    switch (suit) {
      case 0:
        return '<circle cx="50" cy="30" r="17"/><circle cx="32" cy="52" r="16"/><circle cx="68" cy="52" r="16"/><path d="M44 50 L38 86 L62 86 L56 50 Z"/>';
      case 1:
        return '<path d="M50 8 L84 50 L50 92 L16 50 Z"/>';
      case 2:
        return '<path d="M50 88 C20 66 10 46 10 31 C10 18 20 10 32 10 C41 10 47 16 50 24 C53 16 59 10 68 10 C80 10 90 18 90 31 C90 46 80 66 50 88 Z"/>';
      case 3:
        return '<path d="M50 8 C50 8 88 38 88 57 C88 69 78 76 66 76 C59 76 54 72 52 67 C52 76 57 84 65 90 L35 90 C43 84 48 76 48 67 C46 72 41 76 34 76 C22 76 12 69 12 57 C12 38 50 8 50 8 Z"/>';
      default:
        return '';
    }
  }

  function courtEmblem(face, color) {
    if (face === 10) {
      return '<g fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round">' +
        '<path d="M22 28 L50 18 L78 28 L72 68 L50 84 L28 68 Z" fill="' + color + '" fill-opacity="0.09"/>' +
        '<path d="M50 24 L50 76 M34 40 L66 40"/>' +
        '<polygon points="50,24 58,40 50,52 42,40" fill="' + color + '" fill-opacity="0.72"/>' +
        '<circle cx="50" cy="64" r="5" fill="' + color + '"/></g>';
    }
    if (face === 11) {
      return '<g fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round">' +
        '<rect x="20" y="20" width="60" height="62" rx="10" fill="' + color + '" fill-opacity="0.08"/>' +
        '<path d="M28 66 L34 38 L50 52 L66 38 L72 66 Z" fill="' + color + '" fill-opacity="0.72"/>' +
        '<circle cx="34" cy="34" r="3.5" fill="' + color + '"/>' +
        '<circle cx="50" cy="30" r="4" fill="' + color + '"/>' +
        '<circle cx="66" cy="34" r="3.5" fill="' + color + '"/></g>';
    }
    return '<g fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round">' +
      '<rect x="20" y="20" width="60" height="62" rx="6" fill="' + color + '" fill-opacity="0.09"/>' +
      '<path d="M28 66 L28 40 L40 52 L50 32 L60 52 L72 40 L72 66 Z" fill="' + color + '" fill-opacity="0.78"/>' +
      '<line x1="28" y1="73" x2="72" y2="73" stroke-width="3.2"/></g>';
  }

  function jokerEmblem(isBig, color) {
    if (isBig) {
      return '<g fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round">' +
        '<circle cx="50" cy="50" r="34" fill="' + color + '" fill-opacity="0.08" stroke-dasharray="4 3"/>' +
        '<path d="M22 65 L26 36 L39 50 L50 24 L61 50 L74 36 L78 65 Z" fill="' + color + '" fill-opacity="0.82"/>' +
        '<circle cx="26" cy="31" r="4" fill="#d49b35" stroke="none"/>' +
        '<circle cx="50" cy="19" r="4.8" fill="#d49b35" stroke="none"/>' +
        '<circle cx="74" cy="31" r="4" fill="#d49b35" stroke="none"/>' +
        '<rect x="22" y="69" width="56" height="8" rx="3" fill="#d49b35" stroke="none"/>' +
        '</g>';
    }
    return '<g fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round">' +
      '<circle cx="50" cy="50" r="32" fill="' + color + '" fill-opacity="0.08"/>' +
      '<path d="M26 66 C28 42 40 34 50 48 C60 34 72 42 74 66 Z" fill="' + color + '" fill-opacity="0.78"/>' +
      '<circle cx="25" cy="40" r="4" fill="' + color + '" stroke="none"/>' +
      '<circle cx="75" cy="40" r="4" fill="' + color + '" stroke="none"/>' +
      '<path d="M50 18 L53 26 L61 29 L53 32 L50 40 L47 32 L39 29 L47 26 Z" fill="#4f7c8c" stroke="none"/>' +
      '<line x1="25" y1="72" x2="75" y2="72" stroke-width="3.2" stroke-linecap="round"/>' +
      '</g>';
  }

  function renderJokerSVG(cid, opts) {
    const o = opts || {};
    const isBig = cid === CARD_BIG_JOKER;
    const color = jokerColor(cid, Boolean(o.fourColor));
    const accentBg = isBig ? '#fff6ef' : '#f1f6f9';
    const bg = o.selected ? '#fff9e6' : o.hinted ? '#eef9f2' : accentBg;
    const stroke = o.selected ? '#c99733' : o.hinted ? '#2f7a53' : (isBig ? '#c96f62' : '#7b92a1');
    const sw = o.selected || o.hinted ? '3.1' : '1.9';
    const badge = isBig ? '♛' : '★';
    const code = isBig ? 'JR' : 'JB';
    const trumpDot = o.isTrump
      ? '<circle cx="58" cy="12" r="5" fill="#c99733" stroke="#fff" stroke-width="1.2"/>'
      : '';
    return '<svg class="pcard-svg pcard-joker ' + (isBig ? 'joker-big' : 'joker-small') + '" viewBox="0 0 70 100" aria-hidden="true">' +
      '<rect x="1.5" y="1.5" width="67" height="97" rx="7" fill="' + bg + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' +
      '<rect x="5" y="5" width="60" height="90" rx="5" fill="none" stroke="' + color + '" stroke-opacity="0.24" stroke-width="1"/>' +
      '<text x="15" y="22" text-anchor="middle" fill="' + (isBig ? '#c0392b' : color) + '" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="900" font-size="16">' + badge + '</text>' +
      '<text x="15" y="36" text-anchor="middle" fill="' + color + '" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="800" font-size="10">' + code + '</text>' +
      '<g transform="rotate(180 35 50)" opacity="0.82">' +
      '<text x="15" y="22" text-anchor="middle" fill="' + (isBig ? '#c0392b' : color) + '" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="900" font-size="14">' + badge + '</text>' +
      '<text x="15" y="35" text-anchor="middle" fill="' + color + '" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="800" font-size="9">' + code + '</text></g>' +
      '<g transform="translate(9,24) scale(0.52)">' + jokerEmblem(isBig, color) + '</g>' +
      '<text x="35" y="84" text-anchor="middle" fill="' + color + '" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="800" font-size="8" letter-spacing="1.2">JOKER</text>' +
      trumpDot +
      '</svg>';
  }

  function renderCardSVG(id, opts) {
    const o = opts || {};
    const cid = toCardId(id);
    if (o.faceDown || cid < 0 || cid > 53) {
      return '<svg class="pcard-svg" viewBox="0 0 70 100" aria-hidden="true">' +
        '<rect x="1.5" y="1.5" width="67" height="97" rx="7" fill="#345747" stroke="#e8e2d4" stroke-width="2"/>' +
        '<rect x="6.5" y="6.5" width="57" height="87" rx="4" fill="none" stroke="#c8d5cd" stroke-opacity="0.55" stroke-width="1.2"/>' +
        '<path d="M35 20 L55 50 L35 80 L15 50 Z" fill="none" stroke="#f4f1e8" stroke-opacity="0.45" stroke-width="1.5"/>' +
        '<path d="M35 30 L47 50 L35 70 L23 50 Z" fill="#f4f1e8" fill-opacity="0.18"/>' +
        '<circle cx="35" cy="50" r="4" fill="#f4f1e8" fill-opacity="0.55"/></svg>';
    }
    if (isJoker(cid)) return renderJokerSVG(cid, o);

    const suit = suitOf(cid);
    const face = faceOf(cid);
    const rankStr = FACE_LABELS[face];
    const color = suitColor(suit, Boolean(o.fourColor));
    const isTen = face === 9;
    const sp = suitPath(suit);
    const baseBg = o.isLevel ? '#fdf8e7' : (o.isPoint ? '#fcfaf1' : '#fbfaf6');
    const bg = o.selected ? '#fff9e6' : o.hinted ? '#eef9f2' : baseBg;
    const stroke = o.selected ? '#c99733' : o.hinted ? '#2f7a53' : (o.isTrump ? '#c99733' : '#ccc4b4');
    const sw = (o.selected || o.hinted) ? '3.1' : (o.isTrump ? '2.1' : '1.4');
    const rankSize = o.compact ? (isTen ? '20' : '24') : (isTen ? '18.5' : '22');
    const rankX = isTen ? '15.5' : '14.5';

    const levelBand = o.isLevel
      ? '<rect x="3" y="3" width="64" height="94" rx="5.5" fill="none" stroke="#c99733" stroke-opacity="0.48" stroke-width="1.2" stroke-dasharray="3 2"/>'
      : '';
    const trumpBadge = o.isTrump
      ? '<circle cx="58" cy="12" r="4.6" fill="#c99733" stroke="#fbfaf6" stroke-width="1.1"/>'
      : '';
    const pointTag = o.isPoint
      ? '<rect x="44" y="80" width="21" height="14" rx="3.5" fill="#d9a12b" fill-opacity="0.24"/>' +
        '<text x="54.5" y="90.5" text-anchor="middle" fill="#7a4f00" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="800" font-size="9">' + (face === 4 ? '+5' : '+10') + '</text>'
      : '';

    let center;
    if (face >= 10) {
      center = '<g transform="translate(9,24) scale(0.52)">' + courtEmblem(face, color) + '</g>';
    } else if (face === 0) {
      center = '<g transform="translate(15,30) scale(0.40)" fill="' + color + '">' + sp + '</g>';
    } else {
      center = '<g transform="translate(19,35) scale(0.32)" fill="' + color + '" fill-opacity="0.92">' + sp + '</g>';
    }

    if (o.compact) {
      return '<svg class="pcard-svg pcard-compact" viewBox="0 0 70 100" aria-hidden="true">' +
        '<rect x="1.5" y="1.5" width="67" height="97" rx="7" fill="' + bg + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' +
        levelBand +
        '<text x="' + rankX + '" y="24" text-anchor="middle" fill="' + color + '" font-family="ui-sans-serif,system-ui,-apple-system,sans-serif" font-weight="800" font-size="' + rankSize + '" letter-spacing="' + (isTen ? '-1.4' : '0') + '">' + rankStr + '</text>' +
        '<g transform="translate(5,28) scale(0.20)" fill="' + color + '">' + sp + '</g>' +
        '<g transform="translate(22,42) scale(0.32)" fill="' + color + '" fill-opacity="0.88">' + sp + '</g>' +
        pointTag +
        trumpBadge +
        '</svg>';
    }

    return '<svg class="pcard-svg" viewBox="0 0 70 100" aria-hidden="true">' +
      '<rect x="1.5" y="1.5" width="67" height="97" rx="7" fill="' + bg + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' +
      levelBand +
      '<text x="' + rankX + '" y="22" text-anchor="middle" fill="' + color + '" font-family="ui-sans-serif,system-ui,-apple-system,sans-serif" font-weight="800" font-size="' + rankSize + '" letter-spacing="' + (isTen ? '-1.2' : '0') + '">' + rankStr + '</text>' +
      '<g transform="translate(5.5,25.5) scale(0.17)" fill="' + color + '">' + sp + '</g>' +
      '<g transform="rotate(180 35 50)" opacity="0.88">' +
      '<text x="' + rankX + '" y="22" text-anchor="middle" fill="' + color + '" font-family="ui-sans-serif,system-ui,-apple-system,sans-serif" font-weight="700" font-size="' + (isTen ? '13' : '15') + '">' + rankStr + '</text>' +
      '<g transform="translate(7.5,25) scale(0.13)" fill="' + color + '">' + sp + '</g></g>' +
      center +
      pointTag +
      trumpBadge +
      '</svg>';
  }

  function renderMiniBack() {
    return '<span class="pcard-mini-back" aria-hidden="true"></span>';
  }

  const api = {
    SUIT_CODES,
    SUIT_SYMBOLS,
    FACE_LABELS,
    CARD_SMALL_JOKER,
    CARD_BIG_JOKER,
    toCardId,
    deckIndexOf,
    makeUid,
    suitOf,
    faceOf,
    makeCard,
    isJoker,
    cardCode,
    uidCode,
    cardLabel,
    parseCard,
    parseUid,
    suitColor,
    jokerColor,
    suitPath,
    renderCardSVG,
    renderMiniBack
  };

  root.PokerCards = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
