import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserLocalPersistence,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
const firestoreDatabaseId = (firebaseConfig as any).firestoreDatabaseId || '(default)';

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firestoreDatabaseId);
}
export const db = dbInstance;

// Ensure Firebase Auth session persists across closing & reopening the browser
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Could not enforce browserLocalPersistence:', err);
});

export const ALLOWED_DOMAIN = 'bangmaruad.ac.th';
const AUTH_REMEMBER_KEY = 'teacher_app_auth_remember_v1';
const OAUTH_SESSION_KEY = 'teacher_app_oauth_session_v1';
const OAUTH_SESSION_TTL_MS = 50 * 60 * 1000; // ~50 minutes (Google OAuth access token lasts ~60m)

export interface RememberedAuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  authorizedAt: string;
}

export const isAllowedEmail = (email?: string | null): boolean => {
  if (!email) return false;
  return email.toLowerCase().trim().endsWith(`@${ALLOWED_DOMAIN}`);
};

export const getRememberedAuthUser = (): RememberedAuthUser | null => {
  try {
    const raw = localStorage.getItem(AUTH_REMEMBER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RememberedAuthUser;
    if (parsed?.email && isAllowedEmail(parsed.email)) {
      return parsed;
    }
  } catch {
    // Ignore storage read error
  }
  return null;
};

const saveRememberedAuthUser = (user: User) => {
  if (!user.email || !isAllowedEmail(user.email)) return;
  try {
    const existing = getRememberedAuthUser();
    const record: RememberedAuthUser = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || existing?.displayName || '',
      photoURL: user.photoURL || existing?.photoURL || '',
      authorizedAt: existing?.authorizedAt || new Date().toISOString(),
    };
    localStorage.setItem(AUTH_REMEMBER_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage write error
  }
};

const clearRememberedAuthUser = () => {
  try {
    localStorage.removeItem(AUTH_REMEMBER_KEY);
  } catch {
    // Ignore
  }
};

// Short-lived tab/browser session OAuth token cache (sessionStorage only, never localStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

const loadValidSessionToken = (expectedEmail?: string | null): string | null => {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const raw = sessionStorage.getItem(OAUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number; email?: string };
    if (!parsed?.token || !parsed?.expiresAt) return null;
    if (Date.now() >= parsed.expiresAt) {
      sessionStorage.removeItem(OAUTH_SESSION_KEY);
      return null;
    }
    if (
      expectedEmail &&
      parsed.email &&
      parsed.email.toLowerCase().trim() !== expectedEmail.toLowerCase().trim()
    ) {
      return null;
    }
    cachedAccessToken = parsed.token;
    return cachedAccessToken;
  } catch {
    return null;
  }
};

const saveSessionToken = (token: string, email?: string | null) => {
  cachedAccessToken = token;
  try {
    sessionStorage.setItem(
      OAUTH_SESSION_KEY,
      JSON.stringify({
        token,
        email: email || '',
        expiresAt: Date.now() + OAUTH_SESSION_TTL_MS,
      })
    );
  } catch {
    // Ignore
  }
};

const clearSessionToken = () => {
  cachedAccessToken = null;
  try {
    sessionStorage.removeItem(OAUTH_SESSION_KEY);
  } catch {
    // Ignore
  }
};

const buildGoogleProvider = (options?: { forceSelectAccount?: boolean; loginHint?: string }) => {
  const p = new GoogleAuthProvider();
  p.addScope('https://www.googleapis.com/auth/spreadsheets');
  p.addScope('https://www.googleapis.com/auth/drive.file');

  const params: Record<string, string> = {
    hd: ALLOWED_DOMAIN,
  };
  if (options?.loginHint && !options?.forceSelectAccount) {
    params.login_hint = options.loginHint;
  } else {
    params.prompt = 'select_account';
  }
  p.setCustomParameters(params);
  return p;
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      // Check domain strictly
      if (!isAllowedEmail(user.email)) {
        await signOut(auth);
        clearSessionToken();
        clearRememberedAuthUser();
        if (onAuthFailure) onAuthFailure();
        return;
      }

      // Persist remembered authorization so subsequent visits stay authorized
      saveRememberedAuthUser(user);
      const token = loadValidSessionToken(user.email);
      if (onAuthSuccess) onAuthSuccess(user, token);
    } else if (!isSigningIn) {
      clearSessionToken();
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (options?: {
  forceSelectAccount?: boolean;
}): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const remembered = getRememberedAuthUser();
    const authProvider = buildGoogleProvider({
      forceSelectAccount: options?.forceSelectAccount,
      loginHint: remembered?.email,
    });
    const result = await signInWithPopup(auth, authProvider);

    // Enforce domain check: only @bangmaruad.ac.th
    const userEmail = result.user.email || '';
    if (!isAllowedEmail(userEmail)) {
      await signOut(auth);
      clearSessionToken();
      clearRememberedAuthUser();
      throw new Error(
        `ความปลอดภัย: อนุญาตเฉพาะบัญชีอีเมลสถานศึกษา @${ALLOWED_DOMAIN} เท่านั้น (บัญชี "${userEmail}" ไม่มีสิทธิ์เข้าถึงระบบ)`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่สามารถดึง Access Token จาก Google Auth ได้');
    }

    saveRememberedAuthUser(result.user);
    saveSessionToken(credential.accessToken, result.user.email);
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error: any) {
    // Gracefully handle user closing the popup or browser popup blocker
    if (
      error?.code === 'auth/popup-closed-by-user' ||
      error?.code === 'auth/cancelled-popup-request'
    ) {
      return null;
    }
    if (error?.code === 'auth/popup-blocked') {
      throw new Error(
        'เบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ กรุณาอนุญาตป็อปอัป (Allow Popups) สำหรับเว็บไซต์นี้แล้วลองใหม่อีกครั้ง'
      );
    }
    console.warn('Google Sign-in warning:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return loadValidSessionToken();
};

export const logout = async (): Promise<void> => {
  clearSessionToken();
  clearRememberedAuthUser();
  await signOut(auth);
};

