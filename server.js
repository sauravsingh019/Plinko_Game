import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildRoundPreview, deriveCommitHex, ROWS } from './src/engine.js';
import { roundStore } from './src/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname);
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number.parseInt(process.env.PORT || '3000', 10);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(JSON.stringify(payload, null, 2));
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(statusCode, {
    'content-type': contentType,
    'cache-control': 'no-store'
  });
  res.end(text);
}

function safeInt(value, fallback = 0) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getUrl(req) {
  const host = req.headers.host || `localhost:${PORT}`;
  return new URL(req.url, `http://${host}`);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (!chunks.length) {
    return {};
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw);
}

function validateDropColumn(value) {
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    throw new Error('dropColumn must be an integer between 0 and 12');
  }
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n < 0 || n > ROWS) {
    throw new Error('dropColumn must be an integer between 0 and 12');
  }
  return n;
}

function sanitizeSeed(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required`);
  }
  return value.trim();
}

function createServerSeed() {
  return crypto.randomBytes(32).toString('hex');
}

function createNonce() {
  return crypto.randomBytes(8).toString('hex');
}

function roundSummary(round) {
  if (!round) {
    return null;
  }
  return {
    id: round.id,
    status: round.status,
    commitHex: round.commitHex,
    nonce: round.nonce,
    dropColumn: round.dropColumn,
    binIndex: round.binIndex,
    payoutMultiplier: round.payoutMultiplier,
    betCents: round.betCents,
    pegMapHash: round.pegMapHash,
    revealedAt: round.revealedAt || null,
    createdAt: round.createdAt,
    updatedAt: round.updatedAt,
    risk: round.risk || 'medium'
  };
}

async function serveStatic(req, res, pathname) {
  let filePath = pathname;
  if (filePath === '/' || filePath === '') {
    filePath = '/index.html';
  } else if (filePath === '/verify') {
    filePath = '/verify.html';
  }

  const relative = filePath.replace(/^\/+/, '');
  const cleaned = path.normalize(relative).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolved = path.join(PUBLIC_DIR, cleaned);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  try {
    const data = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME_TYPES[ext] || 'application/octet-stream',
      'cache-control': 'no-store'
    });
    res.end(data);
  } catch {
    sendText(res, 404, 'Not found');
  }
}

function compareRound(round, computed) {
  if (!round) {
    return null;
  }

  return {
    nonce: round.nonce === computed.nonce,
    commitHex: round.commitHex === computed.commitHex,
    combinedSeed: round.combinedSeed === computed.combinedSeed,
    pegMapHash: round.pegMapHash === computed.pegMapHash,
    binIndex: round.binIndex === computed.binIndex,
    dropColumn: round.dropColumn === computed.dropColumn,
    risk: (round.risk || 'medium') === computed.risk
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = getUrl(req);
    const { pathname } = url;
    console.log(`[HTTP] ${req.method} ${req.url} (Host: ${req.headers.host}) -> resolved pathname: ${pathname}`);

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, rows: ROWS });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/rounds') {
      const limit = Math.max(1, Math.min(100, safeInt(url.searchParams.get('limit'), 20)));
      sendJson(res, 200, { rounds: roundStore.list(limit).map(roundSummary) });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/rounds/commit') {
      const serverSeed = createServerSeed();
      const nonce = createNonce();
      const commitHex = deriveCommitHex(serverSeed, nonce);

      const round = roundStore.create({
        id: crypto.randomUUID(),
        status: 'CREATED',
        rows: ROWS,
        nonce,
        serverSeed,
        commitHex,
        clientSeed: null,
        combinedSeed: null,
        pegMapHash: null,
        dropColumn: null,
        binIndex: null,
        payoutMultiplier: null,
        betCents: null,
        pathJson: null,
        revealedAt: null
      });

      sendJson(res, 200, {
        roundId: round.id,
        commitHex: round.commitHex,
        nonce: round.nonce
      });
      return;
    }

    if (req.method === 'POST' && pathname.startsWith('/api/rounds/') && pathname.endsWith('/start')) {
      const roundId = pathname.split('/')[3];
      const body = await readJsonBody(req);
      const round = roundStore.get(roundId);

      if (!round) {
        sendJson(res, 404, { error: 'Round not found' });
        return;
      }

      const clientSeed = sanitizeSeed(body.clientSeed, 'clientSeed');
      const dropColumn = validateDropColumn(body.dropColumn);
      const betCents = Math.max(0, safeInt(body.betCents, 0));
      const risk = body.risk === 'low' || body.risk === 'high' ? body.risk : 'medium';
      
      const computed = buildRoundPreview({
        serverSeed: round.serverSeed,
        clientSeed,
        nonce: round.nonce,
        dropColumn,
        betCents,
        rows: ROWS,
        risk
      });

      const updated = roundStore.update(round.id, {
        status: 'STARTED',
        clientSeed,
        dropColumn,
        betCents,
        combinedSeed: computed.combinedSeed,
        pegMapHash: computed.pegMapHash,
        binIndex: computed.binIndex,
        payoutMultiplier: computed.payoutMultiplier,
        pathJson: computed.path,
        rows: ROWS,
        risk
      });

      sendJson(res, 200, {
        roundId: updated.id,
        commitHex: updated.commitHex,
        rows: ROWS,
        pegMapHash: updated.pegMapHash,
        binIndex: updated.binIndex,
        payoutMultiplier: updated.payoutMultiplier,
        path: updated.pathJson,
        betCents: updated.betCents,
        dropColumn: updated.dropColumn,
        risk: updated.risk
      });
      return;
    }

    if (req.method === 'POST' && pathname.startsWith('/api/rounds/') && pathname.endsWith('/reveal')) {
      const roundId = pathname.split('/')[3];
      const round = roundStore.get(roundId);

      if (!round) {
        sendJson(res, 404, { error: 'Round not found' });
        return;
      }

      const updated = roundStore.update(round.id, {
        status: 'REVEALED',
        revealedAt: new Date().toISOString()
      });

      sendJson(res, 200, {
        roundId: updated.id,
        serverSeed: updated.serverSeed,
        commitHex: updated.commitHex,
        nonce: updated.nonce,
        revealedAt: updated.revealedAt
      });
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/rounds/')) {
      const roundId = pathname.split('/')[3];
      const round = roundStore.get(roundId);
      if (!round) {
        sendJson(res, 404, { error: 'Round not found' });
        return;
      }
      sendJson(res, 200, {
        ...roundSummary(round),
        serverSeed: round.status === 'REVEALED' ? round.serverSeed : null,
        clientSeed: round.clientSeed,
        combinedSeed: round.combinedSeed,
        path: round.pathJson
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/verify') {
      const serverSeed = sanitizeSeed(url.searchParams.get('serverSeed'), 'serverSeed');
      const clientSeed = sanitizeSeed(url.searchParams.get('clientSeed'), 'clientSeed');
      const nonce = sanitizeSeed(url.searchParams.get('nonce'), 'nonce');
      const dropColumn = validateDropColumn(url.searchParams.get('dropColumn'));
      const roundId = url.searchParams.get('roundId');
      const risk = url.searchParams.get('risk') === 'low' || url.searchParams.get('risk') === 'high' ? url.searchParams.get('risk') : 'medium';
      
      const computed = buildRoundPreview({
        serverSeed,
        clientSeed,
        nonce,
        dropColumn,
        betCents: 0,
        rows: ROWS,
        risk
      });
      const stored = roundId ? roundStore.get(roundId) : null;

      sendJson(res, 200, {
        inputs: { serverSeed, clientSeed, nonce, dropColumn, roundId, risk },
        commitHex: computed.commitHex,
        combinedSeed: computed.combinedSeed,
        pegMapHash: computed.pegMapHash,
        binIndex: computed.binIndex,
        payoutMultiplier: computed.payoutMultiplier,
        path: computed.path,
        stored: roundSummary(stored),
        match: compareRound(stored, computed)
      });
      return;
    }

    if (req.method === 'GET' && (pathname === '/' || pathname === '/verify' || pathname === '/verify.html' || pathname.endsWith('.js') || pathname.endsWith('.css') || pathname.endsWith('.html') || pathname.endsWith('.svg') || pathname.endsWith('.ico'))) {
      await serveStatic(req, res, pathname);
      return;
    }

    if (req.method === 'GET') {
      await serveStatic(req, res, pathname);
      return;
    }

    sendText(res, 405, 'Method not allowed');
  } catch (error) {
    sendJson(res, 400, {
      error: error instanceof Error ? error.message : 'Bad request'
    });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Plinko Lab running on port ${PORT}`);
});
