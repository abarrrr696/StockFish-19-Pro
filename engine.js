const PIECE_POLY_IDX = { bp:0, wp:1, bn:2, wn:3, bb:4, wb:5, br:6, wr:7, bq:8, wq:9, bk:10, wk:11 };
const game = new Chess();
let mySide = 'w', selectedSq = null, legalTargets = [], lastMove = null;
let fenHistory = [], bookBuffer = null, sfReady = false, searchGen = 0;
let engineMode = 'idle'; // 'idle' | 'play' | 'eval'
let currentOpening = 'Posisi Awal';
let latestMate = null, evalTurn = 'w';
let dragState = null;

function computePolyglotHash(chess) {
  let h = 0n;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p) h ^= POLYGLOT_KEYS[64 * PIECE_POLY_IDX[p.color + p.type] + (8 * (7 - r) + f)];
    }
  }
  const fp = chess.fen().split(' ');
  if (fp[2].includes('K')) h ^= POLYGLOT_KEYS[768];
  if (fp[2].includes('Q')) h ^= POLYGLOT_KEYS[769];
  if (fp[2].includes('k')) h ^= POLYGLOT_KEYS[770];
  if (fp[2].includes('q')) h ^= POLYGLOT_KEYS[771];
  if (fp[3] !== '-') {
    const ef = fp[3].charCodeAt(0) - 97;
    const pr = parseInt(fp[3][1], 10) - 1 === 5 ? 4 : 3;
    for (const df of [-1, 1]) {
      const af = ef + df;
      if (af >= 0 && af < 8) {
        const adj = board[7 - pr][af];
        if (adj && adj.type === 'p' && adj.color === fp[1]) { h ^= POLYGLOT_KEYS[772 + ef]; break; }
      }
    }
  }
  if (fp[1] === 'w') h ^= POLYGLOT_KEYS[780];
  return h;
}

function hashToHex(h) { return h.toString(16).padStart(16, '0'); }

function updateOpeningLabel() {
  const hex = hashToHex(computePolyglotHash(game));
  if (typeof OPENING_NAMES !== 'undefined' && OPENING_NAMES[hex]) {
    currentOpening = OPENING_NAMES[hex];
  }
  document.getElementById('openingText').textContent = '📖 ' + currentOpening;
}

function decodePolyglotMove(raw, chess) {
  const files = 'abcdefgh', promoMap = ['', 'n', 'b', 'r', 'q'];
  let from = files[(raw >> 6) & 7] + (((raw >> 9) & 7) + 1);
  let to = files[raw & 7] + (((raw >> 3) & 7) + 1);
  const p = chess.get(from);
  if (p && p.type === 'k') {
    if (from === 'e1' && to === 'h1') to = 'g1';
    else if (from === 'e1' && to === 'a1') to = 'c1';
    else if (from === 'e8' && to === 'h8') to = 'g8';
    else if (from === 'e8' && to === 'a8') to = 'c8';
  }
  return { from, to, promotion: promoMap[(raw >> 12) & 7] || undefined };
}

function lookupBook(chess) {
  if (!bookBuffer) return [];
  const target = computePolyglotHash(chess), view = new DataView(bookBuffer);
  const total = bookBuffer.byteLength / 16;
  let low = 0, high = total - 1, idx = -1;
  while (low <= high) {
    const mid = (low + high) >>> 1, k = view.getBigUint64(mid * 16, false);
    if (k === target) { idx = mid; high = mid - 1; }
    else if (k < target) low = mid + 1; else high = mid - 1;
  }
  if (idx === -1) return [];
  const moves = [];
  for (let i = idx; i < total; i++) {
    if (view.getBigUint64(i * 16, false) !== target) break;
    const dec = decodePolyglotMove(view.getUint16(i * 16 + 8, false), chess);
    const w = view.getUint16(i * 16 + 10, false);
    if (chess.move(dec)) { chess.undo(); moves.push({ ...dec, weight: w }); }
  }
  return moves;
}

function pickRandomBookMove(moves) {
  const weights = moves.map(m => Math.max(1, Math.sqrt(m.weight)));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < moves.length; i++) { r -= weights[i]; if (r <= 0) return moves[i]; }
  return moves[0];
}

