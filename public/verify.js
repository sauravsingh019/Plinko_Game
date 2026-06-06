import {
  apiJson,
  buildReplayPoints,
  clamp,
  computeBoardMetrics,
  drawBoardFrame,
  formatHex,
  formatMoney,
  formatTime,
  setupCanvas
} from './shared.js';

const params = new URLSearchParams(window.location.search);

const els = {
  form: document.querySelector('#verifyForm'),
  roundId: document.querySelector('#roundId'),
  serverSeed: document.querySelector('#serverSeed'),
  clientSeed: document.querySelector('#clientSeed'),
  nonce: document.querySelector('#nonce'),
  dropColumn: document.querySelector('#dropColumn'),
  matchChip: document.querySelector('#matchChip'),
  binChip: document.querySelector('#binChip'),
  commitChip: document.querySelector('#commitChip'),
  combinedChip: document.querySelector('#combinedChip'),
  details: document.querySelector('#details'),
  trail: document.querySelector('#trail'),
  toast: document.querySelector('#toast'),
  canvas: document.querySelector('#replayCanvas'),
  shell: document.querySelector('#replayShell')
};

const ctx = setupCanvas(els.canvas);
let metrics = computeBoardMetrics(els.canvas);

const state = {
  data: null,
  points: [],
  currentPoint: null,
  progress: 1,
  replaying: false,
  storedRound: null
};

async function init() {
  const roundId = params.get('roundId') || '';
  els.roundId.value = roundId;
  const dropColumn = params.get('dropColumn');
  if (dropColumn !== null) {
    els.dropColumn.value = String(clamp(Number(dropColumn), 0, 12));
  } else {
    els.dropColumn.value = '6';
  }

  bind();
  requestAnimationFrame(loop);

  if (roundId) {
    toast('Fetching round details...');
    try {
      const round = await apiJson(`/api/rounds/${roundId}`);
      if (round) {
        state.storedRound = round;
        if (round.serverSeed) els.serverSeed.value = round.serverSeed;
        if (round.clientSeed) els.clientSeed.value = round.clientSeed;
        if (round.nonce) els.nonce.value = round.nonce;
        if (round.dropColumn !== null) els.dropColumn.value = String(round.dropColumn);
        
        await verify();
      }
    } catch (error) {
      toast(`Error loading round: ${error.message}`);
    }
  } else if (params.get('serverSeed') && params.get('clientSeed') && params.get('nonce')) {
    await verify();
  }
}

function bind() {
  window.addEventListener('resize', () => {
    setupCanvas(els.canvas);
    metrics = computeBoardMetrics(els.canvas);
    if (state.data) {
      state.points = buildReplayPoints(state.data.path || [], metrics, state.data.binIndex, state.data.inputs.dropColumn);
    }
  });

  els.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await verify();
  });

  if (params.get('serverSeed')) {
    els.serverSeed.value = params.get('serverSeed');
  }
  if (params.get('clientSeed')) {
    els.clientSeed.value = params.get('clientSeed');
  }
  if (params.get('nonce')) {
    els.nonce.value = params.get('nonce');
  }
}

async function verify() {
  const inputRoundId = els.roundId.value.trim();

  // If a new round ID is entered, try fetching its details first
  if (inputRoundId && (!state.storedRound || state.storedRound.id !== inputRoundId)) {
    try {
      const round = await apiJson(`/api/rounds/${inputRoundId}`);
      if (round) {
        state.storedRound = round;
        if (round.serverSeed) els.serverSeed.value = round.serverSeed;
        if (round.clientSeed) els.clientSeed.value = round.clientSeed;
        if (round.nonce) els.nonce.value = round.nonce;
        if (round.dropColumn !== null) els.dropColumn.value = String(round.dropColumn);
      }
    } catch (error) {
      toast(`Could not load round details: ${error.message}`);
    }
  } else if (!inputRoundId) {
    state.storedRound = null;
  }

  const risk = state.storedRound?.risk || params.get('risk') || 'medium';
  const qs = new URLSearchParams({
    serverSeed: els.serverSeed.value.trim(),
    clientSeed: els.clientSeed.value.trim(),
    nonce: els.nonce.value.trim(),
    dropColumn: els.dropColumn.value.trim(),
    roundId: inputRoundId,
    risk: risk
  });

  try {
    const data = await apiJson(`/api/verify?${qs.toString()}`);
    state.data = data;
    metrics = computeBoardMetrics(els.canvas);
    state.points = buildReplayPoints(data.path || [], metrics, data.binIndex, data.inputs.dropColumn);
    state.progress = 0;
    state.replaying = true;
    populate(data);
    
    // Update storedRound with actual verified details if present
    if (data.stored) {
      state.storedRound = data.stored;
    }

    toast(data.match ? 'Verification matched the stored round.' : 'Verification completed.');
  } catch (error) {
    toast(error.message);
  }
}

