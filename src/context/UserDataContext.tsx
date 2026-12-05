import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './AuthContext';
import { IELTSTest } from '../types';
import { ListeningTest } from '../listeningTypes';
import { WritingTest } from '../writingTypes';
import { reportFirestoreError, sanitizeForFirestore } from '../utils/firestoreData';
import {
  computeMediaAssetId,
  IMG_REF_PREFIX,
  isMediaRef,
  PendingMediaAsset,
} from '../utils/cloudMediaUtils';
import {
  clearCloudDraft as clearCloudDraftRemote,
  extractPayloadForCloud,
  hydratePayloadFromCloud,
  loadCloudDraft as loadCloudDraftRemote,
  saveCloudDraft as saveCloudDraftRemote,
  subscribeMediaAssets,
  uploadMediaAssets,
  type CloudSkill,
  type MediaMap,
} from '../utils/cloudSync';

type SyncQuestion = {
  id?: string;
  images?: string[];
};

type TestWithId = {
  id: string;
  updatedAt?: string;
  createdAt?: string;
  questions?: SyncQuestion[];
};

interface UserDataContextType {
  readingTests: IELTSTest[];
  listeningTests: ListeningTest[];
  writingTests: WritingTest[];
  setReadingTests: React.Dispatch<React.SetStateAction<IELTSTest[]>>;
  setListeningTests: React.Dispatch<React.SetStateAction<ListeningTest[]>>;
  setWritingTests: React.Dispatch<React.SetStateAction<WritingTest[]>>;
  dataReady: boolean;
  saveCloudDraft: (skill: CloudSkill, payload: Record<string, any>) => Promise<void>;
  loadCloudDraft: (skill: CloudSkill) => Promise<Record<string, any> | null>;
  clearCloudDraft: (skill: CloudSkill) => Promise<void>;
}

const UserDataContext = createContext<UserDataContextType | undefined>(undefined);

/** So sánh ổn định bất kể thứ tự key khi Firestore trả dữ liệu về. */
function stableStringify(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function isInlineImage(value: string): boolean {
  return value.startsWith('data:image/');
}

/**
 * Dạng so sánh bỏ qua ảnh (data URL hoặc img://) và metadata do server gắn.
 * Nhờ vậy document cloud (ảnh ở dạng ref) và state local (ảnh base64)
 * không bị coi là khác nhau gây vòng ghi lặp.
 */
function normalizeForCompare(value: any, top = false): any {
  if (typeof value === 'string') {
    return isInlineImage(value) || isMediaRef(value) ? '@image@' : value;
  }
  if (Array.isArray(value)) return value.map((item) => normalizeForCompare(item));
  if (value && typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    const out: Record<string, any> = {};
    for (const [key, item] of Object.entries(value as Record<string, any>)) {
      if (top && (key === 'userId' || key === 'ownerId' || key === 'skill' || key === 'recordType')) {
        continue;
      }
      if (item === undefined) continue;
      out[key] = normalizeForCompare(item);
    }
    return out;
  }
  return value;
}

function comparable(item: TestWithId): string {
  return stableStringify(normalizeForCompare(item, true));
}

function sameList(a: TestWithId[], b: TestWithId[]): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map(a.map((item) => [item.id, comparable(item)]));
  return b.every((item) => mapA.get(item.id) === comparable(item));
}

function sortByUpdatedAtDesc<T extends TestWithId>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(
      String(a.updatedAt || a.createdAt || '')
    )
  );
}

/** Chỉ lấy document là đề thi, bỏ draft/mediaAsset lưu chung collection. */
function isTestDoc(data: any, skill: 'reading' | 'listening' | 'writing'): boolean {
  if (!data) return false;
  // Document cũ chưa có recordType vẫn là đề thi; draft/mediaAsset thì có type riêng.
  if (data.recordType && data.recordType !== 'test') return false;
  return data.skill === skill || (data.skill == null && skill === 'reading');
}