// --- STOCKFISH 19 & DETEKSI SKAKMAT 100% ---
function initStockfish() {
  if (window.Native && window.Native.start("libstockfish.so")) {
    window.onNativeLine = handleEngineLine;
    window.Native.send("uci");
  } else {
    document.getElementById('engineTag').textContent = "SF Offline";
  }
}

function updateMateBanner(mateVal, sideToMove) {
  const pill = document.getElementById('matePill');
  if (mateVal === null || mateVal === 0) {
    pill.className = 'mate-pill';
    return;
  }
  const steps = Math.abs(mateVal);
  const iWin = (mateVal > 0 && sideToMove === mySide) || (mateVal < 0 && sideToMove !== mySide);
  pill.className = 'mate-pill ' + (iWin ? 'win' : 'lose');
  pill.textContent = iWin ? `🎯 Skakmat dlm ${steps} langkah!` : `⚠️ Kena Skakmat ${steps} langkah!`;
}

function handleEngineLine(line) {
  if (line === "uciok") {
    sfReady = true;
    const cores = Math.min(6, Math.max(2, navigator.hardwareConcurrency || 4));
    window.Native.send(`setoption name Threads value ${cores}`);
    window.Native.send("setoption name Hash value 128");
    window.Native.send("setoption name MultiPV value 1");
    window.Native.send("isready");
    if (document.getElementById('sideModal').classList.contains('hidden')) checkTurnState();
    return;
  }
  if (engineMode === 'idle') return;

  if (line.startsWith("info ") && line.includes(" score ")) {
    const mateM = line.match(/\bscore mate (-?\d+)/);
    const cpM = line.match(/\bscore cp (-?\d+)/);
    if (mateM) {
      latestMate = parseInt(mateM[1], 10);
      updateMateBanner(latestMate, evalTurn);
    } else if (cpM) {
      latestMate = null;
      updateMateBanner(null, evalTurn);
    }
  } else if (line.startsWith("bestmove ")) {
    const mode = engineMode;
    engineMode = 'idle';
    const bm = line.split(' ')[1];
    if (mode === 'play' && bm && bm !== '(none)' && game.turn() === mySide) {
      executeMove({ from: bm.slice(0, 2), to: bm.slice(2, 4), promotion: bm[4] || 'q' }, "Stockfish 19", true);
    }
  }
}

function stopEngine() {
  searchGen++;
  engineMode = 'idle';
  if (window.Native) window.Native.send("stop");
}

function openSideModal() { stopEngine(); document.getElementById('sideModal').classList.remove('hidden'); }

function startAs(side) {
  mySide = side;
  document.getElementById('sideModal').classList.add('hidden');
  stopEngine(); game.reset(); fenHistory = []; lastMove = null; selectedSq = null; legalTargets = [];
  currentOpening = 'Posisi Awal'; latestMate = null;
  updateMateBanner(null, 'w'); updateOpeningLabel();
  renderBoard(); checkTurnState();
}

function setStatus(text, mode, tag) {
  document.getElementById('statusText').textContent = text;
  document.getElementById('statusDot').className = 'dot-ind ' + (mode || '');
  if (tag) document.getElementById('engineTag').textContent = tag;
}

function checkTurnState() {
  if (game.game_over()) {
    updateMateBanner(null, 'w');
    setStatus(game.in_checkmate() ? "SKAKMAT!" : "Permainan Remis", "", "Selesai");
    return;
  }
  if (game.turn() === mySide) {
    triggerMyTurn();
  } else {
    setStatus(`Giliran Musuh (${mySide === 'w' ? 'Hitam' : 'Putih'})`, "opp", "Menunggu");
    // Cek cepat di latar belakang apakah ada skakmat pasti
    if (sfReady && window.Native) {
      engineMode = 'eval';
      evalTurn = game.turn();
      window.Native.send(`position fen ${game.fen()}`);
      window.Native.send("go movetime 450");
    }
  }
}

