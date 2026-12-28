import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { BarChart3, RotateCw, Sparkles, Trash2, X } from 'lucide-react-native';
import {
  analyzeCfopSplits,
  CFOP_PHASES,
  type CfopSplitSolve,
} from '../lib/cfopSplitUtils';
import { formatMs, generateScramble3x3 } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';

const STORAGE_KEY = 'rt_mobile_cfop_splits_v1';
const SPLIT_DEBOUNCE_MS = 260;

interface CfopSplitPanelProps {
  hapticEnabled: boolean;
}

type SplitStatus = 'idle' | 'holding' | 'ready' | 'running';

export function CfopSplitPanel({ hapticEnabled }: CfopSplitPanelProps) {
  const t = useTheme();
  const [scramble, setScramble] = useState(() => generateScramble3x3());
  const [solves, setSolves] = useState<CfopSplitSolve[]>([]);
  const [status, setStatus] = useState<SplitStatus>('idle');
  const [phaseIdx, setPhaseIdx] = useState(0); // 0=Cross, 1=F2L, 2=OLL, 3=PLL
  const [currentSplitMs, setCurrentSplitMs] = useState(0);
  const [totalMs, setTotalMs] = useState(0);
  const [activeSplits, setActiveSplits] = useState<number[]>([]);
  const [analysisOpen, setAnalysisOpen] = useState(false);

  const statusRef = useRef<SplitStatus>('idle');
  const phaseIdxRef = useRef(0);
  const solveStartRef = useRef(0);
  const phaseStartRef = useRef(0);
  const lastTapRef = useRef(0);
  const splitsRef = useRef<number[]>([]);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setSolves(JSON.parse(raw) as CfopSplitSolve[]);
      })
      .catch(() => {});
  }, []);

  const persist = (next: CfopSplitSolve[]) => {
    setSolves(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  };

  const stopLoops = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => stopLoops, [stopLoops]);

  const cancelRun = useCallback(() => {
    stopLoops();
    statusRef.current = 'idle';
    phaseIdxRef.current = 0;
    splitsRef.current = [];
    setStatus('idle');
    setPhaseIdx(0);
    setActiveSplits([]);
    setCurrentSplitMs(0);
    setTotalMs(0);
  }, [stopLoops]);

  const startTickLoop = useCallback(() => {
    const tick = () => {
      if (statusRef.current !== 'running') return;
      const now = Date.now();
      setCurrentSplitMs(now - phaseStartRef.current);
      setTotalMs(now - solveStartRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const handlePressIn = useCallback(() => {
    const now = Date.now();

    if (statusRef.current === 'running') {
      // Debounce double taps when slapping screen
      if (now - lastTapRef.current < SPLIT_DEBOUNCE_MS) return;
      lastTapRef.current = now;

      const phaseElapsed = Math.max(10, now - phaseStartRef.current);
      const nextSplits = [...splitsRef.current, phaseElapsed];
      splitsRef.current = nextSplits;
      setActiveSplits(nextSplits);

      if (phaseIdxRef.current < 3) {
        // Advance to next CFOP phase (Cross -> F2L -> OLL -> PLL)
        phaseIdxRef.current += 1;
        phaseStartRef.current = now;
        setPhaseIdx(phaseIdxRef.current);
        setCurrentSplitMs(0);
        if (hapticEnabled) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
      } else {
        // Finished PLL -> complete 4-phase solve
        stopLoops();
        statusRef.current = 'idle';
        setStatus('idle');
        const [crossMs, f2lMs, ollMs, pllMs] = nextSplits;
        const sumMs = crossMs + f2lMs + ollMs + pllMs;
        setTotalMs(sumMs);
        setCurrentSplitMs(pllMs);
        if (hapticEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        const entry: CfopSplitSolve = {
          id: `split-${now}`,
          scramble,
          crossMs,
          f2lMs,
          ollMs,
          pllMs,
          totalMs: sumMs,
          createdAt: new Date().toISOString(),
        };
        persist([entry, ...solves].slice(0, 100));
        setScramble(generateScramble3x3());
      }
      return;
    }

    // Idle -> Hold 280ms to ready
    statusRef.current = 'holding';
    setStatus('holding');
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (statusRef.current === 'holding') {
        statusRef.current = 'ready';
        setStatus('ready');
        if (hapticEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
      }
    }, 280);
  }, [hapticEnabled, scramble, solves, stopLoops]);

  const handlePressOut = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (statusRef.current === 'ready') {
      const now = Date.now();
      solveStartRef.current = now;
      phaseStartRef.current = now;
      lastTapRef.current = now;
      phaseIdxRef.current = 0;
      splitsRef.current = [];
      statusRef.current = 'running';
      setStatus('running');
      setPhaseIdx(0);
      setActiveSplits([]);
      setCurrentSplitMs(0);
      setTotalMs(0);
      startTickLoop();
    } else if (statusRef.current === 'holding') {
      statusRef.current = 'idle';
      setStatus('idle');
    }
  }, [startTickLoop]);

  const summary = useMemo(() => analyzeCfopSplits(solves), [solves]);
  const latest = solves[0] ?? null;
  const activePhase = CFOP_PHASES[phaseIdx] ?? CFOP_PHASES[0];

  const displayMainTime =
    status === 'running'
      ? formatMs(totalMs)
      : status === 'holding' || status === 'ready'
        ? '0.00'
        : latest
          ? formatMs(latest.totalMs)
          : '0.00';

  const timeColor =
    status === 'holding'
      ? t.red
      : status === 'ready'
        ? t.green
        : status === 'running'
          ? activePhase.color
          : t.ink;

  const displayedSplits =
    status === 'running'
      ? activeSplits
      : latest
        ? [latest.crossMs, latest.f2lMs, latest.ollMs, latest.pllMs]
        : [];

  return (
    <View style={styles.root}>
      {/* Scramble Card */}
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.cardTopRow}>
          <Text style={[styles.kicker, { color: t.muted }]}>
            LUYỆN TẬP RIÊNG · KHÔNG TÍNH BXH
          </Text>
          <Pressable
            style={[styles.miniBtn, { backgroundColor: t.bg, borderColor: t.border }]}
            onPress={() => setScramble(generateScramble3x3())}
            disabled={status === 'running'}
          >
            <RotateCw size={12} color={t.inkSoft} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: t.inkSoft }}>Tráo mới</Text>
          </Pressable>
        </View>
        <Text style={[styles.scrambleText, { fontFamily: t.mono, color: t.ink }]}>{scramble}</Text>
      </View>

      {/* 4 Phase Pills */}
      <View style={styles.phaseRow}>
        {CFOP_PHASES.map((p, idx) => {
          const isCurrent = status === 'running' && phaseIdx === idx;
          const val = displayedSplits[idx];
          return (
            <View
              key={p.key}
              style={[
                styles.phaseBox,
                {
                  backgroundColor: isCurrent ? t.blueSoft : t.surface,
                  borderColor: isCurrent ? p.color : t.border,
                  borderWidth: isCurrent ? 1.8 : 1,
                },
              ]}
            >
              <View style={[styles.phaseDot, { backgroundColor: p.color }]} />
              <Text style={[styles.phaseLabel, { color: isCurrent ? p.color : t.muted }]}>
                {p.label}
              </Text>
              <Text style={[styles.phaseVal, { fontFamily: t.mono, color: t.ink }]}>
                {isCurrent
                  ? formatMs(currentSplitMs)
                  : val != null
                    ? formatMs(val)
                    : '—'}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Main Split Touch Pad */}
      <View style={styles.padWrap}>
        <Pressable
          style={styles.pad}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
        >
          {status === 'running' ? (
            <View style={[styles.activeBadge, { backgroundColor: activePhase.color }]}>
              <Text style={styles.activeBadgeText}>
                ĐANG ĐO: {activePhase.label.toUpperCase()} ({phaseIdx + 1}/4)
              </Text>
            </View>
          ) : null}

          <Text style={[styles.bigTime, { fontFamily: t.mono, color: timeColor }]}>
            {displayMainTime}
          </Text>

          <Text style={[styles.hint, { color: t.muted }]}>
            {status === 'running'
              ? phaseIdx < 3
                ? `Xong ${activePhase.label} → chạm màn hình để sang ${CFOP_PHASES[phaseIdx + 1].label}`
                : 'Xong PLL → chạm màn hình để DỪNG & LƯU'
              : status === 'ready'
                ? 'Thả tay để bắt đầu đo Cross!'
                : 'Giữ 0.3s → thả đo Cross → chạm từng pha F2L · OLL · PLL'}
          </Text>
        </Pressable>

        {status === 'running' ? (
          <View style={styles.cancelWrap}>
            <Pressable
              style={[styles.cancelBtn, { backgroundColor: t.redSoft, borderColor: t.redBorder }]}
              onPress={cancelRun}
            >
              <X size={14} color={t.red} />
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.red }}>Hủy lượt đo</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Stacked Ratio Bar + Summary Card (tap to open full analytics modal) */}
      <Pressable
        style={[styles.summaryCard, { backgroundColor: t.surface, borderColor: t.border }]}
        onPress={() => setAnalysisOpen(true)}
      >
        {summary ? (
          <>
            <View style={styles.summaryTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <BarChart3 size={14} color={t.blue} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>
                  Phân tích ({summary.count} lượt) · PB tiềm năng{' '}
                  <Text style={{ fontFamily: t.mono, color: t.green }}>
                    {formatMs(summary.potentialPbMs)}s
                  </Text>
                </Text>
              </View>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.blue }}>Chi tiết →</Text>
            </View>

            {/* Stacked 4-color bar */}
            <View style={styles.stackedBar}>
              {summary.phases.map((p) => (
                <View
                  key={p.meta.key}
                  style={{
                    flex: Math.max(4, p.actualPct),
                    backgroundColor: p.meta.color,
                    height: '100%',
                  }}
                />
              ))}
            </View>

            {summary.bottleneck ? (
              <Text style={{ fontSize: 11.5, color: t.orange, fontWeight: '700', marginTop: 6 }} numberOfLines={1}>
                ⚠ Điểm nghẽn: {summary.bottleneck.meta.label} chiếm{' '}
                {summary.bottleneck.actualPct.toFixed(0)}% (chuẩn {summary.bottleneck.meta.idealPct}%)
              </Text>
            ) : (
              <Text style={{ fontSize: 11.5, color: t.green, fontWeight: '700', marginTop: 6 }}>
                ✓ Tỷ lệ 4 pha CFOP của bạn đang rất cân bằng!
              </Text>
            )}
          </>
        ) : (
          <Text style={{ fontSize: 12, color: t.muted, textAlign: 'center', fontWeight: '600' }}>
            Hoàn thành lượt đo 4 pha đầu tiên để xem phân tích điểm nghẽn &amp; PB tiềm năng.
          </Text>
        )}
      </Pressable>

      {/* Detailed CFOP Split Analytics Modal */}
      <Modal
        visible={analysisOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAnalysisOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setAnalysisOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: t.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.handle, { backgroundColor: t.borderStrong }]} />
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: t.ink }]}>
                Phân tích chuyên sâu 4 pha CFOP
              </Text>
              <Pressable onPress={() => setAnalysisOpen(false)}>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: t.blue }}>Xong</Text>
              </Pressable>
            </View>

            {summary ? (
              <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: 12 }}>
                {/* KPI Strip */}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={[styles.kpiBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.kpiLabel, { color: t.muted }]}>TB TỔNG</Text>
                    <Text style={[styles.kpiVal, { fontFamily: t.mono, color: t.ink }]}>
                      {formatMs(summary.avgTotalMs)}s
                    </Text>
                  </View>
                  <View style={[styles.kpiBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.kpiLabel, { color: t.muted }]}>BEST TỔNG</Text>
                    <Text style={[styles.kpiVal, { fontFamily: t.mono, color: t.blue }]}>
                      {formatMs(summary.bestTotalMs)}s
                    </Text>
                  </View>
                  <View style={[styles.kpiBox, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
                    <Text style={[styles.kpiLabel, { color: t.green }]}>PB TIỀM NĂNG</Text>
                    <Text style={[styles.kpiVal, { fontFamily: t.mono, color: t.green }]}>
                      {formatMs(summary.potentialPbMs)}s
                    </Text>
                  </View>
                </View>

                {/* Bottleneck Advice */}
                {summary.bottleneck ? (
                  <View
                    style={[
                      styles.tipCard,
                      { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Sparkles size={14} color={t.orange} />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: t.orange }}>
                        ĐIỂM NGHẼN LỚN NHẤT: {summary.bottleneck.meta.label.toUpperCase()} (MẤT THỪA ~
                        {formatMs(summary.bottleneck.extraMs)}s)
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.inkSoft }}>
                      {summary.bottleneck.meta.tip}
                    </Text>
                  </View>
                ) : null}

                {/* 4 Phase Breakdown */}
                <View style={{ gap: 8 }}>
                  {summary.phases.map((p) => (
                    <View
                      key={p.meta.key}
                      style={[styles.breakdownRow, { backgroundColor: t.bg, borderColor: t.border }]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, width: 70 }}>
                        <View style={[styles.phaseDot, { backgroundColor: p.meta.color }]} />
                        <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>
                          {p.meta.label}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: t.mono, fontSize: 13, fontWeight: '800', color: t.ink }}>
                          TB {formatMs(p.avgMs)}s · Best {formatMs(p.bestMs)}s
                        </Text>
                        <Text style={{ fontSize: 11, color: p.diffPct > 2 ? t.orange : t.muted }}>
                          Chiếm {p.actualPct.toFixed(1)}% (Chuẩn {p.meta.idealPct}%)
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>

                {/* Recent Split Solves */}
                <Text style={[styles.kicker, { color: t.muted, marginTop: 4 }]}>
                  LỊCH SỬ ĐO GẦN NHẤT ({solves.length})
                </Text>
                <FlatList
                  data={solves.slice(0, 20)}
                  scrollEnabled={false}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={{ gap: 7 }}
                  renderItem={({ item, index }) => (
                    <View style={[styles.histRow, { backgroundColor: t.bg, borderColor: t.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '800', color: t.ink }}>
                          #{solves.length - index} · {formatMs(item.totalMs)}s
                        </Text>
                        <Text style={{ fontFamily: t.mono, fontSize: 11, color: t.muted, marginTop: 2 }}>
                          C:{formatMs(item.crossMs)} · F:{formatMs(item.f2lMs)} · O:{formatMs(item.ollMs)} · P:{formatMs(item.pllMs)}
                        </Text>
                      </View>
                      <Pressable
                        style={[styles.delBtn, { backgroundColor: t.redSoft }]}
                        onPress={() => persist(solves.filter((s) => s.id !== item.id))}
                      >
                        <Trash2 size={14} color={t.red} />
                      </Pressable>
                    </View>
                  )}
                />
              </ScrollView>
            ) : (
              <Text style={{ textAlign: 'center', color: t.muted, paddingVertical: 30 }}>
                Chưa có dữ liệu phân tích.
              </Text>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  card: {
    marginHorizontal: 14,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  kicker: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  scrambleText: { fontSize: 15.5, fontWeight: '700', lineHeight: 23, textAlign: 'center' },
  phaseRow: {
    flexDirection: 'row',
    gap: 6,
    marginHorizontal: 14,
    marginTop: 8,
  },
  phaseBox: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  phaseDot: { width: 7, height: 7, borderRadius: 4 },
  phaseLabel: { fontSize: 10, fontWeight: '800', marginTop: 3 },
  phaseVal: { fontSize: 12.5, fontWeight: '800', marginTop: 1 },
  padWrap: { flex: 1, position: 'relative' },
  pad: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  activeBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 8,
  },
  activeBadgeText: { fontSize: 10.5, fontWeight: '900', color: '#ffffff', letterSpacing: 0.5 },
  bigTime: { fontSize: 64, fontWeight: '800', letterSpacing: -2.2 },
  hint: { fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 8, lineHeight: 17 },
  cancelWrap: { position: 'absolute', bottom: 14, left: 0, right: 0, alignItems: 'center' },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 36,
  },
  summaryCard: {
    marginHorizontal: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  stackedBar: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: '82%',
  },
  handle: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 15, fontWeight: '800' },
  kpiBox: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  kpiLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  kpiVal: { fontSize: 15, fontWeight: '900', marginTop: 2 },
  tipCard: { borderWidth: 1, borderRadius: 14, padding: 12 },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  delBtn: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
