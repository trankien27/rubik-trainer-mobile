import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BottomDock, type TabKey } from './src/components/BottomDock';
import { UpdateModals } from './src/components/UpdateModals';
import type { CfopCategoryKey } from './src/data/cfopHandbook';
import { api, clearAuthTokens, initApiStorage } from './src/lib/api';
import { EMPTY_STATS, recomputeSolves } from './src/lib/ao5Utils';
import {
  checkForGitHubUpdate,
  downloadUpdateInBackground,
  getCurrentAppVersion,
  installDownloadedUpdate,
  type ReleaseInfo,
} from './src/lib/appUpdater';
import { generateScramble3x3 } from './src/lib/cubeEngine';
import { DailyScreen } from './src/screens/DailyScreen';
import { HandbookScreen } from './src/screens/HandbookScreen';
import { LeaderboardScreen } from './src/screens/LeaderboardScreen';
import { ProfileSettingsScreen } from './src/screens/ProfileSettingsScreen';
import { SoloScreen } from './src/screens/SoloScreen';
import { TimerScreen } from './src/screens/TimerScreen';
import { SP } from './src/theme/stackmatPure';
import type {
  DailySolveItemDto,
  SessionDto,
  SessionStatsDto,
  SolveDto,
  SolvePenalty,
  UserDto,
} from './src/types/api';

const GUEST_SOLVES_KEY = 'rt_mobile_guest_solves';
const LEARNED_CFOP_KEY = 'rt_mobile_learned_cfop';
const SETTINGS_KEY = 'rt_mobile_settings';

