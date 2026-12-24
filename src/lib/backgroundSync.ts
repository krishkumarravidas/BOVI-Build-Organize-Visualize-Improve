/**
 * Keeps the Claude connector's copy of BOVI fresh while the app is closed: about every 15 minutes
 * (Android decides exactly when, and waits longer on low battery or no network) it sends a new
 * snapshot. It only reads: changes Claude queued are still applied when the app is opened, so the
 * background never writes the user's data and can't race the open app.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { buildAgentSnapshot } from './agentSync';
import { COLLEGE_KEY, PROJECTS_KEY } from './backup';
import { postSync } from './claudeSync';
import { emptyCollege, migrateCollege } from './college';
import { loadJson } from './persist';
import { emptyProjects, migrateProjects } from './projects';
import { loadSettings } from './settings';
import { loadState } from './storage';

export const BACKGROUND_SYNC_TASK = 'bovi-claude-sync';
const INTERVAL_MIN = 15;

/** Builds and sends a snapshot from what's stored. Returns false when the connector is off or it failed. */
export async function syncSnapshotFromStorage(): Promise<boolean> {
  const settings = await loadSettings();
  if (!settings.claudeSync) return false;
  const [college, habits, projects] = await Promise.all([
    loadJson(COLLEGE_KEY, migrateCollege, emptyCollege, emptyCollege),
    loadState(),
    loadJson(PROJECTS_KEY, migrateProjects, emptyProjects, emptyProjects),
  ]);
  const snapshot = buildAgentSnapshot({ college, habits, projects, projectsLabel: settings.projectsTabName, now: new Date() });
  // Nothing handled here: the open app reports what it applied.
  await postSync(settings.claudeSync, snapshot, { handled: [], rejected: [] });
  return true;
}

if (Platform.OS !== 'web') {
  try {
    TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
      try {
        await syncSnapshotFromStorage();
        return BackgroundTask.BackgroundTaskResult.Success;
      } catch {
        return BackgroundTask.BackgroundTaskResult.Failed;
      }
    });
  } catch {
    // Native module missing (e.g. an old dev build): background sync just stays off.
  }
}

/** Turns the background sync on or off to match the connector setting. Best-effort. */
export async function setBackgroundSync(on: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (on && !registered) await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: INTERVAL_MIN });
    if (!on && registered) await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
  } catch {
    // Not available on this device or build.
  }
}
