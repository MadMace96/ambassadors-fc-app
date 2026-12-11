import { buildStandard5PartTemplate as buildStandard5PartTemplateBase } from '../features/session-builder/index.ts';
import { createInitialAppState, type AppState } from './appState.ts';
import { bindCloudNetworkListeners, loadFirebaseCompatSdkInBackground } from './firebaseClient.ts';
import { createAuthRuntime, type AuthRuntimeDeps } from './runtime/authRuntime.ts';
import { createCalendarAndGameRuntime, type CalendarAndGameRuntimeDeps } from './runtime/calendarAndGameRuntime.ts';
import { createMediaAndBuilderRuntime, type MediaAndBuilderRuntimeDeps } from './runtime/mediaAndBuilderRuntime.ts';
import {
  createRosterAndGovernanceRuntime,
  type RosterAndGovernanceRuntimeDeps
} from './runtime/rosterAndGovernanceRuntime.ts';
import { createSyncRuntime, type SyncRuntimeDeps } from './runtime/syncRuntime.ts';

type RuntimeBus = AuthRuntimeDeps &
  SyncRuntimeDeps &
  MediaAndBuilderRuntimeDeps &
  CalendarAndGameRuntimeDeps &
  RosterAndGovernanceRuntimeDeps;

export function createAppRuntime() {
  const state: AppState = createInitialAppState();
  state.currentSessionParts = buildStandard5PartTemplateBase(state.rosterPlayers);

  // Populated immediately after all slices are created; closures invoke methods dynamically at call time.
  const bus = {} as RuntimeBus;

  const authRt = createAuthRuntime(state, bus);
  const syncRt = createSyncRuntime(state, bus);
  const mediaBuilderRt = createMediaAndBuilderRuntime(state, bus);
  const calendarGameRt = createCalendarAndGameRuntime(state, bus);
  const rosterGovRt = createRosterAndGovernanceRuntime(state, bus);

  Object.assign(bus, authRt, syncRt, mediaBuilderRt, calendarGameRt, rosterGovRt);

  bindCloudNetworkListeners({
    getDb: () => state.db,
    getActiveTeamName: () => state.activeTeamName,
    getCurrentUser: () => state.currentUser,
    setOffline: offline => {
      state.isCloudNetworkOffline = offline;
    },
    setLastCloudSyncError: msg => {
      state.lastCloudSyncError = msg;
    },
    refreshSyncQueueCount: syncRt.refreshSyncQueueCount,
    setCloudSyncBadge: (badgeState, label) => {
      syncRt.setCloudSyncBadge((badgeState as 'syncing' | 'error' | 'synced') || 'syncing', label);
    },
    flushOfflineSyncQueue: syncRt.flushOfflineSyncQueue,
    syncAllClubTeamsFromCloud: syncRt.syncAllClubTeamsFromCloud,
    attachFirestoreTeamSync: syncRt.attachFirestoreTeamSync,
    cacheOfflineSidelineAssets: syncRt.cacheOfflineSidelineAssets,
    attachFirestoreClubSync: syncRt.attachFirestoreClubSync
  });

  void loadFirebaseCompatSdkInBackground(state.isCloudNetworkOffline, handles => {
    const firstReady = !state.db && Boolean(handles.db);
    state.app = handles.app;
    state.auth = handles.auth;
    state.db = handles.db;
    if (firstReady && !state.isCloudNetworkOffline) {
      if (state.currentUser) {
        void syncRt.attachFirestoreClubSync();
        void syncRt.syncAllClubTeamsFromCloud();
        if (state.activeTeamName) {
          void syncRt.attachFirestoreTeamSync(state.activeTeamName);
        }
      } else {
        void syncRt.prefetchClubSecurityAndTeamsOnBoot();
      }
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('afc:firebase-ready', { detail: handles }));
    }
  });

  return {
    state,
    ...authRt,
    ...syncRt,
    ...mediaBuilderRt,
    ...calendarGameRt,
    ...rosterGovRt
  };
}
