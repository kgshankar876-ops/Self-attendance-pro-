import { DRIVE_REDIRECT_PENDING_KEY } from './drive-auth.mjs';

const ENABLED_KEY = 'self_attendance_drive_sync_enabled';
const ACCOUNT_KEY = 'self_attendance_drive_sync_account';
const LEGACY_ENABLED_KEY = 'vp_attendance_drive_sync_enabled';
const LEGACY_ACCOUNT_KEY = 'vp_attendance_drive_sync_account';
const LEGACY_REDIRECT_PENDING_KEY = 'vp_attendance_drive_redirect_pending';
const APP_PROPERTY_KEY = 'selfAttendanceCard';
const APP_PROPERTY_VALUE = 'automaticBackup';
const BACKUP_NAME = 'Kgshankar Attendance Card Auto Backup.json';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

const statusElement = document.getElementById('driveAutoSyncStatus');
const toggleButton = document.getElementById('driveAutoSyncBtn');
if (localStorage.getItem(ENABLED_KEY) === null &&
    localStorage.getItem(LEGACY_ENABLED_KEY) === 'true') {
  localStorage.setItem(ENABLED_KEY, 'true');
  localStorage.removeItem(LEGACY_ENABLED_KEY);
}
if (localStorage.getItem(ACCOUNT_KEY) === null) {
  const legacyAccountUid = localStorage.getItem(LEGACY_ACCOUNT_KEY);
  if (legacyAccountUid) {
    localStorage.setItem(ACCOUNT_KEY, legacyAccountUid);
    localStorage.removeItem(LEGACY_ACCOUNT_KEY);
  }
}
if (!localStorage.getItem(DRIVE_REDIRECT_PENDING_KEY) &&
    localStorage.getItem(LEGACY_REDIRECT_PENDING_KEY)) {
  localStorage.setItem(
    DRIVE_REDIRECT_PENDING_KEY,
    localStorage.getItem(LEGACY_REDIRECT_PENDING_KEY)
  );
  localStorage.removeItem(LEGACY_REDIRECT_PENDING_KEY);
}
let enabled = localStorage.getItem(ENABLED_KEY) === 'true';
let accountUid = localStorage.getItem(ACCOUNT_KEY);
let cloudUid = window.attendanceCloudUser?.uid || null;
let pendingRedirectAuthorization = null;
let accessToken = null;
let accessTokenExpiresAt = 0;
let saveTimer = null;
let retryTimer = null;
let retryDelay = 1000;
let saving = false;
let saveAgain = false;

function setStatus(message) {
  statusElement.textContent = message;
}

function updateButton() {
  const connected = Boolean(accessToken && cloudUid && cloudUid === accountUid);
  const label = connected
    ? 'Disable Google Drive Auto Backup'
    : enabled
      ? 'Reconnect Google Drive'
      : 'Enable Google Drive Auto Backup';
  toggleButton.setAttribute('aria-label', label);
  toggleButton.title = label;
}

function clearAccess() {
  accessToken = null;
  accessTokenExpiresAt = 0;
  clearTimeout(retryTimer);
  retryTimer = null;
  updateButton();
}

function requestAuthorization() {
  if (typeof window.attendanceCloud?.requestDriveAccess !== 'function') {
    return Promise.reject(new Error('Please sign in with Gmail and complete Firebase setup first.'));
  }
  return window.attendanceCloud.requestDriveAccess();
}

function completeAuthorization(authorization) {
  if (!cloudUid || authorization.uid !== cloudUid) {
    throw new Error('Gmail and Google Drive accounts must match.');
  }
  accessToken = authorization.accessToken;
  accessTokenExpiresAt = Date.now() + (50 * 60 * 1000);
  accountUid = authorization.uid;
  enabled = true;
  localStorage.setItem(ENABLED_KEY, 'true');
  localStorage.setItem(ACCOUNT_KEY, accountUid);
  updateButton();
  setStatus('Google Drive connected — starting backup…');
  scheduleSave(0);
}

async function enableOrReconnect() {
  if (!cloudUid) {
    setStatus('Please sign in with this Google account first.');
    return;
  }
  toggleButton.disabled = true;
  setStatus('Waiting for Google Drive permission…');
  try {
    const authorization = await requestAuthorization();
    if (authorization.redirecting) {
      setStatus('Complete Google permission and return to the app; backup will start automatically.');
      return;
    }
    completeAuthorization(authorization);
  } catch (error) {
    console.error('Google Drive authorization failed:', error);
    setStatus(`Google Drive not connected: ${error.message}`);
  } finally {
    toggleButton.disabled = false;
    updateButton();
  }
}

