import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, Check, RotateCcw, Send } from 'lucide-react-native';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { api } from '../lib/api';
import { evaluateWcaAo5, formatAo5Value } from '../lib/ao5Utils';
import { formatMs, formatSolveDisplay, generateScramble3x3 } from '../lib/cubeEngine';
import { enqueueSyncOp, offlineCache } from '../lib/offlineSync';
import { SP } from '../theme/stackmatPure';
import type { DailyChallengeStateDto, DailySolveItemDto, SolvePenalty } from '../types/api';

interface DailyScreenProps {
  isLoggedIn: boolean;
  isOnline: boolean;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  solves: DailySolveItemDto[];
  onSolvesChange: (next: DailySolveItemDto[]) => void;
  onQueueUpdated: (count: number) => void;
  onOpenLeaderboard: () => void;
  onOpenLogin: () => void;
}

const FALLBACK_SCRAMBLES = [
  "R U2 F' D2 L2 B' R2 U2 F L2 D2 R' B D L' U' F2 R' U2",
  "F2 L2 D' B2 U' R2 D2 F2 R2 U' B' L' D R F' L2 B' U R'",
  "U' R2 B2 D' L2 U B2 D2 L2 F2 R' U' B D2 L F' D' B2 U2",
  "D2 F2 R' B2 L2 U2 L' D2 R2 U2 F D' R' B2 L' U' F2 R D",
  "L' U2 R2 B2 D2 L2 U2 R' D2 F2 U B' R' D F L2 B U' L'",
];

