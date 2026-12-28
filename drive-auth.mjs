export const DRIVE_REDIRECT_PENDING_KEY = 'self_attendance_drive_redirect_pending';
const LEGACY_DRIVE_REDIRECT_PENDING_KEY = 'vp_attendance_drive_redirect_pending';

export function createDriveAccessRequester({
  auth,
  GoogleAuthProvider,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  shouldUseRedirect = () => false,
  storage
}) {
  return async function requestDriveAccess() {
    const user = auth.currentUser;
    if (!user) throw new Error('Please sign in with Gmail first.');
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/drive.file');

    if (shouldUseRedirect()) {
      if (typeof reauthenticateWithRedirect !== 'function') {
        throw new Error('Google Drive redirect authorization is not available in this browser.');
      }
      const redirectStorage = storage ?? globalThis.localStorage;
      redirectStorage.setItem(DRIVE_REDIRECT_PENDING_KEY, user.uid);
      try {
        await reauthenticateWithRedirect(user, provider);
        return { redirecting: true, uid: user.uid };
      } catch (error) {
        redirectStorage.removeItem(DRIVE_REDIRECT_PENDING_KEY);
        throw error;
      }
    }

    const result = await reauthenticateWithPopup(user, provider);
    if (result.user.uid !== user.uid) {
      throw new Error('Google account changed; Drive sync was not connected.');
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token was not received. Please grant permission again.');
    }
    return { accessToken: credential.accessToken, uid: user.uid };
  };
}

export async function resolveDriveRedirectAccess({
  auth,
  GoogleAuthProvider,
  getRedirectResult,
  storage
}) {
  const redirectStorage = storage ?? globalThis.localStorage;
  let expectedUid = redirectStorage.getItem(DRIVE_REDIRECT_PENDING_KEY);
  if (!expectedUid) {
    expectedUid = redirectStorage.getItem(LEGACY_DRIVE_REDIRECT_PENDING_KEY);
    if (expectedUid) {
      redirectStorage.setItem(DRIVE_REDIRECT_PENDING_KEY, expectedUid);
      redirectStorage.removeItem(LEGACY_DRIVE_REDIRECT_PENDING_KEY);
    }
  }
  if (!expectedUid) return null;

  try {
    const result = await getRedirectResult(auth);
    if (!result) throw new Error('Google authorization was not completed. Please try again.');
    if (result.user.uid !== expectedUid) {
      throw new Error('Google account changed; Drive sync was not connected.');
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token was not received. Please grant permission again.');
    }
    return { accessToken: credential.accessToken, uid: expectedUid };
  } finally {
    redirectStorage.removeItem(DRIVE_REDIRECT_PENDING_KEY);
  }
}