function disableSync() {
  enabled = false;
  localStorage.removeItem(ENABLED_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
  clearTimeout(saveTimer);
  clearTimeout(retryTimer);
  retryTimer = null;
  accountUid = null;
  clearAccess();
  setStatus('Google Drive Auto Backup is disabled.');
}

async function driveRequest(url, options = {}) {
  if (!accessToken || Date.now() >= accessTokenExpiresAt) {
    clearAccess();
    throw new Error('Google permission expired. Click the button to reconnect.');
  }
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...options.headers
    }
  });
  if (!response.ok) {
    const responseBody = await response.json().catch(() => ({}));
    if (response.status === 401) {
      clearAccess();
      throw new Error('Google permission expired. Click the button to reconnect.');
    }
    const error = new Error(responseBody.error?.message || `Google Drive error (${response.status})`);
    error.retryable = response.status === 429 || response.status >= 500;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

async function findBackupFile() {
  const query = `appProperties has { key='${APP_PROPERTY_KEY}' and value='${APP_PROPERTY_VALUE}' } and trashed=false`;
  const parameters = new URLSearchParams({
    q: query,
    pageSize: '10',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime)'
  });
  const result = await driveRequest(`${DRIVE_API}?${parameters}`);
  if (!Array.isArray(result.files)) {
    throw new Error('Google Drive returned an invalid file list response.');
  }
  return result.files[0] || null;
}

async function uploadLatestState() {
  const state = window.getAttendanceState();
  const metadata = {
    name: BACKUP_NAME,
    mimeType: 'application/json',
    appProperties: {
      [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE
    }
  };
  const existingFile = await findBackupFile();
  const url = existingFile
    ? `${UPLOAD_API}/${encodeURIComponent(existingFile.id)}?uploadType=multipart`
    : `${UPLOAD_API}?uploadType=multipart`;
  const boundary = `attendance_drive_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const body = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(state),
    `\r\n--${boundary}--`
  ].join('');
  await driveRequest(url, {
    method: existingFile ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  if (enabled && accessToken) {
    const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    setStatus(`✓ Backup updated on Google Drive (${now})`);
  }
}

async function saveLatestState() {
  if (!enabled || !accessToken || !cloudUid || cloudUid !== accountUid) return;
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  try {
    do {
      saveAgain = false;
      await uploadLatestState();
    } while (saveAgain && enabled && accessToken);
    retryDelay = 1000;
    clearTimeout(retryTimer);
    retryTimer = null;
  } catch (error) {
    console.error('Google Drive auto-backup failed:', error);
    setStatus(`Drive backup failed: ${error.message}`);
    if (enabled && accessToken && error.retryable !== false) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(saveLatestState, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 60000);
    }
  } finally {
    saving = false;
  }
}

function scheduleSave(delay = 800) {
  if (!enabled || !accessToken || !cloudUid || cloudUid !== accountUid) return;
  clearTimeout(saveTimer);
  clearTimeout(retryTimer);
  retryTimer = null;
  saveTimer = setTimeout(saveLatestState, delay);
}

toggleButton.addEventListener('click', () => {
  if (enabled && accessToken && cloudUid === accountUid) {
    disableSync();
    return;
  }
  enableOrReconnect();
});

window.addEventListener('attendance-state-changed', () => scheduleSave());
window.addEventListener('attendance-cloud-sync-complete', () => scheduleSave());
window.addEventListener('online', () => scheduleSave(0));
window.addEventListener('attendance-cloud-user-changed', (event) => {
  cloudUid = event.detail?.uid || null;
  if (!cloudUid || cloudUid !== accountUid) clearAccess();
  updateButton();
  if (pendingRedirectAuthorization) {
    if (!cloudUid) {
      setStatus('Google permission received — verifying Gmail account…');
      return;
    }
    const authorization = pendingRedirectAuthorization;
    pendingRedirectAuthorization = null;
    try {
      completeAuthorization(authorization);
    } catch (error) {
      console.error('Google Drive authorization failed:', error);
      setStatus(`Google Drive not connected: ${error.message}`);
    }
    return;
  }
  if (!cloudUid) {
    setStatus(enabled
      ? 'Drive backup is paused — sign in with your Gmail account.'
      : 'Firebase handles primary sync; sign in with Gmail to enable Drive Auto Backup.');
  } else if (enabled && cloudUid !== accountUid) {
    setStatus('Google account changed; reconnect with the matching Gmail account for Drive backup.');
  } else if (enabled && !accessToken) {
    setStatus('Drive Auto Backup is enabled, but permission is required again. Click the button.');
  } else if (enabled && accessToken) {
    scheduleSave(0);
  } else if (!enabled) {
    setStatus('Gmail connected — Firebase handles primary sync; Drive Auto Backup is optional.');
  }
});

updateButton();
if (enabled) {
  setStatus('Drive Auto Backup is enabled; reconnect Drive in this browser session.');
} else {
  setStatus('Firebase handles primary sync; Drive keeps an automatic secondary backup updated.');
}

window.attendanceCloudReady?.then(async () => {
  if (!localStorage.getItem(DRIVE_REDIRECT_PENDING_KEY)) return;
  try {
    const authorization = await window.attendanceCloud?.resolveDriveRedirectAccess();
    if (!authorization) return;
    if (!cloudUid) {
      pendingRedirectAuthorization = authorization;
      setStatus('Google permission received — verifying Gmail account…');
      return;
    }
    completeAuthorization(authorization);
  } catch (error) {
    console.error('Google Drive redirect authorization failed:', error);
    setStatus(`Google Drive not connected: ${error.message}`);
  }
});

window.attendanceDriveSync = {
  disable: disableSync,
  enable: enableOrReconnect,
  syncNow: saveLatestState
};