/** Gom ảnh base64 đang có ở local theo id để hydrating tạm thời khi cloud media chưa tải xong. */
function collectLocalMediaMap(items: TestWithId[]): MediaMap {
  const map: MediaMap = {};
  const walk = (node: any): void => {
    if (typeof node === 'string') {
      if (isInlineImage(node)) map[computeMediaAssetId(node)] = node;
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node && typeof node === 'object' && !(node instanceof Date)) {
      Object.values(node).forEach(walk);
    }
  };
  items.forEach(walk);
  return map;
}

/** Bản stripped dùng khi localStorage đầy (vẫn giữ toàn bộ dữ liệu chữ). */
function stripInlineImages(value: any): any {
  if (typeof value === 'string') return isInlineImage(value) ? '' : value;
  if (Array.isArray(value)) return value.map(stripInlineImages);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, any> = {};
    for (const [key, item] of Object.entries(value as Record<string, any>)) {
      out[key] = stripInlineImages(item);
    }
    return out;
  }
  return value;
}

/**
 * Gộp snapshot server với state local:
 * - Giữ item local chưa kịp đẩy lên (thêm/sửa khi offline hoặc lúc sync lỗi).
 * - Không "hồi sinh" item đã bị xoá từ thiết bị khác.
 */
function mergeRemoteWithLocal<T extends TestWithId>(
  remote: T[],
  local: T[],
  previousRemote: T[]
): T[] {
  const result = new Map<string, T>();
  remote.forEach((item) => result.set(item.id, item));

  const previousById = new Map(previousRemote.map((item) => [item.id, item]));
  local.forEach((localItem) => {
    const remoteItem = result.get(localItem.id);
    const previous = previousById.get(localItem.id);
    const changedLocally = !previous || comparable(previous) !== comparable(localItem);

    if (remoteItem) {
      if (!changedLocally) return;
      const localTime = String(localItem.updatedAt || '');
      const remoteTime = String(remoteItem.updatedAt || '');
      if (localTime > remoteTime) result.set(localItem.id, localItem);
      return;
    }

    if (changedLocally) result.set(localItem.id, localItem);
  });

  return sortByUpdatedAtDesc(Array.from(result.values()));
}

