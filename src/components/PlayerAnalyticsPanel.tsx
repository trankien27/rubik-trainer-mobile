import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Activity, AlertTriangle, RefreshCw, Swords, Trophy } from 'lucide-react-native';
import { api } from '../lib/api';
import { formatMs } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';
import type { PlayerAnalyticsResponse } from '../types/api';

interface PlayerAnalyticsPanelProps {
  isLoggedIn: boolean;
  isOnline: boolean;
  onOpenLogin: () => void;
}

const RANGES = [
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: '90d', label: '90 ngày' },
  { id: 'all', label: 'Tất cả' },
] as const;

export function PlayerAnalyticsPanel({
  isLoggedIn,
  isOnline,
  onOpenLogin,
}: PlayerAnalyticsPanelProps) {
  const t = useTheme();
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [data, setData] = useState<PlayerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isLoggedIn || !isOnline) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPlayerAnalytics('333', range);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu phân tích.');
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, isOnline, range]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isLoggedIn) {
    return (
      <View style={styles.centerWrap}>
        <Activity size={32} color={t.blue} />
        <Text style={[styles.emptyTitle, { color: t.ink }]}>Đăng nhập để xem Phân tích</Text>
        <Text style={[styles.emptySub, { color: t.muted }]}>
          Phân tích KPI, độ ổn định, thời gian quan sát 15s, điểm yếu CFOP và đối đầu Solo 1v1.
        </Text>
        <Pressable style={[styles.btn, { backgroundColor: t.blue }]} onPress={onOpenLogin}>
          <Text style={[styles.btnText, { color: t.mode === 'dark' ? '#000' : '#fff' }]}>
            Đăng nhập ngay
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {/* Range Selector */}
      <View style={styles.topRow}>
        <View style={[styles.seg, { backgroundColor: t.segmentBg, flex: 1 }]}>
          {RANGES.map((r) => (
            <Pressable
              key={r.id}
              style={[styles.segBtn, range === r.id && { backgroundColor: t.surface }]}
              onPress={() => setRange(r.id)}
            >
              <Text style={[styles.segText, { color: range === r.id ? t.ink : t.muted }]}>
                {r.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          style={[styles.refreshBtn, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => void load()}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color={t.blue} />
          ) : (
            <RefreshCw size={15} color={t.ink} />
          )}
        </Pressable>
      </View>

      {error && (
        <View style={[styles.card, { backgroundColor: t.redSoft, borderColor: t.red }]}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: t.red }}>{error}</Text>
        </View>
      )}

      {!data && loading ? (
        <View style={{ paddingVertical: 40, alignItems: 'center' }}>
          <ActivityIndicator size="large" color={t.blue} />
        </View>
      ) : data ? (
        <>
          {/* KPI Grid */}
          <View style={styles.kpiGrid}>
            {[
              { label: 'Tổng lượt', val: `${data.kpi.totalSolves}`, color: t.ink },
              {
                label: 'PB Single',
                val: data.kpi.bestSingleMs ? formatMs(data.kpi.bestSingleMs) : '—',
                color: t.green,
              },
              {
                label: 'Best Ao5',
                val: data.kpi.bestAo5Ms ? formatMs(data.kpi.bestAo5Ms) : '—',
                color: t.blue,
              },
              {
                label: 'Mean',
                val: data.kpi.meanMs ? formatMs(data.kpi.meanMs) : '—',
                color: t.ink,
              },
              {
                label: 'Độ ổn định (CV)',
                val: data.kpi.cvPct !== null ? `${data.kpi.cvPct.toFixed(1)}%` : '—',
                color: t.orange,
              },
              {
                label: 'Chuỗi ngày',
                val: `${data.kpi.currentStreakDays}d (Max ${data.kpi.longestStreakDays}d)`,
                color: t.blue,
              },
            ].map((item) => (
              <View
                key={item.label}
                style={[styles.kpiBox, { backgroundColor: t.surface, borderColor: t.border }]}
              >
                <Text style={[styles.kpiLabel, { color: t.muted }]}>{item.label}</Text>
                <Text style={[styles.kpiVal, { fontFamily: t.mono, color: item.color }]}>
                  {item.val}
                </Text>
              </View>
            ))}
          </View>

          {/* Insights */}
          {data.insights.length > 0 && (
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.kicker, { color: t.muted }]}>NHẬN XÉT TỰ ĐỘNG</Text>
              {data.insights.map((ins, i) => (
                <View
                  key={i}
                  style={[styles.insightRow, { backgroundColor: t.bg, borderColor: t.border }]}
                >
                  <Text style={[styles.insightBadge, { color: t.blue }]}>{ins.badge}</Text>
                  <Text style={[styles.insightText, { color: t.ink }]}>{ins.text}</Text>
                </View>
              ))}
            </View>
          )}

          {/* CFOP Mastery */}
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={[styles.kicker, { color: t.muted }]}>TIẾN ĐỘ CFOP</Text>
            {data.cfop.mastery.map((m) => {
              const pct = m.totalCount > 0 ? Math.round((m.learnedCount / m.totalCount) * 100) : 0;
              return (
                <View key={m.category} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.ink }}>
                      {m.label}
                    </Text>
                    <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: '800', color: t.green }}>
                      {m.learnedCount}/{m.totalCount} ({pct}%)
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: t.segmentBg }]}>
                    <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: t.green }]} />
                  </View>
                </View>
              );
            })}
          </View>

          {/* Weak Cases */}
          {data.cfop.weakCases.length > 0 && (
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} color={t.orange} />
                <Text style={[styles.kicker, { color: t.muted }]}>CÁC TRƯỜNG HỢP CẦN LUYỆN THÊM</Text>
              </View>
              {data.cfop.weakCases.slice(0, 6).map((w) => (
                <View
                  key={w.caseId}
                  style={[styles.rowBetween, { paddingVertical: 6, borderTopWidth: 1, borderColor: t.border }]}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.ink }}>
                    {w.caseId} ({w.tag})
                  </Text>
                  <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: '800', color: t.orange }}>
                    Avg {formatMs(w.avgMs)} ({w.count}x)
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Solo Battle Summary */}
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Swords size={14} color={t.blue} />
              <Text style={[styles.kicker, { color: t.muted }]}>ĐỐI ĐẦU SOLO 1V1</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>
                {data.battle.wins} Thắng · {data.battle.losses} Thua ({data.battle.totalMatches} trận)
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Trophy size={14} color={t.orange} />
                <Text style={{ fontFamily: t.mono, fontSize: 13, fontWeight: '900', color: t.green }}>
                  {data.battle.winratePct.toFixed(0)}%
                </Text>
              </View>
            </View>
            {data.battle.headToHead.slice(0, 5).map((h) => (
              <View
                key={h.opponentName}
                style={[styles.rowBetween, { paddingVertical: 6, borderTopWidth: 1, borderColor: t.border }]}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: t.ink }}>{h.opponentName}</Text>
                <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: '800', color: t.muted }}>
                  {h.wins}W-{h.losses}L ({h.winratePct.toFixed(0)}%)
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '900' },
  emptySub: { fontSize: 12.5, textAlign: 'center', lineHeight: 19 },
  btn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 12, marginTop: 4 },
  btnText: { fontSize: 13, fontWeight: '800' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9 },
  segText: { fontSize: 11.5, fontWeight: '700' },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiBox: {
    width: '48.5%',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  kpiLabel: { fontSize: 10.5, fontWeight: '700' },
  kpiVal: { fontSize: 16, fontWeight: '900', marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 },
  kicker: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  insightRow: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  insightBadge: { fontSize: 10.5, fontWeight: '900', textTransform: 'uppercase' },
  insightText: { fontSize: 12, lineHeight: 17 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
});
