import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkArray,
  computeRetryDelayMs,
  formatFriendlyGeminiError,
  getGeminiHttpStatusCode,
  isTransientGeminiError,
  JSON_FALLBACK_LADDER,
  parseApiResponse,
  STREAM_FALLBACK_MODELS,
  TEXT_FALLBACK_MODELS,
} from './geminiResilience.ts';

test('model fallback ladders use active valid models and never include deprecated/removed names', () => {
  const prohibited = ['gemini-1.5', 'gemini-2.0', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite'];
  const allNames = [
    ...TEXT_FALLBACK_MODELS,
    ...JSON_FALLBACK_LADDER.map((s) => s.model),
    ...STREAM_FALLBACK_MODELS.map((s) => s.model),
  ];

  assert.equal(TEXT_FALLBACK_MODELS[0], 'gemini-4-hydrogen');
  assert.equal(JSON_FALLBACK_LADDER[0].model, 'gemini-4-hydrogen');
  assert.equal(STREAM_FALLBACK_MODELS[0].model, 'gemini-4-hydrogen');
  assert.ok(allNames.includes('gemini-3.1-flash-lite'));

  for (const name of allNames) {
    for (const bad of prohibited) {
      assert.equal(name.includes(bad), false, `Model ${name} must not include ${bad}`);
    }
  }

  // Ensure gemini-4-hydrogen never receives unsupported MINIMAL thinking level
  for (const step of JSON_FALLBACK_LADDER) {
    if (step.model === 'gemini-4-hydrogen') {
      assert.notEqual(step.thinkingLevel, 'MINIMAL');
    }
  }
});

test('isTransientGeminiError detects 503, 429, UNAVAILABLE, and timeouts while ignoring 400/403', () => {
  assert.equal(
    isTransientGeminiError(
      new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}')
    ),
    true
  );
  assert.equal(isTransientGeminiError('RESOURCE_EXHAUSTED: 429'), true);
  assert.equal(isTransientGeminiError(new Error('Request timeout ETIMEDOUT')), true);
  assert.equal(isTransientGeminiError(new Error('API_KEY_INVALID')), false);
});

test('formatFriendlyGeminiError translates raw 503/429/API key JSON into clean Vietnamese feedback', () => {
  const raw503 =
    '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}';
  const msg503 = formatFriendlyGeminiError(new Error(raw503));
  assert.match(msg503, /quá tải/i);
  assert.doesNotMatch(msg503, /"status":"UNAVAILABLE"/);

  const msg429 = formatFriendlyGeminiError('429 RESOURCE_EXHAUSTED');
  assert.match(msg429, /429/);

  const msgKey = formatFriendlyGeminiError('GEMINI_API_KEY missing');
  assert.match(msgKey, /GEMINI_API_KEY/);
});

test('getGeminiHttpStatusCode and computeRetryDelayMs classify transient spikes accurately', () => {
  assert.equal(getGeminiHttpStatusCode('503 UNAVAILABLE'), 503);
  assert.equal(getGeminiHttpStatusCode('429 RESOURCE_EXHAUSTED'), 429);
  assert.equal(getGeminiHttpStatusCode('API_KEY_INVALID'), 403);
  assert.equal(computeRetryDelayMs(0, true, 100), 1600);
  assert.equal(computeRetryDelayMs(1, true, 200), 3200);
  assert.equal(computeRetryDelayMs(2, false, 200), 200);
});

test('parseApiResponse safely handles HTML/non-JSON 503 responses', async () => {
  const mock503 = new Response('<html><body>Service Unavailable</body></html>', { status: 503 });
  const parsed = await parseApiResponse(mock503);
  assert.equal(parsed.success, false);
  assert.match(parsed.error, /503/);
});

test('chunkArray splits images cleanly without dropping trailing items', () => {
  const chunks = chunkArray([1, 2, 3, 4, 5], 2);
  assert.deepEqual(chunks, [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunkArray([], 3), []);
});
