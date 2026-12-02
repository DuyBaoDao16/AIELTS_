export interface JsonModelStep {
  model: string;
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'MINIMAL';
  stripSchema?: boolean;
}

/**
 * Valid, active free-tier Gemini models supported by @google/genai.
 * Primary: gemini-4-hydrogen, Secondary fallback: gemini-3.1-flash-lite.
 */
export const TEXT_FALLBACK_MODELS: readonly string[] = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

export const JSON_FALLBACK_LADDER: readonly JsonModelStep[] = [
  { model: 'gemini-4-hydrogen', thinkingLevel: 'LOW' },
  { model: 'gemini-3.1-flash-lite', thinkingLevel: 'LOW' },
  { model: 'gemini-4-hydrogen', stripSchema: true },
  { model: 'gemini-3.1-flash-lite', thinkingLevel: 'MINIMAL', stripSchema: true },
];

export const STREAM_FALLBACK_MODELS: ReadonlyArray<{
  model: string;
  thinkingLevel: 'LOW';
}> = [
  { model: 'gemini-4-hydrogen', thinkingLevel: 'LOW' },
  { model: 'gemini-3.1-flash-lite', thinkingLevel: 'LOW' },
];

export function isTransientGeminiError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : JSON.stringify(err || '');
  const upper = msg.toUpperCase();
  return (
    upper.includes('503') ||
    upper.includes('429') ||
    upper.includes('502') ||
    upper.includes('504') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED') ||
    upper.includes('TIMEOUT') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('ECONNRESET') ||
    upper.includes('FETCH FAILED')
  );
}

export function formatFriendlyGeminiError(
  err: unknown,
  fallback = 'Không thể kết nối đến hệ thống AI. Vui lòng thử lại sau giây lát.'
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : JSON.stringify(err || '');
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;

  const upper = trimmed.toUpperCase();
  if (
    upper.includes('GEMINI_API_KEY') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('"CODE":403')
  ) {
    return 'Khóa kết nối AI chưa hợp lệ hoặc chưa được cấu hình. Vui lòng kiểm tra GEMINI_API_KEY trong phần Settings > Secrets.';
  }

  if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND')) {
    return 'Máy chủ AI đang quá tải lưu lượng tạm thời (503). Hệ thống đã tự động thử qua mô hình dự phòng nhưng vẫn đang bận — vui lòng đợi 10–15 giây rồi bấm "Thử quét lại ngay".';
  }

  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED')) {
    return 'Hệ thống AI đang chạm giới hạn lưu lượng tạm thời (429). Vui lòng đợi 10–15 giây rồi bấm thử lại.';
  }

  if (upper.includes('TIMEOUT') || upper.includes('ETIMEDOUT') || upper.includes('ABORTED')) {
    return 'Quá trình phân tích mất quá nhiều thời gian do ảnh lớn hoặc mạng chậm. Hãy thử giảm số ảnh mỗi lượt hoặc bấm thử lại.';
  }

  if (upper.includes('INVALID_ARGUMENT') || upper.includes('"CODE":400')) {
    return 'Dữ liệu ảnh hoặc nội dung gửi lên chưa hợp lệ / vượt kích thước cho phép. Vui lòng kiểm tra lại ảnh rồi thử lại.';
  }

  // Extract readable inner message if error string is JSON-wrapped
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const innerMsg = parsed?.error?.message || parsed?.message;
      if (typeof innerMsg === 'string' && innerMsg.trim()) {
        return innerMsg.trim();
      }
    } catch {
      // keep raw fallback check below
    }
  }

  return trimmed;
}

export function getGeminiHttpStatusCode(err: unknown): number {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : JSON.stringify(err || '');
  const upper = raw.toUpperCase();
  if (
    upper.includes('GEMINI_API_KEY') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('"CODE":403')
  ) {
    return 403;
  }
  if (
    upper.includes('429') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('GIỚI HẠN LƯU LƯỢNG')
  ) {
    return 429;
  }
  if (
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('QUÁ TẢI') ||
    upper.includes('OVERLOADED')
  ) {
    return 503;
  }
  if (upper.includes('504') || upper.includes('TIMEOUT') || upper.includes('ETIMEDOUT')) {
    return 504;
  }
  if (upper.includes('INVALID_ARGUMENT') || upper.includes('"CODE":400')) {
    return 400;
  }
  return 500;
}

export function computeRetryDelayMs(
  roundIndex: number,
  isTransient: boolean,
  jitterMs = 0
): number {
  if (!isTransient) return 200;
  const base = 1500 * (Math.max(0, Math.floor(roundIndex)) + 1);
  return Math.min(5500, base + Math.max(0, Math.floor(jitterMs)));
}

export function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function parseApiResponse(res: Response): Promise<any> {
  const raw = await res.text();
  try {
    return JSON.parse(raw);
  } catch {
    const trimmed = raw.trim();
    const looksLikeHtmlOrEmpty = !trimmed || trimmed.startsWith('<');
    const friendlyByStatus =
      res.status === 503
        ? 'Máy chủ AI đang quá tải lưu lượng tạm thời (503). Vui lòng đợi 10–15 giây rồi bấm thử lại.'
        : res.status === 429
        ? 'Hệ thống AI đang chạm giới hạn lưu lượng tạm thời (429). Vui lòng đợi 10–15 giây rồi thử lại.'
        : res.status === 413
        ? 'Ảnh gửi lên quá nặng so với giới hạn máy chủ (413). Hệ thống sẽ tự tách nhỏ ảnh để quét lại.'
        : res.status === 502 || res.status === 504
        ? `Kết nối tới máy chủ AI bị gián đoạn tạm thời (HTTP ${res.status}). Hệ thống sẽ thử lại hoặc bạn có thể bấm thử lại ngay.`
        : looksLikeHtmlOrEmpty
        ? 'Kết nối tới máy chủ bị gián đoạn hoặc phản hồi trống (không phải JSON). Hệ thống sẽ tự tách ảnh thử lại.'
        : res.ok
        ? 'Phản hồi từ máy chủ AI không đúng định dạng JSON.'
        : `Máy chủ trả về lỗi HTTP ${res.status}. Vui lòng thử lại sau giây lát.`;
    return {
      success: false,
      error: friendlyByStatus,
      isNonJson: true,
    };
  }
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const size = Math.max(1, Math.floor(chunkSize));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}
