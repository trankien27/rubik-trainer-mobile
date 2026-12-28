import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, Check, RotateCcw, Send, X } from 'lucide-react-native';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { api } from '../lib/api';
import { evaluateWcaAo5, formatAo5Value } from '../lib/ao5Utils';
import { formatMs, formatSolveDisplay, generateScramble3x3 } from '../lib/cubeEngine';
import { enqueueSyncOp, getVietnamDateKey, offlineCache } from '../lib/offlineSync';
import { useTheme } from '../theme/ThemeContext';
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
  const t = useTheme();
  const [remote, setRemote] = useState<DailyChallengeStateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [queuedOffline, setQueuedOffline] = useState(false);

  const todayKey = remote?.dateKey || getVietnamDateKey();

  const loadDaily = useCallback(async () => {
    setLoading(true);
    // Hydrate cached daily state & in-progress solves first using Vietnam UTC+7 dateKey
    const [cachedDaily, cachedProg] = await Promise.all([
      offlineCache.getDailyState(),
      offlineCache.getDailyProgress(),
    ]);
    const vnToday = getVietnamDateKey();
    if (cachedDaily && cachedDaily.dateKey === vnToday) {
      setRemote(cachedDaily);
    }
    if (cachedProg && cachedProg.dateKey === vnToday && cachedProg.solves.length > 0) {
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
      } else if (cachedProg && cachedProg.dateKey === res.dateKey && cachedProg.solves.length > 0) {
        // Preserve in-progress solves for today's Daily Ao5 when returning to screen/app
        onSolvesChange(cachedProg.solves);
        if (cachedProg.pendingSubmit) setQueuedOffline(true);
      } else if (cachedProg && cachedProg.dateKey !== res.dateKey) {
        // New day started -> clear yesterday's unfinished progress
        onSolvesChange([]);
        setQueuedOffline(false);
        void offlineCache.setDailyProgress(null);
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
    reset,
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

  const todayStr = remote?.dateKey || getVietnamDateKey();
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
      ? t.red
      : phase === 'ready'
        ? t.green
        : phase === 'inspecting'
          ? t.orange
          : t.ink;

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.topBar}>
        <View style={[styles.pill, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
          <Calendar size={13} color={t.orange} />
          <Text style={[styles.dailyPillText, { color: t.orange }]}>Daily Ao5 · {todayStr}</Text>
        </View>
        {isComplete && !remote?.myEntry ? (
          <Pressable
            style={[styles.pill, { backgroundColor: t.surface, borderColor: t.border }]}
            onPress={() => {
              onSolvesChange([]);
              setQueuedOffline(false);
              void offlineCache.setDailyProgress(null);
            }}
          >
            <RotateCcw size={12} color={t.inkSoft} />
            <Text style={[styles.pillText, { color: t.ink }]}>Làm lại</Text>
          </Pressable>
        ) : (
          <View style={[styles.pill, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={[styles.pillText, { fontFamily: t.mono, color: t.ink }]}>
              {currentIdx}/5 lượt
            </Text>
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
                {
                  backgroundColor: item ? t.greenSoft : isCur ? t.blueSoft : t.surface,
                  borderColor: item ? t.greenBorder : isCur ? t.blue : t.border,
                  borderWidth: isCur ? 1.5 : 1,
                },
              ]}
            >
              <Text style={[styles.slotIdx, { color: t.muted }]}>#{idx + 1}</Text>
              <Text style={[styles.slotVal, { fontFamily: t.mono, color: t.ink }]}>
                {item ? formatSolveDisplay(item.effectiveMs, item.penalty) : isCur ? 'Tiếp' : '—'}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Scramble Card */}
      <View style={[styles.scrambleCard, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Text style={[styles.scrambleKicker, { color: t.muted }]}>
          {isComplete ? 'HOÀN TẤT 5/5 LƯỢT DAILY HÔM NAY' : `SCRAMBLE CỐ ĐỊNH · LƯỢT #${currentIdx + 1}/5`}
        </Text>
        <Text style={[styles.scrambleText, { fontFamily: t.mono, color: t.ink }]}>
          {isComplete ? 'Bạn đã hoàn thành 5 lượt chuẩn WCA!' : activeScramble}
        </Text>
      </View>

      {/* Timer Zone */}
      <View style={styles.timerContainer}>
        <Pressable
          style={styles.timerZone}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
        >
          <Text style={[styles.timeText, { fontFamily: t.mono, color: timeColor }]}>{displayTime}</Text>
          <Text style={[styles.hintText, { color: t.muted }]}>
            {isComplete
              ? remote?.myEntry
                ? 'Đã ghi nhận kết quả trên BXH Daily hôm nay ✓'
                : queuedOffline
                  ? 'Đã lưu ngoại tuyến · Sẽ tự động nộp khi có mạng'
                  : 'Ao5 chính thức · Nhấn nộp để lên BXH'
              : phase === 'inspecting'
                ? 'Đang quan sát WCA 15s · Nhấn giữ 0.3s để sẵn sàng'
                : `Nhấn giữ 0.3s để giải lượt Daily #${currentIdx + 1}`}
          </Text>

          {isComplete ? (
            <View style={styles.submitRow}>
              <Pressable
                style={[styles.submitBtn, { backgroundColor: remote?.myEntry ? t.green : t.blue }]}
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
                    style={[
                      styles.penBtn,
                      {
                        backgroundColor: active ? t.ink : t.surface,
                        borderColor: active ? t.ink : t.borderStrong,
                      },
                    ]}
                    onPress={(e) => {
                      e.stopPropagation();
                      handlePenaltyOnLast(pen);
                    }}
                  >
                    <Text style={[styles.penText, { color: active ? t.bg : t.inkSoft }]}>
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
              onPress={reset}
            >
              <X size={15} color={t.red} />
              <Text style={[styles.cancelBtnText, { color: t.red }]}>Hủy xem đề (Esc)</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Mini Top Daily Strip */}
      <View style={[styles.lbCard, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.lbLabel, { color: t.muted }]}>TOP DAILY HÔM NAY</Text>
          {loading ? (
            <Text style={[styles.lbText, { color: t.ink }]}>Đang tải bảng xếp hạng...</Text>
          ) : top2.length > 0 ? (
            <Text style={[styles.lbText, { color: t.ink }]} numberOfLines={1}>
              {top2
                .map((e, i) => `#${i + 1} ${e.displayName} ${formatAo5Value(e.ao5Ms, e.ao5Dnf)}`)
                .join(' · ')}
            </Text>
          ) : (
            <Text style={[styles.lbText, { color: t.ink }]}>Chưa có dữ liệu online (chế độ offline)</Text>
          )}
        </View>
        <Pressable onPress={onOpenLeaderboard}>
          <Text style={[styles.lbLink, { color: t.blue }]}>BXH →</Text>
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
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  pillText: { fontSize: 12, fontWeight: '700' },
  dailyPillText: { fontSize: 12, fontWeight: '800' },
  slotsRow: { flexDirection: 'row', gap: 6, marginHorizontal: 14, marginBottom: 8 },
  slot: { flex: 1, borderRadius: 12, paddingVertical: 7, alignItems: 'center' },
  slotIdx: { fontSize: 9.5, fontWeight: '800' },
  slotVal: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  scrambleCard: {
    marginHorizontal: 14,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  scrambleKicker: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 5 },
  scrambleText: { fontSize: 16.5, fontWeight: '700', lineHeight: 25, letterSpacing: 0.4, textAlign: 'center' },
  timerContainer: { flex: 1, position: 'relative' },
  timerZone: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  cancelWrap: { position: 'absolute', bottom: 16, left: 0, right: 0, alignItems: 'center' },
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
  timeText: { fontSize: 66, fontWeight: '800', letterSpacing: -2.2 },
  hintText: { fontSize: 12, fontWeight: '600', marginTop: 10, textAlign: 'center' },
  submitRow: { marginTop: 16 },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  penText: { fontSize: 12, fontWeight: '800' },
  lbCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  lbLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  lbText: { fontSize: 12.5, fontWeight: '700', marginTop: 2 },
  lbLink: { fontSize: 12, fontWeight: '800' },
});
