export type RememberedCameraState = 'granted' | 'denied' | 'prompt';
export type RememberedPhotoState = 'granted' | 'denied' | 'prompt';

const CAMERA_PERMISSION_KEY = 'teacher_app_camera_permission_v1';
const LEGACY_CAMERA_KEY = 'teacher_app_camera_authorized_v1';
const PHOTO_PERMISSION_KEY = 'teacher_app_photo_permission_v1';

interface StoredCameraPermission {
  state: RememberedCameraState;
  updatedAt: string;
}

let inFlightCameraRequest: Promise<RememberedCameraState> | null = null;

export function getRememberedCameraPermission(): RememberedCameraState | null {
  try {
    const raw = localStorage.getItem(CAMERA_PERMISSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredCameraPermission;
      if (parsed?.state === 'granted' || parsed?.state === 'denied' || parsed?.state === 'prompt') {
        return parsed.state;
      }
    }
    if (localStorage.getItem(LEGACY_CAMERA_KEY) === 'true') {
      return 'granted';
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function setRememberedCameraPermission(state: RememberedCameraState): void {
  try {
    const payload: StoredCameraPermission = {
      state,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(CAMERA_PERMISSION_KEY, JSON.stringify(payload));
    if (state === 'granted') {
      localStorage.setItem(LEGACY_CAMERA_KEY, 'true');
    } else {
      localStorage.removeItem(LEGACY_CAMERA_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function clearRememberedCameraPermission(): void {
  try {
    localStorage.removeItem(CAMERA_PERMISSION_KEY);
    localStorage.removeItem(LEGACY_CAMERA_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getRememberedPhotoPermission(): RememberedPhotoState | null {
  try {
    const raw = localStorage.getItem(PHOTO_PERMISSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredCameraPermission;
      if (parsed?.state === 'granted' || parsed?.state === 'denied' || parsed?.state === 'prompt') {
        return parsed.state;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function setRememberedPhotoPermission(state: RememberedPhotoState): void {
  try {
    const payload: StoredCameraPermission = {
      state,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(PHOTO_PERMISSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write errors
  }
}

export function clearRememberedPhotoPermission(): void {
  try {
    localStorage.removeItem(PHOTO_PERMISSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks browser Camera permission and remembers first-time authorization
 * so subsequent app opens never re-prompt or cycle camera hardware needlessly.
 */
export async function ensureCameraPermissionOnce(): Promise<RememberedCameraState> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return getRememberedCameraPermission() || 'prompt';
  }

  let browserPermState: PermissionState | null = null;
  try {
    const perm = await navigator.permissions?.query?.({ name: 'camera' as PermissionName });
    if (perm) {
      browserPermState = perm.state;
      if (perm.state === 'granted') {
        setRememberedCameraPermission('granted');
        return 'granted';
      }
      if (perm.state === 'denied') {
        setRememberedCameraPermission('denied');
        return 'denied';
      }
    }
  } catch {
    // Permissions API for 'camera' unsupported (e.g. Safari/iOS WebKit)
  }

  const remembered = getRememberedCameraPermission();
  // If browser explicitly says 'prompt', user reset browser site settings -> re-request once.
  // If Permissions API is unsupported (browserPermState === null) and we already remembered 'granted' or 'denied',
  // trust remembered state without calling getUserMedia() on every app open.
  if (remembered === 'granted' && browserPermState !== 'prompt') {
    return 'granted';
  }
  if (remembered === 'denied' && browserPermState !== 'prompt') {
    return 'denied';
  }

  if (inFlightCameraRequest) {
    return inFlightCameraRequest;
  }

  inFlightCameraRequest = (async (): Promise<RememberedCameraState> => {
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      stream.getTracks().forEach((track) => track.stop());
      setRememberedCameraPermission('granted');
      return 'granted';
    } catch (err: any) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setRememberedCameraPermission('denied');
        return 'denied';
      }
      return remembered || 'prompt';
    } finally {
      inFlightCameraRequest = null;
    }
  })();

  return inFlightCameraRequest;
}
