import {
  applyConflictChoice,
  equalAttendanceState,
  mergeAttendanceState
} from './state-merge.mjs';
import {
  createDriveAccessRequester,
  resolveDriveRedirectAccess
} from './drive-auth.mjs';

const CLOUD_OWNER_KEY = 'self_attendance_cloud_owner';
const CLOUD_SYNCED_STATE_KEY = 'self_attendance_cloud_synced_state';
const CLOUD_CONFLICT_KEY = 'self_attendance_cloud_conflict';
const firebaseConfig = window.firebaseConfig || {};
const cloudStatus = document.getElementById('cloudAccountStatus');
const signInButton = document.getElementById('cloudSignInBtn');
const signOutButton = document.getElementById('cloudSignOutBtn');
let resolveCloudReady;
window.attendanceCloudReady = new Promise((resolve) => {
  resolveCloudReady = resolve;
});
window.attendanceCloudUser = null;

function setCloudStatus(message) {
  cloudStatus.textContent = message;
}

function setAccountUI(user) {
  signInButton.hidden = Boolean(user);
  signOutButton.hidden = !user;
}

function setSyncedStatus(user) {
  setCloudStatus(`✓ ${user.email || 'Google account'} — Synced with Cloud`);
}

function readSyncedState(user) {
  if (localStorage.getItem(CLOUD_OWNER_KEY) !== user.uid) return null;
  const raw = localStorage.getItem(CLOUD_SYNCED_STATE_KEY);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error('Could not read the last synced state:', error);
    return null;
  }
}

function storeSyncedState(state, user) {
  localStorage.setItem(CLOUD_OWNER_KEY, user.uid);
  localStorage.setItem(CLOUD_SYNCED_STATE_KEY, JSON.stringify(state));
}

function statesEqual(left, right) {
  return equalAttendanceState(left, right);
}

function announceConflicts(conflict) {
  queueMicrotask(() => {
    window.dispatchEvent(new CustomEvent('attendance-cloud-conflict', {
      detail: { conflicts: conflict.conflicts }
    }));
  });
  setCloudStatus(`⚠️ ${conflict.conflicts.length} conflicting changes — please choose.`);
}

function restoreCloudState(state) {
  if (state !== null && !globalThis.AttendanceAppState.isValidAttendanceState(state)) {
    setCloudStatus('Cloud backup format is invalid; local data is safe.');
    return false;
  }
  window.dispatchEvent(new CustomEvent('attendance-cloud-restore', { detail: state }));
  return true;
}

const hasFirebaseConfig = ['apiKey', 'authDomain', 'projectId', 'appId']
  .every((key) => typeof firebaseConfig[key] === 'string' && firebaseConfig[key].trim());

