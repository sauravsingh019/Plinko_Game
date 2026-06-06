import {
  apiJson,
  buildReplayPoints,
  clamp,
  computeBoardMetrics,
  drawBoardFrame,
  easeInOutCubic,
  formatHex,
  formatMoney,
  loadPrefs,
  savePrefs,
  setupCanvas
} from './shared.js';

const paytables = {
  low: [2.5, 1.8, 1.4, 1.2, 1.1, 1.0, 0.9, 1.0, 1.1, 1.2, 1.4, 1.8, 2.5],
  medium: [7, 4, 2, 1.5, 1.2, 1.05, 0.9, 1.05, 1.2, 1.5, 2, 4, 7],
  high: [29, 10, 4, 1.5, 0.8, 0.3, 0.2, 0.3, 0.8, 1.5, 4, 10, 29]
};
const paytable = paytables.medium;

const els = {
  canvas: document.querySelector('#boardCanvas'),
  shell: document.querySelector('#boardShell'),
  dropRange: document.querySelector('#dropRange'),
  dropValue: document.querySelector('#dropValue'),
  betInput: document.querySelector('#betInput'),
  seedInput: document.querySelector('#seedInput'),
  dropBtn: document.querySelector('#dropBtn'),
  muteBtn: document.querySelector('#muteBtn'),
  tiltBtn: document.querySelector('#tiltBtn'),
  commitChip: document.querySelector('#commitChip'),
  roundChip: document.querySelector('#roundChip'),
  binChip: document.querySelector('#binChip'),
  payoutChip: document.querySelector('#payoutChip'),
  recentRounds: document.querySelector('#recentRounds'),
  paytable: document.querySelector('#paytable'),
  statusText: document.querySelector('#statusText'),
  toast: document.querySelector('#toast'),
  revealChip: document.querySelector('#revealChip'),
  permalinks: document.querySelector('#permalinks'),
  hiddenSeed: document.querySelector('#hiddenSeed'),
  riskSelect: document.querySelector('#riskSelect'),
  walletBalance: document.querySelector('#walletBalance'),
  statBets: document.querySelector('#statBets'),
  statStreak: document.querySelector('#statStreak'),
  statProfit: document.querySelector('#statProfit'),
  statWon: document.querySelector('#statWon'),
  resetWalletBtn: document.querySelector('#resetWalletBtn'),
  rotateSeedBtn: document.querySelector('#rotateSeedBtn'),
  nextCommitDisplay: document.querySelector('#nextCommitDisplay'),
  nextNonceDisplay: document.querySelector('#nextNonceDisplay'),
  revealAlertBox: document.querySelector('#revealAlertBox'),
  prevRevealedSeed: document.querySelector('#prevRevealedSeed'),
  autoBtn: document.querySelector('#autoBtn'),
  betHalfBtn: document.querySelector('#betHalfBtn'),
  betDoubleBtn: document.querySelector('#betDoubleBtn'),
  betMaxBtn: document.querySelector('#betMaxBtn'),
  speedSelect: document.querySelector('#speedSelect'),
  openVerifierBtn: document.querySelector('#openVerifierBtn'),
  verifierModal: document.querySelector('#verifierModal'),
  closeVerifierBtn: document.querySelector('#closeVerifierBtn'),
  verifyForm: document.querySelector('#verifyForm'),
  vRoundId: document.querySelector('#vRoundId'),
  vServerSeed: document.querySelector('#vServerSeed'),
  vClientSeed: document.querySelector('#vClientSeed'),
  vNonce: document.querySelector('#vNonce'),
  vDropColumn: document.querySelector('#vDropColumn'),
  vMatchChip: document.querySelector('#vMatchChip'),
  vBinChip: document.querySelector('#vBinChip'),
  vCanvas: document.querySelector('#vCanvas'),
  vDetailsList: document.querySelector('#vDetailsList')
};

const state = {
  running: false,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  tilt: false,
  mute: false,
  torchPending: false,
  torchActive: false,
  dropColumn: 6,
  betCents: 100,
  clientSeed: '',
  commitHex: '',
  roundId: '',
  nonce: '',
  serverSeed: '',
  path: [],
  binIndex: null,
  payoutMultiplier: null,
  animation: null,
  confetti: [],
  pulseBin: null,
  currentPoint: null,
  replayPoints: [],
  nextStep: null,
  recentRounds: [],
  showDebug: false,
  typedBuffer: '',
  audioContext: null,
  history: [],
  goldenBall: false,
  goldenBallPending: false,
  risk: 'medium',
  balanceCents: 10000,
  statBets: 0,
  statStreak: 0,
  statWonCents: 0,
  statProfitCents: 0,
  autoDrop: false,
  ripples: [],
  speedMode: 'normal'
};

const vState = {
  active: false,
  data: null,
  points: [],
  currentPoint: null,
  progress: 1,
  replaying: false,
  storedRound: null,
  ctx: null,
  metrics: null
};

const ctx = setupCanvas(els.canvas);
let metrics = computeBoardMetrics(els.canvas);

