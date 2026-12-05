import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile as fbUpdateProfile,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  doc,
  getDocs,
  setDoc,
  collection,
  onSnapshot,
  writeBatch,
  query,
  where,
  limit,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { UserProfile } from '../types';
import { reportFirestoreError, sanitizeForFirestore } from '../utils/firestoreData';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfileSettings: (settings: Partial<UserProfile>) => Promise<void>;
  /** Import thủ công dữ liệu localStorage cũ vào đúng tài khoản đang đăng nhập. */
  importLegacyLocalData: () => Promise<{ reading: number; listening: number }>;
  /** Xóa các đề từng được import/migrate để dọn tài khoản bị dính dữ liệu cũ. */
  clearImportedLegacyTests: () => Promise<number>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const LEGACY_READING_KEY = 'ielts_reading_review_v5';
export const LEGACY_LISTENING_KEY = 'listeningReviewsV3';

function readLegacyArray(key: string): any[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Còn dữ liệu localStorage cũ để import thủ công hay không. */
export function hasLegacyLocalData(): boolean {
  return (
    readLegacyArray(LEGACY_READING_KEY).length > 0 ||
    readLegacyArray(LEGACY_LISTENING_KEY).length > 0
  );
}

function clearUidCache(uid: string) {
  localStorage.removeItem(`ielts_reading_tests_${uid}`);
  localStorage.removeItem(`ielts_listening_tests_${uid}`);
}

/**
 * CHỈ được gọi khi user bấm nút import trong settings.
 * Không tự động chạy khi đăng nhập, nếu không tài khoản mới sẽ bị dính dữ liệu cũ.
 */
async function importLegacyLocalDataForUser(
  uid: string,
  email?: string | null
): Promise<{ reading: number; listening: number }> {
  const existing = await getDocs(
    query(collection(db, 'test_records'), where('userId', '==', uid), limit(1))
  );
  if (!existing.empty) {
    throw new Error('Tài khoản này đã có dữ liệu làm bài nên không import để tránh ghi đè.');
  }

  const batch = writeBatch(db);
  let reading = 0;
  let listening = 0;
  const migratedAt = new Date().toISOString();

  const push = (raw: any[], skill: 'reading' | 'listening') => {
    raw.forEach((item) => {
      if (!item || !item.id) return;
      batch.set(
        doc(db, 'test_records', String(item.id)),
        sanitizeForFirestore({
          ...item,
          userId: uid,
          userEmail: email,
          skill,
          migratedAt,
          updatedAt: (item as any).updatedAt || migratedAt,
        })
      );
      if (skill === 'reading') reading++;
      else listening++;
    });
  };

  push(readLegacyArray(LEGACY_READING_KEY), 'reading');
  push(readLegacyArray(LEGACY_LISTENING_KEY), 'listening');

  if (reading + listening === 0) return { reading: 0, listening: 0 };

  await batch.commit();
  clearUidCache(uid);
  // Đã chuyển sang cloud thì xóa bản gốc dùng chung để không import nhầm ở uid khác.
  localStorage.removeItem(LEGACY_READING_KEY);
  localStorage.removeItem(LEGACY_LISTENING_KEY);

  return { reading, listening };
}

/** Xóa riêng các đề có cờ migratedAt/syncedAt, giữ lại đề do chính user tạo. */
async function clearImportedLegacyTestsForUser(uid: string): Promise<number> {
  const snap = await getDocs(
    query(collection(db, 'test_records'), where('userId', '==', uid))
  );
  const imported = snap.docs.filter((d) => {
    const data = d.data() as any;
    return Boolean(data?.migratedAt || data?.syncedAt);
  });
  if (imported.length === 0) return 0;

  const batch = writeBatch(db);
  imported.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  clearUidCache(uid);
  return imported.length;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const unsubsRef = useRef<Array<() => void>>([]);

  // Theo dõi trạng thái đăng nhập + lắng nghe profile của riêng uid hiện tại.
  useEffect(() => {
    let active = true;

    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      unsubsRef.current.forEach((u) => u());
      unsubsRef.current = [];
      setUser(currentUser);
      setLoading(true);

      if (!currentUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      // Không tự động import localStorage cũ ở đây.
      // Mỗi uid bắt đầu với dữ liệu rỗng trừ khi user chủ động bấm "Import" trong settings.
      if (!active) return;

      const userDocRef = doc(db, 'users', currentUser.uid);
      const unsubProfile = onSnapshot(
        userDocRef,
        async (snap) => {
          try {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
            } else {
              const newProfile: UserProfile = {
                uid: currentUser.uid,
                email: currentUser.email || '',
                displayName:
                  currentUser.displayName ||
                  (currentUser.email ? currentUser.email.split('@')[0] : 'IELTS Candidate'),
                photoURL: currentUser.photoURL,
                targetBand: 8.0,
                // Để trống để mỗi tài khoản tự đặt ngày thi trong phần cài đặt.
                examDate: '',
                currentBand: 0,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              await setDoc(userDocRef, sanitizeForFirestore(newProfile));
              setProfile(newProfile);
            }
          } catch (err) {
            reportFirestoreError('Không thể tải/tạo hồ sơ Firebase.', err);
          } finally {
            setLoading(false);
          }
        },
        (err) => {
          reportFirestoreError('Không thể lắng nghe hồ sơ Firebase.', err);
          setLoading(false);
        }
      );
      unsubsRef.current.push(unsubProfile);
    });

    return () => {
      active = false;
      unsubscribeAuth();
      unsubsRef.current.forEach((u) => u());
      unsubsRef.current = [];
    };
  }, []);

  const signInWithGoogle = async () => {
    // Trên điện thoại, popup đăng nhập Google thường bị chặn hoặc đóng ngay
    // (đặc biệt iOS Safari / trình duyệt trong app). Dùng redirect để ổn định hơn.
    const isMobileBrowser =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(navigator.userAgent);

    if (isMobileBrowser) {
      await signInWithRedirect(auth, googleProvider);
      return;
    }

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (
        err.code === 'auth/popup-blocked' ||
        err.code === 'auth/cancelled-popup-request' ||
        err.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleProvider);
      } else {
        throw err;
      }
    }
  };

  const signInWithEmail = async (email: string, pass: string) => {
    await signInWithEmailAndPassword(auth, email, pass);
  };

  const signUpWithEmail = async (email: string, pass: string, name: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    if (name && cred.user) {
      await fbUpdateProfile(cred.user, { displayName: name });
    }
  };

  const logout = async () => {
    await fbSignOut(auth);
  };

  const updateProfileSettings = async (settings: Partial<UserProfile>) => {
    if (!user) return;
    const userDocRef = doc(db, 'users', user.uid);
    const updated = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(userDocRef, sanitizeForFirestore(updated), { merge: true });
    setProfile((prev) => (prev ? { ...prev, ...updated } : null));
  };

  const importLegacyLocalData = async () => {
    if (!user) throw new Error('Vui lòng đăng nhập trước khi import dữ liệu.');
    return importLegacyLocalDataForUser(user.uid, user.email);
  };

  const clearImportedLegacyTests = async () => {
    if (!user) return 0;
    return clearImportedLegacyTestsForUser(user.uid);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        logout,
        updateProfileSettings,
        importLegacyLocalData,
        clearImportedLegacyTests,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
