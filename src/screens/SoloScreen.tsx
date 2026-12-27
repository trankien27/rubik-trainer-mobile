import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RotateCw, Swords } from 'lucide-react-native';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { formatMs, generateScramble3x3 } from '../lib/cubeEngine';
import { SP } from '../theme/stackmatPure';

interface SoloScreenProps {
  hapticEnabled: boolean;
}

export function SoloScreen({ hapticEnabled }: SoloScreenProps) {
  const [mode, setMode] = useState<'local' | 'online'>('local');
  const [scramble, setScramble] = useState(() => generateScramble3x3());
  const [roomInput, setRoomInput] = useState('');
  const [activeRoom, setActiveRoom] = useState<string | null>(null);

  // Local 1v1 state
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [p1Ms, setP1Ms] = useState<number | null>(null);
  const [p2Ms, setP2Ms] = useState<number | null>(null);

  const p1Timer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    onFinish: (ms) => {
      setP1Ms(ms);
      if (p2Ms !== null) {
        if (ms < p2Ms) setP1Score((s) => s + 1);
        else if (p2Ms < ms) setP2Score((s) => s + 1);
      }
    },
  });

  const p2Timer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    onFinish: (ms) => {
      setP2Ms(ms);
      if (p1Ms !== null) {
        if (ms < p1Ms) setP2Score((s) => s + 1);
        else if (p1Ms < ms) setP1Score((s) => s + 1);
      }
    },
  });

  const nextLocalRound = () => {
    setP1Ms(null);
    setP2Ms(null);
    setScramble(generateScramble3x3());
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.topBar}>
        <Text style={styles.title}>Solo 1v1</Text>
        <View style={styles.seg}>
          <Pressable
            style={[styles.segBtn, mode === 'local' && styles.segActive]}
            onPress={() => setMode('local')}
          >
            <Text style={[styles.segText, mode === 'local' && styles.segTextActive]}>
              Local (1 máy)
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, mode === 'online' && styles.segActive]}
            onPress={() => setMode('online')}
          >
            <Text style={[styles.segText, mode === 'online' && styles.segTextActive]}>
              Online 1v1
            </Text>
          </Pressable>
        </View>
      </View>

      {mode === 'local' ? (
        <View style={styles.splitWrap}>
          {/* Player 2 (Rotated 180 deg) */}
          <Pressable
            style={[styles.half, styles.halfTop]}
            onPressIn={p2Timer.handlePressIn}
            onPressOut={p2Timer.handlePressOut}
          >
            <View style={[styles.playerBadge, { backgroundColor: SP.orangeSoft, borderColor: SP.orangeBorder }]}>
              <Text style={[styles.playerBadgeText, { color: SP.orange }]}>ĐỐI THỦ · P2</Text>
            </View>
            <Text
              style={[
                styles.splitTime,
                p2Timer.phase === 'holding' && { color: SP.red },
                p2Timer.phase === 'ready' && { color: SP.green },
              ]}
            >
              {p2Timer.phase === 'running'
                ? formatMs(p2Timer.elapsedMs)
                : p2Ms !== null
                  ? formatMs(p2Ms)
                  : '0.00'}
            </Text>
            <Text style={styles.splitHint}>Nhấn giữ 0.3s để bấm giờ</Text>
          </Pressable>

          {/* Center Scramble & Score Bar */}
          <View style={styles.midBar}>
            <View style={styles.scoreBox}>
              <Text style={styles.scoreText}>
                {p1Score} - {p2Score}
              </Text>
            </View>
            <Text style={styles.midScramble} numberOfLines={2}>
              {scramble}
            </Text>
            <Pressable style={styles.midRefresh} onPress={nextLocalRound}>
              <RotateCw size={15} color="#38bdf8" />
            </Pressable>
          </View>

          {/* Player 1 (Bottom) */}
          <Pressable
            style={[styles.half, styles.halfBot]}
            onPressIn={p1Timer.handlePressIn}
            onPressOut={p1Timer.handlePressOut}
          >
            <View style={[styles.playerBadge, { backgroundColor: SP.blueSoft, borderColor: SP.blue }]}>
              <Text style={[styles.playerBadgeText, { color: SP.blue }]}>BẠN · P1</Text>
            </View>
            <Text
              style={[
                styles.splitTime,
                p1Timer.phase === 'holding' && { color: SP.red },
                p1Timer.phase === 'ready' && { color: SP.green },
              ]}
            >
              {p1Timer.phase === 'running'
                ? formatMs(p1Timer.elapsedMs)
                : p1Ms !== null
                  ? formatMs(p1Ms)
                  : '0.00'}
            </Text>
            <Text style={styles.splitHint}>Nhấn giữ 0.3s để bấm giờ</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.onlineWrap}>
          <View style={styles.onlineCard}>
            <Swords size={28} color={SP.blue} />
            <Text style={styles.onlineTitle}>Phòng đấu Online 1v1</Text>
            <Text style={styles.onlineSub}>
              Tạo phòng mới hoặc nhập mã phòng từ bạn bè (kết nối SignalR `/hubs/solo` tới backend RubikTrainer).
            </Text>

            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                const code = `RT${Math.floor(1000 + Math.random() * 9000)}`;
                setActiveRoom(code);
                Alert.alert('Đã tạo phòng', `Mã phòng: ${code}\nChia sẻ mã này để bạn bè tham gia.`);
              }}
            >
              <Text style={styles.primaryBtnText}>Tạo phòng mới (Bo5)</Text>
            </Pressable>

            <View style={styles.joinRow}>
              <TextInput
                style={styles.input}
                placeholder="Nhập mã phòng (VD: RT4821)"
                placeholderTextColor={SP.muted}
                autoCapitalize="characters"
                value={roomInput}
                onChangeText={setRoomInput}
              />
              <Pressable
                style={styles.joinBtn}
                onPress={() => {
                  const code = roomInput.trim().toUpperCase();
                  if (!code) return;
                  setActiveRoom(code);
                  Alert.alert('Vào phòng', `Đang kết nối phòng ${code}...`);
                }}
              >
                <Text style={styles.joinBtnText}>Vào</Text>
              </Pressable>
            </View>

            {activeRoom ? (
              <View style={styles.roomStatus}>
                <Text style={styles.roomStatusText}>
                  Phòng hiện tại: <Text style={{ fontFamily: SP.mono }}>{activeRoom}</Text> · Đang chờ đối thủ
                </Text>
              </View>
            ) : null}
          </View>
        </View>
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
    paddingBottom: 10,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '900', color: SP.ink },
  seg: {
    flexDirection: 'row',
    backgroundColor: SP.segmentBg,
    borderRadius: 12,
    padding: 3,
  },
  segBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
  },
  segActive: { backgroundColor: SP.surface },
  segText: { fontSize: 11.5, fontWeight: '700', color: SP.muted },
  segTextActive: { color: SP.ink },
  splitWrap: {
    flex: 1,
    marginHorizontal: 14,
    marginBottom: 8,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: SP.borderStrong,
  },
  half: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  halfTop: { backgroundColor: '#fff7ed', transform: [{ rotate: '180deg' }] },
  halfBot: { backgroundColor: '#eff6ff' },
  playerBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 8,
  },
  playerBadgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  splitTime: { fontFamily: SP.mono, fontSize: 50, fontWeight: '800', color: SP.ink },
  splitHint: { fontSize: 11, fontWeight: '600', color: SP.muted, marginTop: 4 },
  midBar: {
    backgroundColor: SP.ink,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scoreBox: {
    backgroundColor: '#262932',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scoreText: { fontFamily: SP.mono, fontSize: 13, fontWeight: '900', color: '#fff' },
  midScramble: {
    flex: 1,
    fontFamily: SP.mono,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#f4f4f6',
    textAlign: 'center',
    lineHeight: 18,
  },
  midRefresh: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#1f232c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineWrap: { flex: 1, paddingHorizontal: 14, justifyContent: 'center' },
  onlineCard: {
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
  },
  onlineTitle: { fontSize: 17, fontWeight: '800', color: SP.ink, marginTop: 10 },
  onlineSub: {
    fontSize: 13,
    lineHeight: 19,
    color: SP.muted,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
  },
  primaryBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: SP.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '800', color: '#ffffff' },
  joinRow: { flexDirection: 'row', gap: 8, width: '100%' },
  input: {
    flex: 1,
    minHeight: 44,
    backgroundColor: SP.bg,
    borderWidth: 1,
    borderColor: SP.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontFamily: SP.mono,
    fontSize: 13,
    color: SP.ink,
  },
  joinBtn: {
    minWidth: 68,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: SP.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinBtnText: { fontSize: 13.5, fontWeight: '800', color: '#ffffff' },
  roomStatus: {
    marginTop: 14,
    backgroundColor: SP.greenSoft,
    borderWidth: 1,
    borderColor: SP.greenBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '100%',
  },
  roomStatusText: { fontSize: 12, fontWeight: '700', color: SP.green, textAlign: 'center' },
});