function init() {
  const prefs = loadPrefs();
  state.dropColumn = clamp(Number(prefs.dropColumn ?? 6), 0, 12);
  state.betCents = clamp(Number(prefs.betCents ?? 100), 0, 1_000_000);
  state.mute = Boolean(prefs.mute);
  state.tilt = Boolean(prefs.tilt);
  state.clientSeed = prefs.clientSeed || `guest-${crypto.randomUUID().slice(0, 8)}`;
  state.history = prefs.history || [];
  state.goldenBallPending = state.history.length === 3 && state.history.every((b) => b === 6);

  state.risk = prefs.risk || 'medium';
  state.speedMode = prefs.speedMode || 'normal';
  state.balanceCents = prefs.balanceCents !== undefined ? Number(prefs.balanceCents) : 10000;
  state.statBets = Number(prefs.statBets || 0);
  state.statStreak = Number(prefs.statStreak || 0);
  state.statWonCents = Number(prefs.statWonCents || 0);
  state.statProfitCents = Number(prefs.statProfitCents || 0);

  els.dropRange.value = String(state.dropColumn);
  els.dropValue.textContent = String(state.dropColumn);
  els.betInput.value = String(state.betCents);
  els.seedInput.value = state.clientSeed;
  els.muteBtn.textContent = state.mute ? 'Sound Off' : 'Sound On';
  els.tiltBtn.setAttribute('aria-pressed', String(state.tilt));
  els.shell.dataset.tilt = state.tilt ? 'on' : 'off';
  if (els.riskSelect) els.riskSelect.value = state.risk;
  if (els.speedSelect) els.speedSelect.value = state.speedMode;

  renderPaytable();
  renderStats();
  bindEvents();
  refreshRecentRounds();
  updateStatus('Ready to drop.');
  logEvent('Plinko Lab initialized. Ready to drop!', 'success');
  if (state.goldenBallPending) {
    logEvent('✨ Golden Ball drop is ARMED! ✨', 'accent');
  }
  if (els.vCanvas) {
    vState.ctx = setupCanvas(els.vCanvas);
    vState.metrics = computeBoardMetrics(els.vCanvas);
  }
  preCommitRound();
  requestAnimationFrame(loop);
}

function renderStats() {
  if (els.walletBalance) els.walletBalance.textContent = formatMoney(state.balanceCents);
  if (els.statBets) els.statBets.textContent = String(state.statBets);
  if (els.statStreak) els.statStreak.textContent = String(state.statStreak);
  
  if (els.statProfit) {
    const prefix = state.statProfitCents >= 0 ? '+' : '';
    els.statProfit.textContent = `${prefix}${formatMoney(state.statProfitCents)}`;
    if (state.statProfitCents > 0) els.statProfit.style.color = 'var(--good)';
    else if (state.statProfitCents < 0) els.statProfit.style.color = 'var(--bad)';
    else els.statProfit.style.color = 'var(--text)';
  }
  
  if (els.statWon) els.statWon.textContent = formatMoney(state.statWonCents);
}

