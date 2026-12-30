import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, FlaskConical, Shuffle } from 'lucide-react-native';
import { CubeNet2D } from './CubeNet2D';
import { CFOP_HANDBOOK } from '../data/cfopHandbook';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { formatMs, generateScramble3x3 } from '../lib/cubeEngine';
import { buildSingleCaseSetupScramble } from '../lib/llComboUtils';
import { useTheme } from '../theme/ThemeContext';

type LabTrack = 'cross' | 'f2l' | 'oll' | 'pll' | 'zbll';

interface CfopLabPanelProps {
  hapticEnabled: boolean;
}

const TRACKS: Array<{ key: LabTrack; label: string; tip: string }> = [
  {
    key: 'cross',
    label: 'Cross (≤8 bước)',
    tip: 'Lập kế hoạch toàn bộ 4 cạnh Cross trong 15s quan sát, nhắm tối đa 8 bước và đưa xuống mặt D.',
  },
  {
    key: 'f2l',
    label: 'F2L Back-Slot',
    tip: 'Ưu tiên giải 2 khe sau (BL/BR) trước để giải phóng tầm nhìn cho 2 khe trước, hạn chế xoay cube (y/y\').',
  },
  {
    key: 'oll',
    label: 'OLL Drill',
    tip: 'Nhận diện nhanh 2 mặt (2-sided recognition) và thực thi không ngắt quãng.',
  },
  {
    key: 'pll',
    label: 'PLL Drill',
    tip: 'Luyện nhận diện khối 2x1 / headlights và dự đoán luôn AUF cuối cùng.',
  },
  {
    key: 'zbll',
    label: 'ZBLL Drill',
    tip: 'Nhận diện tập OCLL + hoán vị góc (CP) + cạnh (EP) để kết liễu tầng cuối trong 1 công thức.',
  },
];