function readCache<T>(key: string): T[] {
  if (!key) return [];
  try {
    const cached = localStorage.getItem(key);
    const parsed = cached ? JSON.parse(cached) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** Ảnh/asset được tách riêng để document đề thi không vượt giới hạn 1 MiB. */
function useMediaAssets(uid?: string) {
  const [mediaMap, setMediaMap] = useState<MediaMap>({});
  const [ready, setReady] = useState(false);
  const mediaMapRef = useRef<MediaMap>({});
  mediaMapRef.current = mediaMap;

  useEffect(() => {
    setMediaMap({});
    mediaMapRef.current = {};
    setReady(false);
    if (!uid) {
      setReady(true);
      return;
    }
    const unsubscribe = subscribeMediaAssets(
      uid,
      (map) => {
        mediaMapRef.current = map;
        setMediaMap(map);
        setReady(true);
      },
      () => setReady(true)
    );
    return () => unsubscribe();
  }, [uid]);

  const mergeAssets = useCallback((assets: PendingMediaAsset[]) => {
    if (!assets.length) return;
    const next: MediaMap = { ...mediaMapRef.current };
    assets.forEach((asset) => {
      next[asset.id] = asset.dataUrl;
    });
    mediaMapRef.current = next;
    setMediaMap(next);
  }, []);

  return { mediaMap, mediaMapRef, mergeAssets, ready };
}

/**
 * Đề thi của riêng user: đọc top-level /test_records lọc theo userId
 * (đúng với rules đang deploy), cache localStorage theo uid, đẩy diff lên cloud.
 */
function useSyncedTests<T extends TestWithId>(
  skill: 'reading' | 'listening' | 'writing',
  uid: string | undefined,
  mediaMap: MediaMap,
  mediaMapRef: React.MutableRefObject<MediaMap>,
  mergeAssets: (assets: PendingMediaAsset[]) => void
) {
  const cacheKey = uid ? `ielts_${skill}_tests_${uid}` : '';
  const [items, setItems] = useState<T[]>(() => readCache<T>(cacheKey));
  const [ready, setReady] = useState(false);
  const snapshotRef = useRef<T[]>([]);
  const rawRemoteRef = useRef<any[]>([]);
  const itemsRef = useRef<T[]>(items);
  const localMediaCacheRef = useRef<{ source: T[]; map: MediaMap } | null>(null);
  const timerRef = useRef<any>(null);
  const syncBlockedRef = useRef(false);

  itemsRef.current = items;

  const getLocalMediaMap = useCallback((source: T[]): MediaMap => {
    const cached = localMediaCacheRef.current;
    if (cached && cached.source === source) return cached.map;
    const map = collectLocalMediaMap(source);
    localMediaCacheRef.current = { source, map };
    return map;
  }, []);

  const applyRemote = useCallback(
    (raw: any[], map: MediaMap) => {
      const local = itemsRef.current;
      const hydrationMap: MediaMap = { ...getLocalMediaMap(local), ...map };

      const hydrated = sortByUpdatedAtDesc(
        raw
          .filter((data) => isTestDoc(data, skill))
          .map((data) => {
            const { __docId, ...payload } = data;
            const clean = hydratePayloadFromCloud(payload, hydrationMap) as T;
            return { ...clean, id: String((payload as any).id || __docId) } as T;
          })
      );

      const previousRemote = snapshotRef.current;
      const merged = mergeRemoteWithLocal(hydrated, local, previousRemote);
      snapshotRef.current = hydrated;
      itemsRef.current = merged;
      setItems((prev) => (sameList(prev, merged) ? prev : merged));
    },
    [skill, getLocalMediaMap]
  );

  // Đổi tài khoản => reset về cache của tài khoản đó.
  useEffect(() => {
    setReady(false);
    snapshotRef.current = [];
    rawRemoteRef.current = [];
    localMediaCacheRef.current = null;
    syncBlockedRef.current = false;
    if (!uid) {
      itemsRef.current = [];
      setItems([]);
      return;
    }

    const cached = readCache<T>(cacheKey);
    itemsRef.current = cached;
    setItems(cached);

    const recordsRef = query(
      collection(db, 'test_records'),
      where('userId', '==', uid)
    );
    const unsubscribe = onSnapshot(
      recordsRef,
      (snap) => {
        const raw = snap.docs.map((d) => ({ ...(d.data() as any), __docId: d.id }));
        rawRemoteRef.current = raw;
        applyRemote(raw, mediaMapRef.current);
        setReady(true);
      },
      (err) => {
        reportFirestoreError(`Không thể tải dữ liệu ${skill} từ Firebase.`, err);
        // Không bật ready: tránh đẩy dữ liệu lên khi quyền đọc đang bị từ chối.
        syncBlockedRef.current = true;
      }
    );
    return () => unsubscribe();
  }, [uid, skill, cacheKey, applyRemote, mediaMapRef]);

  // Ảnh tải về sau => hydrate lại đề đã nhận.
  useEffect(() => {
    if (!uid || !rawRemoteRef.current.length) return;
    applyRemote(rawRemoteRef.current, mediaMap);
  }, [mediaMap, uid, applyRemote]);

  // Cache theo uid. Nếu localStorage đầy, bỏ ảnh để vẫn giữ dữ liệu chữ.
  useEffect(() => {
    if (!cacheKey) return;
    try {
      localStorage.setItem(cacheKey, JSON.stringify(items));
    } catch {
      try {
        localStorage.setItem(cacheKey, JSON.stringify(stripInlineImages(items)));
      } catch {
        // localStorage đầy: dữ liệu vẫn còn trên Firebase.
      }
    }
  }, [items, cacheKey]);

  // Đẩy khác biệt lên Firebase (debounce để gộp các thao tác sửa nhanh).
  useEffect(() => {
    if (!uid || !ready || syncBlockedRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      if (syncBlockedRef.current) return;
      try {
        const previous = snapshotRef.current;
        if (sameList(previous, items)) return;

        const previousById = new Map(previous.map((item) => [item.id, item]));
        const nextIds = new Set(items.map((item) => item.id));
        const changed = items.filter((item) => {
          const old = previousById.get(item.id);
          return !old || comparable(old) !== comparable(item);
        });
        const removed = previous.filter((item) => !nextIds.has(item.id));
        if (changed.length === 0 && removed.length === 0) return;

        const prepared: Array<{ id: string; payload: Record<string, any> }> = [];
        for (const item of changed) {
          // Giữ nguyên id như bản sync ổn định để không tạo bản trùng với dữ liệu cũ.
          const id = item.id;
          const now = item.updatedAt || new Date().toISOString();
          const { cleanPayload, assetsToUpload } = extractPayloadForCloud({
            ...item,
            id,
            userId: uid,
            skill,
            recordType: 'test',
            updatedAt: now,
          });
          if (assetsToUpload.length > 0) {
            mergeAssets(assetsToUpload);
            await uploadMediaAssets(uid, assetsToUpload);
          }
          prepared.push({ id, payload: sanitizeForFirestore(cleanPayload) });
        }

        const batch = writeBatch(db);
        prepared.forEach(({ id, payload }) => {
          batch.set(doc(db, 'test_records', id), payload);
        });
        removed.forEach((item) => {
          batch.delete(doc(db, 'test_records', item.id));
        });

        if (prepared.length > 0 || removed.length > 0) {
          await batch.commit();
          // Đánh dấu đã đồng bộ để tránh ghi lặp trước khi server echo về.
          snapshotRef.current = items;
        }
      } catch (err) {
        reportFirestoreError(`Không thể lưu dữ liệu ${skill} lên Firebase.`, err);
      }
    }, 700);

    return () => clearTimeout(timerRef.current);
  }, [items, uid, ready, skill, mergeAssets]);

  return { items, setItems, ready };
}

export const UserDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const uid = user?.uid;

  const media = useMediaAssets(uid);
  const reading = useSyncedTests<IELTSTest>(
    'reading',
    uid,
    media.mediaMap,
    media.mediaMapRef,
    media.mergeAssets
  );
  const listening = useSyncedTests<ListeningTest>(
    'listening',
    uid,
    media.mediaMap,
    media.mediaMapRef,
    media.mergeAssets
  );
  const writing = useSyncedTests<WritingTest>(
    'writing',
    uid,
    media.mediaMap,
    media.mediaMapRef,
    media.mergeAssets
  );

  const saveCloudDraft = useCallback(
    async (skill: CloudSkill, payload: Record<string, any>) => {
      if (!uid) return;
      const { assetsToUpload } = extractPayloadForCloud(payload);
      if (assetsToUpload.length > 0) media.mergeAssets(assetsToUpload);
      await saveCloudDraftRemote(uid, skill, payload);
    },
    [uid, media.mergeAssets]
  );

  const loadCloudDraft = useCallback(
    async (skill: CloudSkill) => {
      if (!uid) return null;
      return loadCloudDraftRemote(uid, skill, media.mediaMapRef.current);
    },
    [uid, media.mediaMapRef]
  );

  const clearCloudDraft = useCallback(
    async (skill: CloudSkill) => {
      if (!uid) return;
      await clearCloudDraftRemote(uid, skill);
    },
    [uid]
  );

  return (
    <UserDataContext.Provider
      value={{
        readingTests: reading.items,
        listeningTests: listening.items,
        writingTests: writing.items,
        setReadingTests: reading.setItems,
        setListeningTests: listening.setItems,
        setWritingTests: writing.setItems,
        dataReady: reading.ready && listening.ready && writing.ready && media.ready,
        saveCloudDraft,
        loadCloudDraft,
        clearCloudDraft,
      }}
    >
      {children}
    </UserDataContext.Provider>
  );
};

export const useUserData = () => {
  const context = useContext(UserDataContext);
  if (!context) throw new Error('useUserData must be used within a UserDataProvider');
  return context;
};