function bindEvents() {
  window.addEventListener('resize', () => {
    setupCanvas(els.canvas);
    metrics = computeBoardMetrics(els.canvas);
    if (els.vCanvas) {
      vState.ctx = setupCanvas(els.vCanvas);
      vState.metrics = computeBoardMetrics(els.vCanvas);
      if (vState.data) {
        vState.points = buildReplayPoints(vState.data.path || [], vState.metrics, vState.data.binIndex, vState.data.inputs.dropColumn);
      }
    }
  });

  els.dropRange.addEventListener('input', () => {
    state.dropColumn = Number(els.dropRange.value);
    els.dropValue.textContent = String(state.dropColumn);
    persistPrefs();
  });

  els.betInput.addEventListener('input', () => {
    state.betCents = clamp(Number(els.betInput.value || 0), 0, 1_000_000);
    persistPrefs();
  });

  els.betHalfBtn.addEventListener('click', () => {
    state.betCents = clamp(Math.floor(state.betCents / 2), 0, 1_000_000);
    els.betInput.value = String(state.betCents);
    persistPrefs();
    logEvent(`Bet halved to ${state.betCents} cents.`);
  });

  els.betDoubleBtn.addEventListener('click', () => {
    state.betCents = clamp(state.betCents * 2, 0, Math.min(state.balanceCents, 1_000_000));
    els.betInput.value = String(state.betCents);
    persistPrefs();
    logEvent(`Bet doubled to ${state.betCents} cents.`);
  });

  els.betMaxBtn.addEventListener('click', () => {
    state.betCents = clamp(state.balanceCents, 0, 1_000_000);
    els.betInput.value = String(state.betCents);
    persistPrefs();
    logEvent(`Bet set to max: ${state.betCents} cents.`);
  });

  els.seedInput.addEventListener('input', () => {
    state.clientSeed = els.seedInput.value.trim();
    persistPrefs();
  });

  els.dropBtn.addEventListener('click', () => {
    if (state.autoDrop) {
      disableAutoDrop();
    }
    dropBall();
  });

  els.autoBtn.addEventListener('click', () => {
    state.autoDrop = !state.autoDrop;
    els.autoBtn.setAttribute('aria-pressed', String(state.autoDrop));
    els.autoBtn.textContent = state.autoDrop ? 'Auto Drop: On' : 'Auto Drop: Off';
    els.autoBtn.classList.toggle('active', state.autoDrop);
    logEvent(state.autoDrop ? 'Auto Drop enabled.' : 'Auto Drop disabled.', 'accent');
    if (state.autoDrop && !state.running) {
      dropBall();
    }
  });

  els.muteBtn.addEventListener('click', () => {
    state.mute = !state.mute;
    els.muteBtn.textContent = state.mute ? 'Sound Off' : 'Sound On';
    persistPrefs();
    toast(state.mute ? 'Sound muted.' : 'Sound unmuted.');
    logEvent(state.mute ? 'Sound muted.' : 'Sound unmuted.', 'accent');
    if (state.mute) {
      stopSynthwaveLoop();
    } else {
      startSynthwaveLoop();
    }
  });

  els.tiltBtn.addEventListener('click', () => {
    state.tilt = !state.tilt;
    els.shell.dataset.tilt = state.tilt ? 'on' : 'off';
    els.tiltBtn.setAttribute('aria-pressed', String(state.tilt));
    persistPrefs();
    toast(state.tilt ? 'Tilt mode enabled.' : 'Tilt mode disabled.');
    logEvent(state.tilt ? 'Tilt mode enabled. Vintage arcade wobble active.' : 'Tilt mode disabled.', 'accent');
  });

  window.addEventListener('keydown', (event) => {
    const isTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

    if (!isTyping && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      state.dropColumn = clamp(state.dropColumn + (event.key === 'ArrowLeft' ? -1 : 1), 0, 12);
      els.dropRange.value = String(state.dropColumn);
      els.dropValue.textContent = String(state.dropColumn);
      persistPrefs();
    }

    if (event.key === ' ') {
      event.preventDefault();
      if (!state.running) {
        dropBall();
      }
    }

    if (event.key.length === 1) {
      captureSecret(event.key.toLowerCase());
    }

    if (!isTyping && (event.key === 't' || event.key === 'T')) {
      state.tilt = !state.tilt;
      els.shell.dataset.tilt = state.tilt ? 'on' : 'off';
      els.tiltBtn.setAttribute('aria-pressed', String(state.tilt));
      persistPrefs();
      toast(state.tilt ? 'Tilt mode enabled.' : 'Tilt mode disabled.');
    }

    if (!isTyping && (event.key === 'g' || event.key === 'G')) {
      state.showDebug = !state.showDebug;
      toast(state.showDebug ? 'Debug grid enabled.' : 'Debug grid hidden.');
      logEvent(state.showDebug ? 'Debug grid enabled. Overlaying peg stats.' : 'Debug grid hidden.', 'accent');
    }
  });

  const csvBtn = document.querySelector('#csvBtn');
  if (csvBtn) {
    csvBtn.addEventListener('click', () => {
      downloadCsv();
    });
  }

  if (els.riskSelect) {
    els.riskSelect.addEventListener('change', () => {
      state.risk = els.riskSelect.value;
      renderPaytable();
      persistPrefs();
      logEvent(`Risk level changed to: ${state.risk.toUpperCase()}`, 'accent');
    });
  }

  if (els.speedSelect) {
    els.speedSelect.addEventListener('change', () => {
      state.speedMode = els.speedSelect.value;
      persistPrefs();
      logEvent(`Drop speed adjusted to: ${state.speedMode.toUpperCase()}`, 'accent');
    });
  }

  if (els.resetWalletBtn) {
    els.resetWalletBtn.addEventListener('click', () => {
      state.balanceCents = 10000;
      state.statBets = 0;
      state.statStreak = 0;
      state.statWonCents = 0;
      state.statProfitCents = 0;
      renderStats();
      persistPrefs();
      toast('Wallet balance reset.');
      logEvent('Play Wallet balance reset to $100.00.', 'success');
    });
  }

  if (els.rotateSeedBtn) {
    els.rotateSeedBtn.addEventListener('click', async () => {
      if (els.rotateSeedBtn.disabled) return;
      els.rotateSeedBtn.disabled = true;
      try {
        logEvent('Rotating seeds manually...', 'info');
        const reveal = await apiJson(`/api/rounds/${state.roundId}/reveal`, { method: 'POST', body: '{}' });
        
        if (els.revealAlertBox && els.prevRevealedSeed) {
          els.prevRevealedSeed.textContent = reveal.serverSeed;
          els.revealAlertBox.style.display = 'block';
        }
        
        logEvent(`Previous Server Seed revealed: ${reveal.serverSeed}`, 'success');
        await preCommitRound();
        toast('Seeds rotated.');
      } catch (err) {
        logEvent(`Seed rotation failed: ${err.message}`, 'error');
        toast(`Rotation failed: ${err.message}`);
      } finally {
        els.rotateSeedBtn.disabled = false;
      }
    });
  }

  // Tab switching logic
  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      tabBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.tab-content').forEach((content) => {
        if (content.id === targetTab) {
          content.classList.remove('hidden');
        } else {
          content.classList.add('hidden');
        }
      });
    });
  });

  // Verifier Modal bindings
  if (els.openVerifierBtn) {
    els.openVerifierBtn.addEventListener('click', () => {
      openVerifierModal();
    });
  }

  if (els.closeVerifierBtn) {
    els.closeVerifierBtn.addEventListener('click', () => {
      closeVerifierModal();
    });
  }

  if (els.verifierModal) {
    els.verifierModal.addEventListener('click', (e) => {
      if (e.target === els.verifierModal) {
        closeVerifierModal();
      }
    });
  }

  if (els.verifyForm) {
    els.verifyForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await verifyRound();
    });
  }

  if (els.recentRounds) {
    els.recentRounds.addEventListener('click', (event) => {
      const anchor = event.target.closest('a');
      if (anchor && anchor.getAttribute('href') && anchor.getAttribute('href').startsWith('/verify')) {
        event.preventDefault();
        const url = new URL(anchor.href, window.location.origin);
        const roundId = url.searchParams.get('roundId');
        openVerifierModal(roundId);
      }
    });
  }

  if (els.permalinks) {
    els.permalinks.addEventListener('click', (event) => {
      const anchor = event.target.closest('a');
      if (anchor && anchor.getAttribute('href') && anchor.getAttribute('href').startsWith('/verify')) {
        event.preventDefault();
        const url = new URL(anchor.href, window.location.origin);
        const roundId = url.searchParams.get('roundId');
        openVerifierModal(roundId);
      }
    });
  }
}

function captureSecret(letter) {
  state.typedBuffer = `${state.typedBuffer}${letter}`.slice(-16);
  if (state.typedBuffer.includes('open sesame')) {
    state.typedBuffer = '';
    state.torchPending = true;
    document.documentElement.dataset.theme = 'torch';
    toast('Secret theme armed for the next round.');
    logEvent('Secret theme "open sesame" armed for the next round!', 'accent');
  }
}

