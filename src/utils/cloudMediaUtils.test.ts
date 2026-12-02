import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMG_REF_PREFIX,
  clampString,
  computeMediaAssetId,
  extractAndNormalizeReadingTestForCloud,
  hydrateReadingTestFromCloud,
  extractAndNormalizeListeningTestForCloud,
  hydrateListeningTestFromCloud,
  filterNonSampleLocalTests,
  sanitizeFirestoreId,
} from './cloudMediaUtils';
import type { IELTSTest } from '../types';
import type { ListeningTest } from '../listeningTypes';

const FAKE_IMG_1 = 'data:image/jpeg;base64,' + 'A'.repeat(200);
const FAKE_IMG_2 = 'data:image/png;base64,' + 'B'.repeat(240);

test('extractAndNormalizeReadingTestForCloud offloads all inline images into deduplicated media assets and hydrates back identically', () => {
  const sample: IELTSTest = {
    id: 'my test/cam 19 #1',
    name: 'Cambridge 19 - Test 1',
    date: '2026-11-23',
    mode: 'full_test',
    passageNumber: 1,
    correct: 35,
    total: 40,
    band: '8.0',
    difficulty: 'cambridge_standard',
    topic: 'History',
    lesson: 'Check qualifiers',
    passageText: '',
    passages: { p1: 'Passage 1 text', p2: 'Passage 2 text', p3: 'Passage 3 text' },
    passageImages: { p1: [FAKE_IMG_1], p2: [FAKE_IMG_2], p3: [] },
    uploadedImages: [FAKE_IMG_1],
    isDraft: false,
    questions: [
      {
        id: 'q 1',
        num: '1',
        type: 'TFNG',
        qText: 'Question 1',
        pText: 'Quote',
        images: [FAKE_IMG_1],
        userAns: 'TRUE',
        correctAns: 'FALSE',
        errors: { E1: 1 },
        kwQ: 'a',
        kwP: 'b',
        analysis: 'analysis',
        lesson: 'lesson',
        collapsed: false,
      },
    ],
    createdAt: '2026-11-23T00:00:00.000Z',
    updatedAt: '2026-11-23T00:00:00.000Z',
  };

  const { docPayload, assetsToUpload } = extractAndNormalizeReadingTestForCloud(sample, 'user123');

  assert.equal(docPayload.id, 'my-test-cam-19-1');
  assert.equal(docPayload.ownerId, 'user123');
  // Identical FAKE_IMG_1 in passageImages.p1, uploadedImages, and questions[0].images should deduplicate!
  assert.equal(assetsToUpload.length, 2);
  assert.ok(docPayload.passageImages.p1[0].startsWith(IMG_REF_PREFIX));
  assert.ok(docPayload.questions[0].images[0].startsWith(IMG_REF_PREFIX));
  assert.equal(docPayload.passageImages.p1[0], docPayload.questions[0].images[0]);

  const mediaMap: Record<string, string> = {};
  for (const asset of assetsToUpload) {
    mediaMap[asset.id] = asset.dataUrl;
  }

  const hydrated = hydrateReadingTestFromCloud(docPayload, mediaMap);
  assert.equal(hydrated.passageImages?.p1?.[0], FAKE_IMG_1);
  assert.equal(hydrated.passageImages?.p2?.[0], FAKE_IMG_2);
  assert.equal(hydrated.questions[0].images?.[0], FAKE_IMG_1);
});

test('extractAndNormalizeListeningTestForCloud offloads images and hydrates Listening tests cleanly', () => {
  const sample: ListeningTest = {
    id: 'lis-custom-1',
    name: 'Cam 19 Listening Test 1',
    date: '2026-11-23',
    sectionMode: 'full_test',
    difficulty: 'cambridge_standard',
    correct: 36,
    total: 40,
    bandScore: '8.0',
    topic: 'Museum tour',
    transcript: '',
    transcripts: { s1: 'S1', s2: 'S2', s3: 'S3', s4: 'S4' },
    audioNote: 'Watch distractors',
    lesson: 'Track negation',
    questions: [
      {
        id: 'lq-1',
        num: '12',
        sectionRef: 2,
        type: 'MapLabel',
        qText: 'Main hall',
        userAns: 'A',
        correctAns: 'B',
        transcript: 'Go past the lobby...',
        kwQ: 'hall',
        kwP: 'lobby',
        errorCodes: ['A1'],
        errors: { A1: 1 },
        lesson: 'Listen for correction',
        images: [FAKE_IMG_2],
        createdAt: '2026-11-23T00:00:00.000Z',
        updatedAt: '2026-11-23T00:00:00.000Z',
      },
    ],
    createdAt: '2026-11-23T00:00:00.000Z',
    updatedAt: '2026-11-23T00:00:00.000Z',
  };

  const { docPayload, assetsToUpload } = extractAndNormalizeListeningTestForCloud(sample, 'user123');
  assert.equal(assetsToUpload.length, 1);
  assert.equal(docPayload.questions[0].images[0], `${IMG_REF_PREFIX}${computeMediaAssetId(FAKE_IMG_2)}`);

  const hydrated = hydrateListeningTestFromCloud(docPayload, {
    [assetsToUpload[0].id]: assetsToUpload[0].dataUrl,
  });
  assert.equal(hydrated.questions[0].images?.[0], FAKE_IMG_2);
});

test('filterNonSampleLocalTests strips legacy hardcoded sample test IDs and keeps user tests', () => {
  const mixed = [
    { id: 'test-long-view-2026-10-16', name: 'Sample 1' },
    { id: 'test-vol7-test4-2026-10-14', name: 'Sample 2' },
    { id: 'test-cam18-test2-full', name: 'Sample 3' },
    { id: 'lis-cam-18-test-2', name: 'Sample Lis' },
    { id: 'user-real-test-99', name: 'My Real Practice' },
  ];
  const filtered = filterNonSampleLocalTests<{ id: string; name: string }>(mixed);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'user-real-test-99');
});

test('sanitizeFirestoreId guarantees valid Firestore document IDs', () => {
  assert.match(sanitizeFirestoreId('hello world / #1'), /^[a-zA-Z0-9_-]+$/);
  assert.match(sanitizeFirestoreId('   '), /^[a-zA-Z0-9_-]+$/);
});

test('clampString strictly bounds UTF-8 bytes for multi-byte Vietnamese strings', () => {
  const longVi = 'Đề luyện thi thử Reading nâng cao tiếng Việt '.repeat(20);
  const clamped = clampString(longVi, 300);
  const byteLen = new TextEncoder().encode(clamped).length;
  assert.ok(byteLen <= 300, `Expected <= 300 UTF-8 bytes, got ${byteLen}`);
  assert.ok(byteLen > 250);
});
