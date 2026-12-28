import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import {
  Calendar,
  Check,
  ChevronDown,
  Grid2x2,
  Plus,
  RotateCw,
  Settings,
  Trash2,
  X,
} from 'lucide-react-native';
import { CubeNet2D } from '../components/CubeNet2D';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { formatAverageDisplay, formatMs, formatSolveDisplay } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';
import type { SessionDto, SessionStatsDto, SolveDto, SolvePenalty } from '../types/api';

interface TimerScreenProps {
  sessions: SessionDto[];
  activeSession: SessionDto | null;
  scramble: string;
  solves: SolveDto[];
  stats: SessionStatsDto;
  dailyCount: number;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
  onSelectSession: (session: SessionDto) => void;
  onCreateSession: (name: string) => Promise<void>;
  onNewScramble: () => void;
  onFinishSolve: (rawMs: number, penalty: SolvePenalty, inspectionMs: number | null) => void;
  onUpdateLatestPenalty: (penalty: SolvePenalty) => void;
  onDeleteSolve: (solveId: string) => void;
  onOpenDaily: () => void;
  onOpenSettings: () => void;
  onRunningChange: (running: boolean) => void;
}

export function TimerScreen({
  sessions,
  activeSession,
  scramble,
  solves,
  stats,
  dailyCount,
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
  onSelectSession,
  onCreateSession,
  onNewScramble,
  onFinishSolve,
  onUpdateLatestPenalty,
  onDeleteSolve,
  onOpenDaily,
  onOpenSettings,
  onRunningChange,
}: TimerScreenProps) {
  const t = useTheme();
  const [showNet, setShowNet] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');

  const latest = solves[0] ?? null;

  const {
    phase,
    elapsedMs,
    inspectionLeft,
    inspectionPenalty,
    inspectionStage,
    handlePressIn,
    handlePressOut,
    reset,
  } = useMobileWcaTimer({
    inspectionEnabled,
    hapticEnabled,
    onFinish: (rawMs, penalty, inspMs) => {
      onRunningChange(false);
      onFinishSolve(rawMs, penalty, inspMs);
    },
  });

  const isRunning = phase === 'running';
  const hudHidden = hideHudRunning && isRunning;

  const displayTime = (() => {
    if (phase === 'inspecting') {
      if (inspectionPenalty === 'DNF') return 'DNF';
      if (inspectionPenalty === 'PLUS2') return '+2';
      return `${Math.max(0, inspectionLeft)}`;
    }
    if (phase === 'running') return formatMs(elapsedMs);
    if (phase === 'ready' || phase === 'holding') return '0.00';
    if (latest) return formatSolveDisplay(latest.effectiveMs, latest.penalty);
    return '0.00';
  })();

  const timeColor =
    phase === 'holding'
      ? t.red
      : phase === 'ready'
        ? t.green
        : phase === 'inspecting'
          ? inspectionStage === 'warn12'
            ? t.red
            : t.orange
          : t.ink;

  const hintText =
    phase === 'inspecting'
      ? inspectionStage === 'warn12'
        ? 'Cảnh báo 12 giây! Đặt tay ngay'
        : inspectionStage === 'warn8'
          ? 'Đã qua 8 giây · Nhấn giữ 0.3s để sẵn sàng'
          : 'Đang quan sát WCA 15s · Nhấn giữ 0.3s để sẵn sàng'
      : phase === 'holding'
        ? 'Tiếp tục giữ...'
        : phase === 'ready'
          ? 'Thả tay để bắt đầu!'
          : inspectionEnabled
            ? 'Chạm để bắt đầu 15s Inspection · Giữ 0.3s để bấm giờ'
            : 'Nhấn giữ 0.3s để sẵn sàng';

  // Sparkline points for last 20 valid solves (oldest -> newest)
  const sparkline = useMemo(() => {
    const valid = solves
      .filter((s) => s.effectiveMs !== null)
      .slice(0, 20)
      .reverse()
      .map((s) => s.effectiveMs as number);
    if (valid.length < 2) return null;
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    const range = Math.max(100, max - min);
    const W = 280;
    const H = 56;
    const pad = 6;
    const coords = valid.map((val, i) => {
      const x = pad + (i / (valid.length - 1)) * (W - pad * 2);
      const y = H - pad - ((val - min) / range) * (H - pad * 2);
      return { x, y };
    });
    return {
      W,
      H,
      points: coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '),
      last: coords[coords.length - 1],
    };
  }, [solves]);

  const handleAddSession = async () => {
    const clean = newSessionName.trim();
    if (!clean) return;
    setNewSessionName('');
    await onCreateSession(clean);
    setSessionModalOpen(false);
  };

  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={[styles.topBar, hudHidden && styles.hidden]}>
        <Pressable
          style={[styles.pill, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setSessionModalOpen(true)}
        >
          <Text style={[styles.pillText, { color: t.ink }]} numberOfLines={1}>
            3×3 · {activeSession?.name || 'Phiên chính'}
          </Text>
          <ChevronDown size={13} color={t.muted} />
        </Pressable>
        <View style={styles.topRight}>
          <Pressable
            style={[
              styles.pill,
              { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder },
            ]}
            onPress={onOpenDaily}
          >
            <Calendar size={13} color={t.orange} />
            <Text style={[styles.dailyPillText, { color: t.orange }]}>
              Daily {dailyCount}/5
            </Text>
          </Pressable>
          <Pressable
            style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]}
            onPress={onOpenSettings}
            accessibilityLabel="Hồ sơ và cài đặt"
          >
            <Settings size={16} color={t.ink} />
          </Pressable>
        </View>
      </View>

      {/* Enlarged Scramble Card */}
      <View
        style={[
          styles.scrambleCard,
          { backgroundColor: t.surface, borderColor: t.border },
          hudHidden && styles.hidden,
        ]}
      >
        <Text style={[styles.scrambleText, { fontFamily: t.mono, color: t.ink }]}>
          {scramble}
        </Text>
        <View style={styles.scrambleActions}>
          <Pressable
            style={[styles.miniPill, { backgroundColor: t.bg, borderColor: t.border }]}
            onPress={onNewScramble}
          >
            <RotateCw size={12} color={t.inkSoft} />
            <Text style={[styles.miniPillText, { color: t.inkSoft }]}>Tráo mới</Text>
          </Pressable>
          <Pressable
            style={[
              styles.miniPill,
              {
                backgroundColor: showNet ? t.blueSoft : t.bg,
                borderColor: showNet ? t.blue : t.border,
              },
            ]}
            onPress={() => setShowNet((v) => !v)}
          >
            <Grid2x2 size={12} color={showNet ? t.blue : t.inkSoft} />
            <Text style={[styles.miniPillText, { color: showNet ? t.blue : t.inkSoft }]}>
              {showNet ? 'Ẩn lưới 2D' : 'Lưới 2D'}
            </Text>
          </Pressable>
        </View>
        {showNet ? <CubeNet2D scramble={scramble} stickerSize={7} /> : null}
      </View>

      {/* Main Touch Timer Pad */}
      <View style={styles.timerContainer}>
        <Pressable
          style={styles.timerZone}
          onPressIn={handlePressIn}
          onPressOut={() => {
            const wasReady = phase === 'ready';
            handlePressOut();
            if (wasReady) onRunningChange(true);
          }}
        >
          <Text style={[styles.timeText, { fontFamily: t.mono, color: timeColor }]}>
            {displayTime}
          </Text>
          {!isRunning ? (
            <Text
              style={[
                styles.hintText,
                { color: inspectionStage === 'warn12' && phase === 'inspecting' ? t.red : t.muted },
              ]}
            >
              {hintText}
            </Text>
          ) : null}

          {phase === 'idle' && latest ? (
            <View style={styles.penRow}>
              {(['OK', 'PLUS2', 'DNF'] as SolvePenalty[]).map((pen) => {
                const active = latest.penalty === pen;
                return (
                  <Pressable
                    key={pen}
                    style={[
                      styles.penBtn,
                      {
                        backgroundColor: active ? t.ink : t.surface,
                        borderColor: active ? t.ink : t.borderStrong,
                      },
                    ]}
                    onPress={(e) => {
                      e.stopPropagation();
                      onUpdateLatestPenalty(pen);
                    }}
                  >
                    <Text
                      style={[
                        styles.penText,
                        { color: active ? t.bg : t.inkSoft },
                      ]}
                    >
                      {pen === 'PLUS2' ? '+2' : pen}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </Pressable>

        {phase === 'inspecting' ? (
          <View style={styles.cancelWrap}>
            <Pressable
              style={[styles.cancelBtn, { backgroundColor: t.redSoft, borderColor: t.redBorder }]}
              onPress={() => {
                reset();
                onRunningChange(false);
              }}
            >
              <X size={15} color={t.red} />
              <Text style={[styles.cancelBtnText, { color: t.red }]}>Hủy xem đề (Esc)</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Bottom Stats Row (tap to open History + Sparkline Sheet) */}
      <Pressable
        style={[styles.statsRow, hudHidden && styles.hidden]}
        onPress={() => setHistoryOpen(true)}
      >
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>AO5</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>
            {formatAverageDisplay(stats.currentAo5Ms, stats.currentAo5Dnf)}
          </Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>AO12</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>
            {formatAverageDisplay(stats.currentAo12Ms, stats.currentAo12Dnf)}
          </Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>BEST ({stats.totalSolves})</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.green }]}>
            {formatMs(stats.bestSingleMs)}
          </Text>
        </View>
      </Pressable>

      {/* Session Switcher Modal */}
      <Modal
        visible={sessionModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSessionModalOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSessionModalOpen(false)}>
          <Pressable
            style={[styles.sessionModal, { backgroundColor: t.surface, borderColor: t.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: t.ink }]}>Phiên bấm giờ (3×3)</Text>
              <Pressable onPress={() => setSessionModalOpen(false)}>
                <X size={18} color={t.muted} />
              </Pressable>
            </View>

            <View style={{ gap: 7, marginBottom: 14 }}>
              {(sessions.length > 0
                ? sessions
                : [
                    {
                      id: 'guest',
                      name: 'Phiên chính',
                      eventType: '333',
                      isDefault: true,
                      solveCount: solves.length,
                      createdAt: '',
                    },
                  ]
              ).map((s) => {
                const isAct = (activeSession?.id || 'guest') === s.id;
                return (
                  <Pressable
                    key={s.id}
                    style={[
                      styles.sessionRow,
                      {
                        backgroundColor: isAct ? t.blueSoft : t.bg,
                        borderColor: isAct ? t.blue : t.border,
                      },
                    ]}
                    onPress={() => {
                      onSelectSession(s);
                      setSessionModalOpen(false);
                    }}
                  >
                    <View>
                      <Text style={[styles.sessionName, { color: t.ink }]}>{s.name}</Text>
                      <Text style={{ fontSize: 11, color: t.muted }}>
                        {s.solveCount} lượt giải
                      </Text>
                    </View>
                    {isAct ? <Check size={16} color={t.blue} /> : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[
                  styles.sessionInput,
                  { backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink },
                ]}
                placeholder="Tên phiên mới (VD: OH, Luyện F2L...)"
                placeholderTextColor={t.muted}
                value={newSessionName}
                onChangeText={setNewSessionName}
              />
              <Pressable
                style={[styles.addBtn, { backgroundColor: t.blue }]}
                onPress={() => void handleAddSession()}
              >
                <Plus size={18} color={t.mode === 'dark' ? '#000' : '#fff'} />
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* History + Trend Sparkline Modal Sheet */}
      <Modal
        visible={historyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setHistoryOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: t.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.sheetHandle, { backgroundColor: t.borderStrong }]} />
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: t.ink }]}>
                Lịch sử &amp; Thống kê ({solves.length} lượt)
              </Text>
              <Pressable onPress={() => setHistoryOpen(false)}>
                <Text style={[styles.sheetClose, { color: t.blue }]}>Xong</Text>
              </Pressable>
            </View>

            {/* Full Stats Row */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <View style={[styles.miniStat, { backgroundColor: t.bg, borderColor: t.border }]}>
                <Text style={[styles.statLabel, { color: t.muted }]}>BEST AO5</Text>
                <Text style={[styles.miniStatVal, { fontFamily: t.mono, color: t.ink }]}>
                  {formatMs(stats.bestAo5Ms)}
                </Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: t.bg, borderColor: t.border }]}>
                <Text style={[styles.statLabel, { color: t.muted }]}>BEST AO12</Text>
                <Text style={[styles.miniStatVal, { fontFamily: t.mono, color: t.ink }]}>
                  {formatMs(stats.bestAo12Ms)}
                </Text>
              </View>
              <View style={[styles.miniStat, { backgroundColor: t.bg, borderColor: t.border }]}>
                <Text style={[styles.statLabel, { color: t.muted }]}>MEAN</Text>
                <Text style={[styles.miniStatVal, { fontFamily: t.mono, color: t.ink }]}>
                  {formatMs(stats.meanMs)}
                </Text>
              </View>
            </View>

            {/* Trend Sparkline */}
            {sparkline ? (
              <View style={[styles.chartCard, { backgroundColor: t.bg, borderColor: t.border }]}>
                <Text style={[styles.statLabel, { color: t.muted, marginBottom: 4 }]}>
                  XU HƯỚNG 20 LƯỢT GẦN NHẤT
                </Text>
                <Svg width="100%" height={sparkline.H} viewBox={`0 0 ${sparkline.W} ${sparkline.H}`}>
                  <Polyline
                    points={sparkline.points}
                    fill="none"
                    stroke={t.blue}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Circle
                    cx={sparkline.last.x}
                    cy={sparkline.last.y}
                    r={4}
                    fill={t.green}
                  />
                </Svg>
              </View>
            ) : null}

            <FlatList
              data={solves}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: t.muted }]}>
                  Chưa có lượt giải nào trong phiên này.
                </Text>
              }
              renderItem={({ item, index }) => (
                <View style={[styles.solveRow, { backgroundColor: t.bg, borderColor: t.border }]}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={[styles.solveIdx, { fontFamily: t.mono, color: t.muted }]}>
                        #{solves.length - index}
                      </Text>
                      <Text style={[styles.solveTime, { fontFamily: t.mono, color: t.ink }]}>
                        {formatSolveDisplay(item.effectiveMs, item.penalty)}
                      </Text>
                    </View>
                    <Text style={[styles.solveScr, { fontFamily: t.mono, color: t.muted }]} numberOfLines={1}>
                      {item.scramble}
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.delBtn, { backgroundColor: t.redSoft }]}
                    onPress={() => onDeleteSolve(item.id)}
                    accessibilityLabel="Xóa lượt giải"
                  >
                    <Trash2 size={15} color={t.red} />
                  </Pressable>
                </View>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hidden: { opacity: 0.06, pointerEvents: 'none' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 8,
  },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  pillText: { fontSize: 12, fontWeight: '700', maxWidth: 145 },
  dailyPillText: { fontSize: 12, fontWeight: '800' },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrambleCard: {
    marginHorizontal: 14,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  scrambleText: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 26,
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  scrambleActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  miniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniPillText: { fontSize: 11.5, fontWeight: '700' },
  timerContainer: { flex: 1, position: 'relative' },
  timerZone: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  timeText: { fontSize: 70, fontWeight: '800', letterSpacing: -2.5, fontVariant: ['tabular-nums'] },
  hintText: { fontSize: 12, fontWeight: '600', marginTop: 10, textAlign: 'center' },
  cancelWrap: { position: 'absolute', bottom: 18, left: 0, right: 0, alignItems: 'center' },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 40,
  },
  cancelBtnText: { fontSize: 13, fontWeight: '800' },
  penRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  penBtn: {
    minWidth: 52,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  penText: { fontSize: 12, fontWeight: '800' },
  statsRow: { flexDirection: 'row', gap: 8, marginHorizontal: 14, marginBottom: 8 },
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  statVal: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sessionModal: { width: '100%', maxWidth: 360, borderRadius: 22, borderWidth: 1, padding: 18 },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sessionName: { fontSize: 13.5, fontWeight: '800' },
  sessionInput: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  addBtn: { width: 44, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: '78%',
  },
  sheetHandle: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  sheetHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: { fontSize: 15, fontWeight: '800' },
  sheetClose: { fontSize: 13.5, fontWeight: '800' },
  miniStat: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  miniStatVal: { fontSize: 13.5, fontWeight: '800', marginTop: 2 },
  chartCard: { borderWidth: 1, borderRadius: 14, padding: 10, marginBottom: 10 },
  emptyText: { textAlign: 'center', paddingVertical: 28, fontSize: 13 },
  solveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  solveIdx: { fontSize: 11, fontWeight: '700' },
  solveTime: { fontSize: 15, fontWeight: '800' },
  solveScr: { fontSize: 11, marginTop: 2 },
  delBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