function persistPrefs() {
  savePrefs({
    dropColumn: state.dropColumn,
    betCents: state.betCents,
    clientSeed: state.clientSeed,
    mute: state.mute,
    tilt: state.tilt,
    history: state.history,
    risk: state.risk,
    speedMode: state.speedMode,
    balanceCents: state.balanceCents,
    statBets: state.statBets,
    statStreak: state.statStreak,
    statWonCents: state.statWonCents,
    statProfitCents: state.statProfitCents
  });
}

function renderPaytable() {
  els.paytable.innerHTML = '';
  const table = paytables[state.risk] || paytables.medium;
  table.forEach((multiplier, bin) => {
    const item = document.createElement('div');
    item.className = 'row';
    let styleAttr = '';
    if (multiplier >= 4) styleAttr = 'style="color: var(--accent);"';
    else if (multiplier < 1) styleAttr = 'style="color: var(--muted);"';
    item.innerHTML = `<span>Bin ${bin}</span><strong ${styleAttr}>x${multiplier.toFixed(2)}</strong>`;
    els.paytable.appendChild(item);
  });
}

async function refreshRecentRounds() {
  try {
    const payload = await apiJson('/api/rounds?limit=8');
    state.recentRounds = payload.rounds || [];
    renderRecentRounds();
  } catch (error) {
    console.error(error);
  }
}

function renderRecentRounds() {
  els.recentRounds.innerHTML = '';
  if (!state.recentRounds.length) {
    els.recentRounds.innerHTML = '<p class="muted">No rounds yet. Hit Drop to start the first commit-reveal cycle.</p>';
    return;
  }

  for (const round of state.recentRounds) {
    const item = document.createElement('article');
    item.className = 'list-item';
    const statusClass = round.status === 'REVEALED' ? 'good' : 'pill';
    item.innerHTML = `
      <header>
        <strong>${round.id.slice(0, 8)}</strong>
        <span class="pill ${statusClass}">${round.status}</span>
      </header>
      <div class="muted">bin ${round.binIndex ?? '—'} · bet ${formatMoney(round.betCents ?? 0)} · payout x${Number(round.payoutMultiplier || 0).toFixed(2)}</div>
      <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">
        <code>${formatHex(round.commitHex, 18)}</code>
        <a class="pill" href="/verify?roundId=${encodeURIComponent(round.id)}">Verify</a>
      </div>
    `;
    els.recentRounds.appendChild(item);
  }
}

function updateStatus(message) {
  els.statusText.textContent = message;
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => els.toast.classList.remove('show'), 1800);
}

function ensureAudio() {
  if (state.audioContext || state.mute) {
    return state.audioContext;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    return null;
  }
  state.audioContext = new AudioContextClass();
  return state.audioContext;
}

function playTone({ frequency, duration, type = 'sine', gain = 0.08 }) {
  const audio = ensureAudio();
  if (!audio || state.mute) {
    return;
  }
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  envelope.gain.value = gain;
  oscillator.connect(envelope);
  envelope.connect(audio.destination);
  const now = audio.currentTime;
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(gain, now + 0.01);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}

function playTick() {
  const audio = ensureAudio();
  if (!audio || state.mute) return;

  const now = audio.currentTime;
  
  // Tone generator with pitch sweep
  const osc = audio.createOscillator();
  const gainNode = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1000, now);
  osc.frequency.exponentialRampToValueAtTime(300, now + 0.04);
  
  gainNode.gain.setValueAtTime(0.04, now);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
  
  osc.connect(gainNode);
  gainNode.connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.05);

  // Noise click (physical metallic pop)
  const bufferSize = audio.sampleRate * 0.005; // 5ms of noise
  const buffer = audio.createBuffer(1, bufferSize, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  const noiseSource = audio.createBufferSource();
  noiseSource.buffer = buffer;
  
  const filter = audio.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(3000, now);
  
  const noiseGain = audio.createGain();
  noiseGain.gain.setValueAtTime(0.015, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.005);
  
  noiseSource.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(audio.destination);
  noiseSource.start(now);
}

function playLanding() {
  const audio = ensureAudio();
  if (!audio || state.mute) return;
  
  const now = audio.currentTime;
  
  // Upward retro synth arpeggio sweep
  const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50]; // C4 arpeggio
  notes.forEach((freq, idx) => {
    const osc = audio.createOscillator();
    const gainNode = audio.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.05);
    
    gainNode.gain.setValueAtTime(0.05, now + idx * 0.05);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + 0.12);
    
    osc.connect(gainNode);
    gainNode.connect(audio.destination);
    osc.start(now + idx * 0.05);
    osc.stop(now + idx * 0.05 + 0.15);
  });
}

async function preCommitRound() {
  try {
    const commit = await apiJson('/api/rounds/commit', { method: 'POST', body: '{}' });
    state.roundId = commit.roundId;
    state.commitHex = commit.commitHex;
    state.nonce = commit.nonce;
    state.serverSeed = '';
    
    if (els.commitChip) els.commitChip.textContent = commit.commitHex;
    if (els.roundChip) els.roundChip.textContent = commit.roundId;
    if (els.nextCommitDisplay) els.nextCommitDisplay.textContent = commit.commitHex;
    if (els.nextNonceDisplay) els.nextNonceDisplay.textContent = commit.nonce;
    
    logEvent(`Pre-committed Server Seed for next round. Commit Hash: ${commit.commitHex.slice(0, 18)}…`, 'accent');
  } catch (err) {
    logEvent(`Failed to pre-commit next round: ${err.message}`, 'error');
  }
}

