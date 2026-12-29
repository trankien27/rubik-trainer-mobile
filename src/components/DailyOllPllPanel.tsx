import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react-native';
import type { CfopCategoryKey } from '../data/cfopHandbook';
import { CFOP_IMAGES } from '../data/cfopImages';
import {
  formatTimestamp,
  getCfopCaseReference,
  getYouTubeWatchUrl,
} from '../data/cfopReferences';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { formatMs } from '../lib/cubeEngine';
import {
  ALL_OLL_CASES,
  ALL_PLL_CASES,
  OLL_BY_ID,
  PLL_BY_ID,
  buildSingleCaseSetupScramble,
  generateDailyOllPll,
  loadDailyOllPllState,
  reconcileDailyOllPll,
  rerollSingleDailyCase,
  saveDailyOllPllState,
  type DailyOllPllState,
  type DailyOllPllStep,
} from '../lib/dailyOllPll';
import { useTheme } from '../theme/ThemeContext';

const TARGET_LEARN_REPS = 5;

const STEPS: { id: DailyOllPllStep; num: string; label: string }[] = [
  { id: 'setup', num: '1', label: 'Setup' },
  { id: 'learn', num: '2', label: 'Học' },
  { id: 'practice', num: '3', label: 'Luyện tập' },
];

interface DailyOllPllPanelProps {
  todayKey: string;
  hapticEnabled: boolean;
  learnedIds: Set<string>;
  onToggleLearned: (caseId: string, category: CfopCategoryKey) => void;
}

