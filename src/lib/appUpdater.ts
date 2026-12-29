import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';

export const GITHUB_REPO = 'trankien27/rubik-trainer-mobile';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const PENDING_UPDATE_KEY = 'rt_mobile_pending_update';
const UPDATES_DIR_NAME = 'updates';

export interface ReleaseInfo {
  version: string;
  tagName: string;
  notes: string;
  htmlUrl: string;
  apkUrl: string | null;
  apkName: string | null;
}

export interface PendingUpdateRecord {
  release: ReleaseInfo;
  localUri: string;
  downloadedAt: string;
}

export function getCurrentAppVersion(): string {
  return Constants.expoConfig?.version || '1.0.0';
}

function normalizeVersion(v: string): number[] {
  return v
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((part) => {
      const n = parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

export function isNewerVersion(remoteVersion: string, currentVersion: string): boolean {
  const r = normalizeVersion(remoteVersion);
  const c = normalizeVersion(currentVersion);
  const len = Math.max(r.length, c.length);
  for (let i = 0; i < len; i++) {
    const rv = r[i] ?? 0;
    const cv = c[i] ?? 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}

export async function checkForGitHubUpdate(): Promise<{
  hasUpdate: boolean;
  currentVersion: string;
  release: ReleaseInfo | null;
}> {
  const currentVersion = getCurrentAppVersion();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'RubikTrainerMobile',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return { hasUpdate: false, currentVersion, release: null };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const tagName = data.tag_name || '';
    if (!tagName) return { hasUpdate: false, currentVersion, release: null };

    const version = tagName.replace(/^v/i, '');
    const apkAsset = (data.assets || []).find(
      (a) => a.name?.toLowerCase().endsWith('.apk') && a.browser_download_url
    );

    const release: ReleaseInfo = {
      version,
      tagName,
      notes: (data.body || '').trim() || 'Cải thiện hiệu năng và sửa lỗi.',
      htmlUrl: data.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
      apkUrl: apkAsset?.browser_download_url ?? null,
      apkName: apkAsset?.name ?? null,
    };

    return {
      hasUpdate: isNewerVersion(version, currentVersion),
      currentVersion,
      release,
    };
  } catch {
    // Offline or network unreachable -> fail silently
    return { hasUpdate: false, currentVersion, release: null };
  } finally {
    clearTimeout(timeout);
  }
}

export function getUpdatesDirectory(): string | null {
  const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
  if (!baseDir) return null;
  return `${baseDir.endsWith('/') ? baseDir : `${baseDir}/`}${UPDATES_DIR_NAME}/`;
}

async function ensureUpdatesDirectory(): Promise<string | null> {
  const dir = getUpdatesDirectory();
  if (!dir) return null;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

export async function clearAllUpdateFiles(exceptUri?: string): Promise<void> {
  const dir = getUpdatesDirectory();
  if (!dir) return;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) return;
    const entries = await FileSystem.readDirectoryAsync(dir);
    await Promise.all(
      entries.map(async (name) => {
        const fullUri = `${dir}${name}`;
        if (exceptUri && fullUri === exceptUri) return;
        await FileSystem.deleteAsync(fullUri, { idempotent: true });
      })
    );
  } catch {
    // Ignore cleanup errors
  }
}

async function savePendingUpdate(record: PendingUpdateRecord): Promise<void> {
  await AsyncStorage.setItem(PENDING_UPDATE_KEY, JSON.stringify(record));
}

export async function clearPendingUpdate(deleteFiles = true): Promise<void> {
  await AsyncStorage.removeItem(PENDING_UPDATE_KEY).catch(() => {});
  if (deleteFiles) {
    await clearAllUpdateFiles();
  }
}

export async function getValidPendingUpdate(): Promise<PendingUpdateRecord | null> {
  const currentVersion = getCurrentAppVersion();
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(PENDING_UPDATE_KEY);
  } catch {
    return null;
  }

  if (!raw) {
    await clearAllUpdateFiles();
    return null;
  }

  let parsed: PendingUpdateRecord | null = null;
  try {
    parsed = JSON.parse(raw) as PendingUpdateRecord;
  } catch {
    await clearPendingUpdate(true);
    return null;
  }

  if (!parsed?.release?.version || !parsed.localUri) {
    await clearPendingUpdate(true);
    return null;
  }

  // App is already on or above the downloaded version -> installation completed, auto-delete APK
  if (!isNewerVersion(parsed.release.version, currentVersion)) {
    await clearPendingUpdate(true);
    return null;
  }

  try {
    const info = await FileSystem.getInfoAsync(parsed.localUri);
    if (!info.exists || info.isDirectory || (typeof info.size === 'number' && info.size <= 0)) {
      await clearPendingUpdate(true);
      return null;
    }
  } catch {
    await clearPendingUpdate(true);
    return null;
  }

  // Keep the valid pending APK and sweep any older/partial files
  await clearAllUpdateFiles(parsed.localUri);
  return parsed;
}

export async function downloadUpdateInBackground(
  release: ReleaseInfo,
  onProgress?: (percent: number) => void
): Promise<string | null> {
  if (!release.apkUrl || Platform.OS !== 'android') {
    return null;
  }

  const updatesDir = await ensureUpdatesDirectory();
  if (!updatesDir) return null;

  const safeName = (release.apkName || `rubik-trainer-v${release.version}.apk`).replace(
    /[^a-zA-Z0-9._-]/g,
    '_'
  );
  const finalUri = `${updatesDir}${safeName}`;
  const tempUri = `${finalUri}.part`;

  await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});

  const downloadResumable = FileSystem.createDownloadResumable(
    release.apkUrl,
    tempUri,
    {},
    (progress) => {
      if (progress.totalBytesExpectedToWrite > 0 && onProgress) {
        const pct = Math.min(
          100,
          Math.round((progress.totalBytesWritten / progress.totalBytesExpectedToWrite) * 100)
        );
        onProgress(pct);
      }
    }
  );

  try {
    const result = await downloadResumable.downloadAsync();
    if (!result?.uri || (typeof result.status === 'number' && result.status >= 400)) {
      await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
      throw new Error(`Download failed with status ${result?.status ?? 'unknown'}`);
    }

    await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => {});
    await FileSystem.moveAsync({ from: result.uri, to: finalUri });
    await clearAllUpdateFiles(finalUri);

    await savePendingUpdate({
      release,
      localUri: finalUri,
      downloadedAt: new Date().toISOString(),
    });

    return finalUri;
  } catch (err) {
    await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
    throw err;
  }
}

export async function installDownloadedUpdate(
  localApkUri: string | null,
  fallbackReleaseUrl: string
): Promise<void> {
  if (Platform.OS === 'android' && localApkUri) {
    try {
      const contentUri = await FileSystem.getContentUriAsync(localApkUri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
        type: 'application/vnd.android.package-archive',
      });
      return;
    } catch {
      // Fallback to browser if native installer intent fails (e.g. inside Expo Go)
    }
  }
  await Linking.openURL(fallbackReleaseUrl);
}