let synthLoopId = null;
function startSynthwaveLoop() {
  const audio = ensureAudio();
  if (!audio || state.mute) return;
  if (synthLoopId) return;

  const tempo = 120;
  const noteLength = 60 / tempo / 2; // eighth notes
  const scale = [
    110.00, 110.00, 220.00, 110.00,
    130.81, 130.81, 261.63, 130.81,
    98.00, 98.00, 196.00, 98.00,
    146.83, 146.83, 293.66, 146.83
  ];

  let step = 0;

  function playStep() {
    if (state.mute || !state.audioContext) {
      synthLoopId = setTimeout(playStep, noteLength * 1000);
      return;
    }

    const now = audio.currentTime;
    const freq = scale[step % scale.length];

    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(80, now + 0.18);

    gain.gain.setValueAtTime(0.015, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);

    osc.start(now);
    osc.stop(now + 0.22);

    if (step % 8 === 4) {
      playClapSnare(audio, now);
    }

    step += 1;
    synthLoopId = setTimeout(playStep, noteLength * 1000);
  }

  playStep();
}

function playClapSnare(audio, time) {
  const bufferSize = audio.sampleRate * 0.1;
  const buffer = audio.createBuffer(1, bufferSize, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  const source = audio.createBufferSource();
  source.buffer = buffer;

  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1100, time);

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.01, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  source.start(time);
}

function stopSynthwaveLoop() {
  if (synthLoopId) {
    clearTimeout(synthLoopId);
    synthLoopId = null;
  }
}

function logEvent(message, type = 'info') {
  const logEl = document.querySelector('#sessionLog');
  if (!logEl) return;

  const placeholder = logEl.querySelector('.placeholder-msg');
  if (placeholder) {
    logEl.innerHTML = '';
  }

  const item = document.createElement('div');
  item.style.marginBottom = '6px';
  item.style.borderBottom = '1px dashed rgba(255, 255, 255, 0.04)';
  item.style.paddingBottom = '4px';

  const time = new Date().toLocaleTimeString([], { hour12: false });

  let color = 'var(--text)';
  if (type === 'success') color = 'var(--good)';
  if (type === 'error') color = 'var(--bad)';
  if (type === 'accent') color = 'var(--accent)';

  item.innerHTML = `<span class="muted">[${time}]</span> <span style="color: ${color};">${message}</span>`;
  logEl.appendChild(item);
  logEl.scrollTop = logEl.scrollHeight;
}