function AppShell() {
  const [activeTab, setActiveTab] = useState<TabKey>('timer');
  const [showProfile, setShowProfile] = useState(false);
  const [timerRunning, setTimerRunning] = useState(false);

  // User & Session state
  const [user, setUser] = useState<UserDto | null>(null);
  const [session, setSession] = useState<SessionDto | null>(null);
  const [scramble, setScramble] = useState(() => generateScramble3x3());
  const [solves, setSolves] = useState<SolveDto[]>([]);
  const [stats, setStats] = useState<SessionStatsDto>(EMPTY_STATS);
  const [dailySolves, setDailySolves] = useState<DailySolveItemDto[]>([]);
  const [learnedIds, setLearnedIds] = useState<Set<string>>(new Set());

  // Timer Settings
  const [inspectionEnabled, setInspectionEnabled] = useState(true);
  const [hapticEnabled, setHapticEnabled] = useState(true);
  const [hideHudRunning, setHideHudRunning] = useState(true);

  // GitHub Release Auto-Updater State
  const [currentVersion] = useState(() => getCurrentAppVersion());
  const [updateRelease, setUpdateRelease] = useState<ReleaseInfo | null>(null);
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);
  const [isDownloadingUpdate, setIsDownloadingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadedApkUri, setDownloadedApkUri] = useState<string | null>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);

  const runUpdateCheck = useCallback(async (manual = false) => {
    const res = await checkForGitHubUpdate();
    if (res.hasUpdate && res.release) {
      setUpdateRelease(res.release);
      setShowUpdatePrompt(true);
    } else if (manual) {
      Alert.alert(
        'Đã là bản mới nhất',
        `Bạn đang dùng RubikTrainer v${res.currentVersion}.`
      );
    }
  }, []);

  const handleConfirmDownload = useCallback(async () => {
    if (!updateRelease) return;
    setShowUpdatePrompt(false);

    if (!updateRelease.apkUrl) {
      // No APK asset attached yet -> show install modal which opens release page
      setShowInstallPrompt(true);
      return;
    }

    setIsDownloadingUpdate(true);
    setDownloadProgress(0);
    try {
      const localUri = await downloadUpdateInBackground(updateRelease, (pct) => {
        setDownloadProgress(pct);
      });
      setDownloadedApkUri(localUri);
      setShowInstallPrompt(true);
    } catch {
      Alert.alert(
        'Tải bản cập nhật thất bại',
        'Không thể tải tệp cập nhật. Bạn có thể mở trang GitHub Releases để tải thủ công.'
      );
    } finally {
      setIsDownloadingUpdate(false);
    }
  }, [updateRelease]);

  const handleConfirmInstall = useCallback(async () => {
    if (!updateRelease) return;
    setShowInstallPrompt(false);
    await installDownloadedUpdate(downloadedApkUri, updateRelease.htmlUrl);
  }, [downloadedApkUri, updateRelease]);

  const loadUserWorkspace = useCallback(async () => {
    try {
      const sessions = await api.getSessions();
      const active = sessions.find((s) => s.isDefault) ?? sessions[0] ?? null;
      setSession(active);
      if (active) {
        const res = await api.getSessionSolves(active.id);
        setSolves(res.solves);
        setStats(res.stats);
      }
      const algState = await api.getAlgPracticeState();
      setLearnedIds(new Set(algState.learnedCaseIds));
    } catch {
      // keep local state if offline
    }
  }, []);

  // Bootstrap storage, auth, and GitHub update check on app launch
  useEffect(() => {
    let alive = true;
    (async () => {
      const { hasToken } = await initApiStorage();

      // Load local settings & guest data
      const [rawSettings, rawSolves, rawLearned] = await Promise.all([
        AsyncStorage.getItem(SETTINGS_KEY),
        AsyncStorage.getItem(GUEST_SOLVES_KEY),
        AsyncStorage.getItem(LEARNED_CFOP_KEY),
      ]);

      if (alive && rawSettings) {
        try {
          const parsed = JSON.parse(rawSettings);
          if (typeof parsed.inspectionEnabled === 'boolean') setInspectionEnabled(parsed.inspectionEnabled);
          if (typeof parsed.hapticEnabled === 'boolean') setHapticEnabled(parsed.hapticEnabled);
          if (typeof parsed.hideHudRunning === 'boolean') setHideHudRunning(parsed.hideHudRunning);
        } catch {}
      }

      if (alive && rawLearned) {
        try {
          setLearnedIds(new Set(JSON.parse(rawLearned)));
        } catch {}
      }

      if (hasToken) {
        try {
          const me = await api.me();
          if (alive) {
            setUser(me);
            await loadUserWorkspace();
          }
        } catch {
          // fallback to guest data below
        }
      } else if (alive && rawSolves) {
        try {
          const list = JSON.parse(rawSolves) as SolveDto[];
          const recomputed = recomputeSolves(list);
          setSolves(recomputed.solves);
          setStats(recomputed.stats);
        } catch {}
      }

      // Check GitHub Release automatically on launch
      if (alive) {
        void runUpdateCheck(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [loadUserWorkspace, runUpdateCheck]);

  const persistSettings = (next: {
    inspectionEnabled: boolean;
    hapticEnabled: boolean;
    hideHudRunning: boolean;
  }) => {
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
  };

  const handleFinishSolve = useCallback(
    async (rawMs: number, penalty: SolvePenalty, inspectionMs: number | null) => {
      const usedScramble = scramble;
      setScramble(generateScramble3x3());

      if (user && session) {
        try {
          await api.createSolve({
            sessionId: session.id,
            rawMs,
            penalty,
            scramble: usedScramble,
            inspectionMs,
          });
          const res = await api.getSessionSolves(session.id);
          setSolves(res.solves);
          setStats(res.stats);
          return;
        } catch {
          // fall through to local save if network dropped
        }
      }

      const eff = penalty === 'DNF' ? null : penalty === 'PLUS2' ? rawMs + 2000 : rawMs;
      const newSolve: SolveDto = {
        id: `local-${Date.now()}`,
        sessionId: 'guest',
        eventType: '333',
        rawMs,
        penalty,
        effectiveMs: eff,
        scramble: usedScramble,
        ao5Ms: null,
        ao5Dnf: false,
        ao12Ms: null,
        ao12Dnf: false,
        createdAt: new Date().toISOString(),
        inspectionMs,
      };
      const recomputed = recomputeSolves([newSolve, ...solves]);
      setSolves(recomputed.solves);
      setStats(recomputed.stats);
      AsyncStorage.setItem(GUEST_SOLVES_KEY, JSON.stringify(recomputed.solves)).catch(() => {});
    },
    [scramble, session, solves, user]
  );

  const handleUpdateLatestPenalty = useCallback(
    async (penalty: SolvePenalty) => {
      const latest = solves[0];
      if (!latest) return;

      if (user && session && !latest.id.startsWith('local-')) {
        try {
          await api.updateSolve(latest.id, { penalty });
          const res = await api.getSessionSolves(session.id);
          setSolves(res.solves);
          setStats(res.stats);
          return;
        } catch {}
      }

      const updated = solves.map((s, i) => (i === 0 ? { ...s, penalty } : s));
      const recomputed = recomputeSolves(updated);
      setSolves(recomputed.solves);
      setStats(recomputed.stats);
      AsyncStorage.setItem(GUEST_SOLVES_KEY, JSON.stringify(recomputed.solves)).catch(() => {});
    },
    [session, solves, user]
  );

  const handleDeleteSolve = useCallback(
    async (solveId: string) => {
      if (user && session && !solveId.startsWith('local-')) {
        try {
          await api.deleteSolve(solveId);
          const res = await api.getSessionSolves(session.id);
          setSolves(res.solves);
          setStats(res.stats);
          return;
        } catch {}
      }
      const next = solves.filter((s) => s.id !== solveId);
      const recomputed = recomputeSolves(next);
      setSolves(recomputed.solves);
      setStats(recomputed.stats);
      AsyncStorage.setItem(GUEST_SOLVES_KEY, JSON.stringify(recomputed.solves)).catch(() => {});
    },
    [session, solves, user]
  );

  const handleToggleLearned = useCallback(
    (caseId: string, category: CfopCategoryKey) => {
      setLearnedIds((prev) => {
        const next = new Set(prev);
        const willLearn = !next.has(caseId);
        if (willLearn) next.add(caseId);
        else next.delete(caseId);
        AsyncStorage.setItem(LEARNED_CFOP_KEY, JSON.stringify(Array.from(next))).catch(() => {});
        if (user) {
          api.setAlgLearned(caseId, { category, learned: willLearn }).catch(() => {});
        }
        return next;
      });
    },
    [user]
  );

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {}
    await clearAuthTokens();
    setUser(null);
    setSession(null);
    Alert.alert('Đã đăng xuất', 'Bạn đang ở chế độ luyện tập ngoại tuyến.');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />

      <View style={styles.content}>
        {showProfile ? (
          <ProfileSettingsScreen
            user={user}
            totalSolves={stats.totalSolves}
            inspectionEnabled={inspectionEnabled}
            hapticEnabled={hapticEnabled}
            hideHudRunning={hideHudRunning}
            onToggleInspection={(v) => {
              setInspectionEnabled(v);
              persistSettings({ inspectionEnabled: v, hapticEnabled, hideHudRunning });
            }}
            onToggleHaptic={(v) => {
              setHapticEnabled(v);
              persistSettings({ inspectionEnabled, hapticEnabled: v, hideHudRunning });
            }}
            onToggleHideHud={(v) => {
              setHideHudRunning(v);
              persistSettings({ inspectionEnabled, hapticEnabled, hideHudRunning: v });
            }}
            onAuthSuccess={(u) => {
              setUser(u);
              void loadUserWorkspace();
            }}
            onLogout={handleLogout}
            onCheckUpdate={() => runUpdateCheck(true)}
            onBack={() => setShowProfile(false)}
          />
        ) : activeTab === 'timer' ? (
          <TimerScreen
            sessionName={session?.name || 'Phiên chính'}
            scramble={scramble}
            solves={solves}
            stats={stats}
            dailyCount={dailySolves.length}
            inspectionEnabled={inspectionEnabled}
            hapticEnabled={hapticEnabled}
            hideHudRunning={hideHudRunning}
            onNewScramble={() => setScramble(generateScramble3x3())}
            onFinishSolve={handleFinishSolve}
            onUpdateLatestPenalty={handleUpdateLatestPenalty}
            onDeleteSolve={handleDeleteSolve}
            onOpenDaily={() => setActiveTab('daily')}
            onOpenSettings={() => setShowProfile(true)}
            onRunningChange={setTimerRunning}
          />
        ) : activeTab === 'daily' ? (
          <DailyScreen
            isLoggedIn={Boolean(user)}
            inspectionEnabled={inspectionEnabled}
            hapticEnabled={hapticEnabled}
            solves={dailySolves}
            onSolvesChange={setDailySolves}
            onOpenLeaderboard={() => setActiveTab('rank')}
            onOpenLogin={() => setShowProfile(true)}
          />
        ) : activeTab === 'solo' ? (
          <SoloScreen hapticEnabled={hapticEnabled} />
        ) : activeTab === 'handbook' ? (
          <HandbookScreen learnedIds={learnedIds} onToggleLearned={handleToggleLearned} />
        ) : (
          <LeaderboardScreen currentUserId={user?.id ?? null} />
        )}
      </View>

      {!showProfile && !(hideHudRunning && timerRunning) ? (
        <BottomDock
          activeTab={activeTab}
          dailyIncomplete={dailySolves.length < 5}
          onSelect={(tab) => setActiveTab(tab)}
        />
      ) : null}

      <UpdateModals
        currentVersion={currentVersion}
        release={updateRelease}
        showPromptModal={showUpdatePrompt}
        isDownloading={isDownloadingUpdate}
        downloadProgress={downloadProgress}
        showInstallModal={showInstallPrompt}
        onDismissPrompt={() => setShowUpdatePrompt(false)}
        onConfirmDownload={handleConfirmDownload}
        onDismissInstall={() => setShowInstallPrompt(false)}
        onConfirmInstall={handleConfirmInstall}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: SP.bg,
  },
  content: {
    flex: 1,
  },
});
