import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Check, ExternalLink, Play, PlayCircle, RotateCcw, Search, X } from 'lucide-react-native';
import { CfopSplitPanel } from '../components/CfopSplitPanel';
import { LastLayerPreview2D } from '../components/LastLayerPreview2D';
import { CFOP_HANDBOOK, type CfopCase, type CfopCategoryKey } from '../data/cfopHandbook';
import { CFOP_IMAGES } from '../data/cfopImages';
import {
  formatTimestamp,
  getCfopCaseReference,
  getYouTubeWatchUrl,
} from '../data/cfopReferences';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { api } from '../lib/api';
import { evaluateWcaAo5, formatAo5Value } from '../lib/ao5Utils';
import { formatMs } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';

const ALG_PRACTICE_KEY = 'rt_mobile_alg_practice_v1';

interface HandbookScreenProps {
  isLoggedIn: boolean;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
  learnedIds: Set<string>;
  onToggleLearned: (caseId: string, category: CfopCategoryKey) => void;
}

type FlatCase = CfopCase & { groupTitle: string };

export function HandbookScreen({
  isLoggedIn,
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
  learnedIds,
  onToggleLearned,
}: HandbookScreenProps) {
  const t = useTheme();
  const [subMode, setSubMode] = useState<'handbook' | 'splits'>('handbook');
  const [cat, setCat] = useState<CfopCategoryKey>('pll');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FlatCase | null>(null);
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceMap, setPracticeMap] = useState<Record<string, number[]>>({});

  useEffect(() => {
    AsyncStorage.getItem(ALG_PRACTICE_KEY)
      .then((raw) => {
        if (raw) setPracticeMap(JSON.parse(raw));
      })
      .catch(() => {});
  }, []);

  const currentTimes = selected ? practiceMap[selected.id] || [] : [];
  const currentBest = currentTimes.length > 0 ? Math.min(...currentTimes) : null;
  const currentAo5 = useMemo(() => {
    if (currentTimes.length < 5) return null;
    return evaluateWcaAo5(currentTimes.slice(0, 5));
  }, [currentTimes]);

  const algTimer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    disabled: !practiceMode || !selected,
    onFinish: (rawMs) => {
      if (!selected) return;
      setPracticeMap((prev) => {
        const nextList = [rawMs, ...(prev[selected.id] || [])].slice(0, 30);
        const next = { ...prev, [selected.id]: nextList };
        AsyncStorage.setItem(ALG_PRACTICE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
      if (isLoggedIn) {
        api
          .createAlgPracticeSolve({
            caseId: selected.id,
            category: cat,
            rawMs,
            penalty: 'OK',
          })
          .catch(() => {});
      }
    },
  });

  const allCases = useMemo(() => {
    const groups = CFOP_HANDBOOK[cat] || [];
    const flat: FlatCase[] = [];
    for (const g of groups) {
      for (const c of g.cases) {
        flat.push({ ...c, groupTitle: g.title });
      }
    }
    return flat;
  }, [cat]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allCases;
    return allCases.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.label.toLowerCase().includes(q) ||
        c.algorithm.toLowerCase().includes(q) ||
        c.groupTitle.toLowerCase().includes(q)
    );
  }, [allCases, query]);

  const learnedCount = useMemo(
    () => allCases.filter((c) => learnedIds.has(c.id)).length,
    [allCases, learnedIds]
  );

  const selectedRef = useMemo(
    () => (selected ? getCfopCaseReference(selected.id) : null),
    [selected]
  );

  const closeModal = () => {
    algTimer.reset();
    setPracticeMode(false);
    setSelected(null);
  };

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { color: t.ink }]}>
          {subMode === 'handbook' ? 'Cẩm nang CFOP' : 'Đo 4 pha CFOP'}
        </Text>
        <View style={[styles.seg, { backgroundColor: t.segmentBg, padding: 2 }]}>
          <Pressable
            style={[
              styles.segBtn,
              { paddingHorizontal: 10, paddingVertical: 5 },
              subMode === 'handbook' && { backgroundColor: t.surface },
            ]}
            onPress={() => setSubMode('handbook')}
          >
            <Text style={[styles.segText, { fontSize: 11, color: subMode === 'handbook' ? t.ink : t.muted }]}>
              Công thức
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segBtn,
              { paddingHorizontal: 10, paddingVertical: 5 },
              subMode === 'splits' && { backgroundColor: t.surface },
            ]}
            onPress={() => setSubMode('splits')}
          >
            <Text style={[styles.segText, { fontSize: 11, color: subMode === 'splits' ? t.ink : t.muted }]}>
              Đo 4 pha
            </Text>
          </Pressable>
        </View>
      </View>

      {subMode === 'splits' ? (
        <CfopSplitPanel
          inspectionEnabled={inspectionEnabled}
          hapticEnabled={hapticEnabled}
          hideHudRunning={hideHudRunning}
        />
      ) : (
        <>
          {/* Category Segmented Control */}
          <View style={styles.segWrap}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: t.muted }}>
                Tiến độ {cat.toUpperCase()}
              </Text>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.green }}>
                {learnedCount}/{allCases.length} đã thuộc
              </Text>
            </View>
            <View style={[styles.seg, { backgroundColor: t.segmentBg }]}>
          {(
            [
              { key: 'pll', label: 'PLL (21)' },
              { key: 'oll', label: 'OLL (57)' },
              { key: 'f2l', label: 'F2L (41)' },
              { key: 'zbll', label: 'ZBLL (472)' },
            ] as Array<{ key: CfopCategoryKey; label: string }>
          ).map((tab) => (
            <Pressable
              key={tab.key}
              style={[styles.segBtn, cat === tab.key && { backgroundColor: t.surface }]}
              onPress={() => setCat(tab.key)}
            >
              <Text
                style={[styles.segText, { color: cat === tab.key ? t.ink : t.muted }]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Search */}
      <View style={[styles.searchWrap, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Search size={15} color={t.muted} />
        <TextInput
          style={[styles.searchInput, { color: t.ink }]}
          placeholder={`Tìm nhanh ${cat.toUpperCase()} (VD: T, Sune, U1...)`}
          placeholderTextColor={t.muted}
          value={query}
          onChangeText={setQuery}
        />
      </View>

      {/* 3-Column Visual Grid */}
      <FlatList
        key={cat}
        data={filtered}
        numColumns={3}
        keyExtractor={(item) => item.id}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
        renderItem={({ item }) => {
          const learned = learnedIds.has(item.id);
          const imgSrc = CFOP_IMAGES[item.image];
          return (
            <Pressable
              style={[
                styles.tile,
                {
                  backgroundColor: learned ? t.greenSoft : t.surface,
                  borderColor: learned ? t.greenBorder : t.border,
                },
              ]}
              onPress={() => {
                setPracticeMode(false);
                setSelected(item);
              }}
            >
              {learned ? (
                <View style={[styles.learnedDot, { backgroundColor: t.green }]}>
                  <Check size={11} color="#ffffff" strokeWidth={3} />
                </View>
              ) : null}
              <View style={styles.tileImgWrap}>
                {imgSrc ? (
                  <Image source={imgSrc} style={styles.tileImg} resizeMode="contain" />
                ) : cat === 'zbll' ? (
                  <LastLayerPreview2D algorithm={item.algorithm} size={64} />
                ) : (
                  <Text style={[styles.fallbackCode, { fontFamily: t.mono, color: t.ink }]}>
                    {item.code}
                  </Text>
                )}
              </View>
              <Text style={[styles.tileCode, { fontFamily: t.mono, color: t.ink }]} numberOfLines={1}>
                {item.code}
              </Text>
            </Pressable>
          );
        }}
      />
        </>
      )}

      {/* Enlarged Case Preview + Algorithm + Practice Timer Modal */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeModal}>
          {selected ? (
            <Pressable
              style={[styles.modalCard, { backgroundColor: t.surface, borderColor: t.border }]}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.modalHead}>
                <View style={[styles.codePill, { backgroundColor: t.ink }]}>
                  <Text style={[styles.codePillText, { fontFamily: t.mono, color: t.yellow }]}>
                    {cat.toUpperCase()} · {selected.code}
                  </Text>
                </View>
                <Pressable
                  style={[styles.modalCloseBtn, { backgroundColor: t.bg }]}
                  onPress={closeModal}
                  accessibilityLabel="Đóng"
                >
                  <X size={16} color={t.ink} />
                </Pressable>
              </View>

              <Text style={[styles.modalGroup, { color: t.muted }]}>{selected.groupTitle}</Text>

              {!practiceMode ? (
                <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460 }}>
                  <View style={[styles.modalPreviewWrap, { backgroundColor: t.bg, borderColor: t.border }]}>
                    {CFOP_IMAGES[selected.image] ? (
                      <Image
                        source={CFOP_IMAGES[selected.image]}
                        style={styles.modalPreviewImg}
                        resizeMode="contain"
                      />
                    ) : (
                      <LastLayerPreview2D algorithm={selected.algorithm} size={136} />
                    )}
                  </View>

                  <Text style={[styles.modalAlgLabel, { color: t.muted }]}>
                    CÔNG THỨC MẶC ĐỊNH{selectedRef?.standardCode ? ` · ${selectedRef.standardCode}` : ''}
                  </Text>
                  <View style={[styles.modalAlgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.modalAlgText, { fontFamily: t.mono, color: t.ink }]}>
                      {selected.algorithm}
                    </Text>
                  </View>

                  {selectedRef && selectedRef.altAlgorithms.length > 0 ? (
                    <View style={{ marginBottom: 12, gap: 6 }}>
                      <Text style={[styles.modalAlgLabel, { color: t.blue, marginBottom: 2 }]}>
                        CÔNG THỨC MỞ RỘNG (FINGERTRICK)
                      </Text>
                      {selectedRef.altAlgorithms.map((alt, idx) => (
                        <View
                          key={`${selected.id}-alt-${idx}`}
                          style={[
                            styles.modalAlgBox,
                            { backgroundColor: t.bg, borderColor: t.border, marginBottom: 0, paddingVertical: 8 },
                          ]}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: t.blue, marginBottom: 2 }}>
                            {alt.label}
                          </Text>
                          <Text style={[styles.modalAlgText, { fontFamily: t.mono, color: t.ink, fontSize: 13.5 }]}>
                            {alt.algorithm}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {selectedRef?.video ? (
                    <View style={{ gap: 6, marginBottom: 12 }}>
                      <Pressable
                        style={[
                          styles.modalActionBtn,
                          { backgroundColor: '#ef4444' },
                        ]}
                        onPress={() => {
                          void Linking.openURL(getYouTubeWatchUrl(selectedRef.video));
                        }}
                      >
                        <PlayCircle size={16} color="#ffffff" />
                        <Text style={styles.modalActionText}>
                          Video Fingertrick ({selectedRef.video.channel}
                          {selectedRef.video.startSec > 0 ? ` · ${formatTimestamp(selectedRef.video.startSec)}` : ' · Clip riêng'})
                        </Text>
                        <ExternalLink size={13} color="#ffffff" />
                      </Pressable>
                      {selectedRef.secondaryVideo ? (
                        <Pressable
                          style={[
                            styles.modalActionBtn,
                            { backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, minHeight: 38 },
                          ]}
                          onPress={() => {
                            if (selectedRef.secondaryVideo) {
                              void Linking.openURL(getYouTubeWatchUrl(selectedRef.secondaryVideo));
                            }
                          }}
                        >
                          <PlayCircle size={14} color={t.ink} />
                          <Text style={[styles.modalActionText, { color: t.ink, fontSize: 12 }]}>
                            Video tham chiếu khác ({selectedRef.secondaryVideo.channel} · {formatTimestamp(selectedRef.secondaryVideo.startSec)})
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}

                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      style={[
                        styles.modalActionBtn,
                        { flex: 1, backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border },
                      ]}
                      onPress={() => setPracticeMode(true)}
                    >
                      <Play size={15} color={t.ink} />
                      <Text style={[styles.modalActionText, { color: t.ink }]}>Luyện bấm giờ</Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.modalActionBtn,
                        {
                          flex: 1,
                          backgroundColor: learnedIds.has(selected.id) ? t.green : t.blue,
                        },
                      ]}
                      onPress={() => onToggleLearned(selected.id, cat)}
                    >
                      <Check size={15} color="#ffffff" />
                      <Text style={styles.modalActionText}>
                        {learnedIds.has(selected.id) ? 'Đã thuộc' : 'Thuộc rồi'}
                      </Text>
                    </Pressable>
                  </View>
                </ScrollView>
              ) : (
                <>
                  <View style={[styles.modalAlgBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Text style={[styles.modalAlgText, { fontFamily: t.mono, color: t.ink, fontSize: 14 }]}>
                      {selected.algorithm}
                    </Text>
                  </View>

                  <Pressable
                    style={[styles.practicePad, { backgroundColor: t.bg, borderColor: t.border }]}
                    onPressIn={algTimer.handlePressIn}
                    onPressOut={algTimer.handlePressOut}
                  >
                    <Text
                      style={[
                        styles.practiceTime,
                        {
                          fontFamily: t.mono,
                          color:
                            algTimer.phase === 'holding'
                              ? t.red
                              : algTimer.phase === 'ready'
                                ? t.green
                                : t.ink,
                        },
                      ]}
                    >
                      {algTimer.phase === 'running'
                        ? formatMs(algTimer.elapsedMs)
                        : currentTimes[0]
                          ? formatMs(currentTimes[0])
                          : '0.00'}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: t.muted, marginTop: 6, fontWeight: '600' }}>
                      Nhấn giữ 0.3s → thả để luyện case {selected.code}
                    </Text>
                  </Pressable>

                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                    <View style={[styles.pracStat, { backgroundColor: t.bg, borderColor: t.border }]}>
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: t.muted }}>BEST</Text>
                      <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '800', color: t.green }}>
                        {formatMs(currentBest)}
                      </Text>
                    </View>
                    <View style={[styles.pracStat, { backgroundColor: t.bg, borderColor: t.border }]}>
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: t.muted }}>AO5</Text>
                      <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '800', color: t.ink }}>
                        {currentAo5 ? formatAo5Value(currentAo5.ao5Ms, currentAo5.isDnf) : '—'}
                      </Text>
                    </View>
                    <View style={[styles.pracStat, { backgroundColor: t.bg, borderColor: t.border }]}>
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: t.muted }}>LƯỢT</Text>
                      <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '800', color: t.ink }}>
                        {currentTimes.length}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    style={[
                      styles.modalActionBtn,
                      { backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border },
                    ]}
                    onPress={() => {
                      algTimer.reset();
                      setPracticeMode(false);
                    }}
                  >
                    <RotateCcw size={14} color={t.ink} />
                    <Text style={[styles.modalActionText, { color: t.ink }]}>Quay lại xem hình</Text>
                  </Pressable>
                </>
              )}
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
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
  title: { fontSize: 18, fontWeight: '900' },
  progressBadge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  progressText: { fontSize: 11.5, fontWeight: '800' },
  segWrap: { paddingHorizontal: 14, marginBottom: 8 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  segText: { fontSize: 12, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 40,
  },
  searchInput: { flex: 1, fontSize: 13 },
  gridContent: { paddingHorizontal: 14, paddingBottom: 20, gap: 10 },
  gridRow: { gap: 10 },
  tile: {
    flex: 1,
    maxWidth: '32%',
    borderWidth: 1,
    borderRadius: 18,
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  learnedDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileImgWrap: { width: 78, height: 78, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  tileImg: { width: 74, height: 74 },
  fallbackCode: { fontSize: 14, fontWeight: '800' },
  tileCode: { fontSize: 12.5, fontWeight: '800' },
  codePill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  codePillText: { fontSize: 12.5, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 24, borderWidth: 1, padding: 18 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  modalCloseBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  modalGroup: { fontSize: 12.5, fontWeight: '600', marginBottom: 14 },
  modalPreviewWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 18,
    marginBottom: 12,
  },
  modalPreviewImg: { width: 168, height: 168 },
  modalAlgLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6, textAlign: 'center' },
  modalAlgBox: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 14 },
  modalAlgText: { fontSize: 16, fontWeight: '800', textAlign: 'center', lineHeight: 24 },
  modalActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
  },
  modalActionText: { fontSize: 13.5, fontWeight: '800', color: '#ffffff' },
  practicePad: {
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  practiceTime: { fontSize: 52, fontWeight: '800', letterSpacing: -2 },
  pracStat: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
});
