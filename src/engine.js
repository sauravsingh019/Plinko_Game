import crypto from 'node:crypto';

export const ROWS = 12;
export const DEFAULT_DROP_COLUMN = 6;
export const PAYTABLES = {
  low: [2.5, 1.8, 1.4, 1.2, 1.1, 1.0, 0.9, 1.0, 1.1, 1.2, 1.4, 1.8, 2.5],
  medium: [7, 4, 2, 1.5, 1.2, 1.05, 0.9, 1.05, 1.2, 1.5, 2, 4, 7],
  high: [29, 10, 4, 1.5, 0.8, 0.3, 0.2, 0.3, 0.8, 1.5, 4, 10, 29]
};
export const PAYTABLE = PAYTABLES.medium;

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function round6(value) {
  return Number.parseFloat(Number(value).toFixed(6));
}

export function deriveCommitHex(serverSeed, nonce) {
  return sha256Hex(`${serverSeed}:${nonce}`);
}

export function deriveCombinedSeed(serverSeed, clientSeed, nonce) {
  return sha256Hex(`${serverSeed}:${clientSeed}:${nonce}`);
}

export function createXorshift32(seedHex) {
  const seedBytes = Buffer.from(seedHex.slice(0, 8), 'hex');
  let state = seedBytes.readUInt32BE(0) >>> 0;

  if (state === 0) {
    state = 0x6d2b79f5;
  }

  return {
    next() {
      state ^= state << 13;
      state >>>= 0;
      state ^= state >>> 17;
      state >>>= 0;
      state ^= state << 5;
      state >>>= 0;
      return state / 4294967296;
    },
    peekState() {
      return state >>> 0;
    }
  };
}

export function generatePegMap(prng, rows = ROWS) {
  const pegMap = [];

  for (let row = 0; row < rows; row += 1) {
    const rowPegs = [];
    for (let pegIndex = 0; pegIndex <= row; pegIndex += 1) {
      const leftBias = round6(0.5 + (prng.next() - 0.5) * 0.2);
      rowPegs.push({ leftBias });
    }
    pegMap.push(rowPegs);
  }

  return pegMap;
}

export function simulatePath({ pegMap, prng, dropColumn, rows = ROWS }) {
  const adjustedDrop = clamp(Number(dropColumn) || 0, 0, rows);
  const dropBiasAdjustment = (adjustedDrop - Math.floor(rows / 2)) * 0.01;

  let pos = 0;
  const path = [];

  for (let row = 0; row < rows; row += 1) {
    const pegIndex = Math.min(pos, row);
    const peg = pegMap[row][pegIndex];
    const biasedLeft = clamp(peg.leftBias + dropBiasAdjustment, 0, 1);
    const roll = prng.next();
    const direction = roll < biasedLeft ? 'L' : 'R';
    const posBefore = pos;

    if (direction === 'R') {
      pos += 1;
    }

    path.push({
      row,
      pegIndex,
      baseBias: round6(peg.leftBias),
      bias: round6(biasedLeft),
      roll: round6(roll),
      direction,
      posBefore,
      posAfter: pos
    });
  }

  return { binIndex: pos, path };
}

export function payoutForBin(binIndex, risk = 'medium') {
  const table = PAYTABLES[risk] || PAYTABLES.medium;
  return table[clamp(Number(binIndex) || 0, 0, table.length - 1)];
}

export function buildRoundPreview({
  serverSeed,
  clientSeed,
  nonce,
  dropColumn,
  betCents = 0,
  rows = ROWS,
  risk = 'medium'
}) {
  const commitHex = deriveCommitHex(serverSeed, nonce);
  const combinedSeed = deriveCombinedSeed(serverSeed, clientSeed, nonce);
  const prng = createXorshift32(combinedSeed);
  const pegMap = generatePegMap(prng, rows);
  const pegMapHash = sha256Hex(JSON.stringify(pegMap));
  const { binIndex, path } = simulatePath({ pegMap, prng, dropColumn, rows });
  const payoutMultiplier = payoutForBin(binIndex, risk);

  return {
    rows,
    serverSeed,
    clientSeed,
    nonce,
    dropColumn: clamp(Number(dropColumn) || 0, 0, rows),
    betCents: Number.parseInt(betCents, 10) || 0,
    commitHex,
    combinedSeed,
    pegMap,
    pegMapHash,
    path,
    binIndex,
    payoutMultiplier,
    risk
  };
}

export function replayPathStates(path, rows = ROWS) {
  return path.map((step) => ({
    row: step.row,
    pos: step.posAfter,
    xFactor: step.posAfter - (step.row + 1) / 2,
    yFactor: (step.row + 1) / rows
  }));
}