export function DailyScreen({
  isLoggedIn,
  isOnline,
  inspectionEnabled,
  hapticEnabled,
  solves,
  onSolvesChange,
  onQueueUpdated,
  onOpenLeaderboard,
  onOpenLogin,
}: DailyScreenProps) {
  const [remote, setRemote] = useState<DailyChallengeStateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [queuedOffline, setQueuedOffline] = useState(false);

  const todayKey = remote?.dateKey || new Date().toISOString().slice(0, 10);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    // Hydrate cached daily state & progress first for instant offline use
    const [cachedDaily, cachedProg] = await Promise.all([
      offlineCache.getDailyState(),
      offlineCache.getDailyProgress(),
    ]);
    const localToday = new Date().toISOString().slice(0, 10);
    if (cachedDaily && cachedDaily.dateKey === localToday) {
      setRemote(cachedDaily);
    }
    if (cachedProg && cachedProg.dateKey === localToday && cachedProg.solves.length > 0) {
      onSolvesChange(cachedProg.solves);
      if (cachedProg.pendingSubmit) setQueuedOffline(true);
    }

    try {
      const res = await api.getDailyChallenge();
      setRemote(res);
      void offlineCache.setDailyState(res);
      if (res.mySolves && res.mySolves.length === 5) {
        onSolvesChange(res.mySolves);
        setQueuedOffline(false);
        void offlineCache.setDailyProgress({
          dateKey: res.dateKey,
          solves: res.mySolves,
          pendingSubmit: false,
        });
      }
    } catch {
      // Offline: keep cached daily scrambles & progress
    } finally {
      setLoading(false);
    }
  }, [onSolvesChange]);

  useEffect(() => {
    void loadDaily();
  }, [loadDaily]);

  const scrambles = remote?.scrambles?.length === 5 ? remote.scrambles : FALLBACK_SCRAMBLES;
  const currentIdx = solves.length;
  const isComplete = currentIdx >= 5;
  const activeScramble = scrambles[Math.min(currentIdx, 4)] ?? generateScramble3x3();

  const summary = useMemo(
    () => evaluateWcaAo5(solves.map((s) => s.effectiveMs)),
    [solves]
  );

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
    disabled: isComplete,
    onFinish: (rawMs, penalty) => {
      const eff = penalty === 'DNF' ? null : penalty === 'PLUS2' ? rawMs + 2000 : rawMs;
      if (solves.length < 5) {
        const next = [...solves, { rawMs, penalty, effectiveMs: eff }];
        onSolvesChange(next);
        void offlineCache.setDailyProgress({ dateKey: todayKey, solves: next });
      }
    },
  });

  const handlePenaltyOnLast = (penalty: SolvePenalty) => {
    if (solves.length === 0) return;
    const idx = solves.length - 1;
    const next = solves.map((s, i) => {
      if (i !== idx) return s;
      const eff = penalty === 'DNF' ? null : penalty === 'PLUS2' ? s.rawMs + 2000 : s.rawMs;
      return { ...s, penalty, effectiveMs: eff };
    });
    onSolvesChange(next);
    void offlineCache.setDailyProgress({ dateKey: todayKey, solves: next });
  };

  const handleSubmit = async () => {
    if (!isLoggedIn) {
      Alert.alert('Cần đăng nhập', 'Đăng nhập tài khoản RubikTrainer để nộp kết quả Daily Ao5.', [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Đăng nhập', onPress: onOpenLogin },
      ]);
      return;
    }

    if (!isOnline) {
      const count = await enqueueSyncOp({
        type: 'submit_daily',
        dateKey: todayKey,
        solves,
      });
      onQueueUpdated(count);
      setQueuedOffline(true);
      void offlineCache.setDailyProgress({
        dateKey: todayKey,
        solves,
        pendingSubmit: true,
      });
      Alert.alert(
        'Đã lưu ngoại tuyến',
        'Kết quả Daily Ao5 đã được đưa vào hàng đợi và sẽ tự động nộp lên BXH ngay khi có mạng!'
      );
      return;
    }

    setSubmitting(true);
    try {
      const updated = await api.submitDailyChallenge(solves);
      setRemote(updated);
      setQueuedOffline(false);
      void offlineCache.setDailyState(updated);
      void offlineCache.setDailyProgress({
        dateKey: updated.dateKey,
        solves,
        pendingSubmit: false,
      });
      Alert.alert('Thành công', 'Đã nộp kết quả Daily Ao5 lên bảng xếp hạng hôm nay!');
    } catch {
      const count = await enqueueSyncOp({
        type: 'submit_daily',
        dateKey: todayKey,
        solves,
      });
      onQueueUpdated(count);
      setQueuedOffline(true);
      Alert.alert(
        'Đã lưu vào hàng đợi đồng bộ',
        'Kết nối tạm gián đoạn — app sẽ tự động nộp Daily Ao5 ngay khi có mạng ổn định.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const todayStr = remote?.dateKey || new Date().toISOString().slice(0, 10);
  const top2 = (remote?.leaderboard || []).slice(0, 2);

  const displayTime = (() => {
    if (isComplete) return formatAo5Value(summary.ao5Ms, summary.isDnf);
    if (phase === 'inspecting') {
      return inspectionPenalty === 'DNF'
        ? 'DNF'
        : inspectionPenalty === 'PLUS2'
          ? '+2'
          : `${Math.max(0, inspectionLeft)}`;
    }
    if (phase === 'running') return formatMs(elapsedMs);
    if (phase === 'ready' || phase === 'holding') return '0.00';
    const last = solves[solves.length - 1];
    return last ? formatSolveDisplay(last.effectiveMs, last.penalty) : '0.00';
  })();

  const timeColor =
    phase === 'holding'
      ? SP.red
      : phase === 'ready'
        ? SP.green
        : phase === 'inspecting'
          ? SP.orange
          : SP.ink;

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.topBar}>
        <View style={[styles.pill, styles.dailyPill]}>
          <Calendar size={13} color={SP.orange} />
          <Text style={styles.dailyPillText}>Daily Ao5 · {todayStr}</Text>
        </View>
        {isComplete && !remote?.myEntry ? (
          <Pressable style={styles.pill} onPress={() => onSolvesChange([])}>
            <RotateCcw size={12} color={SP.inkSoft} />
            <Text style={styles.pillText}>Làm lại</Text>
          </Pressable>
        ) : (
          <View style={styles.pill}>
            <Text style={[styles.pillText, { fontFamily: SP.mono }]}>{currentIdx}/5 lượt</Text>
          </View>
        )}
      </View>

      {/* 5 Solve Slots */}
      <View style={styles.slotsRow}>
        {[0, 1, 2, 3, 4].map((idx) => {
          const item = solves[idx];
          const isCur = idx === currentIdx;
          return (
            <View
              key={idx}
              style={[
                styles.slot,
                item && styles.slotDone,
                isCur && styles.slotCurrent,
              ]}
            >
              <Text style={styles.slotIdx}>#{idx + 1}</Text>
              <Text style={styles.slotVal}>
                {item ? formatSolveDisplay(item.effectiveMs, item.penalty) : isCur ? 'Tiếp' : '—'}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Scramble Card */}
      <View style={styles.scrambleCard}>
        <Text style={styles.scrambleKicker}>
          {isComplete ? 'HOÀN TẤT 5/5 LƯỢT DAILY HÔM NAY' : `SCRAMBLE CỐ ĐỊNH · LƯỢT #${currentIdx + 1}/5`}
        </Text>
        <Text style={styles.scrambleText}>
          {isComplete ? 'Bạn đã hoàn thành 5 lượt chuẩn WCA!' : activeScramble}
        </Text>
      </View>

      {/* Timer Zone */}
      <Pressable
        style={styles.timerZone}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
      >
        <Text style={[styles.timeText, { color: timeColor }]}>{displayTime}</Text>
        <Text style={styles.hintText}>
          {isComplete
            ? remote?.myEntry
              ? 'Đã ghi nhận kết quả trên BXH Daily hôm nay ✓'
              : queuedOffline
                ? 'Đã lưu ngoại tuyến · Sẽ tự động nộp khi có mạng'
                : 'Ao5 chính thức · Nhấn nộp để lên BXH'
            : `Nhấn giữ 0.3s để giải lượt Daily #${currentIdx + 1}`}
        </Text>

        {isComplete ? (
          <View style={styles.submitRow}>
            <Pressable
              style={[styles.submitBtn, remote?.myEntry && { backgroundColor: SP.green }]}
              onPress={remote?.myEntry ? undefined : handleSubmit}
              disabled={submitting || Boolean(remote?.myEntry)}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : remote?.myEntry ? (
                <>
                  <Check size={15} color="#fff" />
                  <Text style={styles.submitBtnText}>Đã nộp Daily</Text>
                </>
              ) : (
                <>
                  <Send size={14} color="#fff" />
                  <Text style={styles.submitBtnText}>Nộp Daily Ao5</Text>
                </>
              )}
            </Pressable>
          </View>
        ) : solves.length > 0 && phase === 'idle' ? (
          <View style={styles.penRow}>
            {(['OK', 'PLUS2', 'DNF'] as SolvePenalty[]).map((pen) => {
              const active = solves[solves.length - 1].penalty === pen;
              return (
                <Pressable
                  key={pen}
                  style={[styles.penBtn, active && styles.penBtnActive]}
                  onPress={(e) => {
                    e.stopPropagation();
                    handlePenaltyOnLast(pen);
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

      {/* Mini Top Daily Strip */}
      <View style={styles.lbCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.lbLabel}>TOP DAILY HÔM NAY</Text>
          {loading ? (
            <Text style={styles.lbText}>Đang tải bảng xếp hạng...</Text>
          ) : top2.length > 0 ? (
            <Text style={styles.lbText} numberOfLines={1}>
              {top2
                .map((e, i) => `#${i + 1} ${e.displayName} ${formatAo5Value(e.ao5Ms, e.ao5Dnf)}`)
                .join(' · ')}
            </Text>
          ) : (
            <Text style={styles.lbText}>Chưa có dữ liệu online (chế độ offline)</Text>
          )}
        </View>
        <Pressable onPress={onOpenLeaderboard}>
          <Text style={styles.lbLink}>BXH →</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 8,
  },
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
  pillText: { fontSize: 12, fontWeight: '700', color: SP.ink },
  dailyPill: { backgroundColor: SP.orangeSoft, borderColor: SP.orangeBorder },
  dailyPillText: { fontSize: 12, fontWeight: '800', color: '#c2410c' },
  slotsRow: {
    flexDirection: 'row',
    gap: 6,
    marginHorizontal: 14,
    marginBottom: 8,
  },
  slot: {
    flex: 1,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  slotDone: { backgroundColor: SP.greenSoft, borderColor: SP.greenBorder },
  slotCurrent: { backgroundColor: '#eff6ff', borderWidth: 1.5, borderColor: SP.blue },
  slotIdx: { fontSize: 9.5, fontWeight: '800', color: SP.muted },
  slotVal: { fontFamily: SP.mono, fontSize: 12, fontWeight: '800', color: SP.ink, marginTop: 2 },
  scrambleCard: {
    marginHorizontal: 14,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  scrambleKicker: {
    fontSize: 10,
    fontWeight: '800',
    color: SP.muted,
    letterSpacing: 0.6,
    marginBottom: 5,
  },
  scrambleText: {
    fontFamily: SP.mono,
    fontSize: 16.5,
    fontWeight: '700',
    lineHeight: 25,
    letterSpacing: 0.4,
    color: SP.ink,
    textAlign: 'center',
  },
  timerZone: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  timeText: {
    fontFamily: SP.mono,
    fontSize: 66,
    fontWeight: '800',
    letterSpacing: -2.2,
  },
  hintText: {
    fontSize: 12,
    fontWeight: '600',
    color: SP.muted,
    marginTop: 10,
    textAlign: 'center',
  },
  submitRow: { marginTop: 16 },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: SP.blue,
    borderRadius: 999,
    paddingHorizontal: 18,
    minHeight: 42,
  },
  submitBtnText: { fontSize: 13.5, fontWeight: '800', color: '#ffffff' },
  penRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  penBtn: {
    minWidth: 52,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  penBtnActive: { backgroundColor: SP.ink, borderColor: SP.ink },
  penText: { fontSize: 12, fontWeight: '800', color: SP.inkSoft },
  penTextActive: { color: '#ffffff' },
  lbCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  lbLabel: { fontSize: 9.5, fontWeight: '800', color: SP.muted, letterSpacing: 0.5 },
  lbText: { fontSize: 12.5, fontWeight: '700', color: SP.ink, marginTop: 2 },
  lbLink: { fontSize: 12, fontWeight: '800', color: SP.blue },
});
