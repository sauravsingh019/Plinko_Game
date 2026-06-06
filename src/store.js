import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'rounds.json');

function ensureDataFile(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify({ rounds: [] }, null, 2));
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export class RoundStore {
  constructor(filePath = DATA_FILE) {
    this.filePath = filePath;
    ensureDataFile(this.filePath);
    this.data = this.read();
  }

  read() {
    ensureDataFile(this.filePath);
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rounds)) {
        return { rounds: [] };
      }
      return parsed;
    } catch {
      return { rounds: [] };
    }
  }

  flush() {
    ensureDataFile(this.filePath);
    const tempPath = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2));
    fs.renameSync(tempPath, this.filePath);
  }

  list(limit = 20) {
    return clone(this.data.rounds.slice(0, limit));
  }

  get(id) {
    return clone(this.data.rounds.find((round) => round.id === id) || null);
  }

  create(round) {
    const now = new Date().toISOString();
    const record = {
      ...round,
      createdAt: round.createdAt || now,
      updatedAt: now
    };
    this.data.rounds.unshift(record);
    this.flush();
    return clone(record);
  }

  update(id, patch) {
    const index = this.data.rounds.findIndex((round) => round.id === id);
    if (index === -1) {
      return null;
    }
    this.data.rounds[index] = {
      ...this.data.rounds[index],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    this.flush();
    return clone(this.data.rounds[index]);
  }
}

export const roundStore = new RoundStore();
