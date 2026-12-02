import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { reportFirestoreError, sanitizeForFirestore } from './firestoreData';
import {
  extractDraftMediaForCloud,
  hydrateDraftMediaFromCloud,
  PendingMediaAsset,
  sanitizeFirestoreId,
} from './cloudMediaUtils';

export type CloudSkill = 'reading' | 'listening';
export type MediaMap = Record<string, string>;

/** Đã upload trong phiên hiện tại để tránh getDoc/setDoc lặp lại. */
const uploadedAssetIds = new Set<string>();

/**
 * Project đang dùng rules top-level `/test_records/{id}` (mọi doc đều cần
 * field `userId` trùng uid). Vì vậy draft và media asset cũng được lưu trong
 * collection này, phân biệt bằng `recordType`, thay vì dùng subcollection
 * `/users/{uid}/...` vốn bị rules từ chối.
 */
function mediaDocId(uid: string, assetId: string): string {
  return safeRecordId(`media_${uid}_${assetId}`, 'media-asset');
}

function draftDocId(uid: string, skill: CloudSkill): string {
  return safeRecordId(`draft_${uid}_${skill}`, `draft-${skill}`);
}

/** Tách mọi ảnh base64 thành `img://<id>` + asset cần upload. */
export function extractPayloadForCloud(payload: Record<string, any>): {
  cleanPayload: Record<string, any>;
  assetsToUpload: PendingMediaAsset[];
} {
  return extractDraftMediaForCloud(payload);
}

/** Khôi phục `img://<id>` thành data URL từ media map. */
export function hydratePayloadFromCloud(
  payload: Record<string, any>,
  mediaMap: MediaMap
): Record<string, any> {
  return hydrateDraftMediaFromCloud(payload, mediaMap);
}

/** Upload asset ảnh (id theo nội dung nên upload lại vẫn an toàn). */
export async function uploadMediaAssets(uid: string, assets: PendingMediaAsset[]): Promise<void> {
  for (const asset of assets) {
    const cacheKey = `${uid}:${asset.id}`;
    if (uploadedAssetIds.has(cacheKey)) continue;

    const ref = doc(db, 'test_records', mediaDocId(uid, asset.id));
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        uploadedAssetIds.add(cacheKey);
        continue;
      }
      const now = new Date().toISOString();
      await setDoc(
        ref,
        sanitizeForFirestore({
          id: asset.id,
          userId: uid,
          ownerId: uid,
          recordType: 'mediaAsset',
          mimeType: asset.mimeType,
          dataUrl: asset.dataUrl,
          sizeBytes: asset.sizeBytes,
          createdAt: now,
          updatedAt: now,
        })
      );
      uploadedAssetIds.add(cacheKey);
    } catch (error) {
      reportFirestoreError('Không thể lưu ảnh lên Firebase.', error);
    }
  }
}

/** Lắng nghe toàn bộ media asset của user (lọc theo recordType). */
export function subscribeMediaAssets(
  uid: string,
  onMap: (map: MediaMap) => void,
  onError?: (error: unknown) => void
): () => void {
  const ref = query(collection(db, 'test_records'), where('userId', '==', uid));
  return onSnapshot(
    ref,
    (snapshot) => {
      const nextMap: MediaMap = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (
          data?.recordType === 'mediaAsset' &&
          typeof data.id === 'string' &&
          typeof data.dataUrl === 'string'
        ) {
          nextMap[data.id] = data.dataUrl;
          uploadedAssetIds.add(`${uid}:${data.id}`);
        }
      });
      onMap(nextMap);
    },
    (error) => {
      reportFirestoreError('Không thể tải ảnh từ Firebase.', error);
      onError?.(error);
    }
  );
}

/** Lưu draft của một kỹ năng; ảnh được tách sang asset riêng. */
export async function saveCloudDraft(
  uid: string,
  skill: CloudSkill,
  payload: Record<string, any>
): Promise<void> {
  const { cleanPayload, assetsToUpload } = extractPayloadForCloud(payload);
  await uploadMediaAssets(uid, assetsToUpload);

  const ref = doc(db, 'test_records', draftDocId(uid, skill));
  try {
    const snap = await getDoc(ref);
    const now = new Date().toISOString();
    await setDoc(
      ref,
      sanitizeForFirestore({
        id: skill,
        userId: uid,
        ownerId: uid,
        recordType: 'draft',
        skill,
        payload: cleanPayload,
        createdAt: snap.exists() ? snap.data()?.createdAt || now : now,
        updatedAt: now,
      })
    );
  } catch (error) {
    reportFirestoreError('Không thể lưu bản nháp lên Firebase.', error);
  }
}

/** Tải draft và khôi phục ảnh từ media map. */
export async function loadCloudDraft(
  uid: string,
  skill: CloudSkill,
  mediaMap: MediaMap
): Promise<Record<string, any> | null> {
  try {
    const snap = await getDoc(doc(db, 'test_records', draftDocId(uid, skill)));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (
      data?.recordType !== 'draft' ||
      data?.skill !== skill ||
      !data?.payload ||
      typeof data.payload !== 'object'
    ) {
      return null;
    }
    return hydratePayloadFromCloud(data.payload, mediaMap);
  } catch (error) {
    reportFirestoreError('Không thể tải bản nháp từ Firebase.', error);
    return null;
  }
}

/** Xoá draft của một kỹ năng. */
export async function clearCloudDraft(uid: string, skill: CloudSkill): Promise<void> {
  try {
    const ref = doc(db, 'test_records', draftDocId(uid, skill));
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data()?.ownerId === uid) await deleteDoc(ref);
  } catch (error) {
    reportFirestoreError('Không thể xoá bản nháp trên Firebase.', error);
  }
}

/** Chuẩn hoá id tài liệu trước khi ghi test_records. */
export function safeRecordId(rawId: string | undefined | null, fallbackPrefix = 'record'): string {
  return sanitizeFirestoreId(rawId, fallbackPrefix);
}
