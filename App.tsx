import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BottomDock, type TabKey } from './src/components/BottomDock';
import { UpdateModals } from './src/components/UpdateModals';
import { RealtimeProvider, useRealtime } from './src/contexts/RealtimeContext';
import type { CfopCategoryKey } from './src/data/cfopHandbook';
import { api, clearAuthTokens, ensureFreshAccessToken, initApiStorage } from './src/lib/api';
import { EMPTY_STATS, recomputeSolves } from './src/lib/ao5Utils';
import {
  checkForGitHubUpdate,
  downloadUpdateInBackground,
  getCurrentAppVersion,
  getValidPendingUpdate,
  installDownloadedUpdate,
  isNewerVersion,
  type ReleaseInfo,
} from './src/lib/appUpdater';
import { generateScramble3x3 } from './src/lib/cubeEngine';
import {
  clearSyncQueue,
  enqueueSyncOp,
  flushSyncQueue,
  getPendingSyncCount,
  getVietnamDateKey,
  offlineCache,
} from './src/lib/offlineSync';
import { DailyScreen } from './src/screens/DailyScreen';
import { LeaderboardScreen } from './src/screens/LeaderboardScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { ProfileSettingsScreen } from './src/screens/ProfileSettingsScreen';
import { SoloScreen } from './src/screens/SoloScreen';
import { TimerScreen } from './src/screens/TimerScreen';
import { DARK_THEME, LIGHT_THEME, ThemeProvider, useTheme, type AppThemeMode } from './src/theme/ThemeContext';
import type {
  DailySolveItemDto,
  SessionDto,
  SessionStatsDto,
  SolveDto,
  SolvePenalty,
  UserDto,
} from './src/types/api';

