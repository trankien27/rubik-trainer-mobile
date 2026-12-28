import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { BarChart3, RotateCw, Search, Sparkles, Tag, Trash2, X } from 'lucide-react-native';
import { CFOP_HANDBOOK, type CfopCase } from '../data/cfopHandbook';
import { CFOP_IMAGES } from '../data/cfopImages';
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
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
}

type SplitStatus = 'idle' | 'inspecting' | 'holding' | 'ready' | 'running';

function flattenCases(cat: 'oll' | 'pll'): CfopCase[] {
  const out: CfopCase[] = [];
  for (const g of CFOP_HANDBOOK[cat] || []) {
    for (const c of g.cases) out.push(c);
  }
  return out;
}

const ALL_OLL_CASES = flattenCases('oll');
const ALL_PLL_CASES = flattenCases('pll');
const CASE_IMG_BY_CODE: Record<string, string> = {};
for (const c of [...ALL_OLL_CASES, ...ALL_PLL_CASES]) {
  CASE_IMG_BY_CODE[c.code] = c.image;
}

export function CfopSplitPanel({
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
}: CfopSplitPanelProps) {
  const t = useTheme();
  const [scramble, setScramble] = useState(() => generateScramble3x3());
  const [solves, setSolves] = useState<CfopSplitSolve[]>([]);
  const [status, setStatus] = useState<SplitStatus>('idle');
  const [inspectionLeft, setInspectionLeft] = useState(15);
  const [inspectionStage, setInspectionStage] = useState<'normal' | 'warn8' | 'warn12'>('normal');
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [currentSplitMs, setCurrentSplitMs] = useState(0);
  const [totalMs, setTotalMs] = useState(0);
  const [activeSplits, setActiveSplits] = useState<number[]>([]);
  const [analysisOpen, setAnalysisOpen] = useState(false);

  // Visual OLL / PLL Case Picker state
  const [pickerTarget, setPickerTarget] = useState<{
    solveId: string;
    kind: 'oll' | 'pll';
  } | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');

  const statusRef = useRef<SplitStatus>('idle');
  const phaseIdxRef = useRef(0);
  const solveStartRef = useRef(0);
  const phaseStartRef = useRef(0);
  const lastTapRef = useRef(0);
  const splitsRef = useRef<number[]>([]);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inspIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inspStartRef = useRef(0);
  const fired8Ref = useRef(false);
  const fired12Ref = useRef(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setSolves(JSON.parse(raw) as CfopSplitSolve[]);
      })
      .catch(() => {});
  }, []);

  const persist = useCallback((next: CfopSplitSolve[]) => {
    setSolves(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const tagSolveCase = useCallback(
    (solveId: string, kind: 'oll' | 'pll', code: string | null) => {
      const next = solves.map((s) => {
        if (s.id !== solveId) return s;
        return kind === 'oll' ? { ...s, ollCaseCode: code } : { ...s, pllCaseCode: code };
      });
      persist(next);
      setPickerTarget(null);
      setPickerQuery('');
    },
    [persist, solves]
  );

  const stopLoops = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (inspIntervalRef.current) {
      clearInterval(inspIntervalRef.current);
      inspIntervalRef.current = null;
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
    inspStartRef.current = 0;
    fired8Ref.current = false;
    fired12Ref.current = false;
    setStatus('idle');
    setInspectionLeft(15);
    setInspectionStage('normal');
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
      if (now - lastTapRef.current < SPLIT_DEBOUNCE_MS) return;
      lastTapRef.current = now;

      const phaseElapsed = Math.max(10, now - phaseStartRef.current);
      const nextSplits = [...splitsRef.current, phaseElapsed];
      splitsRef.current = nextSplits;
      setActiveSplits(nextSplits);

      if (phaseIdxRef.current < 3) {
        phaseIdxRef.current += 1;
        phaseStartRef.current = now;
        setPhaseIdx(phaseIdxRef.current);
        setCurrentSplitMs(0);
        if (hapticEnabled) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
      } else {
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
          ollCaseCode: null,
          pllCaseCode: null,
          createdAt: new Date().toISOString(),
        };
        persist([entry, ...solves].slice(0, 100));
        setScramble(generateScramble3x3());
      }
      return;
    }

    if (statusRef.current === 'idle' && inspectionEnabled) {
      inspStartRef.current = now;
      fired8Ref.current = false;
      fired12Ref.current = false;
      setInspectionLeft(15);
      setInspectionStage('normal');
      statusRef.current = 'inspecting';
      setStatus('inspecting');
      if (hapticEnabled) Haptics.selectionAsync().catch(() => {});
      if (inspIntervalRef.current) clearInterval(inspIntervalRef.current);
      inspIntervalRef.current = setInterval(() => {
        const sec = (Date.now() - inspStartRef.current) / 1000;
        setInspectionLeft(Math.ceil(15 - sec));
        if (sec >= 8 && !fired8Ref.current) {
          fired8Ref.current = true;
          setInspectionStage('warn8');
          if (hapticEnabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        }
        if (sec >= 12 && !fired12Ref.current) {
          fired12Ref.current = true;
          setInspectionStage('warn12');
          if (hapticEnabled) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          }
        }
      }, 100);
      return;
    }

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
  }, [hapticEnabled, inspectionEnabled, persist, scramble, solves, stopLoops]);

  const handlePressOut = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (statusRef.current === 'ready') {
      if (inspIntervalRef.current) {
        clearInterval(inspIntervalRef.current);
        inspIntervalRef.current = null;
      }
      inspStartRef.current = 0;
      setInspectionStage('normal');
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
      const nextSt: SplitStatus = inspStartRef.current > 0 ? 'inspecting' : 'idle';
      statusRef.current = nextSt;
      setStatus(nextSt);
    }
  }, [startTickLoop]);

  const summary = useMemo(() => analyzeCfopSplits(solves), [solves]);
  const latest = solves[0] ?? null;
  const activePhase = CFOP_PHASES[phaseIdx] ?? CFOP_PHASES[0];

  const pickerCases = useMemo(() => {
    if (!pickerTarget) return [];
    const base = pickerTarget.kind === 'oll' ? ALL_OLL_CASES : ALL_PLL_CASES;
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) => c.code.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)
    );
  }, [pickerQuery, pickerTarget]);

  const displayMainTime =
    status === 'inspecting'
      ? inspectionLeft <= -2
        ? 'DNF'
        : inspectionLeft <= 0
          ? '+2'
          : `${inspectionLeft}`
      : status === 'running'
        ? hideHudRunning
          ? '•••'
          : formatMs(totalMs)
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
        : status === 'inspecting'
          ? inspectionStage === 'warn12'
            ? t.red
            : t.orange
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
                {isCurrent ? formatMs(currentSplitMs) : val != null ? formatMs(val) : '—'}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Quick OLL & PLL Tag Bar for Latest Solve */}
      {latest && status !== 'running' ? (
        <View style={styles.tagRow}>
          <Pressable
            style={[
              styles.tagBtn,
              {
                backgroundColor: latest.ollCaseCode ? t.yellowSoft : t.surface,
                borderColor: latest.ollCaseCode ? '#eab308' : t.border,
              },
            ]}
            onPress={() => {
              setPickerQuery('');
              setPickerTarget({ solveId: latest.id, kind: 'oll' });
            }}
          >
            <Tag size={12} color={latest.ollCaseCode ? '#ca8a04' : t.muted} />
            <Text style={[styles.tagBtnText, { color: t.ink }]} numberOfLines={1}>
              OLL: {latest.ollCaseCode || 'Chọn case ▾'}
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.tagBtn,
              {
                backgroundColor: latest.pllCaseCode ? t.redSoft : t.surface,
                borderColor: latest.pllCaseCode ? t.redBorder : t.border,
              },
            ]}
            onPress={() => {
              setPickerQuery('');
              setPickerTarget({ solveId: latest.id, kind: 'pll' });
            }}
          >
            <Tag size={12} color={latest.pllCaseCode ? t.red : t.muted} />
            <Text style={[styles.tagBtnText, { color: t.ink }]} numberOfLines={1}>
              PLL: {latest.pllCaseCode || 'Chọn case ▾'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Main Split Touch Pad */}
      <View style={styles.padWrap}>
        <Pressable style={styles.pad} onPressIn={handlePressIn} onPressOut={handlePressOut}>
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

        {status === 'running' || status === 'inspecting' ? (
          <View style={styles.cancelWrap}>
            <Pressable
              style={[styles.cancelBtn, { backgroundColor: t.redSoft, borderColor: t.redBorder }]}
              onPress={cancelRun}
            >
              <X size={14} color={t.red} />
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.red }}>
                {status === 'inspecting' ? 'Hủy xem đề (Esc)' : 'Hủy lượt đo'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Stacked Ratio Bar + Summary Card */}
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
                  Phân tích ({summary.count}) · PB tiềm năng{' '}
                  <Text style={{ fontFamily: t.mono, color: t.green }}>
                    {formatMs(summary.potentialPbMs)}s
                  </Text>
                </Text>
              </View>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.blue }}>Ranking →</Text>
            </View>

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
              <Text
                style={{ fontSize: 11.5, color: t.orange, fontWeight: '700', marginTop: 6 }}
                numberOfLines={1}
              >
                ⚠ Điểm nghẽn: {summary.bottleneck.meta.label} chiếm{' '}
                {summary.bottleneck.actualPct.toFixed(0)}% (chuẩn {summary.bottleneck.meta.idealPct}%)
              </Text>
            ) : (
              <Text style={{ fontSize: 11.5, color: t.green, fontWeight: '700', marginTop: 6 }}>
                ✓ Tỷ lệ 4 pha CFOP đang rất cân bằng!
              </Text>
            )}
          </>
        ) : (
          <Text style={{ fontSize: 12, color: t.muted, textAlign: 'center', fontWeight: '600' }}>
            Đo lượt đầu tiên + gắn case OLL/PLL để xem Ranking case chậm nhất.
          </Text>
        )}
      </Pressable>

      {/* Visual OLL / PLL Case Picker Modal */}
      <Modal
        visible={Boolean(pickerTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerTarget(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setPickerTarget(null)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: t.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.handle, { backgroundColor: t.borderStrong }]} />
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: t.ink }]}>
                Chọn công thức {pickerTarget?.kind.toUpperCase()} cho lượt này
              </Text>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                {pickerTarget ? (
                  <Pressable onPress={() => tagSolveCase(pickerTarget.solveId, pickerTarget.kind, null)}>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.red }}>Bỏ gắn</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setPickerTarget(null)}>
                  <X size={18} color={t.muted} />
                </Pressable>
              </View>
            </View>

            <View style={[styles.searchBox, { backgroundColor: t.bg, borderColor: t.border }]}>
              <Search size={14} color={t.muted} />
              <TextInput
                style={{ flex: 1, fontSize: 13, color: t.ink }}
                placeholder={`Tìm nhanh mã ${pickerTarget?.kind.toUpperCase()}...`}
                placeholderTextColor={t.muted}
                value={pickerQuery}
                onChangeText={setPickerQuery}
              />
            </View>

            <FlatList
              data={pickerCases}
              numColumns={4}
              keyExtractor={(c) => c.id}
              columnWrapperStyle={{ gap: 8 }}
              contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
              renderItem={({ item }) => {
                const imgSrc = CFOP_IMAGES[item.image];
                return (
                  <Pressable
                    style={[styles.pickTile, { backgroundColor: t.bg, borderColor: t.border }]}
                    onPress={() => {
                      if (pickerTarget) tagSolveCase(pickerTarget.solveId, pickerTarget.kind, item.code);
                    }}
                  >
                    {imgSrc ? (
                      <Image source={imgSrc} style={{ width: 46, height: 46 }} resizeMode="contain" />
                    ) : null}
                    <Text
                      style={{ fontFamily: t.mono, fontSize: 11, fontWeight: '800', color: t.ink, marginTop: 3 }}
                      numberOfLines={1}
                    >
                      {item.code}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Detailed CFOP Split Analytics + Slowest OLL/PLL Ranking Modal */}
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
                Phân tích &amp; Ranking OLL / PLL chậm nhất
              </Text>
              <Pressable onPress={() => setAnalysisOpen(false)}>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: t.blue }}>Xong</Text>
              </Pressable>
            </View>

            {summary ? (
              <ScrollView contentContainerStyle={{ paddingBottom: 28, gap: 12 }}>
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
                        ĐIỂM NGHẼN: {summary.bottleneck.meta.label.toUpperCase()} (MẤT THỪA ~
                        {formatMs(summary.bottleneck.extraMs)}s)
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.inkSoft }}>
                      {summary.bottleneck.meta.tip}
                    </Text>
                  </View>
                ) : null}

                {/* Ranking Slowest OLL */}
                <View style={{ gap: 7 }}>
                  <Text style={[styles.kicker, { color: '#ca8a04' }]}>
                    RANKING OLL CHẬM NHẤT ({summary.slowestOll.length} CASE ĐÃ GẮN)
                  </Text>
                  {summary.slowestOll.length > 0 ? (
                    summary.slowestOll.slice(0, 8).map((r, i) => {
                      const img = CASE_IMG_BY_CODE[r.code]
                        ? CFOP_IMAGES[CASE_IMG_BY_CODE[r.code]]
                        : undefined;
                      return (
                        <View
                          key={`oll-${r.code}`}
                          style={[styles.rankRow, { backgroundColor: t.bg, borderColor: t.border }]}
                        >
                          <Text style={{ fontFamily: t.mono, fontWeight: '900', color: i === 0 ? t.red : t.muted, width: 24 }}>
                            #{i + 1}
                          </Text>
                          {img ? <Image source={img} style={{ width: 32, height: 32 }} resizeMode="contain" /> : null}
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: t.mono, fontSize: 13, fontWeight: '800', color: t.ink }}>
                              OLL {r.code}
                            </Text>
                            <Text style={{ fontSize: 10.5, color: t.muted }}>
                              {r.count} lượt · Best {formatMs(r.bestMs)}s · Worst {formatMs(r.worstMs)}s
                            </Text>
                          </View>
                          <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '900', color: t.orange }}>
                            {formatMs(r.avgMs)}s
                          </Text>
                        </View>
                      );
                    })
                  ) : (
                    <Text style={{ fontSize: 12, color: t.muted }}>
                      Chưa có lượt nào gắn mã OLL — bấm "OLL: Chọn case" sau khi giải để xếp hạng.
                    </Text>
                  )}
                </View>

                {/* Ranking Slowest PLL */}
                <View style={{ gap: 7 }}>
                  <Text style={[styles.kicker, { color: t.red }]}>
                    RANKING PLL CHẬM NHẤT ({summary.slowestPll.length} CASE ĐÃ GẮN)
                  </Text>
                  {summary.slowestPll.length > 0 ? (
                    summary.slowestPll.slice(0, 8).map((r, i) => {
                      const img = CASE_IMG_BY_CODE[r.code]
                        ? CFOP_IMAGES[CASE_IMG_BY_CODE[r.code]]
                        : undefined;
                      return (
                        <View
                          key={`pll-${r.code}`}
                          style={[styles.rankRow, { backgroundColor: t.bg, borderColor: t.border }]}
                        >
                          <Text style={{ fontFamily: t.mono, fontWeight: '900', color: i === 0 ? t.red : t.muted, width: 24 }}>
                            #{i + 1}
                          </Text>
                          {img ? <Image source={img} style={{ width: 32, height: 32 }} resizeMode="contain" /> : null}
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: t.mono, fontSize: 13, fontWeight: '800', color: t.ink }}>
                              PLL {r.code}
                            </Text>
                            <Text style={{ fontSize: 10.5, color: t.muted }}>
                              {r.count} lượt · Best {formatMs(r.bestMs)}s · Worst {formatMs(r.worstMs)}s
                            </Text>
                          </View>
                          <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '900', color: t.red }}>
                            {formatMs(r.avgMs)}s
                          </Text>
                        </View>
                      );
                    })
                  ) : (
                    <Text style={{ fontSize: 12, color: t.muted }}>
                      Chưa có lượt nào gắn mã PLL — bấm "PLL: Chọn case" sau khi giải để xếp hạng.
                    </Text>
                  )}
                </View>

                {/* 4 Phase Breakdown */}
                <Text style={[styles.kicker, { color: t.muted }]}>TỶ TRỌNG 4 PHA</Text>
                <View style={{ gap: 7 }}>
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
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 5 }}>
                          <Pressable
                            style={[styles.tinyTag, { backgroundColor: t.surface, borderColor: t.border }]}
                            onPress={() => {
                              setAnalysisOpen(false);
                              setPickerQuery('');
                              setPickerTarget({ solveId: item.id, kind: 'oll' });
                            }}
                          >
                            <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.ink }}>
                              OLL: {item.ollCaseCode || '+ Gắn'}
                            </Text>
                          </Pressable>
                          <Pressable
                            style={[styles.tinyTag, { backgroundColor: t.surface, borderColor: t.border }]}
                            onPress={() => {
                              setAnalysisOpen(false);
                              setPickerQuery('');
                              setPickerTarget({ solveId: item.id, kind: 'pll' });
                            }}
                          >
                            <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.ink }}>
                              PLL: {item.pllCaseCode || '+ Gắn'}
                            </Text>
                          </Pressable>
                        </View>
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
  card: { marginHorizontal: 14, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  kicker: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  miniBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  scrambleText: { fontSize: 15.5, fontWeight: '700', lineHeight: 23, textAlign: 'center' },
  phaseRow: { flexDirection: 'row', gap: 6, marginHorizontal: 14, marginTop: 8 },
  phaseBox: { flex: 1, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 4, alignItems: 'center' },
  phaseDot: { width: 7, height: 7, borderRadius: 4 },
  phaseLabel: { fontSize: 10, fontWeight: '800', marginTop: 3 },
  phaseVal: { fontSize: 12.5, fontWeight: '800', marginTop: 1 },
  tagRow: { flexDirection: 'row', gap: 8, marginHorizontal: 14, marginTop: 8 },
  tagBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 11,
    minHeight: 36,
    paddingHorizontal: 10,
  },
  tagBtnText: { fontSize: 12, fontWeight: '800' },
  padWrap: { flex: 1, position: 'relative' },
  pad: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  activeBadge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8 },
  activeBadgeText: { fontSize: 10.5, fontWeight: '900', color: '#ffffff', letterSpacing: 0.5 },
  bigTime: { fontSize: 64, fontWeight: '800', letterSpacing: -2.2 },
  hint: { fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 8, lineHeight: 17 },
  cancelWrap: { position: 'absolute', bottom: 14, left: 0, right: 0, alignItems: 'center' },
  cancelBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 36 },
  summaryCard: { marginHorizontal: 14, marginBottom: 8, borderWidth: 1, borderRadius: 16, padding: 12 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  stackedBar: { height: 10, borderRadius: 999, overflow: 'hidden', flexDirection: 'row', gap: 2 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 10, maxHeight: '84%' },
  handle: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 15, fontWeight: '800' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, minHeight: 38, marginBottom: 10 },
  pickTile: { flex: 1, maxWidth: '23.5%', borderWidth: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  kpiBox: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  kpiLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  kpiVal: { fontSize: 15, fontWeight: '900', marginTop: 2 },
  tipCard: { borderWidth: 1, borderRadius: 14, padding: 12 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  breakdownRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 10, gap: 10 },
  histRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 10, gap: 10 },
  tinyTag: { borderWidth: 1, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  delBtn: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