if (!hasFirebaseConfig) {
  setCloudStatus('Add Firebase config to enable Cloud sync (see README).');
  signInButton.disabled = true;
  signOutButton.hidden = true;
  window.attendanceCloud = {
    signIn: () => setCloudStatus('Please fill in Firebase project details in firebase-config.js first.'),
    signOut: () => {},
    requestDriveAccess: async () => {
      throw new Error('Please complete Firebase setup and Gmail sign-in first.');
    }
  };
  resolveCloudReady();
} else {
  try {
    const [
      { initializeApp },
      {
        getAuth,
        GoogleAuthProvider,
        getRedirectResult,
        onAuthStateChanged,
        reauthenticateWithPopup,
        reauthenticateWithRedirect,
        signInWithPopup,
        signOut
      },
      { initializeFirestore, doc, getDoc, onSnapshot, runTransaction, serverTimestamp }
    ] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js')
    ]);

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = initializeFirestore(app, {
      experimentalForceLongPolling: true
    });
    const requestDriveAccess = createDriveAccessRequester({
      auth,
      GoogleAuthProvider,
      reauthenticateWithPopup,
      reauthenticateWithRedirect
    });
    let activeUser = null;
    let unsubscribeSnapshot = null;
    let saveTimer = null;
    let syncQueue = Promise.resolve();
    let pendingConflict = null;
    let needsInitialCloudLoad = false;
    let retryInitialCloudLoad = null;

    function isOfflineFirestoreError(error) {
      const code = error?.code || '';
      const message = error?.message || '';
      return code === 'unavailable' ||
        /client is offline|could not reach cloud firestore|failed to get document because the client is offline/i.test(message);
    }

    function setOfflineStatus() {
      setCloudStatus('Offline — local data is safe. Will sync automatically when online.');
    }

    async function signIn() {
      try {
        await signInWithPopup(auth, new GoogleAuthProvider());
      } catch (error) {
        console.error('Google sign-in failed:', error);
        setCloudStatus(`Sign-in failed: ${error.message}`);
      }
    }

    async function signOutFromCloud() {
      try {
        await signOut(auth);
      } catch (error) {
        console.error('Sign-out failed:', error);
        setCloudStatus(`Sign-out failed: ${error.message}`);
      }
    }

    async function syncCurrentState(user) {
      if (activeUser?.uid !== user.uid || pendingConflict) return;

      const localState = window.getAttendanceState();
      const baseState = readSyncedState(user);
      const userDocument = doc(db, 'users', user.uid);
      const result = await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(userDocument);
        const cloudState = snapshot.exists() ? snapshot.data().state : null;

        if (cloudState !== null &&
            !globalThis.AttendanceAppState.isValidAttendanceState(cloudState)) {
          return { invalidRemote: true };
        }

        if (cloudState === null) {
          transaction.set(userDocument, {
            state: localState,
            updatedAt: serverTimestamp()
          });
          return { state: localState, conflicts: [], cloudState: null };
        }

        if (baseState === null) {
          return { state: cloudState, conflicts: [], adoptRemote: true };
        }

        const merged = mergeAttendanceState(baseState, localState, cloudState);
        if (merged.conflicts.length > 0) {
          return {
            state: merged.state,
            conflicts: merged.conflicts,
            cloudState
          };
        }

        if (!statesEqual(merged.state, cloudState)) {
          transaction.set(userDocument, {
            state: merged.state,
            updatedAt: serverTimestamp()
          });
        }
        return { state: merged.state, conflicts: [], cloudState };
      });

      if (activeUser?.uid !== user.uid) return;
      if (result.invalidRemote) {
        setCloudStatus('Cloud backup format is invalid; local data is safe.');
        return;
      }

      if (result.adoptRemote) {
        if (!restoreCloudState(result.state)) return;
        storeSyncedState(result.state, user);
        window.dispatchEvent(new CustomEvent('attendance-cloud-sync-complete', {
          detail: { state: result.state }
        }));
        setSyncedStatus(user);
        return;
      }

      if (result.conflicts.length > 0) {
        if (!statesEqual(window.getAttendanceState(), localState)) {
          setTimeout(() => requestSync(user), 0);
          return;
        }
        pendingConflict = {
          uid: user.uid,
          cloudState: result.cloudState,
          mergedState: result.state,
          conflicts: result.conflicts
        };
        localStorage.setItem(CLOUD_CONFLICT_KEY, JSON.stringify(pendingConflict));
        if (!statesEqual(result.state, localState)) restoreCloudState(result.state);
        announceConflicts(pendingConflict);
        return;
      }

      storeSyncedState(result.state, user);
      if (!statesEqual(window.getAttendanceState(), localState)) {
        setTimeout(() => requestSync(user), 0);
      } else if (!statesEqual(result.state, localState)) {
        restoreCloudState(result.state);
      }
      if (statesEqual(window.getAttendanceState(), result.state)) {
        window.dispatchEvent(new CustomEvent('attendance-cloud-sync-complete', {
          detail: { state: result.state }
        }));
      }
      setSyncedStatus(user);
    }

    function requestSync(user = activeUser) {
      if (!user || activeUser?.uid !== user.uid || pendingConflict) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setOfflineStatus();
        return;
      }
      syncQueue = syncQueue
        .then(() => syncCurrentState(user))
        .catch((error) => {
          if (isOfflineFirestoreError(error)) {
            console.warn('Cloud sync deferred while offline:', error.message);
            setOfflineStatus();
            return;
          }
          console.error('Cloud sync failed:', error);
          setCloudStatus(`Cloud sync issue: ${error.message} — local data is safe.`);
        });
      return syncQueue;
    }

    window.attendanceCloud = {
      signIn,
      signOut: signOutFromCloud,
      requestDriveAccess,
      resolveDriveRedirectAccess: () => resolveDriveRedirectAccess({
        auth,
        GoogleAuthProvider,
        getRedirectResult
      }),
      resolveConflicts(choices) {
        if (!pendingConflict || activeUser?.uid !== pendingConflict.uid) return;
        const conflict = pendingConflict;
        const state = window.getAttendanceState();
        conflict.conflicts.forEach((item, index) => {
          const selected = choices[index] === 'remote' ? item.remote : item.local;
          applyConflictChoice(state, item, selected);
        });
        storeSyncedState(conflict.cloudState, activeUser);
        pendingConflict = null;
        localStorage.removeItem(CLOUD_CONFLICT_KEY);
        restoreCloudState(state);
        setCloudStatus('Syncing selected changes to Cloud…');
        requestSync();
      }
    };
    resolveCloudReady();

    onAuthStateChanged(auth, async (user) => {
      clearTimeout(saveTimer);
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }
      activeUser = user;
      pendingConflict = null;
      needsInitialCloudLoad = false;
      retryInitialCloudLoad = null;
      setAccountUI(user);
      window.attendanceCloudUser = user
        ? { uid: user.uid, email: user.email || '' }
        : null;
      window.dispatchEvent(new CustomEvent('attendance-cloud-user-changed', {
        detail: window.attendanceCloudUser
      }));

      if (!user) {
        setCloudStatus('Not signed in — data will be saved on this device only.');
        return;
      }

      setCloudStatus(`${user.email || 'Google account'}: Checking Cloud data…`);
      const userDocument = doc(db, 'users', user.uid);

      async function performInitialCloudLoad() {
        const savedConflict = localStorage.getItem(CLOUD_CONFLICT_KEY);
        if (savedConflict) {
          try {
            const parsedConflict = JSON.parse(savedConflict);
            if (parsedConflict.uid === user.uid && Array.isArray(parsedConflict.conflicts)) {
              pendingConflict = parsedConflict;
              if (parsedConflict.mergedState) restoreCloudState(parsedConflict.mergedState);
              announceConflicts(pendingConflict);
            }
          } catch (error) {
            console.error('Could not restore pending cloud conflicts:', error);
            localStorage.removeItem(CLOUD_CONFLICT_KEY);
          }
        }

        if (pendingConflict) {
          needsInitialCloudLoad = false;
          return;
        }

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          needsInitialCloudLoad = true;
          setOfflineStatus();
          return;
        }

        const snapshot = await getDoc(userDocument);
        if (activeUser?.uid !== user.uid) return;
        needsInitialCloudLoad = false;
        if (snapshot.exists()) {
          const cloudState = snapshot.data().state;
          const baseState = readSyncedState(user);
          const hasUnsyncedLocalChanges = baseState !== null &&
            !statesEqual(window.getAttendanceState(), baseState);
          if (hasUnsyncedLocalChanges) {
            await requestSync(user);
          } else {
            if (!restoreCloudState(cloudState)) return;
            storeSyncedState(cloudState, user);
            window.dispatchEvent(new CustomEvent('attendance-cloud-sync-complete', {
              detail: { state: cloudState }
            }));
            setSyncedStatus(user);
          }
        } else {
          const previousOwner = localStorage.getItem(CLOUD_OWNER_KEY);
          if (previousOwner && previousOwner !== user.uid) {
            restoreCloudState(null);
          }
          localStorage.removeItem(CLOUD_SYNCED_STATE_KEY);
          localStorage.setItem(CLOUD_OWNER_KEY, user.uid);
          await requestSync(user);
        }
      }

      try {
        await performInitialCloudLoad();
      } catch (error) {
        if (activeUser?.uid !== user.uid) return;
        if (isOfflineFirestoreError(error)) {
          needsInitialCloudLoad = true;
          console.warn('Cloud Firestore temporarily unreachable; operating in offline mode.');
          setOfflineStatus();
        } else {
          console.error('Cloud data load failed:', error);
          setCloudStatus(`Could not load Cloud data: ${error.message} — local data is safe.`);
        }
      }

      if (activeUser?.uid !== user.uid) return;
      unsubscribeSnapshot = onSnapshot(userDocument, (updatedSnapshot) => {
        if (!updatedSnapshot.exists() || updatedSnapshot.metadata.hasPendingWrites) return;
        needsInitialCloudLoad = false;
        const updatedState = updatedSnapshot.data().state;
        if (pendingConflict) return;
        const baseState = readSyncedState(user);
        const localState = window.getAttendanceState();
        if (baseState !== null && statesEqual(updatedState, baseState)) return;
        if (baseState !== null && statesEqual(localState, baseState)) {
          if (restoreCloudState(updatedState)) {
            storeSyncedState(updatedState, user);
            window.dispatchEvent(new CustomEvent('attendance-cloud-sync-complete', {
              detail: { state: updatedState }
            }));
            setSyncedStatus(user);
          }
        } else {
          requestSync(user);
        }
      }, (error) => {
        if (isOfflineFirestoreError(error)) {
          console.warn('Cloud sync listener waiting for connection:', error.message);
          setOfflineStatus();
          return;
        }
        console.error('Cloud sync listener failed:', error);
        setCloudStatus(`Cloud sync issue: ${error.message}`);
      });

      retryInitialCloudLoad = () => {
        if (activeUser?.uid !== user.uid || !needsInitialCloudLoad) return;
        performInitialCloudLoad().catch((error) => {
          if (isOfflineFirestoreError(error)) {
            setOfflineStatus();
          } else {
            console.error('Cloud retry failed:', error);
          }
        });
      };
    });

    window.addEventListener('attendance-state-changed', () => {
      if (!activeUser || pendingConflict) return;
      clearTimeout(saveTimer);
      const user = activeUser;
      saveTimer = setTimeout(() => requestSync(user), 500);
    });

    window.addEventListener('online', () => {
      if (!activeUser) return;
      if (needsInitialCloudLoad && retryInitialCloudLoad) {
        retryInitialCloudLoad();
      } else {
        requestSync(activeUser);
      }
    });

    window.addEventListener('attendance-cloud-conflict-resolved', () => {
      const dialog = document.getElementById('cloudConflictDialog');
      if (dialog?.open) dialog.close();
    });

    window.addEventListener('attendance-cloud-conflict', (event) => {
      const dialog = document.getElementById('cloudConflictDialog');
      const list = document.getElementById('cloudConflictList');
      const count = document.getElementById('cloudConflictCount');
      if (!dialog || !list || !count) return;

      const describePath = (path) => {
        const fieldNames = {
          st: 'Attendance',
          at: 'Overtime',
          upad: 'Advance',
          sign: 'Signature',
          rate: 'Daily Rate',
          otRate: 'OT Rate',
          workerSign: 'Worker Signature',
          name: 'Name',
          card: 'ID',
          address: 'Address',
          punchLogs: 'Punch Logs',
          inTs: 'Punch In',
          outTs: 'Punch Out',
          date: 'Date',
          note: 'Note',
          workerName: 'Worker'
        };
        if (path[0] === 'records') {
          const recordKey = path[1] || '';
          const separator = recordKey.lastIndexOf('_');
          const workerId = separator < 0 ? recordKey : recordKey.slice(0, separator);
          const month = separator < 0 ? '' : recordKey.slice(separator + 1);
          const day = path[2] === 'rows' && /^\d+$/.test(path[3] || '')
            ? ` · Day ${Number(path[3]) + 1}`
            : '';
          const field = fieldNames[path[path.length - 1]] || path[path.length - 1];
          return `Worker ${workerId}${month ? ` · ${month}` : ''}${day} · ${field}`;
        }
        return path.map((part) => fieldNames[part] || part).join(' · ');
      };

      list.replaceChildren();
      count.textContent = `${event.detail.conflicts.length} fields were changed differently on both devices. Choose whether to keep this device's value or the Cloud value for each change.`;
      event.detail.conflicts.forEach((conflict, index) => {
        const item = document.createElement('section');
        item.className = 'cloud-conflict-item';
        const title = document.createElement('strong');
        title.textContent = describePath(conflict.path);
        item.append(title);
        for (const [source, label, value] of [
          ['local', 'This device', conflict.local],
          ['remote', 'Cloud', conflict.remote]
        ]) {
          const option = document.createElement('label');
          option.className = 'cloud-conflict-option';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = `cloud-conflict-${index}`;
          input.value = source;
          input.checked = source === 'local';
          const valueText = !value.exists
            ? 'Deleted'
            : value.value === null
              ? 'Empty'
              : typeof value.value === 'object'
                ? JSON.stringify(value.value)
                : String(value.value);
          const description = document.createElement('span');
          description.textContent = `${label}: ${valueText}`;
          option.append(input, description);
          item.append(option);
        }
        list.append(item);
      });
      if (!dialog.open) dialog.showModal();
    });

    document.getElementById('cloudConflictApplyBtn')?.addEventListener('click', () => {
      const list = document.getElementById('cloudConflictList');
      const choices = Array.from(list.querySelectorAll('.cloud-conflict-item'), (item) =>
        item.querySelector('input:checked')?.value || 'local'
      );
      window.attendanceCloud.resolveConflicts(choices);
      window.dispatchEvent(new CustomEvent('attendance-cloud-conflict-resolved'));
    });
  } catch (error) {
    console.error('Firebase initialization failed:', error);
    signInButton.disabled = true;
    setCloudStatus(`Firebase failed to initialize: ${error.message}`);
    resolveCloudReady();
  }
}
