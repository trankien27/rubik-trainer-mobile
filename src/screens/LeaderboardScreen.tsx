import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../lib/api';
import { formatAo5Value } from '../lib/ao5Utils';
import { formatMs } from '../lib/cubeEngine';
import { offlineCache } from '../lib/offlineSync';
import { useTheme } from '../theme/ThemeContext';
import type { DailyLeaderboardEntryDto, GlobalLeaderboardEntryDto } from '../types/api';

type RankScope = 'daily' | 'single' | 'ao5' | 'ao12';

interface DisplayRow {
  rank: number;
  userId: string;
  displayName: string;
  timeLabel: string;
  sub: string;
}

interface LeaderboardScreenProps {
  currentUserId: string | null;
}

export function LeaderboardScreen({ currentUserId }: LeaderboardScreenProps) {
  const t = useTheme();
  const [scope, setScope] = useState<RankScope>('daily');
  const [rows, setRows] = useState<DisplayRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    const cached = await offlineCache.getLeaderboard<DisplayRow>(scope);
    if (cached && cached.rows.length > 0 && !isRefresh) {
      setRows(cached.rows);
      setFromCache(true);
      setLoading(false);
    }

    try {
      let fresh: DisplayRow[] = [];
      if (scope === 'daily') {
        const res = await api.getDailyChallenge();
        fresh = (res.leaderboard || []).map((e: DailyLeaderboardEntryDto) => ({
          rank: e.rank,
          userId: e.userId,
          displayName: e.displayName,
          timeLabel: formatAo5Value(e.ao5Ms, e.ao5Dnf),
          sub: `Best ${formatMs(e.bestSingleMs)}s`,
        }));
      } else {
        const res = await api.getGlobalLeaderboard(scope, '333');
        fresh = (res || []).map((e: GlobalLeaderboardEntryDto) => ({
          rank: e.rank,
          userId: e.userId,
          displayName: e.displayName,
          timeLabel: `${formatMs(e.timeMs)}s`,
          sub: `${e.totalSolves} solves · ${e.soloWins}W`,
        }));
      }
      setRows(fresh);
      setFromCache(false);
      void offlineCache.setLeaderboard(scope, fresh);
    } catch {
      if (!cached || cached.rows.length === 0) {
        setError('Đang ngoại tuyến và chưa có dữ liệu BXH lưu sẵn.');
        setRows([]);
      } else {
        setFromCache(true);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const top3 = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { color: t.ink }]}>Bảng xếp hạng</Text>
        {fromCache ? (
          <View
            style={{
              backgroundColor: t.orangeSoft,
              borderColor: t.orangeBorder,
              borderWidth: 1,
              borderRadius: 999,
              paddingHorizontal: 9,
              paddingVertical: 3,
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: t.orange }}>
              Bản lưu offline
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.segWrap}>
        <View style={[styles.seg, { backgroundColor: t.segmentBg }]}>
          {(
            [
              { id: 'daily', label: 'Daily Ao5' },
              { id: 'single', label: 'Single' },
              { id: 'ao5', label: 'Ao5' },
              { id: 'ao12', label: 'Ao12' },
            ] as Array<{ id: RankScope; label: string }>
          ).map((tab) => (
            <Pressable
              key={tab.id}
              style={[styles.segBtn, scope === tab.id && { backgroundColor: t.surface }]}
              onPress={() => setScope(tab.id)}
            >
              <Text style={[styles.segText, { color: scope === tab.id ? t.ink : t.muted }]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={t.blue} />
        </View>
      ) : (
        <FlatList
          data={rest}
          keyExtractor={(item) => `${item.rank}-${item.userId}`}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 16, gap: 8 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />
          }
          ListHeaderComponent={
            top3.length > 0 ? (
              <View style={styles.podium}>
                {top3[1] ? (
                  <View style={[styles.podCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                    <Text style={[styles.podRank, { color: t.muted }]}>#2</Text>
                    <Text style={[styles.podName, { color: t.ink }]} numberOfLines={1}>
                      {top3[1].displayName}
                    </Text>
                    <Text style={[styles.podTime, { fontFamily: t.mono, color: t.ink }]}>
                      {top3[1].timeLabel}
                    </Text>
                  </View>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
                {top3[0] ? (
                  <View
                    style={[
                      styles.podCard,
                      styles.podFirst,
                      { backgroundColor: t.yellowSoft, borderColor: t.yellow },
                    ]}
                  >
                    <Text style={[styles.podRank, { color: '#ca8a04' }]}>👑 #1</Text>
                    <Text style={[styles.podName, { color: t.ink }]} numberOfLines={1}>
                      {top3[0].displayName}
                    </Text>
                    <Text style={[styles.podTime, { fontFamily: t.mono, color: t.blue, fontSize: 17 }]}>
                      {top3[0].timeLabel}
                    </Text>
                  </View>
                ) : null}
                {top3[2] ? (
                  <View style={[styles.podCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                    <Text style={[styles.podRank, { color: t.muted }]}>#3</Text>
                    <Text style={[styles.podName, { color: t.ink }]} numberOfLines={1}>
                      {top3[2].displayName}
                    </Text>
                    <Text style={[styles.podTime, { fontFamily: t.mono, color: t.ink }]}>
                      {top3[2].timeLabel}
                    </Text>
                  </View>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            top3.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Text style={[styles.emptyText, { color: t.muted }]}>
                  {error || 'Chưa có dữ liệu bảng xếp hạng cho mục này.'}
                </Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const isMe = currentUserId && item.userId === currentUserId;
            return (
              <View
                style={[
                  styles.row,
                  {
                    backgroundColor: isMe ? t.blueSoft : t.surface,
                    borderColor: isMe ? t.blue : t.border,
                  },
                ]}
              >
                <View style={styles.rowLeft}>
                  <Text style={[styles.rowRank, { fontFamily: t.mono, color: t.muted }]}>
                    #{item.rank}
                  </Text>
                  <View>
                    <Text style={[styles.rowName, { color: t.ink }]}>{item.displayName}</Text>
                    <Text style={[styles.rowSub, { color: t.muted }]}>{item.sub}</Text>
                  </View>
                </View>
                <Text style={[styles.rowTime, { fontFamily: t.mono, color: isMe ? t.blue : t.ink }]}>
                  {item.timeLabel}
                </Text>
              </View>
            );
          }}
        />
      )}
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
  segWrap: { paddingHorizontal: 14, marginBottom: 10 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  segText: { fontSize: 11.5, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 6 },
  podCard: { flex: 1, borderWidth: 1, borderRadius: 15, paddingVertical: 11, paddingHorizontal: 6, alignItems: 'center' },
  podFirst: { paddingVertical: 15 },
  podRank: { fontSize: 11.5, fontWeight: '800' },
  podName: { fontSize: 12.5, fontWeight: '800', marginTop: 3 },
  podTime: { fontSize: 14.5, fontWeight: '900', marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowRank: { fontSize: 12, fontWeight: '800', width: 28 },
  rowName: { fontSize: 13, fontWeight: '800' },
  rowSub: { fontSize: 10.5, marginTop: 1 },
  rowTime: { fontSize: 14.5, fontWeight: '800' },
  emptyCard: { borderWidth: 1, borderRadius: 16, padding: 20, alignItems: 'center' },
  emptyText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
});
