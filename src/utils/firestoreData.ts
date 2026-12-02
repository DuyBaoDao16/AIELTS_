/**
 * Firestore không chấp nhận giá trị `undefined` trong document.
 *
 * State của app (đề thi, profile, ...) thường có các field như
 * `passageNumber: undefined`, `passages: undefined`, `currentBand: undefined`.
 * Nếu ghi trực tiếp, `WriteBatch.set()` / `setDoc()` sẽ throw **trước khi commit**,
 * làm toàn bộ thao tác lỗi âm thầm: dữ liệu chỉ nằm trong localStorage còn
 * Firebase thì trống. Hàm này làm sạch dữ liệu đệ quy trước mỗi lần ghi.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function sanitizeForFirestore<T>(value: T): T {
  if (value === undefined) return undefined as T; // object/array sẽ bỏ key này
  if (value === null) return null as T;

  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : null) as T;
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeForFirestore(item))
      .filter((item) => item !== undefined) as T;
  }

  if (value instanceof Date || isPlainObject(value)) {
    if (value instanceof Date) return value;
    const clean: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
      const sanitized = sanitizeForFirestore(item);
      if (sanitized !== undefined) clean[key] = sanitized;
    });
    return clean as T;
  }

  // Timestamp, DocumentReference, GeoPoint, FieldValue(increment/arrayUnion...) ...
  // là các object đặc biệt của Firestore → giữ nguyên, không đụng vào.
  return value;
}

/** Báo lỗi đồng bộ ra console và hiển thị toast trong App (nếu có). */
export function reportFirestoreError(message: string, error?: unknown): void {
  console.error(message, error ?? '');
  const code = typeof (error as any)?.code === 'string' ? (error as any).code : '';
  const detail = code ? `${message} [${code}]` : message;
  try {
    window.dispatchEvent(new CustomEvent<string>('aielts:firestore-error', { detail }));
  } catch {
    // Không có window (SSR/test) thì chỉ log.
  }
}
