import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Clock, RefreshCw, Search, Trash2 } from 'lucide-react-native';
import { api } from '../lib/api';
import { formatMs, formatSolveDisplay } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';
import type { SessionDto, SolveDto, SolvePenalty, UserDto } from '../types/api';

type SortKey = 'date_desc' | 'date_asc' | 'time_asc' | 'time_desc';
type PenaltyFilter = 'ALL' | SolvePenalty;

interface SolvesManagerPanelProps {
  user: UserDto | null;
  isOnline: boolean;
  sessions: SessionDto[];
  localSolves: SolveDto[];
  onMutateLocalPenalty: (solveId: string, penalty: SolvePenalty) => Promise<void>;
  onDeleteLocalSolve: (solveId: string) => Promise<void>;
  onRemoteMutated: () => Promise<void>;
}

const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'time_asc', label: 'Nhanh nhất' },
  { key: 'time_desc', label: 'Chậm nhất' },
  { key: 'date_desc', label: 'Mới nhất' },
  { key: 'date_asc', label: 'Cũ nhất' },
];

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${mi}`;
  } catch {
    return '';
  }
}

export function SolvesManagerPanel({
  user,
  isOnline,
  sessions,
  localSolves,
  onMutateLocalPenalty,
  onDeleteLocalSolve,
  onRemoteMutated,
}: SolvesManagerPanelProps) {
  const t = useTheme();
  const [allSolves, setAllSolves] = useState<SolveDto[]>(localSolves);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortKey>('time_asc');
  const [sessionFilter, setSessionFilter] = useState<string>('ALL');
  const [penaltyFilter, setPenaltyFilter] = useState<PenaltyFilter>('ALL');
  const [query, setQuery] = useState('');

  const sessionNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of sessions) map[s.id] = s.name;
    return map;
  }, [sessions]);

  const loadAllSolves = useCallback(async () => {
    if (!user || !isOnline) {
      setAllSolves(localSolves);
      return;
    }
    setLoading(true);
    try {
      const sessList = sessions.length > 0 ? sessions : await api.getSessions();
      if (sessList.length === 0) {
        setAllSolves([]);
        return;
      }
      const results = await Promise.all(
        sessList.map((s) =>
          api
            .getSessionSolves(s.id)
            .then((res) => res.solves)
            .catch(() => [] as SolveDto[])
        )
      );
      const merged = results.flat();
      setAllSolves(merged);
    } catch {
      setAllSolves(localSolves);
    } finally {
      setLoading(false);
    }
  }, [isOnline, localSolves, sessions, user]);

  useEffect(() => {
    void loadAllSolves();
  }, [loadAllSolves]);

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = allSolves.filter((s) => {
      if (sessionFilter !== 'ALL' && s.sessionId !== sessionFilter) return false;
      if (penaltyFilter !== 'ALL' && s.penalty !== penaltyFilter) return false;
      if (q) {
        const sessName = (sessionNameMap[s.sessionId] || '').toLowerCase();
        const inScramble = s.scramble.toLowerCase().includes(q);
        const inComment = (s.comment || '').toLowerCase().includes(q);
        if (!inScramble && !inComment && !sessName.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'date_desc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'date_asc') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }

      // Sort by solve time: DNF always placed at the bottom
      const aDnf = a.penalty === 'DNF' || a.effectiveMs === null;
      const bDnf = b.penalty === 'DNF' || b.effectiveMs === null;
      if (aDnf && bDnf) {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (aDnf) return 1;
      if (bDnf) return -1;

      const diff = (a.effectiveMs as number) - (b.effectiveMs as number);
      return sortBy === 'time_asc' ? diff : -diff;
    });

    return sorted;
  }, [allSolves, penaltyFilter, query, sessionFilter, sessionNameMap, sortBy]);

  const summary = useMemo(() => {
    const valid = filteredAndSorted
      .map((s) => s.effectiveMs)
      .filter((x): x is number => x !== null);
    const dnfCount = filteredAndSorted.filter((s) => s.penalty === 'DNF' || s.effectiveMs === null).length;
    return {
      total: filteredAndSorted.length,
      best: valid.length > 0 ? Math.min(...valid) : null,
      mean: valid.length > 0 ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null,
      dnfCount,
    };
  }, [filteredAndSorted]);

  const handleSetPenalty = async (solve: SolveDto, nextPenalty: SolvePenalty) => {
    if (solve.penalty === nextPenalty || busyId) return;
    setBusyId(solve.id);
    try {
      const nextEff =
        nextPenalty === 'DNF' ? null : nextPenalty === 'PLUS2' ? solve.rawMs + 2000 : solve.rawMs;
      setAllSolves((prev) =>
        prev.map((s) =>
          s.id === solve.id ? { ...s, penalty: nextPenalty, effectiveMs: nextEff } : s
        )
      );

      if (!user || !isOnline || solve.id.startsWith('local-')) {
        await onMutateLocalPenalty(solve.id, nextPenalty);
      } else {
        await api.updateSolve(solve.id, { penalty: nextPenalty });
        await onRemoteMutated();
      }
    } catch {
      Alert.alert('Lỗi', 'Không thể cập nhật penalty lúc này.');
      void loadAllSolves();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (solve: SolveDto) => {
    Alert.alert(
      'Xoá lượt giải?',
      `Xoá lượt ${formatSolveDisplay(solve.effectiveMs, solve.penalty)} (${formatDateTime(solve.createdAt)})?`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            setBusyId(solve.id);
            try {
              setAllSolves((prev) => prev.filter((s) => s.id !== solve.id));
              if (!user || !isOnline || solve.id.startsWith('local-')) {
                await onDeleteLocalSolve(solve.id);
              } else {
                await api.deleteSolve(solve.id);
                await onRemoteMutated();
              }
            } catch {
              Alert.alert('Lỗi', 'Không thể xoá lượt giải lúc này.');
              void loadAllSolves();
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.root}>
      {/* Summary Strip */}
      <View style={styles.summaryRow}>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>TỔNG</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>{summary.total}</Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>BEST</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.green }]}>
            {formatMs(summary.best)}
          </Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>TB</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.ink }]}>
            {formatMs(summary.mean)}
          </Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.statLabel, { color: t.muted }]}>DNF</Text>
          <Text style={[styles.statVal, { fontFamily: t.mono, color: t.red }]}>{summary.dnfCount}</Text>
        </View>
      </View>

      {/* Search + Refresh */}
      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Search size={14} color={t.muted} />
          <TextInput
            style={[styles.searchInput, { color: t.ink }]}
            placeholder="Tìm theo scramble, phiên..."
            placeholderTextColor={t.muted}
            value={query}
            onChangeText={setQuery}
          />
        </View>
        <Pressable
          style={[styles.refreshBtn, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => void loadAllSolves()}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color={t.blue} />
          ) : (
            <RefreshCw size={15} color={t.ink} />
          )}
        </Pressable>
      </View>

      {/* Sort By Bar */}
      <View style={styles.sortWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {SORT_OPTIONS.map((opt) => {
            const active = sortBy === opt.key;
            return (
              <Pressable
                key={opt.key}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? t.blue : t.surface,
                    borderColor: active ? t.blue : t.border,
                  },
                ]}
                onPress={() => setSortBy(opt.key)}
              >
                {opt.key === 'time_asc' ? (
                  <ArrowUpNarrowWide size={12} color={active ? '#fff' : t.muted} />
                ) : opt.key === 'time_desc' ? (
                  <ArrowDownWideNarrow size={12} color={active ? '#fff' : t.muted} />
                ) : (
                  <Clock size={12} color={active ? '#fff' : t.muted} />
                )}
                <Text style={[styles.chipText, { color: active ? '#fff' : t.ink }]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Session & Penalty Filters */}
      <View style={styles.filterWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {(['ALL', 'OK', 'PLUS2', 'DNF'] as PenaltyFilter[]).map((pf) => {
            const active = penaltyFilter === pf;
            return (
              <Pressable
                key={pf}
                style={[
                  styles.miniChip,
                  {
                    backgroundColor: active ? t.ink : t.surfaceMuted,
                    borderColor: active ? t.ink : t.border,
                  },
                ]}
                onPress={() => setPenaltyFilter(pf)}
              >
                <Text style={[styles.miniChipText, { color: active ? t.bg : t.inkSoft }]}>
                  {pf === 'ALL' ? 'Mọi penalty' : pf === 'PLUS2' ? '+2' : pf}
                </Text>
              </Pressable>
            );
          })}

          {sessions.length > 1 ? (
            <>
              <Pressable
                style={[
                  styles.miniChip,
                  {
                    backgroundColor: sessionFilter === 'ALL' ? t.orangeSoft : t.surfaceMuted,
                    borderColor: sessionFilter === 'ALL' ? t.orangeBorder : t.border,
                  },
                ]}
                onPress={() => setSessionFilter('ALL')}
              >
                <Text
                  style={[
                    styles.miniChipText,
                    { color: sessionFilter === 'ALL' ? t.orange : t.inkSoft },
                  ]}
                >
                  Tất cả phiên
                </Text>
              </Pressable>
              {sessions.map((s) => {
                const active = sessionFilter === s.id;
                return (
                  <Pressable
                    key={s.id}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: active ? t.orangeSoft : t.surfaceMuted,
                        borderColor: active ? t.orangeBorder : t.border,
                      },
                    ]}
                    onPress={() => setSessionFilter(s.id)}
                  >
                    <Text style={[styles.miniChipText, { color: active ? t.orange : t.inkSoft }]}>
                      {s.name}
                    </Text>
                  </Pressable>
                );
              })}
            </>
          ) : null}
        </ScrollView>
      </View>

      {/* Solves List */}
      <FlatList
        data={filteredAndSorted}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={[styles.emptyCard, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={[styles.emptyText, { color: t.muted }]}>
              {loading ? 'Đang tải danh sách lượt giải...' : 'Chưa có lượt giải nào khớp bộ lọc.'}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const isBest = summary.best !== null && item.effectiveMs === summary.best;
          const isBusy = busyId === item.id;
          return (
            <View
              style={[
                styles.rowCard,
                {
                  backgroundColor: t.surface,
                  borderColor: isBest ? t.greenBorder : t.border,
                },
              ]}
            >
              <View style={styles.rowTop}>
                <View style={styles.rowLeft}>
                  <Text style={[styles.rankNum, { fontFamily: t.mono, color: t.muted }]}>
                    #{index + 1}
                  </Text>
                  <Text
                    style={[
                      styles.solveTime,
                      {
                        fontFamily: t.mono,
                        color:
                          item.penalty === 'DNF'
                            ? t.red
                            : isBest
                              ? t.green
                              : t.ink,
                      },
                    ]}
                  >
                    {formatSolveDisplay(item.effectiveMs, item.penalty)}
                  </Text>
                  {isBest ? (
                    <View style={[styles.pbBadge, { backgroundColor: t.greenSoft }]}>
                      <Text style={[styles.pbText, { color: t.green }]}>PB</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.rowRight}>
                  <Text style={[styles.metaDate, { color: t.muted }]}>
                    {sessionNameMap[item.sessionId] ? `${sessionNameMap[item.sessionId]} · ` : ''}
                    {formatDateTime(item.createdAt)}
                  </Text>
                </View>
              </View>

              <Text style={[styles.scrambleText, { fontFamily: t.mono, color: t.inkSoft }]} numberOfLines={2}>
                {item.scramble}
              </Text>

              <View style={styles.rowActions}>
                <View style={styles.penGroup}>
                  {(['OK', 'PLUS2', 'DNF'] as SolvePenalty[]).map((pen) => {
                    const active = item.penalty === pen;
                    return (
                      <Pressable
                        key={pen}
                        style={[
                          styles.penBtn,
                          {
                            backgroundColor: active ? t.ink : t.bg,
                            borderColor: active ? t.ink : t.border,
                          },
                        ]}
                        disabled={isBusy}
                        onPress={() => void handleSetPenalty(item, pen)}
                      >
                        <Text style={[styles.penBtnText, { color: active ? t.bg : t.inkSoft }]}>
                          {pen === 'PLUS2' ? '+2' : pen}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable
                  style={[styles.delBtn, { backgroundColor: t.redSoft }]}
                  disabled={isBusy}
                  onPress={() => handleDelete(item)}
                >
                  <Trash2 size={14} color={t.red} />
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  summaryRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, marginBottom: 8 },
  statBox: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 7, alignItems: 'center' },
  statLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  statVal: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  searchRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, marginBottom: 8 },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    minHeight: 38,
  },
  searchInput: { flex: 1, fontSize: 13 },
  refreshBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortWrap: { marginBottom: 6 },
  filterWrap: { marginBottom: 8 },
  chipsRow: { paddingHorizontal: 14, gap: 6, alignItems: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  chipText: { fontSize: 11.5, fontWeight: '800' },
  miniChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  miniChipText: { fontSize: 11, fontWeight: '700' },
  listContent: { paddingHorizontal: 14, paddingBottom: 22, gap: 8 },
  emptyCard: { borderWidth: 1, borderRadius: 16, padding: 24, alignItems: 'center' },
  emptyText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  rowCard: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rankNum: { fontSize: 11, fontWeight: '700' },
  solveTime: { fontSize: 18, fontWeight: '900' },
  pbBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  pbText: { fontSize: 10, fontWeight: '900' },
  rowRight: { flex: 1, alignItems: 'flex-end' },
  metaDate: { fontSize: 11, fontWeight: '600' },
  scrambleText: { fontSize: 11.5, lineHeight: 17 },
  rowActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  penGroup: { flexDirection: 'row', gap: 6 },
  penBtn: {
    minWidth: 44,
    minHeight: 28,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  penBtnText: { fontSize: 11, fontWeight: '800' },
  delBtn: { width: 32, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
