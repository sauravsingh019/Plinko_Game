import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoundPreview,
  createXorshift32,
  deriveCombinedSeed,
  deriveCommitHex
} from '../src/engine.js';

test('reference vector matches the assignment', () => {
  const serverSeed = 'b2a5f3f32a4d9c6ee7a8c1d33456677890abcdeffedcba0987654321ffeeddcc';
  const nonce = '42';
  const clientSeed = 'candidate-hello';

  assert.equal(
    deriveCommitHex(serverSeed, nonce),
    'bb9acdc67f3f18f3345236a01f0e5072596657a9005c7d8a22cff061451a6b34'
  );
  assert.equal(
    deriveCombinedSeed(serverSeed, clientSeed, nonce),
    'e1dddf77de27d395ea2be2ed49aa2a59bd6bf12ee8d350c16c008abd406c07e0'
  );

  const prng = createXorshift32(
    'e1dddf77de27d395ea2be2ed49aa2a59bd6bf12ee8d350c16c008abd406c07e0'
  );
  const values = Array.from({ length: 5 }, () => Number(prng.next().toFixed(10)));
  assert.deepEqual(values, [
    0.1106166649,
    0.7625129214,
    0.0439292176,
    0.4578678815,
    0.3438999297
  ]);

  const result = buildRoundPreview({
    serverSeed,
    clientSeed,
    nonce,
    dropColumn: 6,
    betCents: 100
  });

  assert.deepEqual(
    result.pegMap.slice(0, 3).map((row) => row.map((peg) => peg.leftBias)),
    [
      [0.422123],
      [0.552503, 0.408786],
      [0.491574, 0.46878, 0.43654]
    ]
  );
  assert.equal(result.binIndex, 6);
});

test('replay is deterministic', () => {
  const input = {
    serverSeed: '9a1e2c3d4b5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef',
    clientSeed: 'seed-two',
    nonce: '7',
    dropColumn: 3,
    betCents: 500
  };

  const first = buildRoundPreview(input);
  const second = buildRoundPreview(input);

  assert.equal(first.commitHex, second.commitHex);
  assert.equal(first.combinedSeed, second.combinedSeed);
  assert.equal(first.pegMapHash, second.pegMapHash);
  assert.equal(first.binIndex, second.binIndex);
  assert.deepEqual(first.path, second.path);
});

test('risk levels alter payouts correctly', () => {
  const input = {
    serverSeed: 'b2a5f3f32a4d9c6ee7a8c1d33456677890abcdeffedcba0987654321ffeeddcc',
    nonce: '42',
    clientSeed: 'candidate-hello',
    dropColumn: 6,
    betCents: 100
  };

  const lowResult = buildRoundPreview({ ...input, risk: 'low' });
  const medResult = buildRoundPreview({ ...input, risk: 'medium' });
  const highResult = buildRoundPreview({ ...input, risk: 'high' });

  assert.equal(lowResult.binIndex, 6);
  assert.equal(medResult.binIndex, 6);
  assert.equal(highResult.binIndex, 6);

  assert.equal(lowResult.payoutMultiplier, 0.9);
  assert.equal(medResult.payoutMultiplier, 0.9);
  assert.equal(highResult.payoutMultiplier, 0.2);
});