export function DailyOllPllPanel({
  todayKey,
  hapticEnabled,
  learnedIds,
  onToggleLearned,
}: DailyOllPllPanelProps) {
  const t = useTheme();
  const [dailyState, setDailyState] = useState<DailyOllPllState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [showAlg, setShowAlg] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Hydrate once on mount
  useEffect(() => {
    let alive = true;
    loadDailyOllPllState().then((stored) => {
      if (!alive) return;
      const res = reconcileDailyOllPll(stored, todayKey, learnedIds);
      setDailyState(res.state);
      setHydrated(true);
      if (res.changed || !stored) {
        void saveDailyOllPllState(res.state);
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconcile immediately whenever learnedIds or todayKey changes
  useEffect(() => {
    if (!hydrated) return;
    setDailyState((prev) => {
      const res = reconcileDailyOllPll(prev, todayKey, learnedIds);
      if (res.changed) {
        void saveDailyOllPllState(res.state);
        if (res.ollSwapped || res.pllSwapped) {
          const parts: string[] = [];
          if (res.ollSwapped) {
            const nextCode = OLL_BY_ID[res.state.ollCaseId]?.item.code ?? '';
            parts.push(
              res.state.ollReviewMode
                ? `đã thuộc hết OLL → kiểm tra OLL ${nextCode}`
                : `đổi sang OLL ${nextCode}`
            );
          }
          if (res.pllSwapped) {
            const nextCode = PLL_BY_ID[res.state.pllCaseId]?.item.code ?? '';
            parts.push(
              res.state.pllReviewMode
                ? `đã thuộc hết PLL → kiểm tra PLL ${nextCode}`
                : `đổi sang PLL ${nextCode}`
            );
          }
          setNotice(`Đã cập nhật: ${parts.join(' · ')}`);
        }
        return res.state;
      }
      return prev;
    });
  }, [hydrated, learnedIds, todayKey]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(id);
  }, [notice]);

  const unlearnedOllCount = useMemo(
    () => ALL_OLL_CASES.filter((c) => !learnedIds.has(c.item.id)).length,
    [learnedIds]
  );
  const unlearnedPllCount = useMemo(
    () => ALL_PLL_CASES.filter((c) => !learnedIds.has(c.item.id)).length,
    [learnedIds]
  );

  const ollEntry = dailyState ? OLL_BY_ID[dailyState.ollCaseId] ?? null : null;
  const pllEntry = dailyState ? PLL_BY_ID[dailyState.pllCaseId] ?? null : null;
  const ollRef = useMemo(
    () => (dailyState ? getCfopCaseReference(dailyState.ollCaseId) : null),
    [dailyState]
  );
  const pllRef = useMemo(
    () => (dailyState ? getCfopCaseReference(dailyState.pllCaseId) : null),
    [dailyState]
  );
  const isFullReviewMode = Boolean(dailyState?.ollReviewMode && dailyState?.pllReviewMode);
  const currentStep: DailyOllPllStep = dailyState?.step ?? 'setup';

  const ollSingleSetup = useMemo(
    () => (ollEntry ? buildSingleCaseSetupScramble(ollEntry.item.algorithm) : ''),
    [ollEntry]
  );
  const pllSingleSetup = useMemo(
    () => (pllEntry ? buildSingleCaseSetupScramble(pllEntry.item.algorithm) : ''),
    [pllEntry]
  );

  const timer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    disabled: !dailyState || currentStep !== 'practice',
    onFinish: (rawMs) => {
      setDailyState((prev) => {
        if (!prev) return prev;
        const next: DailyOllPllState = {
          ...prev,
          timesMs: [rawMs, ...prev.timesMs].slice(0, 30),
        };
        void saveDailyOllPllState(next);
        return next;
      });
    },
  });

  const setStep = (step: DailyOllPllStep) => {
    timer.reset();
    if (step === 'practice') {
      setShowAlg(false);
    }
    setDailyState((prev) => {
      if (!prev || prev.step === step) return prev;
      const next: DailyOllPllState = { ...prev, step };
      void saveDailyOllPllState(next);
      return next;
    });
  };

  const handleRerollPair = () => {
    if (!dailyState) return;
    timer.reset();
    const keepStep: DailyOllPllStep =
      dailyState.ollReviewMode && dailyState.pllReviewMode ? 'practice' : dailyState.step;
    const next = generateDailyOllPll(
      todayKey,
      learnedIds,
      {
        ollCaseId: dailyState.ollCaseId,
        pllCaseId: dailyState.pllCaseId,
      },
      keepStep
    );
    setDailyState(next);
    void saveDailyOllPllState(next);
    setNotice(
      next.ollReviewMode && next.pllReviewMode
        ? 'Đã random cặp kiểm tra mới'
        : 'Đã đổi sang cặp OLL + PLL chưa thuộc mới'
    );
  };

  const handleRerollSingle = (target: 'oll' | 'pll') => {
    if (!dailyState) return;
    timer.reset();
    const next = rerollSingleDailyCase(dailyState, target, learnedIds);
    setDailyState(next);
    void saveDailyOllPllState(next);
    const code =
      target === 'oll'
        ? OLL_BY_ID[next.ollCaseId]?.item.code ?? ''
        : PLL_BY_ID[next.pllCaseId]?.item.code ?? '';
    setNotice(`Đã đổi sang ${target.toUpperCase()} ${code}`);
  };

  const bumpLearnRep = (target: 'oll' | 'pll', delta: number | 'reset') => {
    setDailyState((prev) => {
      if (!prev) return prev;
      const next: DailyOllPllState = {
        ...prev,
        ollLearnReps:
          target === 'oll'
            ? delta === 'reset'
              ? 0
              : Math.max(0, prev.ollLearnReps + delta)
            : prev.ollLearnReps,
        pllLearnReps:
          target === 'pll'
            ? delta === 'reset'
              ? 0
              : Math.max(0, prev.pllLearnReps + delta)
            : prev.pllLearnReps,
      };
      void saveDailyOllPllState(next);
      return next;
    });
  };

  const times = dailyState?.timesMs ?? [];
  const bestMs = times.length > 0 ? Math.min(...times) : null;
  const meanMs =
    times.length > 0 ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;

  const currentIndex = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Status Row */}
      <View style={styles.metaRow}>
        <View
          style={[
            styles.metaChip,
            {
              backgroundColor: isFullReviewMode ? t.greenSoft : t.orangeSoft,
              borderColor: isFullReviewMode ? t.greenBorder : t.orangeBorder,
            },
          ]}
        >
          {isFullReviewMode ? (
            <Shuffle size={12} color={t.green} />
          ) : (
            <Sparkles size={12} color={t.orange} />
          )}
          <Text
            style={[
              styles.metaText,
              { color: isFullReviewMode ? t.green : t.orange },
            ]}
          >
            {isFullReviewMode
              ? `Random kiểm tra · ${todayKey}`
              : `Cặp hôm nay · ${todayKey}`}
          </Text>
        </View>

        <View style={[styles.metaChip, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.metaText, { color: t.muted }]}>
            Còn {unlearnedOllCount} OLL · {unlearnedPllCount} PLL
          </Text>
        </View>
      </View>

      {/* 3-Step Workflow Stepper */}
      <View style={styles.stepperRow}>
        {STEPS.map((s, idx) => {
          const active = currentStep === s.id;
          const passed = idx < currentIndex;
          return (
            <Pressable
              key={s.id}
              style={[
                styles.stepBtn,
                {
                  backgroundColor: active
                    ? t.ink
                    : passed
                      ? t.greenSoft
                      : t.surface,
                  borderColor: active
                    ? t.ink
                    : passed
                      ? t.greenBorder
                      : t.border,
                },
              ]}
              onPress={() => setStep(s.id)}
            >
              <View
                style={[
                  styles.stepNumBadge,
                  {
                    backgroundColor: active
                      ? t.orange
                      : passed
                        ? t.green
                        : t.bg,
                  },
                ]}
              >
                {passed ? (
                  <Check size={11} color="#ffffff" strokeWidth={3} />
                ) : (
                  <Text
                    style={[
                      styles.stepNumText,
                      { color: active ? '#ffffff' : t.muted },
                    ]}
                  >
                    {s.num}
                  </Text>
                )}
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  { color: active ? t.bg : t.ink },
                ]}
                numberOfLines={1}
              >
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {isFullReviewMode ? (
        <View style={[styles.reviewBanner, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
          <Text style={[styles.reviewBannerTitle, { color: t.green }]}>
            Đã thuộc 100% 57 OLL &amp; 21 PLL — Chế độ random kiểm tra
          </Text>
          <Text style={[styles.reviewBannerSub, { color: t.inkSoft }]}>
            Hệ thống tự ghép ngẫu nhiên OLL + PLL để bạn ôn phản xạ. Bấm “Random kiểm tra” bất cứ lúc nào để đổi cặp.
          </Text>
        </View>
      ) : null}

      {notice ? (
        <View style={[styles.noticeBar, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
          <Text style={[styles.noticeText, { color: t.blue }]}>{notice}</Text>
        </View>
      ) : null}

      {dailyState && ollEntry && pllEntry ? (
        <>
          {/* ==================== STEP 1: SETUP ==================== */}
          {currentStep === 'setup' ? (
            <>
              <View style={[styles.hintBanner, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
                <Text style={[styles.hintBannerText, { color: t.ink }]}>
                  <Text style={{ fontWeight: '800', color: t.orange }}>Bước 1 — Setup: </Text>
                  Chốt cặp OLL + PLL hôm nay. Bạn có thể đổi riêng từng case hoặc đổi cả cặp trước khi vào học công thức.
                </Text>
              </View>

              <View style={styles.pairRow}>
                {/* OLL Setup Card */}
                <View style={[styles.caseCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                  <View style={styles.caseHead}>
                    <View style={[styles.catBadge, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
                      <Text style={[styles.catBadgeText, { color: t.orange }]}>
                        OLL {ollEntry.item.code}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.imgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[ollEntry.item.image] ? (
                      <Image
                        source={CFOP_IMAGES[ollEntry.item.image]}
                        style={styles.caseImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                        {ollEntry.item.code}
                      </Text>
                    )}
                  </View>

                  <Text style={[styles.caseGroup, { color: t.muted }]} numberOfLines={1}>
                    {ollEntry.groupTitle}
                  </Text>

                  <Pressable
                    style={[styles.rerollSingleBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                    onPress={() => handleRerollSingle('oll')}
                  >
                    <RefreshCw size={12} color={t.ink} />
                    <Text style={[styles.rerollSingleText, { color: t.ink }]}>Đổi OLL</Text>
                  </Pressable>
                </View>

                {/* PLL Setup Card */}
                <View style={[styles.caseCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                  <View style={styles.caseHead}>
                    <View style={[styles.catBadge, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
                      <Text style={[styles.catBadgeText, { color: t.blue }]}>
                        PLL {pllEntry.item.code}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.imgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[pllEntry.item.image] ? (
                      <Image
                        source={CFOP_IMAGES[pllEntry.item.image]}
                        style={styles.caseImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                        {pllEntry.item.code}
                      </Text>
                    )}
                  </View>

                  <Text style={[styles.caseGroup, { color: t.muted }]} numberOfLines={1}>
                    {pllEntry.groupTitle}
                  </Text>

                  <Pressable
                    style={[styles.rerollSingleBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                    onPress={() => handleRerollSingle('pll')}
                  >
                    <RefreshCw size={12} color={t.ink} />
                    <Text style={[styles.rerollSingleText, { color: t.ink }]}>Đổi PLL</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.navRow}>
                <Pressable
                  style={[styles.secondaryNavBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                  onPress={handleRerollPair}
                >
                  <RefreshCw size={14} color={t.ink} />
                  <Text style={[styles.secondaryNavText, { color: t.ink }]}>Đổi cả cặp</Text>
                </Pressable>
                <Pressable
                  style={[styles.primaryNavBtn, { backgroundColor: t.orange }]}
                  onPress={() => setStep('learn')}
                >
                  <Text style={styles.primaryNavText}>Bắt đầu học</Text>
                  <ArrowRight size={15} color="#ffffff" />
                </Pressable>
              </View>
            </>
          ) : null}

          {/* ==================== STEP 2: LEARN ==================== */}
          {currentStep === 'learn' ? (
            <>
              <View style={[styles.hintBanner, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
                <Text style={[styles.hintBannerText, { color: t.ink }]}>
                  <Text style={{ fontWeight: '800', color: t.blue }}>Bước 2 — Học: </Text>
                  Quay setup riêng từng case từ cube đã giải, nhìn công thức tập chậm khoảng {TARGET_LEARN_REPS} lượt cho quen tay rồi chuyển sang Luyện tập.
                </Text>
              </View>

              {/* OLL Learn Card */}
              <View style={[styles.learnCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                <View style={styles.learnHead}>
                  <View style={[styles.catBadge, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
                    <Text style={[styles.catBadgeText, { color: t.orange }]}>
                      OLL {ollEntry.item.code}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.repStatus,
                      {
                        color:
                          dailyState.ollLearnReps >= TARGET_LEARN_REPS ? t.green : t.muted,
                      },
                    ]}
                  >
                    {dailyState.ollLearnReps >= TARGET_LEARN_REPS
                      ? '✓ Đã quen tay'
                      : `${dailyState.ollLearnReps}/${TARGET_LEARN_REPS} lượt`}
                  </Text>
                </View>

                <View style={styles.learnBodyRow}>
                  <View style={[styles.learnImgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[ollEntry.item.image] ? (
                      <Image
                        source={CFOP_IMAGES[ollEntry.item.image]}
                        style={styles.learnImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                        {ollEntry.item.code}
                      </Text>
                    )}
                  </View>
                  <View style={styles.learnInfoCol}>
                    <Text style={[styles.learnGroup, { color: t.muted }]} numberOfLines={1}>
                      {ollEntry.groupTitle}
                    </Text>
                    <Text style={[styles.learnFieldLabel, { color: t.orange }]}>CÔNG THỨC GIẢI</Text>
                    <View style={[styles.learnAlgBox, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
                      <Text style={[styles.learnAlgText, { fontFamily: t.mono, color: t.ink }]}>
                        {ollEntry.item.algorithm}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={[styles.singleSetupBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                  <Text style={[styles.singleSetupLabel, { color: t.muted }]}>
                    SETUP RIÊNG OLL {ollEntry.item.code} (TỪ CUBE ĐÃ GIẢI)
                  </Text>
                  <Text style={[styles.singleSetupVal, { fontFamily: t.mono, color: t.ink }]}>
                    {ollSingleSetup}
                  </Text>
                </View>

                {ollRef && ollRef.altAlgorithms.length > 0 ? (
                  <View style={[styles.singleSetupBox, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
                    <Text style={[styles.singleSetupLabel, { color: t.orange }]}>
                      CÔNG THỨC MỞ RỘNG (FINGERTRICK)
                    </Text>
                    {ollRef.altAlgorithms.map((alt, i) => (
                      <Text key={`m-oll-alt-${i}`} style={[styles.singleSetupVal, { fontFamily: t.mono, color: t.ink }]}>
                        [{alt.label}] {alt.algorithm}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {ollRef?.video ? (
                  <Pressable
                    style={[styles.videoLinkBtn, { backgroundColor: '#ef4444' }]}
                    onPress={() => {
                      void Linking.openURL(getYouTubeWatchUrl(ollRef.video));
                    }}
                  >
                    <PlayCircle size={15} color="#ffffff" />
                    <Text style={styles.videoLinkText}>
                      Xem Video Fingertrick ({ollRef.video.channel}
                      {ollRef.video.startSec > 0 ? ` · ${formatTimestamp(ollRef.video.startSec)}` : ' · Clip riêng'})
                    </Text>
                    <ExternalLink size={12} color="#ffffff" />
                  </Pressable>
                ) : null}

                <View style={styles.repActionRow}>
                  <Pressable
                    style={[styles.repAddBtn, { backgroundColor: t.ink }]}
                    onPress={() => bumpLearnRep('oll', 1)}
                  >
                    <Plus size={14} color={t.bg} />
                    <Text style={[styles.repAddText, { color: t.bg }]}>
                      +1 lượt quay ({dailyState.ollLearnReps}/{TARGET_LEARN_REPS})
                    </Text>
                  </Pressable>
                  {dailyState.ollLearnReps > 0 ? (
                    <Pressable
                      style={[styles.repResetBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                      onPress={() => bumpLearnRep('oll', 'reset')}
                    >
                      <RotateCcw size={14} color={t.muted} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* PLL Learn Card */}
              <View style={[styles.learnCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                <View style={styles.learnHead}>
                  <View style={[styles.catBadge, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
                    <Text style={[styles.catBadgeText, { color: t.blue }]}>
                      PLL {pllEntry.item.code}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.repStatus,
                      {
                        color:
                          dailyState.pllLearnReps >= TARGET_LEARN_REPS ? t.green : t.muted,
                      },
                    ]}
                  >
                    {dailyState.pllLearnReps >= TARGET_LEARN_REPS
                      ? '✓ Đã quen tay'
                      : `${dailyState.pllLearnReps}/${TARGET_LEARN_REPS} lượt`}
                  </Text>
                </View>

                <View style={styles.learnBodyRow}>
                  <View style={[styles.learnImgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[pllEntry.item.image] ? (
                      <Image
                        source={CFOP_IMAGES[pllEntry.item.image]}
                        style={styles.learnImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                        {pllEntry.item.code}
                      </Text>
                    )}
                  </View>
                  <View style={styles.learnInfoCol}>
                    <Text style={[styles.learnGroup, { color: t.muted }]} numberOfLines={1}>
                      {pllEntry.groupTitle}
                    </Text>
                    <Text style={[styles.learnFieldLabel, { color: t.blue }]}>CÔNG THỨC GIẢI</Text>
                    <View style={[styles.learnAlgBox, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
                      <Text style={[styles.learnAlgText, { fontFamily: t.mono, color: t.ink }]}>
                        {pllEntry.item.algorithm}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={[styles.singleSetupBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                  <Text style={[styles.singleSetupLabel, { color: t.muted }]}>
                    SETUP RIÊNG PLL {pllEntry.item.code} (TỪ CUBE ĐÃ GIẢI)
                  </Text>
                  <Text style={[styles.singleSetupVal, { fontFamily: t.mono, color: t.ink }]}>
                    {pllSingleSetup}
                  </Text>
                </View>

                {pllRef && pllRef.altAlgorithms.length > 0 ? (
                  <View style={[styles.singleSetupBox, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
                    <Text style={[styles.singleSetupLabel, { color: t.blue }]}>
                      CÔNG THỨC MỞ RỘNG (FINGERTRICK)
                    </Text>
                    {pllRef.altAlgorithms.map((alt, i) => (
                      <Text key={`m-pll-alt-${i}`} style={[styles.singleSetupVal, { fontFamily: t.mono, color: t.ink }]}>
                        [{alt.label}] {alt.algorithm}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {pllRef?.video ? (
                  <Pressable
                    style={[styles.videoLinkBtn, { backgroundColor: '#ef4444' }]}
                    onPress={() => {
                      void Linking.openURL(getYouTubeWatchUrl(pllRef.video));
                    }}
                  >
                    <PlayCircle size={15} color="#ffffff" />
                    <Text style={styles.videoLinkText}>
                      Xem Video Fingertrick ({pllRef.video.channel}
                      {pllRef.video.startSec > 0 ? ` · ${formatTimestamp(pllRef.video.startSec)}` : ' · Clip riêng'})
                    </Text>
                    <ExternalLink size={12} color="#ffffff" />
                  </Pressable>
                ) : null}

                <View style={styles.repActionRow}>
                  <Pressable
                    style={[styles.repAddBtn, { backgroundColor: t.ink }]}
                    onPress={() => bumpLearnRep('pll', 1)}
                  >
                    <Plus size={14} color={t.bg} />
                    <Text style={[styles.repAddText, { color: t.bg }]}>
                      +1 lượt quay ({dailyState.pllLearnReps}/{TARGET_LEARN_REPS})
                    </Text>
                  </Pressable>
                  {dailyState.pllLearnReps > 0 ? (
                    <Pressable
                      style={[styles.repResetBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                      onPress={() => bumpLearnRep('pll', 'reset')}
                    >
                      <RotateCcw size={14} color={t.muted} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <View style={styles.navRow}>
                <Pressable
                  style={[styles.secondaryNavBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                  onPress={() => setStep('setup')}
                >
                  <ArrowLeft size={14} color={t.ink} />
                  <Text style={[styles.secondaryNavText, { color: t.ink }]}>Setup</Text>
                </Pressable>
                <Pressable
                  style={[styles.primaryNavBtn, { backgroundColor: t.green }]}
                  onPress={() => setStep('practice')}
                >
                  <Text style={styles.primaryNavText}>Vào luyện tập</Text>
                  <ArrowRight size={15} color="#ffffff" />
                </Pressable>
              </View>
            </>
          ) : null}

          {/* ==================== STEP 3: PRACTICE ==================== */}
          {currentStep === 'practice' ? (
            <>
              {/* OLL + PLL Pair Cards */}
              <View style={styles.pairRow}>
                {/* OLL Card */}
                <View style={[styles.caseCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                  <View style={styles.caseHead}>
                    <View style={[styles.catBadge, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
                      <Text style={[styles.catBadgeText, { color: t.orange }]}>
                        OLL {ollEntry.item.code}
                      </Text>
                    </View>
                    {dailyState.ollReviewMode ? (
                      <Text style={[styles.reviewTag, { color: t.green }]}>Kiểm tra</Text>
                    ) : null}
                  </View>

                  <View style={[styles.imgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[ollEntry.item.image] ? (
                      <Image
                        source={CFOP_IMAGES[ollEntry.item.image]}
                        style={styles.caseImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                        {ollEntry.item.code}
                      </Text>
                    )}
                  </View>

                  <Text style={[styles.caseGroup, { color: t.muted }]} numberOfLines={1}>
                    {ollEntry.groupTitle}
                  </Text>

                  {!dailyState.ollReviewMode ? (
                    <Pressable
                      style={[styles.learnedBtn, { backgroundColor: t.green }]}
                      onPress={() => {
                        timer.reset();
                        onToggleLearned(ollEntry.item.id, 'oll');
                      }}
                    >
                      <Check size={13} color="#ffffff" strokeWidth={3} />
                      <Text style={styles.learnedBtnText}>Đã thuộc</Text>
                    </Pressable>
                  ) : (
                    <View style={[styles.masteredPill, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
                      <Check size={12} color={t.green} strokeWidth={3} />
                      <Text style={[styles.masteredPillText, { color: t.green }]}>Đã thuộc 57/57</Text>
                    </View>
                  )}
                </View>

                {/* PLL Card */}
                <View style={[styles.caseCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                  <View style={styles.caseHead}>
                    <View style={[styles.catBadge, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
                      <Text style={[styles.catBadgeText, { color: t.blue }]}>
                        PLL {pllEntry.item.code}
                      </Text>
                    </View>
                    {dailyState.pllReviewMode ? (
                      <Text style={[styles.reviewTag, { color: t.green }]}>Kiểm tra</Text>
                    ) : null}
                  </View>

                  <View style={[styles.imgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[pllEntry.item.image] ? (
                      <Image
                        source={CFOP_IMAGES[pllEntry.item.image]}
                        style={styles.caseImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                        {pllEntry.item.code}
                      </Text>
                    )}
                  </View>

                  <Text style={[styles.caseGroup, { color: t.muted }]} numberOfLines={1}>
                    {pllEntry.groupTitle}
                  </Text>

                  {!dailyState.pllReviewMode ? (
                    <Pressable
                      style={[styles.learnedBtn, { backgroundColor: t.green }]}
                      onPress={() => {
                        timer.reset();
                        onToggleLearned(pllEntry.item.id, 'pll');
                      }}
                    >
                      <Check size={13} color="#ffffff" strokeWidth={3} />
                      <Text style={styles.learnedBtnText}>Đã thuộc</Text>
                    </Pressable>
                  ) : (
                    <View style={[styles.masteredPill, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
                      <Check size={12} color={t.green} strokeWidth={3} />
                      <Text style={[styles.masteredPillText, { color: t.green }]}>Đã thuộc 21/21</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Setup Scramble & Algorithms Card */}
              <View style={[styles.setupCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                <View style={styles.setupHead}>
                  <Text style={[styles.setupKicker, { color: t.muted }]}>
                    SETUP COMBO (TỪ CUBE ĐÃ GIẢI)
                  </Text>
                  <View style={styles.setupActions}>
                    <Pressable
                      style={[styles.smallBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                      onPress={() => setStep('learn')}
                    >
                      <BookOpen size={12} color={t.ink} />
                      <Text style={[styles.smallBtnText, { color: t.ink }]}>Ôn học</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.smallBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                      onPress={() => setShowAlg((v) => !v)}
                    >
                      {showAlg ? <EyeOff size={13} color={t.ink} /> : <Eye size={13} color={t.ink} />}
                      <Text style={[styles.smallBtnText, { color: t.ink }]}>
                        {showAlg ? 'Ẩn CT' : 'Xem CT'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.smallBtn, { backgroundColor: t.bg, borderColor: t.border }]}
                      onPress={handleRerollPair}
                    >
                      <RefreshCw size={12} color={t.ink} />
                      <Text style={[styles.smallBtnText, { color: t.ink }]}>
                        {isFullReviewMode ? 'Random' : 'Đổi cặp'}
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <Text style={[styles.setupText, { fontFamily: t.mono, color: t.ink }]}>
                  {dailyState.setupScramble}
                </Text>

                {showAlg ? (
                  <View style={[styles.algBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <View style={styles.algRow}>
                      <Text style={[styles.algTag, { color: t.orange }]}>OLL {ollEntry.item.code}:</Text>
                      <Text style={[styles.algVal, { fontFamily: t.mono, color: t.ink }]}>
                        {ollEntry.item.algorithm}
                      </Text>
                    </View>
                    <View style={styles.algRow}>
                      <Text style={[styles.algTag, { color: t.blue }]}>PLL {pllEntry.item.code}:</Text>
                      <Text style={[styles.algVal, { fontFamily: t.mono, color: t.ink }]}>
                        {pllEntry.item.algorithm}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Practice Timer Pad */}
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
                  {timer.phase === 'running'
                    ? formatMs(timer.elapsedMs)
                    : timer.phase === 'ready' || timer.phase === 'holding'
                      ? '0.00'
                      : times[0]
                        ? formatMs(times[0])
                        : '0.00'}
                </Text>
                <Text style={[styles.timerHint, { color: t.muted }]}>
                  Nhấn giữ 0.3s → thả để bấm giờ combo OLL {ollEntry.item.code} + PLL {pllEntry.item.code}
                </Text>

                <View style={styles.statsRow}>
                  <View style={[styles.statBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.statLabel, { color: t.muted }]}>BEST</Text>
                    <Text style={[styles.statVal, { fontFamily: t.mono, color: t.green }]}>
                      {formatMs(bestMs)}
                    </Text>
                  </View>
                  <View style={[styles.statBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.statLabel, { color: t.muted }]}>TRUNG BÌNH</Text>
                    <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>
                      {formatMs(meanMs)}
                    </Text>
                  </View>
                  <View style={[styles.statBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.statLabel, { color: t.muted }]}>LƯỢT HÔM NAY</Text>
                    <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>
                      {times.length}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 14, paddingBottom: 18, gap: 10 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaText: { fontSize: 11, fontWeight: '800' },
  stepperRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stepBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  stepNumBadge: {
    width: 19,
    height: 19,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontSize: 10.5, fontWeight: '900' },
  stepLabel: { fontSize: 11.5, fontWeight: '800' },
  hintBanner: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  hintBannerText: { fontSize: 11.5, lineHeight: 16.5, fontWeight: '500' },
  reviewBanner: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  reviewBannerTitle: { fontSize: 12, fontWeight: '800', marginBottom: 2 },
  reviewBannerSub: { fontSize: 11, lineHeight: 16, fontWeight: '500' },
  noticeBar: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  noticeText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  pairRow: { flexDirection: 'row', gap: 10 },
  caseCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    padding: 10,
    alignItems: 'center',
  },
  caseHead: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  catBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  catBadgeText: { fontSize: 11, fontWeight: '800' },
  reviewTag: { fontSize: 10, fontWeight: '800' },
  imgBox: {
    width: '100%',
    height: 98,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  caseImg: { width: 84, height: 84 },
  fallbackCode: { fontSize: 16, fontWeight: '800' },
  caseGroup: { fontSize: 10.5, fontWeight: '600', marginBottom: 8, textAlign: 'center' },
  rerollSingleBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 33,
    borderRadius: 10,
    borderWidth: 1,
  },
  rerollSingleText: { fontSize: 11.5, fontWeight: '800' },
  learnedBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 35,
    borderRadius: 10,
  },
  learnedBtnText: { fontSize: 12, fontWeight: '800', color: '#ffffff' },
  masteredPill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 35,
    borderRadius: 10,
    borderWidth: 1,
  },
  masteredPillText: { fontSize: 11, fontWeight: '800' },
  learnCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 10,
  },
  learnHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  repStatus: { fontSize: 11.5, fontWeight: '800' },
  learnBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  learnImgBox: {
    width: 78,
    height: 78,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  learnImg: { width: 66, height: 66 },
  learnInfoCol: { flex: 1, gap: 4 },
  learnGroup: { fontSize: 11, fontWeight: '600' },
  learnFieldLabel: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4 },
  learnAlgBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  learnAlgText: { fontSize: 13.5, fontWeight: '800', lineHeight: 19 },
  singleSetupBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  singleSetupLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  singleSetupVal: { fontSize: 12.5, fontWeight: '700', lineHeight: 18 },
  videoLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 36,
    borderRadius: 11,
    paddingHorizontal: 10,
  },
  videoLinkText: { fontSize: 11.5, fontWeight: '800', color: '#ffffff' },
  repActionRow: { flexDirection: 'row', gap: 8 },
  repAddBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 38,
    borderRadius: 11,
  },
  repAddText: { fontSize: 12, fontWeight: '800' },
  repResetBtn: {
    width: 38,
    minHeight: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  secondaryNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    minHeight: 44,
  },
  secondaryNavText: { fontSize: 12.5, fontWeight: '800' },
  primaryNavBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 16,
    minHeight: 44,
  },
  primaryNavText: { fontSize: 13, fontWeight: '900', color: '#ffffff' },
  setupCard: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  setupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 6,
    flexWrap: 'wrap',
  },
  setupKicker: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  setupActions: { flexDirection: 'row', gap: 6 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  smallBtnText: { fontSize: 11, fontWeight: '700' },
  setupText: {
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 22,
    textAlign: 'center',
  },
  algBox: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  algRow: { gap: 2 },
  algTag: { fontSize: 10.5, fontWeight: '800' },
  algVal: { fontSize: 12.5, fontWeight: '700', lineHeight: 18 },
  timerPad: {
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  timerText: { fontSize: 48, fontWeight: '800', letterSpacing: -2 },
  timerHint: { fontSize: 11.5, fontWeight: '600', marginTop: 4, marginBottom: 12, textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: 8, width: '100%' },
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  statLabel: { fontSize: 9, fontWeight: '800' },
  statVal: { fontSize: 13.5, fontWeight: '800', marginTop: 2 },
});