function triggerMyTurn() {
  const gen = ++searchGen, bookMoves = lookupBook(game);
  if (bookMoves.length > 0) {
    setStatus("Giliran Kamu — Opening GM...", "book", "Opening Book");
    const chosen = pickRandomBookMove(bookMoves);
    setTimeout(() => {
      if (gen === searchGen && game.turn() === mySide) executeMove(chosen, "Opening GM", true);
    }, 300);
  } else {
    setStatus("Giliran Kamu — Stockfish 19...", "my", "SF 19 Aktif");
    if (sfReady && window.Native) {
      engineMode = 'play';
      evalTurn = game.turn();
      window.Native.send(`position fen ${game.fen()}`);
      window.Native.send("go movetime 900");
    }
  }
}

// --- ANIMASI SLIDING BIDAK ---
function sqToGridPos(sqName) {
  const file = sqName.charCodeAt(0) - 97;
  const rank = 8 - parseInt(sqName[1], 10);
  const flipped = (mySide === 'b');
  return { col: flipped ? 7 - file : file, row: flipped ? 7 - rank : rank };
}

function animateSlide(fromSq, toSq, pieceCode, onDone) {
  const boardEl = document.getElementById('board');
  const fromPos = sqToGridPos(fromSq), toPos = sqToGridPos(toSq);
  const cellPx = boardEl.clientWidth / 8;

  const floater = document.createElement('div');
  floater.className = 'anim-piece';
  floater.style.left = (fromPos.col * 12.5) + '%';
  floater.style.top = (fromPos.row * 12.5) + '%';
  floater.innerHTML = SVGS[pieceCode];
  boardEl.appendChild(floater);

  void floater.offsetWidth; // paksa reflow agar transisi berjalan
  const dx = (toPos.col - fromPos.col) * cellPx;
  const dy = (toPos.row - fromPos.row) * cellPx;
  floater.style.transform = `translate(${dx}px, ${dy}px)`;

  let finished = false;
  const cleanup = () => {
    if (finished) return;
    finished = true;
    floater.remove();
    if (onDone) onDone();
  };
  floater.addEventListener('transitionend', cleanup, { once: true });
  setTimeout(cleanup, 250);
}

function executeMove(moveObj, label, withAnim = true) {
  const movingPiece = game.get(moveObj.from);
  const prev = game.fen();
  const m = game.move(moveObj);
  if (!m) return false;

  fenHistory.push({ fen: prev, opening: currentOpening });
  lastMove = m; selectedSq = null; legalTargets = [];
  updateOpeningLabel();
  if (label) document.getElementById('engineTag').textContent = label;

  if (withAnim && movingPiece) {
    renderBoard(m.to);
    animateSlide(m.from, m.to, movingPiece.color + movingPiece.type, () => {
      renderBoard();
      checkTurnState();
    });
  } else {
    renderBoard();
    checkTurnState();
  }
  return true;
}

// --- UNDO & SKIP ---
function undoStep() {
  stopEngine();
  if (fenHistory.length === 0) return;
  const snap = fenHistory.pop();
  game.load(snap.fen);
  currentOpening = snap.opening;
  lastMove = null; selectedSq = null; legalTargets = [];
  updateMateBanner(null, 'w'); updateOpeningLabel();
  renderBoard();
  if (game.turn() === mySide) setStatus("Undo — Giliran kamu (Skip utk SF jalan)", "book", "Paused");
  else setStatus(`Undo — Gerakkan ulang Musuh (${mySide === 'w' ? 'Hitam' : 'Putih'})`, "opp", "Menunggu");
}

function skipTurn() {
  stopEngine();
  const cur = game.fen(), parts = cur.split(' ');
  parts[1] = (parts[1] === 'w') ? 'b' : 'w';
  parts[3] = '-';
  const nextFen = parts.join(' ');
  if (!(new Chess()).load(nextFen)) { setStatus("Tidak bisa Skip saat Skak!", "book", "Skak"); return; }
  fenHistory.push({ fen: cur, opening: currentOpening });
  game.load(nextFen); selectedSq = null; legalTargets = [];
  renderBoard(); checkTurnState();
}

