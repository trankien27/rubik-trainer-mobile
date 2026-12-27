import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Search } from 'lucide-react-native';
import { CFOP_HANDBOOK, type CfopCase, type CfopCategoryKey } from '../data/cfopHandbook';
import { SP } from '../theme/stackmatPure';

interface HandbookScreenProps {
  learnedIds: Set<string>;
  onToggleLearned: (caseId: string, category: CfopCategoryKey) => void;
}

export function HandbookScreen({ learnedIds, onToggleLearned }: HandbookScreenProps) {
  const [cat, setCat] = useState<CfopCategoryKey>('pll');
  const [query, setQuery] = useState('');

  const allCases = useMemo(() => {
    const groups = CFOP_HANDBOOK[cat] || [];
    const flat: Array<CfopCase & { groupTitle: string }> = [];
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
          placeholder={`Tìm nhanh ${cat.toUpperCase()} (VD: T, Sune, Ua...)`}
          placeholderTextColor={SP.muted}
          value={query}
          onChangeText={setQuery}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 18, gap: 8 }}
        renderItem={({ item }) => {
          const learned = learnedIds.has(item.id);
          return (
            <View style={styles.card}>
              <View style={styles.codeBox}>
                <Text style={styles.codeText}>{item.code}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupText} numberOfLines={1}>
                  {item.groupTitle}
                </Text>
                <Text style={styles.algText}>{item.algorithm}</Text>
              </View>
              <Pressable
                style={[styles.learnBtn, learned && styles.learnBtnOn]}
                onPress={() => onToggleLearned(item.id, cat)}
              >
                {learned ? <Check size={13} color={SP.green} /> : null}
                <Text style={[styles.learnText, learned && styles.learnTextOn]}>
                  {learned ? 'Thuộc' : 'Chưa'}
                </Text>
              </Pressable>
            </View>
          );
        }}
      />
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 15,
    padding: 11,
  },
  codeBox: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: SP.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: { fontFamily: SP.mono, fontSize: 12, fontWeight: '800', color: SP.yellow },
  groupText: { fontSize: 10.5, fontWeight: '700', color: SP.muted },
  algText: {
    fontFamily: SP.mono,
    fontSize: 12.5,
    fontWeight: '700',
    color: SP.ink,
    marginTop: 2,
    lineHeight: 18,
  },
  learnBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    minHeight: 32,
    borderRadius: 9,
    backgroundColor: SP.bg,
    borderWidth: 1,
    borderColor: SP.borderStrong,
  },
  learnBtnOn: { backgroundColor: SP.greenSoft, borderColor: SP.greenBorder },
  learnText: { fontSize: 11, fontWeight: '800', color: SP.muted },
  learnTextOn: { color: SP.green },
});
