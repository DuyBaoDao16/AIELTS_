import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, browserLocalPersistence, setPersistence } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';

/**
 * Cấu hình Firebase được đọc từ project Firebase MỚI thông qua biến môi trường.
 * Xem `.env.example` để biết danh sách biến cần điền trong `.env.local`.
 */
const env = import.meta.env;

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
};

const databaseId = env.VITE_FIREBASE_DATABASE_ID || '';

/** Sẵn sàng đăng nhập/đồng bộ hay chưa (tất cả dữ liệu nằm trên project Firebase mới). */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

// Giá trị giữ chỗ chỉ để Firebase SDK khởi tạo an toàn khi chưa cấu hình.
// App sẽ chặn không cho đăng nhập cho đến khi isFirebaseConfigured === true.
const safeConfig = isFirebaseConfigured
  ? firebaseConfig
  : {
      apiKey: 'not-configured',
      authDomain: 'not-configured.firebaseapp.com',
      projectId: 'not-configured',
      appId: '1:0:web:0',
    };

const app = getApps().length > 0 ? getApp() : initializeApp(safeConfig);

export const auth = getAuth(app);
// Duy trì phiên đăng nhập trên trình duyệt.
setPersistence(auth, browserLocalPersistence).catch(() => {});

// named database (nếu có), ngược lại dùng (default)
export const db =
  isFirebaseConfigured && databaseId && databaseId !== '(default)'
    ? getFirestore(app, databaseId)
    : getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Kiểm tra kết nối lúc khởi động (không chặn luồng render).
async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client is offline or initializing.');
    }
  }
}
testConnection();

export default app;