async function downloadCsv() {
  logEvent('Fetching complete round history for CSV export...', 'info');
  try {
    const payload = await apiJson('/api/rounds?limit=100');
    const rounds = payload.rounds || [];
    if (!rounds.length) {
      toast('No rounds in history to export.');
      logEvent('CSV Export failed: no rounds in history.', 'error');
      return;
    }

    const headers = [
      'Round ID',
      'Created At',
      'Status',
      'Nonce',
      'Commit Hex',
      'Server Seed (Revealed)',
      'Client Seed',
      'Combined Seed',
      'Peg Map Hash',
      'Drop Column',
      'Landing Bin',
      'Payout Multiplier',
      'Bet Cents'
    ];

    const csvRows = [headers.join(',')];

    for (const r of rounds) {
      let fullRound;
      try {
        fullRound = await apiJson(`/api/rounds/${r.id}`);
      } catch {
        fullRound = r;
      }

      const values = [
        fullRound.id,
        fullRound.createdAt,
        fullRound.status,
        fullRound.nonce,
        fullRound.commitHex,
        fullRound.serverSeed || 'hidden',
        fullRound.clientSeed || '',
        fullRound.combinedSeed || '',
        fullRound.pegMapHash || '',
        fullRound.dropColumn ?? '',
        fullRound.binIndex ?? '',
        fullRound.payoutMultiplier ?? '',
        fullRound.betCents ?? ''
      ];

      const sanitized = values.map((v) => {
        const s = String(v).replace(/"/g, '""');
        return s.includes(',') || s.includes('\n') || s.includes('"') ? `"${s}"` : s;
      });

      csvRows.push(sanitized.join(','));
    }

    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvRows.join('\n'));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', csvContent);
    downloadAnchor.setAttribute('download', `plinko_rounds_${Date.now()}.csv`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    document.body.removeChild(downloadAnchor);

    logEvent('Successfully exported history CSV!', 'success');
    toast('CSV Downloaded.');
  } catch (err) {
    logEvent(`CSV Export failed: ${err.message}`, 'error');
    toast(`Export failed: ${err.message}`);
  }
}

function confettiBurst(x, y, golden = false) {
  for (let i = 0; i < 36; i += 1) {
    const angle = (Math.PI * 2 * i) / 36;
    state.confetti.push({
      x,
      y,
      vx: Math.cos(angle) * (2.2 + Math.random() * 4.1),
      vy: Math.sin(angle) * (2.1 + Math.random() * 4.6) - 2,
      life: 1,
      spin: Math.random() * Math.PI,
      size: 4 + Math.random() * 5,
      color: golden
        ? ['#ffe082', '#ffd54f', '#ffca28', '#ffffff'][i % 4]
        : ['#f6b84b', '#74e0d7', '#f56f48', '#ffffff'][i % 4]
    });
  }
}

function disableAutoDrop() {
  state.autoDrop = false;
  if (els.autoBtn) {
    els.autoBtn.setAttribute('aria-pressed', 'false');
    els.autoBtn.textContent = 'Auto Drop: Off';
    els.autoBtn.classList.remove('active');
  }
}

async function dropBall() {
  if (state.running) {
    return;
  }

  ensureAudio();
  if (!state.mute) {
    startSynthwaveLoop();
  }

  if (state.balanceCents < state.betCents) {
    toast('Insufficient wallet balance. Click Reset!');
    logEvent('Drop failed: Insufficient balance.', 'error');
    disableAutoDrop();
    return;
  }

  state.running = true;
  state.goldenBall = state.goldenBallPending;

  state.balanceCents -= state.betCents;
  state.statBets += 1;
  state.statProfitCents -= state.betCents;
  renderStats();
  persistPrefs();

  logEvent(`Starting round. Bet: ${formatMoney(state.betCents)}, Column: ${state.dropColumn}, Client Seed: "${state.clientSeed}", Risk: ${state.risk.toUpperCase()}`);
  if (state.goldenBall) {
    logEvent('✨ GOLDEN BALL DROP IN PLAY! ✨', 'accent');
  }
  updateStatus('Launching ball...');
  try {
    if (els.rotateSeedBtn) els.rotateSeedBtn.disabled = true;
    if (els.revealAlertBox) els.revealAlertBox.style.display = 'none';

    const start = await apiJson(`/api/rounds/${state.roundId}/start`, {
      method: 'POST',
      body: JSON.stringify({
        clientSeed: state.clientSeed || 'guest',
        betCents: state.betCents,
        dropColumn: state.dropColumn,
        risk: state.risk
      })
    });
    logEvent(`POST /api/rounds/${state.roundId}/start -> combinedSeed derived, path simulated.`, 'accent');

    state.serverSeed = '';
    state.path = start.path || [];
    state.binIndex = start.binIndex;
    state.payoutMultiplier = start.payoutMultiplier;
    state.replayPoints = [];
    state.pulseBin = null;
    state.currentPoint = null;
    state.nextStep = null;
    state.torchActive = Boolean(state.torchPending);
    state.torchPending = false;
    if (state.torchActive) {
      document.documentElement.dataset.theme = 'torch';
    } else {
      document.documentElement.dataset.theme = '';
    }

    els.commitChip.textContent = state.commitHex;
    els.roundChip.textContent = state.roundId;
    els.binChip.textContent = String(start.binIndex);
    els.payoutChip.textContent = `x${Number(start.payoutMultiplier || 0).toFixed(2)}`;
    els.permalinks.innerHTML = `<a href="/verify?roundId=${encodeURIComponent(state.roundId)}">Verifier permalink</a>`;

    let duration = 120;
    if (state.speedMode === 'slow') duration = 240;
    else if (state.speedMode === 'fast') duration = 65;
    else if (state.speedMode === 'instant') duration = 1;

    metrics = computeBoardMetrics(els.canvas);
    state.replayPoints = buildReplayPoints(start.path || [], metrics, start.binIndex, start.dropColumn);
    state.animation = {
      startAt: performance.now(),
      states: state.replayPoints,
      segmentDuration: state.reducedMotion ? 1 : duration,
      lastTick: -1,
      onDone: finalizeRound
    };

    updateStatus(`Round ${state.roundId.slice(0, 8)} is live. Landing follows the deterministic path.`);
    persistPrefs();
  } catch (error) {
    updateStatus(`Unable to start round: ${error.message}`);
    logEvent(`Start round failed: ${error.message}`, 'error');
    toast(error.message);
    state.running = false;
    if (els.rotateSeedBtn) els.rotateSeedBtn.disabled = false;
  }
}


async function finalizeRound() {
  try {
    const reveal = await apiJson(`/api/rounds/${state.roundId}/reveal`, { method: 'POST', body: '{}' });
    state.serverSeed = reveal.serverSeed;
    els.revealChip.textContent = reveal.serverSeed;
    els.hiddenSeed.textContent = reveal.serverSeed;
    logEvent(`POST /api/rounds/${state.roundId}/reveal -> serverSeed revealed: ${reveal.serverSeed}`, 'accent');

    const payoutCents = Math.floor(state.betCents * state.payoutMultiplier);
    state.balanceCents += payoutCents;
    state.statWonCents += payoutCents;
    state.statProfitCents += payoutCents;
    if (state.payoutMultiplier > 1) {
      state.statStreak += 1;
    } else {
      state.statStreak = 0;
    }
    renderStats();

    updateStatus(`Round landed in bin ${state.binIndex} with payout x${Number(state.payoutMultiplier || 0).toFixed(2)}.`);
    logEvent(`Ball landed in Bin ${state.binIndex}! Payout: x${Number(state.payoutMultiplier || 0).toFixed(2)} (${formatMoney(payoutCents)})`, 'success');

    if (!state.mute) {
      playLanding();
    }
    confettiBurst(state.currentPoint?.x || metrics.centerX, state.currentPoint?.y || metrics.binY, state.goldenBall);

    // Update history for Golden Ball
    state.history.push(state.binIndex);
    if (state.history.length > 3) {
      state.history.shift();
    }
    state.goldenBallPending = state.history.length === 3 && state.history.every((b) => b === 6);
    if (state.goldenBallPending) {
      logEvent('✨ 3 center landings in a row! Next ball will be a GOLDEN BALL! ✨', 'accent');
    }

    await refreshRecentRounds();
    state.running = false;
    if (els.rotateSeedBtn) els.rotateSeedBtn.disabled = false;

    if (state.torchActive) {
      setTimeout(() => {
        document.documentElement.dataset.theme = '';
        state.torchActive = false;
      }, 1400);
    }

    await preCommitRound();
    if (state.autoDrop && !state.running) {
      setTimeout(() => {
        if (state.autoDrop && !state.running) {
          dropBall();
        }
      }, 650);
    }
  } catch (error) {
    updateStatus(`Reveal failed: ${error.message}`);
    logEvent(`Reveal failed: ${error.message}`, 'error');
    state.running = false;
    if (els.rotateSeedBtn) els.rotateSeedBtn.disabled = false;
    disableAutoDrop();
  }
}

function updateAnimation(now) {
  if (!state.animation) {
    return;
  }

  const { states, segmentDuration } = state.animation;
  const totalSegments = states.length - 1;
  const elapsed = state.reducedMotion ? segmentDuration * totalSegments : now - state.animation.startAt;
  const segmentIndex = Math.min(totalSegments - 1, Math.floor(elapsed / segmentDuration));
  const localT = clamp((elapsed - segmentIndex * segmentDuration) / segmentDuration, 0, 1);
  const eased = easeInOutCubic(localT);

  const from = states[segmentIndex];
  const to = states[segmentIndex + 1];
  state.currentPoint = {
    x: from ? from.x + (to.x - from.x) * eased : metrics.centerX,
    y: from ? from.y + (to.y - from.y) * eased : metrics.pegTopY
  };
  state.nextStep = state.path[Math.min(segmentIndex, state.path.length - 1)] || null;

  if (segmentIndex !== state.animation.lastTick && segmentIndex < state.path.length) {
    state.animation.lastTick = segmentIndex;
    playTick();
    const step = state.path[segmentIndex];
    
    // Spawn expandable collision peg ripple
    const r = step.row;
    const x_peg = metrics.centerX + (step.pegIndex - r / 2) * metrics.spacingX;
    const y_peg = metrics.pegTopY + r * metrics.rowSpacing;
    state.ripples.push({
      x: x_peg,
      y: y_peg,
      radius: 6,
      life: 1.0
    });

    logEvent(`Row ${step.row}: Peg ${step.pegIndex} (bias ${step.bias.toFixed(4)}) rolled ${step.roll.toFixed(4)} -> Go ${step.direction === 'L' ? 'Left' : 'Right'}`);
  }

  if (elapsed >= segmentDuration * totalSegments) {
    state.currentPoint = states[states.length - 1];
    state.pulseBin = state.binIndex;
    const finished = state.animation.onDone;
    state.animation = null;
    if (typeof finished === 'function') {
      finished();
    }
  }
}

function updateConfetti(delta) {
  const decay = delta / 1000;
  state.confetti = state.confetti.filter((particle) => {
    particle.x += particle.vx * decay * 60;
    particle.y += particle.vy * decay * 60;
    particle.vy += 0.07 * decay * 60;
    particle.spin += 0.12 * decay * 60;
    particle.life -= decay * 1.2;
    return particle.life > 0;
  });
}

function updateRipples(delta) {
  const decay = delta / 1000;
  state.ripples = state.ripples.filter((r) => {
    r.radius += 52 * decay;
    r.life -= 4.5 * decay;
    return r.life > 0;
  });
}

async function openVerifierModal(roundId = '') {
  vState.active = true;
  els.verifierModal.classList.remove('hidden');
  
  if (!vState.ctx && els.vCanvas) {
    vState.ctx = setupCanvas(els.vCanvas);
    vState.metrics = computeBoardMetrics(els.vCanvas);
  }
  
  if (roundId) {
    els.vRoundId.value = roundId;
    toast('Fetching round details...');
    try {
      const round = await apiJson(`/api/rounds/${roundId}`);
      if (round) {
        vState.storedRound = round;
        if (round.serverSeed) els.vServerSeed.value = round.serverSeed;
        if (round.clientSeed) els.vClientSeed.value = round.clientSeed;
        if (round.nonce) els.vNonce.value = round.nonce;
        if (round.dropColumn !== null) els.vDropColumn.value = String(round.dropColumn);
        
        await verifyRound();
      }
    } catch (error) {
      toast(`Error loading round: ${error.message}`);
    }
  } else {
    els.vRoundId.value = '';
    els.vClientSeed.value = state.clientSeed;
    els.vNonce.value = String(state.nonce || 0);
    els.vDropColumn.value = String(state.dropColumn);
    
    if (state.serverSeed) {
      els.vServerSeed.value = state.serverSeed;
      await verifyRound();
    } else {
      els.vServerSeed.value = '';
      els.vServerSeed.placeholder = 'Enter revealed server seed';
      vState.data = null;
      vState.points = [];
      vState.currentPoint = null;
      vState.replaying = false;
      if (vState.ctx && vState.metrics) {
        drawBoardFrame(vState.ctx, vState.metrics, {
          pathPoints: [],
          currentPoint: null,
          highlightBin: null,
          pulseBin: null,
          confetti: [],
          torch: false,
          showDebug: false,
          showTrail: true,
          nextStep: null,
          risk: 'medium'
        });
      }
      populateVerifierDetails(null);
    }
  }
}

function closeVerifierModal() {
  vState.active = false;
  vState.replaying = false;
  els.verifierModal.classList.add('hidden');
}

async function verifyRound() {
  const inputRoundId = els.vRoundId.value.trim();

  if (inputRoundId && (!vState.storedRound || vState.storedRound.id !== inputRoundId)) {
    try {
      const round = await apiJson(`/api/rounds/${inputRoundId}`);
      if (round) {
        vState.storedRound = round;
        if (round.serverSeed) els.vServerSeed.value = round.serverSeed;
        if (round.clientSeed) els.vClientSeed.value = round.clientSeed;
        if (round.nonce) els.vNonce.value = round.nonce;
        if (round.dropColumn !== null) els.vDropColumn.value = String(round.dropColumn);
      }
    } catch (error) {
      toast(`Could not load round details: ${error.message}`);
    }
  } else if (!inputRoundId) {
    vState.storedRound = null;
  }

  const serverSeedVal = els.vServerSeed.value.trim();
  const clientSeedVal = els.vClientSeed.value.trim();
  const nonceVal = els.vNonce.value.trim();
  const dropColumnVal = els.vDropColumn.value.trim();

  if (!serverSeedVal || !clientSeedVal || !nonceVal || !dropColumnVal) {
    toast('Please fill out all seed and drop column values.');
    return;
  }

  const risk = vState.storedRound?.risk || 'medium';
  const qs = new URLSearchParams({
    serverSeed: serverSeedVal,
    clientSeed: clientSeedVal,
    nonce: nonceVal,
    dropColumn: dropColumnVal,
    roundId: inputRoundId,
    risk: risk
  });

  try {
    const data = await apiJson(`/api/verify?${qs.toString()}`);
    vState.data = data;
    if (els.vCanvas) {
      vState.ctx = setupCanvas(els.vCanvas);
      vState.metrics = computeBoardMetrics(els.vCanvas);
      vState.points = buildReplayPoints(data.path || [], vState.metrics, data.binIndex, data.inputs.dropColumn);
    }
    vState.progress = 0;
    vState.replaying = true;
    populateVerifierDetails(data);
    
    if (data.stored) {
      vState.storedRound = data.stored;
    }

    toast(data.match ? 'Verification matched the stored round.' : 'Verification completed.');
  } catch (error) {
    toast(error.message);
  }
}

function populateVerifierDetails(data) {
  if (!data) {
    els.vMatchChip.textContent = 'waiting';
    els.vMatchChip.className = 'strong';
    els.vBinChip.textContent = '—';
    els.vDetailsList.innerHTML = '<p class="muted" style="text-align:center; padding: 20px 0;">Enter seeds and click Audit to verify.</p>';
    return;
  }
  
  const match = data.match;
  const verdict = match ? Object.values(match).every(Boolean) : null;
  els.vMatchChip.textContent = verdict === null ? 'no stored round' : verdict ? '✅ match' : '❌ mismatch';
  els.vMatchChip.className = verdict === null ? 'strong' : verdict ? 'pill good' : 'pill bad';
  els.vBinChip.textContent = String(data.binIndex);

  els.vDetailsList.innerHTML = '';
  const details = [
    ['Round ID', data.stored?.id || data.inputs.roundId || '—'],
    ['Status', data.stored?.status || 'computed only'],
    ['Risk level', data.stored?.risk || data.inputs.risk || 'medium'],
    ['Bin index', data.binIndex],
    ['Payout', `x${Number(data.payoutMultiplier || 0).toFixed(2)}`],
    ['Commit hash', formatHex(data.commitHex, 24)],
    ['Combined seed', formatHex(data.combinedSeed, 24)],
    ['Peg map hash', formatHex(data.pegMapHash, 24)]
  ];
  if (data.stored) {
    details.push(['Stored commit', formatHex(data.stored.commitHex, 24)]);
    details.push(['Stored revealed at', formatTime(data.stored.revealedAt)]);
  }

  for (const [label, value] of details) {
    const item = document.createElement('article');
    item.className = 'list-item';
    item.style.padding = '6px 10px';
    item.style.marginBottom = '6px';
    item.innerHTML = `<header style="margin-bottom:2px;"><strong style="font-size:0.72rem;">${label}</strong></header><div class="muted" style="font-family: var(--mono); font-size:0.72rem; word-break: break-all;">${String(value)}</div>`;
    els.vDetailsList.appendChild(item);
  }

  if (data.stored) {
    const result = document.createElement('article');
    result.className = 'list-item';
    result.style.padding = '6px 10px';
    result.style.marginBottom = '6px';
    result.style.border = verdict ? '1px solid rgba(109, 243, 138, 0.22)' : '1px solid rgba(255, 123, 136, 0.22)';
    result.style.background = verdict ? 'rgba(109, 243, 138, 0.05)' : 'rgba(255, 123, 136, 0.05)';
    result.innerHTML = `
      <header style="margin-bottom:2px;">
        <strong style="font-size:0.72rem; color: ${verdict ? 'var(--good)' : 'var(--bad)'};">${verdict ? 'Verified Match' : 'Mismatch Detected'}</strong>
      </header>
      <div class="muted" style="font-size:0.7rem;">
        The computed trail matches the historical database entry for this round.
      </div>
    `;
    els.vDetailsList.prepend(result);
  }
}

function loop(now) {
  if (!loop.last) {
    loop.last = now;
  }
  const delta = now - loop.last;
  loop.last = now;

  updateAnimation(now);
  updateConfetti(delta);
  updateRipples(delta);

  drawBoardFrame(ctx, metrics, {
    pathPoints: state.replayPoints.length ? state.replayPoints : [],
    currentPoint: state.currentPoint,
    pulseBin: state.pulseBin,
    highlightBin: state.binIndex,
    confetti: state.confetti,
    torch: state.torchActive,
    showDebug: state.showDebug,
    showTrail: state.showDebug,
    nextStep: state.nextStep,
    path: state.path,
    goldenBall: state.goldenBall,
    risk: state.risk,
    ripples: state.ripples
  });

  if (vState.active && vState.ctx && vState.metrics) {
    if (vState.replaying && vState.points.length > 1) {
      vState.progress = Math.min(1, vState.progress + delta / 1300);
      const index = Math.min(vState.points.length - 2, Math.floor(vState.progress * (vState.points.length - 1)));
      const localT = (vState.progress * (vState.points.length - 1)) - index;
      const from = vState.points[index];
      const to = vState.points[index + 1];
      vState.currentPoint = {
        x: from.x + (to.x - from.x) * localT,
        y: from.y + (to.y - from.y) * localT
      };
      if (vState.progress >= 1) {
        vState.replaying = false;
        vState.currentPoint = vState.points[vState.points.length - 1];
      }
    }

    drawBoardFrame(vState.ctx, vState.metrics, {
      pathPoints: vState.points,
      currentPoint: vState.currentPoint,
      highlightBin: vState.data?.binIndex ?? null,
      pulseBin: vState.data?.binIndex ?? null,
      confetti: [],
      torch: false,
      showDebug: false,
      showTrail: true,
      nextStep: null,
      risk: vState.data?.inputs?.risk || 'medium'
    });
  }

  requestAnimationFrame(loop);
}

init();
