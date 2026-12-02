import { IELTSTest, IELTSQuestion } from '../types';
import { ListeningTest, ListeningQuestion } from '../listeningTypes';

export const IMG_REF_PREFIX = 'img://';
export const MAX_FIRESTORE_MEDIA_CHARS = 900_000;

export const LEGACY_SAMPLE_TEST_IDS = new Set([
  'test-long-view-2026-10-16',
  'test-vol7-test4-2026-10-14',
  'test-cam18-test2-full',
  'lis-cam-18-test-2',
]);

export interface PendingMediaAsset {
  id: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

export function sanitizeFirestoreId(rawId: string | undefined | null, fallbackPrefix = 'doc'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

export function isMediaRef(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(IMG_REF_PREFIX);
}

export function extractMediaRefId(value: string): string | null {
  if (!isMediaRef(value)) return null;
  const id = value.slice(IMG_REF_PREFIX.length).trim();
  return id ? sanitizeFirestoreId(id, 'img') : null;
}

export function isInlineDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

export function computeMediaAssetId(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < dataUrl.length; i++) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `img_${part1}_${part2}_${dataUrl.length}`;
}

export function extractMimeTypeFromDataUrl(dataUrl: string): string {
  const match = /^data:([^;,]+)[;,]/.exec(dataUrl);
  return (match?.[1] || 'image/jpeg').slice(0, 64);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function clampString(val: unknown, maxBytes: number): string {
  if (typeof val !== 'string' || maxBytes <= 0) return '';
  if (!utf8Encoder) return val.slice(0, maxBytes);
  if (utf8Encoder.encode(val).length <= maxBytes) return val;

  // Binary search longest prefix whose UTF-8 byte length <= maxBytes
  let lo = 0;
  let hi = val.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const slice = val.slice(0, mid);
    if (utf8Encoder.encode(slice).length <= maxBytes) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  // Avoid leaving an unpaired high surrogate at the boundary
  if (lo > 0) {
    const code = val.charCodeAt(lo - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      lo--;
    }
  }
  return val.slice(0, lo);
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function registerInlineImage(
  val: string,
  assetMap: Map<string, PendingMediaAsset>
): string {
  if (!isInlineDataUrl(val)) return clampString(val, 290);
  const id = computeMediaAssetId(val);
  if (!assetMap.has(id)) {
    assetMap.set(id, {
      id,
      mimeType: extractMimeTypeFromDataUrl(val),
      dataUrl: val,
      sizeBytes: val.length,
    });
  }
  return `${IMG_REF_PREFIX}${id}`;
}

function hydrateImageValue(val: string, mediaMap: Record<string, string>): string {
  if (!isMediaRef(val)) return val;
  const id = extractMediaRefId(val);
  if (id && mediaMap[id]) return mediaMap[id];
  return val;
}

function convertTimestampToIso(ts: any, fallbackIso?: string): string {
  if (!ts) return fallbackIso || new Date().toISOString();
  if (typeof ts === 'string') return ts;
  if (typeof ts?.toDate === 'function') {
    try {
      return ts.toDate().toISOString();
    } catch {}
  }
  if (typeof ts?.seconds === 'number') {
    return new Date(ts.seconds * 1000).toISOString();
  }
  return fallbackIso || new Date().toISOString();
}

export function extractAndNormalizeReadingTestForCloud(
  test: IELTSTest,
  ownerId: string
): {
  docPayload: Record<string, any>;
  assetsToUpload: PendingMediaAsset[];
} {
  const assetMap = new Map<string, PendingMediaAsset>();
  const safeId = sanitizeFirestoreId(test.id, 'reading-test');

  const safeQuestions = (Array.isArray(test.questions) ? test.questions : [])
    .slice(0, 80)
    .map((q) => {
      const cleanImgs = (Array.isArray(q.images) ? q.images : [])
        .slice(0, 20)
        .map((img) => registerInlineImage(img, assetMap));
      return stripUndefinedDeep({
        ...q,
        id: sanitizeFirestoreId(q.id, 'q'),
        images: cleanImgs,
      });
    });

  const rawPassageImages = test.passageImages || {};
  const cleanPassageImages = {
    p1: (Array.isArray(rawPassageImages.p1) ? rawPassageImages.p1 : [])
      .slice(0, 40)
      .map((img) => registerInlineImage(img, assetMap)),
    p2: (Array.isArray(rawPassageImages.p2) ? rawPassageImages.p2 : [])
      .slice(0, 40)
      .map((img) => registerInlineImage(img, assetMap)),
    p3: (Array.isArray(rawPassageImages.p3) ? rawPassageImages.p3 : [])
      .slice(0, 40)
      .map((img) => registerInlineImage(img, assetMap)),
  };

  const cleanUploadedImages = (Array.isArray(test.uploadedImages) ? test.uploadedImages : [])
    .slice(0, 60)
    .map((img) => registerInlineImage(img, assetMap));

  const docPayload = {
    id: safeId,
    ownerId,
    name: clampString(test.name || 'Đề Reading chưa đặt tên', 300) || 'Đề Reading chưa đặt tên',
    date:
      clampString(test.date, 32).length >= 4
        ? clampString(test.date, 32)
        : new Date().toISOString().slice(0, 10),
    mode: test.mode === 'passage' ? 'passage' : 'full_test',
    passageNumber: Math.round(clampNumber(test.passageNumber, 1, 3, 1)),
    correct: clampNumber(test.correct, 0, 100, 0),
    total: clampNumber(test.total, 1, 100, 40),
    band: clampString(test.band || '', 16),
    difficulty: clampString(test.difficulty || 'cambridge_standard', 64) || 'cambridge_standard',
    topic: clampString(test.topic || '', 500),
    lesson: clampString(test.lesson || '', 4000),
    passageText: clampString(test.passageText || '', 80000),
    passages: {
      p1: clampString(test.passages?.p1 || '', 80000),
      p2: clampString(test.passages?.p2 || '', 80000),
      p3: clampString(test.passages?.p3 || '', 80000),
    },
    passageImages: cleanPassageImages,
    uploadedImages: cleanUploadedImages,
    isDraft: Boolean(test.isDraft),
    questions: safeQuestions,
  };

  return {
    docPayload,
    assetsToUpload: Array.from(assetMap.values()),
  };
}

export function hydrateReadingTestFromCloud(
  rawDoc: any,
  mediaMap: Record<string, string>
): IELTSTest {
  const questions: IELTSQuestion[] = (Array.isArray(rawDoc?.questions) ? rawDoc.questions : []).map((q: any) => ({
    ...q,
    images: (Array.isArray(q?.images) ? q.images : []).map((img: string) => hydrateImageValue(img, mediaMap)),
  }));

  const pImgs = rawDoc?.passageImages || {};
  const passageImages = {
    p1: (Array.isArray(pImgs.p1) ? pImgs.p1 : []).map((img: string) => hydrateImageValue(img, mediaMap)),
    p2: (Array.isArray(pImgs.p2) ? pImgs.p2 : []).map((img: string) => hydrateImageValue(img, mediaMap)),
    p3: (Array.isArray(pImgs.p3) ? pImgs.p3 : []).map((img: string) => hydrateImageValue(img, mediaMap)),
  };

  const uploadedImages = (Array.isArray(rawDoc?.uploadedImages) ? rawDoc.uploadedImages : []).map((img: string) =>
    hydrateImageValue(img, mediaMap)
  );

  return {
    id: String(rawDoc?.id || ''),
    name: String(rawDoc?.name || ''),
    date: String(rawDoc?.date || new Date().toISOString().slice(0, 10)),
    mode: rawDoc?.mode === 'passage' ? 'passage' : 'full_test',
    passageNumber: ([1, 2, 3].includes(Number(rawDoc?.passageNumber)) ? Number(rawDoc.passageNumber) : 1) as 1 | 2 | 3,
    correct: Number(rawDoc?.correct ?? 0),
    total: Number(rawDoc?.total ?? 40),
    band: String(rawDoc?.band || ''),
    difficulty: rawDoc?.difficulty || 'cambridge_standard',
    topic: String(rawDoc?.topic || ''),
    lesson: String(rawDoc?.lesson || ''),
    passageText: String(rawDoc?.passageText || ''),
    passages: rawDoc?.passages || { p1: '', p2: '', p3: '' },
    passageImages,
    uploadedImages,
    isDraft: Boolean(rawDoc?.isDraft),
    questions,
    createdAt: convertTimestampToIso(rawDoc?.createdAt),
    updatedAt: convertTimestampToIso(rawDoc?.updatedAt),
  };
}

export function extractAndNormalizeListeningTestForCloud(
  test: ListeningTest,
  ownerId: string
): {
  docPayload: Record<string, any>;
  assetsToUpload: PendingMediaAsset[];
} {
  const assetMap = new Map<string, PendingMediaAsset>();
  const safeId = sanitizeFirestoreId(test.id, 'lis-test');

  const safeQuestions = (Array.isArray(test.questions) ? test.questions : [])
    .slice(0, 80)
    .map((q) => {
      const cleanImgs = (Array.isArray(q.images) ? q.images : [])
        .slice(0, 20)
        .map((img) => registerInlineImage(img, assetMap));
      return stripUndefinedDeep({
        ...q,
        id: sanitizeFirestoreId(q.id, 'lis-q'),
        images: cleanImgs,
      });
    });

  const docPayload = {
    id: safeId,
    ownerId,
    name: clampString(test.name || 'Đề Listening chưa đặt tên', 300) || 'Đề Listening chưa đặt tên',
    date:
      clampString(test.date, 32).length >= 4
        ? clampString(test.date, 32)
        : new Date().toISOString().slice(0, 10),
    sectionMode: test.sectionMode === 'section' ? 'section' : 'full_test',
    sectionNumber: Math.round(clampNumber(test.sectionNumber, 1, 4, 1)),
    difficulty: clampString(test.difficulty || 'cambridge_standard', 64) || 'cambridge_standard',
    correct: clampNumber(test.correct, 0, 100, 0),
    total: clampNumber(test.total, 1, 100, 40),
    bandScore: clampString(test.bandScore || '', 16),
    topic: clampString(test.topic || '', 500),
    transcript: clampString(test.transcript || '', 120000),
    transcripts: {
      s1: clampString(test.transcripts?.s1 || '', 80000),
      s2: clampString(test.transcripts?.s2 || '', 80000),
      s3: clampString(test.transcripts?.s3 || '', 80000),
      s4: clampString(test.transcripts?.s4 || '', 80000),
    },
    audioNote: clampString(test.audioNote || '', 4000),
    lesson: clampString(test.lesson || '', 4000),
    questions: safeQuestions,
  };

  return {
    docPayload,
    assetsToUpload: Array.from(assetMap.values()),
  };
}

export function hydrateListeningTestFromCloud(
  rawDoc: any,
  mediaMap: Record<string, string>
): ListeningTest {
  const questions: ListeningQuestion[] = (Array.isArray(rawDoc?.questions) ? rawDoc.questions : []).map((q: any) => ({
    ...q,
    images: (Array.isArray(q?.images) ? q.images : []).map((img: string) => hydrateImageValue(img, mediaMap)),
  }));

  return {
    id: String(rawDoc?.id || ''),
    name: String(rawDoc?.name || ''),
    date: String(rawDoc?.date || new Date().toISOString().slice(0, 10)),
    sectionMode: rawDoc?.sectionMode === 'section' ? 'section' : 'full_test',
    sectionNumber: ([1, 2, 3, 4].includes(Number(rawDoc?.sectionNumber)) ? Number(rawDoc.sectionNumber) : 1) as 1 | 2 | 3 | 4,
    difficulty: rawDoc?.difficulty || 'cambridge_standard',
    correct: Number(rawDoc?.correct ?? 0),
    total: Number(rawDoc?.total ?? 40),
    bandScore: String(rawDoc?.bandScore || ''),
    topic: String(rawDoc?.topic || ''),
    transcript: String(rawDoc?.transcript || ''),
    transcripts: rawDoc?.transcripts || { s1: '', s2: '', s3: '', s4: '' },
    audioNote: String(rawDoc?.audioNote || ''),
    lesson: String(rawDoc?.lesson || ''),
    questions,
    createdAt: convertTimestampToIso(rawDoc?.createdAt),
    updatedAt: convertTimestampToIso(rawDoc?.updatedAt),
  };
}

export function extractDraftMediaForCloud(payload: Record<string, any>): {
  cleanPayload: Record<string, any>;
  assetsToUpload: PendingMediaAsset[];
} {
  const assetMap = new Map<string, PendingMediaAsset>();
  const walk = (node: any): any => {
    if (typeof node === 'string') {
      return isInlineDataUrl(node) ? registerInlineImage(node, assetMap) : node;
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item));
    }
    if (node && typeof node === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(node)) {
        if (v !== undefined) out[k] = walk(v);
      }
      return out;
    }
    return node;
  };
  return {
    cleanPayload: walk(payload),
    assetsToUpload: Array.from(assetMap.values()),
  };
}

export function hydrateDraftMediaFromCloud(
  payload: Record<string, any>,
  mediaMap: Record<string, string>
): Record<string, any> {
  const walk = (node: any): any => {
    if (typeof node === 'string') {
      return isMediaRef(node) ? hydrateImageValue(node, mediaMap) : node;
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item));
    }
    if (node && typeof node === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(node)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };
  return walk(payload);
}

export function filterNonSampleLocalTests<T extends { id?: string }>(items: unknown): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter(
    (item): item is T => Boolean(item && typeof item === 'object' && !LEGACY_SAMPLE_TEST_IDS.has(String((item as any).id || '')))
  );
}