// --- PAPAN & SENTUHAN / DRAG JARI ---
function renderBoard(hideSq = null) {
  const boardEl = document.getElementById('board');
  boardEl.innerHTML = '';
  const b = game.board(), files = 'abcdefgh', flipped = (mySide === 'b');
  for (let i = 0; i < 64; i++) {
    const r = flipped ? 7 - Math.floor(i / 8) : Math.floor(i / 8);
    const f = flipped ? 7 - (i % 8) : (i % 8);
    const sqName = files[f] + (8 - r);
    const sq = document.createElement('div');
    sq.className = `sq ${(r + f) % 2 === 0 ? 'light' : 'dark'}`;
    sq.dataset.sq = sqName;
    if (selectedSq === sqName) sq.classList.add('selected');
    if (lastMove && (lastMove.from === sqName || lastMove.to === sqName)) sq.classList.add('last');
    if (i % 8 === 0) { const rk = document.createElement('span'); rk.className = 'coord rank'; rk.textContent = 8 - r; sq.appendChild(rk); }
    if (Math.floor(i / 8) === 7) { const fl = document.createElement('span'); fl.className = 'coord file'; fl.textContent = files[f]; sq.appendChild(fl); }
    const piece = b[r][f];
    if (piece) {
      const w = document.createElement('div');
      w.className = 'piece' + (hideSq === sqName ? ' hidden-src' : '');
      w.innerHTML = SVGS[piece.color + piece.type];
      sq.appendChild(w);
    }
    if (legalTargets.includes(sqName)) {
      const d = document.createElement('div');
      d.className = piece ? 'hint capture' : 'hint';
      sq.appendChild(d);
    }
    boardEl.appendChild(sq);
  }
}

function getSqFromPoint(x, y) {
  const rect = document.getElementById('board').getBoundingClientRect();
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  const col = Math.floor(((x - rect.left) / rect.width) * 8);
  const row = Math.floor(((y - rect.top) / rect.height) * 8);
  const flipped = (mySide === 'b');
  const f = flipped ? 7 - col : col;
  const r = flipped ? 7 - row : row;
  return 'abcdefgh'[f] + (8 - r);
}

const boardNode = document.getElementById('board');
boardNode.addEventListener('pointerdown', (e) => {
  if (engineMode === 'play') return;
  const sq = getSqFromPoint(e.clientX, e.clientY);
  if (!sq) return;

  if (selectedSq && selectedSq !== sq && legalTargets.includes(sq)) {
    executeMove({ from: selectedSq, to: sq, promotion: 'q' }, "Manual", true);
    return;
  }

  const p = game.get(sq);
  if (p && p.color === game.turn()) {
    selectedSq = sq;
    legalTargets = game.moves({ square: sq, verbose: true }).map(m => m.to);
    renderBoard();

    const ghost = document.createElement('div');
    ghost.className = 'drag-piece';
    ghost.innerHTML = SVGS[p.color + p.type];
    ghost.style.left = e.clientX + 'px';
    ghost.style.top = e.clientY + 'px';
    document.body.appendChild(ghost);

    const srcEl = boardNode.querySelector(`[data-sq="${sq}"] .piece`);
    if (srcEl) srcEl.classList.add('hidden-src');

    dragState = { from: sq, ghost, startX: e.clientX, startY: e.clientY, moved: false };
    boardNode.setPointerCapture(e.pointerId);
  } else {
    selectedSq = null; legalTargets = []; renderBoard();
  }
});

boardNode.addEventListener('pointermove', (e) => {
  if (!dragState) return;
  if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 6) dragState.moved = true;
  dragState.ghost.style.left = e.clientX + 'px';
  dragState.ghost.style.top = e.clientY + 'px';
});

boardNode.addEventListener('pointerup', (e) => {
  if (!dragState) return;
  const { from, ghost, moved } = dragState;
  ghost.remove();
  dragState = null;

  const targetSq = getSqFromPoint(e.clientX, e.clientY);
  if (moved && targetSq && targetSq !== from && legalTargets.includes(targetSq)) {
    // Langsung taruh tanpa slide ulang karena sudah digeser jari
    executeMove({ from, to: targetSq, promotion: 'q' }, "Manual", false);
  } else {
    renderBoard();
  }
});

fetch('book.bin')
  .then(r => r.arrayBuffer())
  .then(buf => { bookBuffer = buf; renderBoard(); initStockfish(); })
  .catch(() => { renderBoard(); initStockfish(); });