function GlobalInviteBar({ onAccept }: { onAccept: (code: string) => void }) {
  const t = useTheme();
  const { incomingInvite, declineInvite, requestAutoJoin } = useRealtime();
  if (!incomingInvite) return null;
  return (
    <View
      style={{
        marginHorizontal: 14,
        marginTop: 6,
        marginBottom: 4,
        borderWidth: 1.5,
        borderColor: t.orange,
        backgroundColor: t.orangeSoft,
        borderRadius: 14,
        padding: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, fontWeight: '900', color: t.ink }} numberOfLines={1}>
          ⚔️ {incomingInvite.fromDisplayName} mời đấu Solo ({incomingInvite.format})
        </Text>
        <Text style={{ fontSize: 11, fontFamily: t.mono, color: t.muted }}>
          Phòng #{incomingInvite.roomCode}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable
          style={{
            backgroundColor: t.green,
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 999,
          }}
          onPress={() => {
            const code = incomingInvite.roomCode;
            requestAutoJoin(code);
            onAccept(code);
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '900', color: '#fff' }}>Vào ngay</Text>
        </Pressable>
        <Pressable
          style={{
            backgroundColor: t.surface,
            borderWidth: 1,
            borderColor: t.border,
            paddingHorizontal: 9,
            paddingVertical: 7,
            borderRadius: 999,
          }}
          onPress={() => void declineInvite()}
        >
          <Text style={{ fontSize: 11, fontWeight: '800', color: t.ink }}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
}

function DockWithBadge({
  activeTab,
  dailyIncomplete,
  onSelect,
}: {
  activeTab: TabKey;
  dailyIncomplete: boolean;
  onSelect: (tab: TabKey) => void;
}) {
  const { soloBadgeCount } = useRealtime();
  return (
    <BottomDock
      activeTab={activeTab}
      dailyIncomplete={dailyIncomplete}
      soloBadgeCount={soloBadgeCount}
      onSelect={onSelect}
    />
  );
}

const LEARNED_CFOP_KEY = 'rt_mobile_learned_cfop';
const SETTINGS_KEY = 'rt_mobile_settings';

function AppShell() {
  const [activeTab, setActiveTab] = useState<TabKey>('timer');
  const [showProfile, setShowProfile] = useState(false);
  const [timerRunning, setTimerRunning] = useState(false);

  // Connectivity & Sync state
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const isOnlineRef = useRef(true);

  // User & Sessions state
  const [user, setUser] = useState<UserDto | null>(null);
  const [sessions, setSessions] = useState<SessionDto[]>([]);
  const [session, setSession] = useState<SessionDto | null>(null);
  const [scramble, setScramble] = useState(() => generateScramble3x3());
  const [solves, setSolves] = useState<SolveDto[]>([]);
  const [stats, setStats] = useState<SessionStatsDto>(EMPTY_STATS);
  const [dailySolves, setDailySolves] = useState<DailySolveItemDto[]>([]);
  const [learnedIds, setLearnedIds] = useState<Set<string>>(new Set());

  const userRef = useRef<UserDto | null>(null);
  const sessionRef = useRef<SessionDto | null>(null);
  userRef.current = user;
  sessionRef.current = session;

  // Timer & Display Settings
  const [themeMode, setThemeMode] = useState<AppThemeMode>('light');
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(true);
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
  const isDownloadingUpdateRef = useRef(false);
  const updateDismissedInSessionRef = useRef(false);

  const activeTheme = themeMode === 'dark' ? DARK_THEME : LIGHT_THEME;

  // Keep screen awake while enabled
  useEffect(() => {
    if (keepAwakeEnabled) {
      activateKeepAwakeAsync().catch(() => {});
    } else {
      deactivateKeepAwake().catch(() => {});
    }
    return () => {
      deactivateKeepAwake().catch(() => {});
    };
  }, [keepAwakeEnabled]);

  const persistSettings = (next: {
    themeMode: AppThemeMode;
    keepAwakeEnabled: boolean;
    inspectionEnabled: boolean;
    hapticEnabled: boolean;
    hideHudRunning: boolean;
  }) => {
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
  };

  const runUpdateCheck = useCallback(async (manual = false) => {
    if (isDownloadingUpdateRef.current) return;

    // Reconcile pending APK on disk first:
    // - Auto-deletes APK if current app version is already >= downloaded version
    // - Returns valid pending record if APK is downloaded and waiting to be installed
    const pending = await getValidPendingUpdate();

    if (!isOnlineRef.current) {
      if (pending) {
        setUpdateRelease(pending.release);
        setDownloadedApkUri(pending.localUri);
        setShowUpdatePrompt(false);
        setShowInstallPrompt(true);
      } else if (manual) {
        Alert.alert('Đang ngoại tuyến', 'Cần kết nối mạng để kiểm tra bản cập nhật mới.');
      }
      return;
    }

    const res = await checkForGitHubUpdate();

    if (pending) {
      // Only prompt to download again if GitHub has a version strictly newer than the downloaded APK
      if (res.hasUpdate && res.release && isNewerVersion(res.release.version, pending.release.version)) {
        setUpdateRelease(res.release);
        setDownloadedApkUri(null);
        setShowInstallPrompt(false);
        setShowUpdatePrompt(true);
        return;
      }

      setUpdateRelease(pending.release);
      setDownloadedApkUri(pending.localUri);
      setShowUpdatePrompt(false);
      setShowInstallPrompt(true);
      return;
    }

    if (res.hasUpdate && res.release) {
      setUpdateRelease(res.release);
      setDownloadedApkUri(null);
      setShowInstallPrompt(false);
      setShowUpdatePrompt(true);
    } else if (manual) {
      Alert.alert('Đã là bản mới nhất', `Bạn đang dùng RubikTrainer v${res.currentVersion}.`);
    }
  }, []);

  const handleConfirmDownload = useCallback(async () => {
    if (!updateRelease) return;
    setShowUpdatePrompt(false);

    if (!updateRelease.apkUrl) {
      setShowInstallPrompt(true);
      return;
    }

    isDownloadingUpdateRef.current = true;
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
      isDownloadingUpdateRef.current = false;
      setIsDownloadingUpdate(false);
    }
  }, [updateRelease]);

  const handleConfirmInstall = useCallback(async () => {
    if (!updateRelease) return;
    setShowInstallPrompt(false);
    await installDownloadedUpdate(downloadedApkUri, updateRelease.htmlUrl);
  }, [downloadedApkUri, updateRelease]);

  const loadSessionSolves = useCallback(async (target: SessionDto) => {
    setSession(target);
    sessionRef.current = target;
    void offlineCache.setSession(target);
    try {
      const res = await api.getSessionSolves(target.id);
      setSolves(res.solves);
      setStats(res.stats);
      void offlineCache.setSolves(res.solves);
    } catch {
      // Offline: keep cached solves
    }
  }, []);

  const loadUserWorkspace = useCallback(async () => {
    try {
      const list = await api.getSessions();
      setSessions(list);
      const currentId = sessionRef.current?.id;
      const active =
        list.find((s) => s.id === currentId) ??
        list.find((s) => s.isDefault) ??
        list[0] ??
        null;
      if (active) {
        await loadSessionSolves(active);
      }
      const algState = await api.getAlgPracticeState();
      const serverLearned = new Set(algState.learnedCaseIds);
      setLearnedIds(serverLearned);
      AsyncStorage.setItem(LEARNED_CFOP_KEY, JSON.stringify(Array.from(serverLearned))).catch(
        () => {}
      );
    } catch {
      // Offline: keep cached data untouched
    }
  }, [loadSessionSolves]);

  const handleCreateSession = useCallback(
    async (name: string) => {
      if (user && isOnlineRef.current) {
        try {
          const created = await api.createSession(name, '333');
          setSessions((prev) => [...prev, created]);
          await loadSessionSolves(created);
          return;
        } catch {
          Alert.alert('Lỗi', 'Không thể tạo phiên mới lúc này.');
          return;
        }
      }
      const localSess: SessionDto = {
        id: `local-sess-${Date.now()}`,
        name,
        eventType: '333',
        isDefault: false,
        solveCount: 0,
        createdAt: new Date().toISOString(),
      };
      setSessions((prev) => [...prev, localSess]);
      setSession(localSess);
      setSolves([]);
      setStats(EMPTY_STATS);
    },
    [loadSessionSolves, user]
  );

  const triggerSync = useCallback(
    async (manual = false) => {
      if (!userRef.current) {
        if (manual) {
          Alert.alert('Chưa đăng nhập', 'Đăng nhập tài khoản để đồng bộ dữ liệu lên máy chủ.');
        }
        return;
      }
      if (!isOnlineRef.current) {
        if (manual) {
          Alert.alert('Đang ngoại tuyến', 'Dữ liệu đã được lưu an toàn và sẽ tự đồng bộ khi có mạng.');
        }
        return;
      }

      setIsSyncing(true);
      try {
        const { synced, remaining } = await flushSyncQueue(sessionRef.current?.id ?? null);
        setPendingSyncCount(remaining);
        if (synced > 0) {
          await loadUserWorkspace();
        }
        if (manual) {
          Alert.alert(
            'Đồng bộ hoàn tất',
            synced > 0
              ? `Đã đẩy ${synced} mục ngoại tuyến lên máy chủ.`
              : remaining > 0
                ? `Còn ${remaining} mục chờ mạng ổn định.`
                : 'Tất cả dữ liệu đã được đồng bộ mới nhất.'
          );
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [loadUserWorkspace]
  );

  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((net) => {
      const online = Boolean(net.isConnected && net.isInternetReachable !== false);
      const wasOffline = !isOnlineRef.current;
      isOnlineRef.current = online;
      setIsOnline(online);
      if (online && wasOffline) {
        void triggerSync(false);
        if (!updateDismissedInSessionRef.current) {
          void runUpdateCheck(false);
        }
      }
    });

    const subAppState = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isOnlineRef.current) {
        if (userRef.current) {
          void ensureFreshAccessToken();
        }
        void triggerSync(false);
      }
    });

    return () => {
      unsubNet();
      subAppState.remove();
    };
  }, [runUpdateCheck, triggerSync]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { hasToken } = await initApiStorage();

      const [
        rawSettings,
        rawLearned,
        cachedUser,
        cachedSession,
        cachedSolves,
        cachedDailyProg,
        pendingCount,
      ] = await Promise.all([
        AsyncStorage.getItem(SETTINGS_KEY),
        AsyncStorage.getItem(LEARNED_CFOP_KEY),
        offlineCache.getUser(),
        offlineCache.getSession(),
        offlineCache.getSolves(),
        offlineCache.getDailyProgress(),
        getPendingSyncCount(),
      ]);

      if (!alive) return;

      setPendingSyncCount(pendingCount);

      if (
        cachedDailyProg &&
        cachedDailyProg.dateKey === getVietnamDateKey() &&
        cachedDailyProg.solves.length > 0
      ) {
        setDailySolves(cachedDailyProg.solves);
      }

      if (rawSettings) {
        try {
          const parsed = JSON.parse(rawSettings);
          if (parsed.themeMode === 'dark' || parsed.themeMode === 'light')
            setThemeMode(parsed.themeMode);
          if (typeof parsed.keepAwakeEnabled === 'boolean')
            setKeepAwakeEnabled(parsed.keepAwakeEnabled);
          if (typeof parsed.inspectionEnabled === 'boolean')
            setInspectionEnabled(parsed.inspectionEnabled);
          if (typeof parsed.hapticEnabled === 'boolean') setHapticEnabled(parsed.hapticEnabled);
          if (typeof parsed.hideHudRunning === 'boolean') setHideHudRunning(parsed.hideHudRunning);
        } catch {}
      }

      if (rawLearned) {
        try {
          setLearnedIds(new Set(JSON.parse(rawLearned)));
        } catch {}
      }

      if (cachedUser && hasToken) {
        setUser(cachedUser);
        userRef.current = cachedUser;
      }
      if (cachedSession) {
        setSession(cachedSession);
        sessionRef.current = cachedSession;
        setSessions([cachedSession]);
      }
      if (cachedSolves && cachedSolves.length > 0) {
        const recomputed = recomputeSolves(cachedSolves);
        setSolves(recomputed.solves);
        setStats(recomputed.stats);
      }

      const net = await NetInfo.fetch();
      const online = Boolean(net.isConnected && net.isInternetReachable !== false);
      isOnlineRef.current = online;
      if (alive) setIsOnline(online);

      if (online && hasToken) {
        try {
          const me = await api.me();
          if (alive) {
            setUser(me);
            userRef.current = me;
            void offlineCache.setUser(me);
            await flushSyncQueue(cachedSession?.id ?? null);
            const rem = await getPendingSyncCount();
            setPendingSyncCount(rem);
            await loadUserWorkspace();
          }
        } catch {}
      }

      if (alive) {
        void runUpdateCheck(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [loadUserWorkspace, runUpdateCheck]);

  const handleFinishSolve = useCallback(
    async (rawMs: number, penalty: SolvePenalty, inspectionMs: number | null) => {
      const usedScramble = scramble;
      setScramble(generateScramble3x3());

      const localId = `local-${Date.now()}`;
      const eff = penalty === 'DNF' ? null : penalty === 'PLUS2' ? rawMs + 2000 : rawMs;
      const localSolve: SolveDto = {
        id: localId,
        sessionId: session?.id || 'guest',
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
      const optimistic = recomputeSolves([localSolve, ...solves]);
      setSolves(optimistic.solves);
      setStats(optimistic.stats);
      void offlineCache.setSolves(optimistic.solves);

      if (user) {
        if (isOnlineRef.current && session && !session.id.startsWith('local-')) {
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
            void offlineCache.setSolves(res.solves);
            return;
          } catch {}
        }

        const count = await enqueueSyncOp({
          type: 'create_solve',
          localId,
          sessionId: session && !session.id.startsWith('local-') ? session.id : null,
          rawMs,
          penalty,
          scramble: usedScramble,
          inspectionMs,
        });
        setPendingSyncCount(count);
      }
    },
    [scramble, session, solves, user]
  );

  const handleUpdateSolvePenaltyById = useCallback(
    async (solveId: string, penalty: SolvePenalty) => {
      const target = solves.find((s) => s.id === solveId);
      if (target) {
        const updated = solves.map((s) => (s.id === solveId ? { ...s, penalty } : s));
        const recomputed = recomputeSolves(updated);
        setSolves(recomputed.solves);
        setStats(recomputed.stats);
        void offlineCache.setSolves(recomputed.solves);
      }

      if (user) {
        if (isOnlineRef.current && !solveId.startsWith('local-')) {
          try {
            await api.updateSolve(solveId, { penalty });
            if (session) {
              const res = await api.getSessionSolves(session.id);
              setSolves(res.solves);
              setStats(res.stats);
              void offlineCache.setSolves(res.solves);
            }
            return;
          } catch {}
        }
        const count = await enqueueSyncOp({
          type: 'update_solve',
          solveId,
          penalty,
        });
        setPendingSyncCount(count);
      }
    },
    [session, solves, user]
  );

  const handleUpdateLatestPenalty = useCallback(
    async (penalty: SolvePenalty) => {
      const latest = solves[0];
      if (!latest) return;

      const updated = solves.map((s, i) => (i === 0 ? { ...s, penalty } : s));
      const recomputed = recomputeSolves(updated);
      setSolves(recomputed.solves);
      setStats(recomputed.stats);
      void offlineCache.setSolves(recomputed.solves);

      if (user) {
        if (isOnlineRef.current && session && !latest.id.startsWith('local-')) {
          try {
            await api.updateSolve(latest.id, { penalty });
            const res = await api.getSessionSolves(session.id);
            setSolves(res.solves);
            setStats(res.stats);
            void offlineCache.setSolves(res.solves);
            return;
          } catch {}
        }
        const count = await enqueueSyncOp({
          type: 'update_solve',
          solveId: latest.id,
          penalty,
        });
        setPendingSyncCount(count);
      }
    },
    [session, solves, user]
  );

  const handleDeleteSolve = useCallback(
    async (solveId: string) => {
      const next = solves.filter((s) => s.id !== solveId);
      const recomputed = recomputeSolves(next);
      setSolves(recomputed.solves);
      setStats(recomputed.stats);
      void offlineCache.setSolves(recomputed.solves);

      if (user) {
        if (isOnlineRef.current && session && !solveId.startsWith('local-')) {
          try {
            await api.deleteSolve(solveId);
            const res = await api.getSessionSolves(session.id);
            setSolves(res.solves);
            setStats(res.stats);
            void offlineCache.setSolves(res.solves);
            return;
          } catch {}
        }
        const count = await enqueueSyncOp({
          type: 'delete_solve',
          solveId,
        });
        setPendingSyncCount(count);
      }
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
          if (isOnlineRef.current) {
            api.setAlgLearned(caseId, { category, learned: willLearn }).catch(async () => {
              const c = await enqueueSyncOp({
                type: 'set_alg_learned',
                caseId,
                category,
                learned: willLearn,
              });
              setPendingSyncCount(c);
            });
          } else {
            void enqueueSyncOp({
              type: 'set_alg_learned',
              caseId,
              category,
              learned: willLearn,
            }).then(setPendingSyncCount);
          }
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
    await clearSyncQueue();
    await offlineCache.setUser(null);
    await offlineCache.setSession(null);
    setUser(null);
    setSession(null);
    setSessions([]);
    setPendingSyncCount(0);
    Alert.alert('Đã đăng xuất', 'Bạn đang ở chế độ luyện tập ngoại tuyến.');
  };

  return (
    <ThemeProvider value={activeTheme}>
      <RealtimeProvider userId={user?.id ?? null} isOnline={isOnline}>
      <SafeAreaView style={[styles.safe, { backgroundColor: activeTheme.bg }]} edges={['top', 'bottom']}>
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />

        <GlobalInviteBar
          onAccept={() => {
            setShowProfile(false);
            setActiveTab('solo');
          }}
        />

        <View style={styles.content}>
          {showProfile ? (
            <ProfileSettingsScreen
              user={user}
              totalSolves={stats.totalSolves}
              isOnline={isOnline}
              pendingSyncCount={pendingSyncCount}
              isSyncing={isSyncing}
              themeMode={themeMode}
              keepAwakeEnabled={keepAwakeEnabled}
              inspectionEnabled={inspectionEnabled}
              hapticEnabled={hapticEnabled}
              hideHudRunning={hideHudRunning}
              onToggleThemeMode={(m) => {
                setThemeMode(m);
                persistSettings({
                  themeMode: m,
                  keepAwakeEnabled,
                  inspectionEnabled,
                  hapticEnabled,
                  hideHudRunning,
                });
              }}
              onToggleKeepAwake={(v) => {
                setKeepAwakeEnabled(v);
                persistSettings({
                  themeMode,
                  keepAwakeEnabled: v,
                  inspectionEnabled,
                  hapticEnabled,
                  hideHudRunning,
                });
              }}
              onToggleInspection={(v) => {
                setInspectionEnabled(v);
                persistSettings({
                  themeMode,
                  keepAwakeEnabled,
                  inspectionEnabled: v,
                  hapticEnabled,
                  hideHudRunning,
                });
              }}
              onToggleHaptic={(v) => {
                setHapticEnabled(v);
                persistSettings({
                  themeMode,
                  keepAwakeEnabled,
                  inspectionEnabled,
                  hapticEnabled: v,
                  hideHudRunning,
                });
              }}
              onToggleHideHud={(v) => {
                setHideHudRunning(v);
                persistSettings({
                  themeMode,
                  keepAwakeEnabled,
                  inspectionEnabled,
                  hapticEnabled,
                  hideHudRunning: v,
                });
              }}
              onAuthSuccess={(u) => {
                setUser(u);
                userRef.current = u;
                void offlineCache.setUser(u);
                void triggerSync(false);
                void loadUserWorkspace();
              }}
              onLogout={handleLogout}
              onSyncNow={() => triggerSync(true)}
              onCheckUpdate={() => runUpdateCheck(true)}
              onBack={() => setShowProfile(false)}
            />
          ) : activeTab === 'timer' ? (
            <TimerScreen
              sessions={sessions}
              activeSession={session}
              scramble={scramble}
              solves={solves}
              stats={stats}
              dailyCount={dailySolves.length}
              inspectionEnabled={inspectionEnabled}
              hapticEnabled={hapticEnabled}
              hideHudRunning={hideHudRunning}
              onSelectSession={(s) => void loadSessionSolves(s)}
              onCreateSession={handleCreateSession}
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
              isOnline={isOnline}
              inspectionEnabled={inspectionEnabled}
              hapticEnabled={hapticEnabled}
              solves={dailySolves}
              onSolvesChange={setDailySolves}
              onQueueUpdated={setPendingSyncCount}
              onOpenLeaderboard={() => setActiveTab('rank')}
              onOpenLogin={() => setShowProfile(true)}
            />
          ) : activeTab === 'solo' ? (
            <SoloScreen
              currentUserId={user?.id ?? null}
              hapticEnabled={hapticEnabled}
              onOpenLogin={() => setShowProfile(true)}
            />
          ) : activeTab === 'rank' ? (
            <LeaderboardScreen currentUserId={user?.id ?? null} />
          ) : (
            <MoreScreen
              user={user}
              sessions={sessions}
              solves={solves}
              isOnline={isOnline}
              pendingSyncCount={pendingSyncCount}
              isSyncing={isSyncing}
              inspectionEnabled={inspectionEnabled}
              hapticEnabled={hapticEnabled}
              hideHudRunning={hideHudRunning}
              learnedIds={learnedIds}
              onToggleLearned={handleToggleLearned}
              onUpdateSolvePenalty={handleUpdateSolvePenaltyById}
              onDeleteSolve={handleDeleteSolve}
              onRefreshWorkspace={loadUserWorkspace}
              onSyncNow={() => triggerSync(true)}
              onCheckUpdate={() => runUpdateCheck(true)}
              onOpenSettings={() => setShowProfile(true)}
            />
          )}
        </View>

        {!showProfile && !(hideHudRunning && timerRunning) ? (
          <DockWithBadge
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
          onDismissPrompt={() => {
            updateDismissedInSessionRef.current = true;
            setShowUpdatePrompt(false);
          }}
          onConfirmDownload={handleConfirmDownload}
          onDismissInstall={() => {
            updateDismissedInSessionRef.current = true;
            setShowInstallPrompt(false);
          }}
          onConfirmInstall={handleConfirmInstall}
        />
      </SafeAreaView>
      </RealtimeProvider>
    </ThemeProvider>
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
  safe: { flex: 1 },
  content: { flex: 1 },
});
