import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Search, X } from 'lucide-react-native';
import { CFOP_HANDBOOK, type CfopCase, type CfopCategoryKey } from '../data/cfopHandbook';
import { CFOP_IMAGES } from '../data/cfopImages';
import { SP } from '../theme/stackmatPure';

interface HandbookScreenProps {
  learnedIds: Set<string>;
  onToggleLearned: (caseId: string, category: CfopCategoryKey) => void;
}

type FlatCase = CfopCase & { groupTitle: string };

export function HandbookScreen({ learnedIds, onToggleLearned }: HandbookScreenProps) {
  const [cat, setCat] = useState<CfopCategoryKey>('pll');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FlatCase | null>(null);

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

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Cẩm nang CFOP</Text>
        <View style={styles.progressBadge}>
          <Text style={styles.progressText}>
            {learnedCount}/{allCases.length} đã thuộc
          </Text>
        </View>
      </View>

      {/* Category Segmented Control */}
      <View style={styles.segWrap}>
        <View style={styles.seg}>
          {(
            [
              { key: 'pll', label: 'PLL (21)' },
              { key: 'oll', label: 'OLL (57)' },
              { key: 'f2l', label: 'F2L (41)' },
            ] as Array<{ key: CfopCategoryKey; label: string }>
          ).map((t) => (
            <Pressable
              key={t.key}
              style={[styles.segBtn, cat === t.key && styles.segActive]}
              onPress={() => setCat(t.key)}
            >
              <Text style={[styles.segText, cat === t.key && styles.segTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Search size={15} color={SP.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={`Tìm nhanh ${cat.toUpperCase()} (VD: T, Sune, U1...)`}
          placeholderTextColor={SP.muted}
          value={query}
          onChangeText={setQuery}
        />
      </View>

      {/* 3-Column Visual Grid (Tap tile to open algorithm) */}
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
              style={[styles.tile, learned && styles.tileLearned]}
              onPress={() => setSelected(item)}
            >
              {learned ? (
                <View style={styles.learnedDot}>
                  <Check size={11} color="#ffffff" strokeWidth={3} />
                </View>
              ) : null}
              <View style={styles.tileImgWrap}>
                {imgSrc ? (
                  <Image source={imgSrc} style={styles.tileImg} resizeMode="contain" />
                ) : (
                  <Text style={styles.fallbackCode}>{item.code}</Text>
                )}
              </View>
              <Text style={styles.tileCode} numberOfLines={1}>
                {item.code}
              </Text>
            </Pressable>
          );
        }}
      />

      {/* Enlarged Case Preview + Algorithm Modal */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelected(null)}>
          {selected ? (
            <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHead}>
                <View style={styles.codePill}>
                  <Text style={styles.codePillText}>
                    {cat.toUpperCase()} · {selected.code}
                  </Text>
                </View>
                <Pressable
                  style={styles.modalCloseBtn}
                  onPress={() => setSelected(null)}
                  accessibilityLabel="Đóng"
                >
                  <X size={16} color={SP.ink} />
                </Pressable>
              </View>

              <Text style={styles.modalGroup}>{selected.groupTitle}</Text>

              <View style={styles.modalPreviewWrap}>
                {CFOP_IMAGES[selected.image] ? (
                  <Image
                    source={CFOP_IMAGES[selected.image]}
                    style={styles.modalPreviewImg}
                    resizeMode="contain"
                  />
                ) : null}
              </View>

              <Text style={styles.modalAlgLabel}>CÔNG THỨC CHUẨN</Text>
              <View style={styles.modalAlgBox}>
                <Text style={styles.modalAlgText}>{selected.algorithm}</Text>
              </View>

              <Pressable
                style={[
                  styles.modalActionBtn,
                  learnedIds.has(selected.id) && { backgroundColor: SP.green },
                ]}
                onPress={() => onToggleLearned(selected.id, cat)}
              >
                <Check size={16} color="#ffffff" />
                <Text style={styles.modalActionText}>
                  {learnedIds.has(selected.id) ? 'Đã thuộc công thức này' : 'Đánh dấu đã thuộc'}
                </Text>
              </Pressable>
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
  title: { fontSize: 18, fontWeight: '900', color: SP.ink },
  progressBadge: {
    backgroundColor: SP.greenSoft,
    borderWidth: 1,
    borderColor: SP.greenBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  progressText: { fontSize: 11.5, fontWeight: '800', color: SP.green },
  segWrap: { paddingHorizontal: 14, marginBottom: 8 },
  seg: {
    flexDirection: 'row',
    backgroundColor: SP.segmentBg,
    borderRadius: 12,
    padding: 3,
  },
  segBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  segActive: { backgroundColor: SP.surface },
  segText: { fontSize: 12, fontWeight: '700', color: SP.muted },
  segTextActive: { color: SP.ink },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 40,
  },
  searchInput: { flex: 1, fontSize: 13, color: SP.ink },
  gridContent: {
    paddingHorizontal: 14,
    paddingBottom: 20,
    gap: 10,
  },
  gridRow: {
    gap: 10,
  },
  tile: {
    flex: 1,
    maxWidth: '32%',
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 18,
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tileLearned: {
    borderColor: SP.greenBorder,
    backgroundColor: '#f7fef9',
  },
  learnedDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: SP.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileImgWrap: {
    width: 78,
    height: 78,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  tileImg: { width: 74, height: 74 },
  fallbackCode: { fontFamily: SP.mono, fontSize: 14, fontWeight: '800', color: SP.ink },
  tileCode: {
    fontFamily: SP.mono,
    fontSize: 12.5,
    fontWeight: '800',
    color: SP.ink,
  },
  codePill: {
    backgroundColor: SP.ink,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  codePillText: { fontFamily: SP.mono, fontSize: 12.5, fontWeight: '800', color: SP.yellow },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 18, 20, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: SP.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: SP.border,
    padding: 18,
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: SP.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalGroup: { fontSize: 12.5, fontWeight: '600', color: SP.muted, marginBottom: 14 },
  modalPreviewWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SP.bg,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: SP.border,
    paddingVertical: 18,
    marginBottom: 12,
  },
  modalPreviewImg: { width: 168, height: 168 },
  modalAlgLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: SP.muted,
    letterSpacing: 0.6,
    marginBottom: 6,
    textAlign: 'center',
  },
  modalAlgBox: {
    backgroundColor: SP.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SP.border,
    padding: 14,
    marginBottom: 14,
  },
  modalAlgText: {
    fontFamily: SP.mono,
    fontSize: 16.5,
    fontWeight: '800',
    color: SP.ink,
    textAlign: 'center',
    lineHeight: 25,
  },
  modalActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: SP.blue,
    minHeight: 44,
    borderRadius: 12,
  },
  modalActionText: { fontSize: 14, fontWeight: '800', color: '#ffffff' },
});