function populate(data) {
  const match = data.match;
  const verdict = match ? Object.values(match).every(Boolean) : null;
  els.matchChip.textContent = verdict === null ? 'no stored round' : verdict ? '✅ match' : '❌ mismatch';
  els.matchChip.className = verdict === null ? 'strong' : verdict ? 'pill good' : 'pill bad';
  els.binChip.textContent = String(data.binIndex);
  els.commitChip.textContent = data.commitHex;
  els.combinedChip.textContent = data.combinedSeed;

  els.details.innerHTML = '';
  const details = [
    ['Round ID', data.stored?.id || data.inputs.roundId || '—'],
    ['Status', data.stored?.status || 'computed only'],
    ['Risk level', data.stored?.risk || data.inputs.risk || 'medium'],
    ['Bin index', data.binIndex],
    ['Payout', `x${Number(data.payoutMultiplier || 0).toFixed(2)}`],
    ['Commit hash', data.commitHex],
    ['Combined seed', data.combinedSeed],
    ['Peg map hash', data.pegMapHash],
    ['Stored commit', data.stored?.commitHex || '—'],
    ['Stored revealed at', formatTime(data.stored?.revealedAt)]
  ];

  for (const [label, value] of details) {
    const item = document.createElement('article');
    item.className = 'list-item';
    item.innerHTML = `<header><strong>${label}</strong></header><div class="muted" style="font-family: var(--mono); word-break: break-all;">${String(value)}</div>`;
    els.details.appendChild(item);
  }

  els.trail.innerHTML = '';
  (data.path || []).slice(0, 12).forEach((step) => {
    const item = document.createElement('article');
    item.className = 'list-item';
    item.innerHTML = `
      <header>
        <strong>Row ${step.row}</strong>
        <span class="pill">${step.direction === 'L' ? 'Left' : 'Right'}</span>
      </header>
      <div class="muted">peg ${step.pegIndex} · bias ${step.bias.toFixed(6)} · roll ${step.roll.toFixed(6)}</div>
    `;
    els.trail.appendChild(item);
  });

  if (data.stored) {
    const result = document.createElement('article');
    result.className = 'list-item';
    result.innerHTML = `
      <header>
        <strong>Stored round</strong>
        <span class="pill ${verdict ? 'good' : 'bad'}">${verdict ? 'Verified' : 'Mismatch'}</span>
      </header>
      <div class="muted">bet ${formatMoney(data.stored.betCents || 0)} · payout x${Number(data.stored.payoutMultiplier || 0).toFixed(2)}</div>
    `;
    els.trail.prepend(result);
  }
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => els.toast.classList.remove('show'), 1800);
}

function loop(now) {
  if (!loop.last) {
    loop.last = now;
  }
  const elapsed = now - loop.last;
  loop.last = now;

  if (state.replaying && state.points.length > 1) {
    state.progress = Math.min(1, state.progress + elapsed / 1300);
    const index = Math.min(state.points.length - 2, Math.floor(state.progress * (state.points.length - 1)));
    const localT = (state.progress * (state.points.length - 1)) - index;
    const from = state.points[index];
    const to = state.points[index + 1];
    state.currentPoint = {
      x: from.x + (to.x - from.x) * localT,
      y: from.y + (to.y - from.y) * localT
    };
    if (state.progress >= 1) {
      state.replaying = false;
      state.currentPoint = state.points[state.points.length - 1];
    }
  }

  drawBoardFrame(ctx, metrics, {
    pathPoints: state.points,
    currentPoint: state.currentPoint,
    highlightBin: state.data?.binIndex ?? null,
    pulseBin: state.data?.binIndex ?? null,
    confetti: [],
    torch: false,
    showDebug: false,
    showTrail: true,
    nextStep: null,
    risk: state.data?.inputs?.risk || 'medium'
  });

  requestAnimationFrame(loop);
}

init();