export function CfopLabPanel({ hapticEnabled }: CfopLabPanelProps) {
  const t = useTheme();
  const [track, setTrack] = useState<LabTrack>('cross');
  const [seed, setSeed] = useState(0);
  const [showAlg, setShowAlg] = useState(false);
  const [recentMs, setRecentMs] = useState<number[]>([]);

  const drill = useMemo(() => {
    void seed;
    if (track === 'cross') {
      const scr = generateScramble3x3();
      return {
        title: 'Cross Inspection Drill',
        setup: scr,
        algorithm: 'Tự tìm lời giải Cross ≤ 8 bước (ưu tiên giải xuống mặt D)',
        showNet: true,
      };
    }
    const groups = CFOP_HANDBOOK[track];
    const all = groups.flatMap((g) => g.cases);
    const chosen = all[Math.floor(Math.random() * all.length)] ?? all[0];
    const setup = buildSingleCaseSetupScramble(chosen.algorithm);
    return {
      title: `${track.toUpperCase()} · ${chosen.label}`,
      setup,
      algorithm: chosen.algorithm,
      showNet: false,
    };
  }, [track, seed]);

  const timer = useMobileWcaTimer({
    inspectionEnabled: track === 'cross',
    hapticEnabled,
    onFinish: (rawMs) => {
      setRecentMs((prev) => [rawMs, ...prev].slice(0, 12));
      setShowAlg(false);
      setSeed((s) => s + 1);
    },
  });

  const activeTrackMeta = TRACKS.find((x) => x.key === track) ?? TRACKS[0];
  const avgMs =
    recentMs.length > 0
      ? Math.round(recentMs.reduce((a, b) => a + b, 0) / recentMs.length)
      : null;

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {/* Track Picker */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
        {TRACKS.map((item) => {
          const active = track === item.key;
          return (
            <Pressable
              key={item.key}
              style={[
                styles.trackPill,
                {
                  backgroundColor: active ? t.blue : t.surface,
                  borderColor: active ? t.blue : t.border,
                },
              ]}
              onPress={() => {
                setTrack(item.key);
                setShowAlg(false);
                setRecentMs([]);
              }}
            >
              <Text
                style={[
                  styles.trackText,
                  { color: active ? (t.mode === 'dark' ? '#000' : '#fff') : t.ink },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Best Practice Tip */}
      <View style={[styles.tipCard, { backgroundColor: t.blueSoft, borderColor: t.border }]}>
        <FlaskConical size={16} color={t.blue} />
        <Text style={[styles.tipText, { color: t.ink }]}>{activeTrackMeta.tip}</Text>
      </View>

      {/* Drill Setup Card */}
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.rowBetween}>
          <Text style={[styles.drillTitle, { color: t.ink }]}>{drill.title}</Text>
          <Pressable
            style={[styles.smallBtn, { backgroundColor: t.segmentBg }]}
            onPress={() => {
              setShowAlg(false);
              setSeed((s) => s + 1);
            }}
          >
            <Shuffle size={13} color={t.ink} />
            <Text style={{ fontSize: 11, fontWeight: '800', color: t.ink }}>Đổi trường hợp</Text>
          </Pressable>
        </View>

        <Text style={[styles.setupText, { fontFamily: t.mono, color: t.ink }]}>{drill.setup}</Text>

        {drill.showNet && (
          <View style={{ alignItems: 'center', marginTop: 4 }}>
            <CubeNet2D scramble={drill.setup} stickerSize={10} />
          </View>
        )}

        <Pressable
          style={[styles.algToggle, { backgroundColor: t.bg, borderColor: t.border }]}
          onPress={() => setShowAlg((v) => !v)}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.blue }}>
            {showAlg ? 'Ẩn gợi ý công thức' : 'Hiện công thức chuẩn'}
          </Text>
          {showAlg && (
            <Text style={{ fontFamily: t.mono, fontSize: 13, fontWeight: '800', color: t.ink, marginTop: 6 }}>
              {drill.algorithm}
            </Text>
          )}
        </Pressable>
      </View>

      {/* Drill Timer */}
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
                    : timer.phase === 'inspecting'
                      ? t.orange
                      : t.ink,
            },
          ]}
        >
          {timer.phase === 'inspecting' ? `${timer.inspectionLeft}` : formatMs(timer.elapsedMs)}
        </Text>
        <Text style={{ fontSize: 11.5, fontWeight: '600', color: t.muted, marginTop: 6 }}>
          {track === 'cross'
            ? 'Chạm để quan sát 15s · Giữ 0.3s để bấm giờ Cross'
            : 'Nhấn giữ 0.3s → thả để bấm giờ trường hợp đang luyện'}
        </Text>
      </Pressable>

      {/* Recent times */}
      {recentMs.length > 0 && (
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <CheckCircle2 size={14} color={t.green} />
              <Text style={{ fontSize: 11, fontWeight: '800', color: t.muted }}>
                PHIÊN LAB ({recentMs.length} LẦN)
              </Text>
            </View>
            <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: '900', color: t.blue }}>
              Avg {avgMs ? formatMs(avgMs) : '—'}
            </Text>
          </View>
          <View style={styles.timesWrap}>
            {recentMs.map((ms, idx) => (
              <View
                key={idx}
                style={[styles.timeChip, { backgroundColor: t.bg, borderColor: t.border }]}
              >
                <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: '800', color: t.ink }}>
                  {formatMs(ms)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  trackRow: { gap: 8, paddingVertical: 2 },
  trackPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  trackText: { fontSize: 12, fontWeight: '800' },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  tipText: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  drillTitle: { fontSize: 14, fontWeight: '900' },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  setupText: { fontSize: 14.5, fontWeight: '800', textAlign: 'center', lineHeight: 22 },
  algToggle: { borderWidth: 1, borderRadius: 12, padding: 10, alignItems: 'center' },
  timerPad: {
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 30,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerText: { fontSize: 52, fontWeight: '900' },
  timesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  timeChip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5 },
});
