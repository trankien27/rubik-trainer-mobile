import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, Grid2x2, RotateCw, Settings, Trash2 } from 'lucide-react-native';
import { CubeNet2D } from '../components/CubeNet2D';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { formatAverageDisplay, formatMs, formatSolveDisplay } from '../lib/cubeEngine';
import { SP } from '../theme/stackmatPure';
import type { SessionStatsDto, SolveDto, SolvePenalty } from '../types/api';

interface TimerScreenProps {
  sessionName: string;
  scramble: string;
  solves: SolveDto[];
  stats: SessionStatsDto;
  dailyCount: number;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
  onNewScramble: () => void;
  onFinishSolve: (rawMs: number, penalty: SolvePenalty, inspectionMs: number | null) => void;
  onUpdateLatestPenalty: (penalty: SolvePenalty) => void;
  onDeleteSolve: (solveId: string) => void;
  onOpenDaily: () => void;
  onOpenSettings: () => void;
  onRunningChange: (running: boolean) => void;
}

export function TimerScreen({
  sessionName,
  scramble,
  solves,
  stats,
  dailyCount,
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
  onNewScramble,
  onFinishSolve,
  onUpdateLatestPenalty,
  onDeleteSolve,
  onOpenDaily,
  onOpenSettings,
  onRunningChange,
}: TimerScreenProps) {
  const [showNet, setShowNet] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const latest = solves[0] ?? null;

  const {
    phase,
    elapsedMs,
    inspectionLeft,
    inspectionPenalty,
    handlePressIn,
    handlePressOut,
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
      ? SP.red
      : phase === 'ready'
        ? SP.green
        : phase === 'inspecting'
          ? SP.orange
          : SP.ink;

  const hintText =
    phase === 'inspecting'
      ? 'Đang quan sát WCA 15s · Nhấn giữ 0.3s để sẵn sàng'
      : phase === 'holding'
        ? 'Tiếp tục giữ...'
        : phase === 'ready'
          ? 'Thả tay để bắt đầu!'
          : inspectionEnabled
            ? 'Chạm để bắt đầu 15s Inspection · Giữ 0.3s để bấm giờ'
            : 'Nhấn giữ 0.3s để sẵn sàng';

  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={[styles.topBar, hudHidden && styles.hidden]}>
        <View style={styles.pill}>
          <Text style={styles.pillText} numberOfLines={1}>
            3×3 · {sessionName}
          </Text>
        </View>
        <View style={styles.topRight}>
          <Pressable style={[styles.pill, styles.dailyPill]} onPress={onOpenDaily}>
            <Calendar size={13} color={SP.orange} />
            <Text style={styles.dailyPillText}>Daily {dailyCount}/5</Text>
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            onPress={onOpenSettings}
            accessibilityLabel="Hồ sơ và cài đặt"
          >
            <Settings size={16} color={SP.ink} />
          </Pressable>
        </View>
      </View>

      {/* Enlarged Scramble Card */}
      <View style={[styles.scrambleCard, hudHidden && styles.hidden]}>
        <Text style={styles.scrambleText}>{scramble}</Text>
        <View style={styles.scrambleActions}>
          <Pressable style={styles.miniPill} onPress={onNewScramble}>
            <RotateCw size={12} color={SP.inkSoft} />
            <Text style={styles.miniPillText}>Tráo mới</Text>
          </Pressable>
          <Pressable
            style={[styles.miniPill, showNet && styles.miniPillActive]}
            onPress={() => setShowNet((v) => !v)}
          >
            <Grid2x2 size={12} color={showNet ? SP.blue : SP.inkSoft} />
            <Text style={[styles.miniPillText, showNet && { color: SP.blue }]}>
              {showNet ? 'Ẩn lưới 2D' : 'Lưới 2D'}
            </Text>
          </Pressable>
        </View>
        {showNet ? <CubeNet2D scramble={scramble} stickerSize={7} /> : null}
      </View>

      {/* Main Touch Timer Pad */}
      <Pressable
        style={styles.timerZone}
        onPressIn={() => {
          handlePressIn();
        }}
        onPressOut={() => {
          const wasReady = phase === 'ready';
          handlePressOut();
          if (wasReady) onRunningChange(true);
        }}
      >
        <Text style={[styles.timeText, { color: timeColor }]}>{displayTime}</Text>
        {!isRunning ? <Text style={styles.hintText}>{hintText}</Text> : null}

        {!isRunning && latest ? (
          <View style={styles.penRow}>
            {(['OK', 'PLUS2', 'DNF'] as SolvePenalty[]).map((pen) => {
              const active = latest.penalty === pen;
              return (
                <Pressable
                  key={pen}
                  style={[styles.penBtn, active && styles.penBtnActive]}
                  onPress={(e) => {
                    e.stopPropagation();
                    onUpdateLatestPenalty(pen);
                  }}
                >
                  <Text style={[styles.penText, active && styles.penTextActive]}>
                    {pen === 'PLUS2' ? '+2' : pen}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Pressable>

      {/* Bottom Stats Row (tap to open History Sheet) */}
      <Pressable
        style={[styles.statsRow, hudHidden && styles.hidden]}
        onPress={() => setHistoryOpen(true)}
      >
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>AO5</Text>
          <Text style={styles.statVal}>
            {formatAverageDisplay(stats.currentAo5Ms, stats.currentAo5Dnf)}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>AO12</Text>
          <Text style={styles.statVal}>
            {formatAverageDisplay(stats.currentAo12Ms, stats.currentAo12Dnf)}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>BEST ({stats.totalSolves})</Text>
          <Text style={[styles.statVal, { color: SP.green }]}>
            {formatMs(stats.bestSingleMs)}
          </Text>
        </View>
      </Pressable>

      {/* History Modal Sheet */}
      <Modal
        visible={historyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setHistoryOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>
                Lịch sử phiên ({solves.length} lượt)
              </Text>
              <Pressable onPress={() => setHistoryOpen(false)}>
                <Text style={styles.sheetClose}>Xong</Text>
              </Pressable>
            </View>

            <FlatList
              data={solves}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
              ListEmptyComponent={
                <Text style={styles.emptyText}>Chưa có lượt giải nào trong phiên này.</Text>
              }
              renderItem={({ item, index }) => (
                <View style={styles.solveRow}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={styles.solveIdx}>#{solves.length - index}</Text>
                      <Text style={styles.solveTime}>
                        {formatSolveDisplay(item.effectiveMs, item.penalty)}
                      </Text>
                    </View>
                    <Text style={styles.solveScr} numberOfLines={1}>
                      {item.scramble}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.delBtn}
                    onPress={() => onDeleteSolve(item.id)}
                    accessibilityLabel="Xóa lượt giải"
                  >
                    <Trash2 size={15} color={SP.red} />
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
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  pillText: { fontSize: 12, fontWeight: '700', color: SP.ink, maxWidth: 150 },
  dailyPill: { backgroundColor: SP.orangeSoft, borderColor: SP.orangeBorder },
  dailyPillText: { fontSize: 12, fontWeight: '800', color: '#c2410c' },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrambleCard: {
    marginHorizontal: 14,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  scrambleText: {
    fontFamily: SP.mono,
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 26,
    letterSpacing: 0.4,
    color: SP.ink,
    textAlign: 'center',
  },
  scrambleActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  miniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: SP.bg,
    borderWidth: 1,
    borderColor: SP.border,
  },
  miniPillActive: { backgroundColor: SP.blueSoft, borderColor: SP.blue },
  miniPillText: { fontSize: 11.5, fontWeight: '700', color: SP.inkSoft },
  timerZone: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  timeText: {
    fontFamily: SP.mono,
    fontSize: 70,
    fontWeight: '800',
    letterSpacing: -2.5,
    fontVariant: ['tabular-nums'],
  },
  hintText: {
    fontSize: 12,
    fontWeight: '600',
    color: SP.muted,
    marginTop: 10,
    textAlign: 'center',
  },
  penRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  penBtn: {
    minWidth: 52,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  penBtnActive: { backgroundColor: SP.ink, borderColor: SP.ink },
  penText: { fontSize: 12, fontWeight: '800', color: SP.inkSoft },
  penTextActive: { color: '#ffffff' },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statLabel: { fontSize: 10, fontWeight: '700', color: SP.muted, letterSpacing: 0.4 },
  statVal: { fontFamily: SP.mono, fontSize: 15, fontWeight: '800', color: SP.ink, marginTop: 2 },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 18, 20, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: SP.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: '72%',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: SP.borderStrong,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: { fontSize: 15, fontWeight: '800', color: SP.ink },
  sheetClose: { fontSize: 13.5, fontWeight: '800', color: SP.blue },
  emptyText: { textAlign: 'center', color: SP.muted, paddingVertical: 28, fontSize: 13 },
  solveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SP.bg,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  solveIdx: { fontFamily: SP.mono, fontSize: 11, fontWeight: '700', color: SP.muted },
  solveTime: { fontFamily: SP.mono, fontSize: 15, fontWeight: '800', color: SP.ink },
  solveScr: { fontFamily: SP.mono, fontSize: 11, color: SP.muted, marginTop: 2 },
  delBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: SP.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
