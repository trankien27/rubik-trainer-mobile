import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Eye, EyeOff, Flame, Shuffle, Trash2 } from 'lucide-react-native';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { api } from '../lib/api';
import { formatMs } from '../lib/cubeEngine';
import {
  ALL_OLL_CASES,
  ALL_PLL_CASES,
  OLL_BY_ID,
  PLL_BY_ID,
  buildComboSetupScramble,
} from '../lib/llComboUtils';
import { useTheme } from '../theme/ThemeContext';
import type { LlComboSolveDto, SolvePenalty } from '../types/api';

const LOCAL_LL_KEY = 'rt_mobile_ll_combos_v1';

interface LlComboPanelProps {
  isLoggedIn: boolean;
  isOnline: boolean;
  hapticEnabled: boolean;
  learnedIds: Set<string>;
}

export function LlComboPanel({
  isLoggedIn,
  isOnline,
  hapticEnabled,
  learnedIds,
}: LlComboPanelProps) {
  const t = useTheme();
  const [onlyLearned, setOnlyLearned] = useState(false);
  const [randomAuf, setRandomAuf] = useState(true);
  const [revealHint, setRevealHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [solves, setSolves] = useState<LlComboSolveDto[]>([]);

  const ollPool = useMemo(() => {
    if (!onlyLearned) return ALL_OLL_CASES;
    const learned = ALL_OLL_CASES.filter((c) => learnedIds.has(c.item.id));
    return learned.length > 0 ? learned : ALL_OLL_CASES;
  }, [onlyLearned, learnedIds]);

  const pllPool = useMemo(() => {
    if (!onlyLearned) return ALL_PLL_CASES;
    const learned = ALL_PLL_CASES.filter((c) => learnedIds.has(c.item.id));
    return learned.length > 0 ? learned : ALL_PLL_CASES;
  }, [onlyLearned, learnedIds]);

  const pickPair = useCallback(() => {
    const oll = ollPool[Math.floor(Math.random() * ollPool.length)] ?? ALL_OLL_CASES[0];
    const pll = pllPool[Math.floor(Math.random() * pllPool.length)] ?? ALL_PLL_CASES[0];
    const setup = buildComboSetupScramble(oll.item.algorithm, pll.item.algorithm, randomAuf);
    return { oll, pll, setup };
  }, [ollPool, pllPool, randomAuf]);

  const [current, setCurrent] = useState(() => pickPair());

  const rollNext = useCallback(() => {
    setRevealHint(false);
    setCurrent(pickPair());
  }, [pickPair]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const raw = await AsyncStorage.getItem(LOCAL_LL_KEY);
      if (raw && alive) {
        try {
          setSolves(JSON.parse(raw));
        } catch {}
      }
      if (isLoggedIn && isOnline) {
        setLoading(true);
        try {
          const res = await api.getLlComboState();
          if (alive) {
            setSolves(res.solves);
            AsyncStorage.setItem(LOCAL_LL_KEY, JSON.stringify(res.solves.slice(0, 120))).catch(
              () => {}
            );
          }
        } catch {
          // keep local cache
        } finally {
          if (alive) setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [isLoggedIn, isOnline]);

  const timer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    onFinish: async (rawMs, penalty: SolvePenalty) => {
      const eff = penalty === 'DNF' ? null : penalty === 'PLUS2' ? rawMs + 2000 : rawMs;
      const optimistic: LlComboSolveDto = {
        id: `local-ll-${Date.now()}`,
        ollCaseId: current.oll.item.id,
        pllCaseId: current.pll.item.id,
        setupScramble: current.setup,
        rawMs,
        penalty,
        effectiveMs: eff,
        createdAt: new Date().toISOString(),
      };
      setSolves((prev) => {
        const next = [optimistic, ...prev].slice(0, 120);
        AsyncStorage.setItem(LOCAL_LL_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
      const usedOll = current.oll.item.id;
      const usedPll = current.pll.item.id;
      const usedSetup = current.setup;
      rollNext();

      if (isLoggedIn && isOnline) {
        try {
          const saved = await api.createLlComboSolve({
            ollCaseId: usedOll,
            pllCaseId: usedPll,
            setupScramble: usedSetup,
            rawMs,
            penalty,
          });
          setSolves((prev) => {
            const next = prev.map((x) => (x.id === optimistic.id ? saved : x));
            AsyncStorage.setItem(LOCAL_LL_KEY, JSON.stringify(next)).catch(() => {});
            return next;
          });
        } catch {
          // keep optimistic locally
        }
      }
    },
  });

  const handleDelete = async (id: string) => {
    setSolves((prev) => {
      const next = prev.filter((x) => x.id !== id);
      AsyncStorage.setItem(LOCAL_LL_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
    if (isLoggedIn && isOnline && !id.startsWith('local-ll-')) {
      api.deleteLlComboSolve(id).catch(() => {});
    }
  };

  const validTimes = solves
    .map((s) => s.effectiveMs)
    .filter((v): v is number => v !== null && v > 0);
  const avgMs =
    validTimes.length > 0
      ? Math.round(validTimes.reduce((a, b) => a + b, 0) / validTimes.length)
      : null;
  const bestMs = validTimes.length > 0 ? Math.min(...validTimes) : null;

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {/* Controls */}
      <View style={styles.chipRow}>
        <Pressable
          style={[
            styles.chip,
            {
              backgroundColor: onlyLearned ? t.blueSoft : t.surface,
              borderColor: onlyLearned ? t.blue : t.border,
            },
          ]}
          onPress={() => setOnlyLearned((v) => !v)}
        >
          <Text style={[styles.chipText, { color: onlyLearned ? t.blue : t.muted }]}>
            {onlyLearned ? '✓ Chỉ trường hợp đã thuộc' : 'Tất cả OLL/PLL'}
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.chip,
            {
              backgroundColor: randomAuf ? t.orangeSoft : t.surface,
              borderColor: randomAuf ? t.orangeBorder : t.border,
            },
          ]}
          onPress={() => setRandomAuf((v) => !v)}
        >
          <Text style={[styles.chipText, { color: randomAuf ? t.orange : t.muted }]}>
            {randomAuf ? 'AUF ngẫu nhiên: BẬT' : 'AUF: TẮT'}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.chip, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={rollNext}
        >
          <Shuffle size={13} color={t.ink} />
          <Text style={[styles.chipText, { color: t.ink }]}>Đổi cặp</Text>
        </Pressable>
      </View>

      {/* Setup Card */}
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.rowBetween}>
          <View style={styles.badgeRow}>
            <Flame size={15} color={t.orange} />
            <Text style={[styles.cardKicker, { color: t.muted }]}>SETUP SCRAMBLE (TỪ CUBE ĐÃ GIẢI)</Text>
          </View>
          <Pressable
            style={[styles.eyeBtn, { backgroundColor: t.segmentBg }]}
            onPress={() => setRevealHint((v) => !v)}
          >
            {revealHint ? <EyeOff size={13} color={t.ink} /> : <Eye size={13} color={t.ink} />}
            <Text style={{ fontSize: 11, fontWeight: '700', color: t.ink }}>
              {revealHint ? 'Ẩn đáp án' : 'Xem OLL/PLL'}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.setupText, { fontFamily: t.mono, color: t.ink }]}>
          {current.setup}
        </Text>

        {revealHint && (
          <View style={[styles.hintBox, { backgroundColor: t.bg, borderColor: t.border }]}>
            <Text style={[styles.hintLine, { color: t.ink }]}>
              <Text style={{ fontWeight: '900', color: t.orange }}>OLL {current.oll.item.code}: </Text>
              <Text style={{ fontFamily: t.mono }}>{current.oll.item.algorithm}</Text>
            </Text>
            <Text style={[styles.hintLine, { color: t.ink }]}>
              <Text style={{ fontWeight: '900', color: t.blue }}>PLL {current.pll.item.code}: </Text>
              <Text style={{ fontFamily: t.mono }}>{current.pll.item.algorithm}</Text>
            </Text>
          </View>
        )}
      </View>

      {/* Timer Pad */}
      <Pressable
        style={[styles.timerPad, { backgroundColor: t.surface, borderColor: t.border }]}
        onPressIn={timer.handlePressIn}
        onPressOut={timer.handlePressOut}
      >
        <Text
          style={[
            styles.timerText,
            {
              fontFamily: t.mono,
              color:
                timer.phase === 'holding'
                  ? t.red
                  : timer.phase === 'ready'
                    ? t.green
                    : t.ink,
            },
          ]}
        >
          {formatMs(timer.elapsedMs)}
        </Text>
        <Text style={[styles.timerHint, { color: t.muted }]}>
          Nhấn giữ 0.3s → thả để bấm giờ nối OLL + PLL
        </Text>
      </Pressable>

      {/* Summary Strip */}
      <View style={styles.statRow}>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>SỐ COMBO</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>{solves.length}</Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>TRUNG BÌNH</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.blue }]}>
            {avgMs ? formatMs(avgMs) : '—'}
          </Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>NHANH NHẤT</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.green }]}>
            {bestMs ? formatMs(bestMs) : '—'}
          </Text>
        </View>
      </View>

      {/* Recent Solves */}
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardKicker, { color: t.muted }]}>LỊCH SỬ COMBO GẦN ĐÂY</Text>
          {loading && <ActivityIndicator size="small" color={t.blue} />}
        </View>

        {solves.length === 0 ? (
          <Text style={{ fontSize: 12, color: t.muted, textAlign: 'center', paddingVertical: 14 }}>
            Chưa có lượt luyện Combo OLL + PLL nào.
          </Text>
        ) : (
          <View style={{ gap: 6, marginTop: 6 }}>
            {solves.slice(0, 20).map((s) => {
              const ollLabel = OLL_BY_ID[s.ollCaseId]?.item.code ?? s.ollCaseId;
              const pllLabel = PLL_BY_ID[s.pllCaseId]?.item.code ?? s.pllCaseId;
              return (
                <View
                  key={s.id}
                  style={[styles.historyRow, { backgroundColor: t.bg, borderColor: t.border }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>
                    OLL {ollLabel} → PLL {pllLabel}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ fontFamily: t.mono, fontSize: 13, fontWeight: '900', color: t.blue }}>
                      {s.effectiveMs ? formatMs(s.effectiveMs) : 'DNF'}
                    </Text>
                    <Pressable onPress={() => void handleDelete(s.id)} hitSlop={8}>
                      <Trash2 size={14} color={t.muted} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipText: { fontSize: 11.5, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cardKicker: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  eyeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  setupText: { fontSize: 15, fontWeight: '800', lineHeight: 23, textAlign: 'center', paddingVertical: 4 },
  hintBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  hintLine: { fontSize: 12, lineHeight: 18 },
  timerPad: {
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 32,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerText: { fontSize: 54, fontWeight: '900' },
  timerHint: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  statRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 11, alignItems: 'center' },
  statLabel: { fontSize: 10, fontWeight: '800' },
  statVal: { fontSize: 16, fontWeight: '900', marginTop: 3 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
});
