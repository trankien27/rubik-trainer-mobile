import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { LogOut, RotateCw, Swords } from 'lucide-react-native';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { API_BASE_URL, ensureFreshAccessToken } from '../lib/api';
import { formatMs, generateScramble3x3 } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';
import type { SoloRoomSnapshot } from '../types/api';

interface SoloScreenProps {
  currentUserId: string | null;
  hapticEnabled: boolean;
  onOpenLogin: () => void;
}

export function SoloScreen({ currentUserId, hapticEnabled, onOpenLogin }: SoloScreenProps) {
  const t = useTheme();
  const [mode, setMode] = useState<'local' | 'online'>('local');
  const [scramble, setScramble] = useState(() => generateScramble3x3());

  // Local 1v1 state
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [p1Ms, setP1Ms] = useState<number | null>(null);
  const [p2Ms, setP2Ms] = useState<number | null>(null);

  // Online SignalR Solo 1v1 state
  const [roomInput, setRoomInput] = useState('');
  const [format, setFormat] = useState<'BO5' | 'AO5'>('BO5');
  const [connecting, setConnecting] = useState(false);
  const [room, setRoom] = useState<SoloRoomSnapshot | null>(null);
  const hubRef = useRef<HubConnection | null>(null);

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

  const meInRoom =
    room && currentUserId
      ? room.player1.userId === currentUserId
        ? room.player1
        : room.player2?.userId === currentUserId
          ? room.player2
          : null
      : null;

  const opponentInRoom =
    room && currentUserId
      ? room.player1.userId === currentUserId
        ? room.player2
        : room.player1
      : null;

  const onlineTimer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    disabled:
      !room ||
      room.status !== 'IN_PROGRESS' ||
      Boolean(meInRoom?.submittedCurrentRound),
    onFinish: async (rawMs, penalty) => {
      if (!room || !hubRef.current) return;
      try {
        await hubRef.current.invoke('SubmitSolve', room.roomCode, rawMs, penalty);
      } catch (err) {
        Alert.alert('Lỗi gửi kết quả', err instanceof Error ? err.message : 'Thử lại sau.');
      }
    },
  });

  useEffect(() => {
    return () => {
      if (hubRef.current) {
        hubRef.current.stop().catch(() => {});
        hubRef.current = null;
      }
    };
  }, []);

  const ensureHub = async (): Promise<HubConnection> => {
    if (hubRef.current && hubRef.current.state === 'Connected') {
      return hubRef.current;
    }
    const token = await ensureFreshAccessToken();
    if (!token) {
      throw new Error('Cần đăng nhập tài khoản RubikTrainer để đấu Online 1v1.');
    }
    const conn = new HubConnectionBuilder()
      .withUrl(`${API_BASE_URL}/hubs/solo`, {
        accessTokenFactory: () => ensureFreshAccessToken(),
      })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    conn.on('RoomStateUpdated', (snapshot: SoloRoomSnapshot) => {
      setRoom(snapshot);
    });

    await conn.start();
    hubRef.current = conn;
    return conn;
  };

  const handleCreateRoom = async () => {
    if (!currentUserId) {
      Alert.alert('Cần đăng nhập', 'Đăng nhập tài khoản để tạo phòng Online 1v1.', [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Đăng nhập', onPress: onOpenLogin },
      ]);
      return;
    }
    setConnecting(true);
    try {
      const conn = await ensureHub();
      const snapshot = (await conn.invoke('CreateRoom', format)) as SoloRoomSnapshot;
      setRoom(snapshot);
    } catch (err) {
      Alert.alert('Không thể tạo phòng', err instanceof Error ? err.message : 'Lỗi kết nối SignalR.');
    } finally {
      setConnecting(false);
    }
  };

  const handleJoinRoom = async () => {
    const code = roomInput.trim().toUpperCase();
    if (!code) return;
    if (!currentUserId) {
      Alert.alert('Cần đăng nhập', 'Đăng nhập tài khoản để vào phòng Online 1v1.', [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Đăng nhập', onPress: onOpenLogin },
      ]);
      return;
    }
    setConnecting(true);
    try {
      const conn = await ensureHub();
      const snapshot = (await conn.invoke('JoinRoom', code)) as SoloRoomSnapshot;
      setRoom(snapshot);
    } catch (err) {
      Alert.alert('Không thể vào phòng', err instanceof Error ? err.message : 'Mã phòng không tồn tại.');
    } finally {
      setConnecting(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (room && hubRef.current) {
      try {
        await hubRef.current.invoke('LeaveRoom', room.roomCode);
      } catch {}
    }
    setRoom(null);
  };

  const nextLocalRound = () => {
    setP1Ms(null);
    setP2Ms(null);
    setScramble(generateScramble3x3());
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.topBar}>
        <Text style={[styles.title, { color: t.ink }]}>Solo 1v1</Text>
        <View style={[styles.seg, { backgroundColor: t.segmentBg }]}>
          <Pressable
            style={[styles.segBtn, mode === 'local' && { backgroundColor: t.surface }]}
            onPress={() => setMode('local')}
          >
            <Text style={[styles.segText, { color: mode === 'local' ? t.ink : t.muted }]}>
              Local (1 máy)
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, mode === 'online' && { backgroundColor: t.surface }]}
            onPress={() => setMode('online')}
          >
            <Text style={[styles.segText, { color: mode === 'online' ? t.ink : t.muted }]}>
              Online 1v1
            </Text>
          </Pressable>
        </View>
      </View>

      {mode === 'local' ? (
        <View style={[styles.splitWrap, { borderColor: t.borderStrong }]}>
          <Pressable
            style={[styles.half, { backgroundColor: t.orangeSoft, transform: [{ rotate: '180deg' }] }]}
            onPressIn={p2Timer.handlePressIn}
            onPressOut={p2Timer.handlePressOut}
          >
            <View style={[styles.playerBadge, { backgroundColor: t.surface, borderColor: t.orangeBorder }]}>
              <Text style={[styles.playerBadgeText, { color: t.orange }]}>ĐỐI THỦ · P2</Text>
            </View>
            <Text
              style={[
                styles.splitTime,
                {
                  fontFamily: t.mono,
                  color:
                    p2Timer.phase === 'holding'
                      ? t.red
                      : p2Timer.phase === 'ready'
                        ? t.green
                        : t.ink,
                },
              ]}
            >
              {p2Timer.phase === 'running'
                ? formatMs(p2Timer.elapsedMs)
                : p2Ms !== null
                  ? formatMs(p2Ms)
                  : '0.00'}
            </Text>
            <Text style={[styles.splitHint, { color: t.muted }]}>Nhấn giữ 0.3s để bấm giờ</Text>
          </Pressable>

          <View style={styles.midBar}>
            <View style={styles.scoreBox}>
              <Text style={[styles.scoreText, { fontFamily: t.mono }]}>
                {p1Score} - {p2Score}
              </Text>
            </View>
            <Text style={[styles.midScramble, { fontFamily: t.mono }]} numberOfLines={2}>
              {scramble}
            </Text>
            <Pressable style={styles.midRefresh} onPress={nextLocalRound}>
              <RotateCw size={15} color="#38bdf8" />
            </Pressable>
          </View>

          <Pressable
            style={[styles.half, { backgroundColor: t.blueSoft }]}
            onPressIn={p1Timer.handlePressIn}
            onPressOut={p1Timer.handlePressOut}
          >
            <View style={[styles.playerBadge, { backgroundColor: t.surface, borderColor: t.blue }]}>
              <Text style={[styles.playerBadgeText, { color: t.blue }]}>BẠN · P1</Text>
            </View>
            <Text
              style={[
                styles.splitTime,
                {
                  fontFamily: t.mono,
                  color:
                    p1Timer.phase === 'holding'
                      ? t.red
                      : p1Timer.phase === 'ready'
                        ? t.green
                        : t.ink,
                },
              ]}
            >
              {p1Timer.phase === 'running'
                ? formatMs(p1Timer.elapsedMs)
                : p1Ms !== null
                  ? formatMs(p1Ms)
                  : '0.00'}
            </Text>
            <Text style={[styles.splitHint, { color: t.muted }]}>Nhấn giữ 0.3s để bấm giờ</Text>
          </Pressable>
        </View>
      ) : room ? (
        <View style={styles.roomActiveWrap}>
          {/* Room Header */}
          <View style={[styles.roomBar, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View>
              <Text style={{ fontSize: 10, fontWeight: '800', color: t.muted }}>
                MÃ PHÒNG · {room.format} · VÁN #{room.currentRound}
              </Text>
              <Text style={{ fontFamily: t.mono, fontSize: 18, fontWeight: '900', color: t.blue }}>
                {room.roomCode}
              </Text>
            </View>
            <Pressable
              style={[styles.leaveBtn, { backgroundColor: t.redSoft }]}
              onPress={() => void handleLeaveRoom()}
            >
              <LogOut size={15} color={t.red} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: t.red }}>Rời phòng</Text>
            </Pressable>
          </View>

          {/* Players Scoreboard */}
          <View style={styles.vsRow}>
            <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: t.blue }]}>
              <Text style={[styles.vsName, { color: t.ink }]} numberOfLines={1}>
                {meInRoom?.displayName || room.player1.displayName}
              </Text>
              <Text style={[styles.vsScore, { fontFamily: t.mono, color: t.blue }]}>
                {meInRoom?.score ?? room.player1.score}
              </Text>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.muted }}>
                {meInRoom?.submittedCurrentRound ? 'Đã xong ✓' : meInRoom?.status || 'READY'}
              </Text>
            </View>

            <Text style={{ fontFamily: t.mono, fontWeight: '900', fontSize: 16, color: t.muted }}>
              VS
            </Text>

            <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[styles.vsName, { color: t.ink }]} numberOfLines={1}>
                {opponentInRoom ? opponentInRoom.displayName : 'Đang chờ...'}
              </Text>
              <Text style={[styles.vsScore, { fontFamily: t.mono, color: t.ink }]}>
                {opponentInRoom ? opponentInRoom.score : '—'}
              </Text>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.muted }}>
                {opponentInRoom
                  ? opponentInRoom.submittedCurrentRound
                    ? 'Đã xong ✓'
                    : opponentInRoom.status
                  : 'Chia sẻ mã phòng'}
              </Text>
            </View>
          </View>

          {/* Shared Scramble */}
          <View style={[styles.scrBox, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={{ fontFamily: t.mono, fontSize: 15, fontWeight: '700', color: t.ink, textAlign: 'center', lineHeight: 23 }}>
              {room.currentScramble || 'Đang chờ bắt đầu...'}
            </Text>
          </View>

          {/* Live Online Timer Pad */}
          <Pressable
            style={[styles.onlinePad, { backgroundColor: t.surface, borderColor: t.border }]}
            onPressIn={() => {
              if (room.status === 'IN_PROGRESS' && hubRef.current) {
                hubRef.current.invoke('UpdateStatus', room.roomCode, 'SOLVING').catch(() => {});
              }
              onlineTimer.handlePressIn();
            }}
            onPressOut={onlineTimer.handlePressOut}
          >
            <Text
              style={[
                styles.splitTime,
                {
                  fontFamily: t.mono,
                  fontSize: 60,
                  color:
                    onlineTimer.phase === 'holding'
                      ? t.red
                      : onlineTimer.phase === 'ready'
                        ? t.green
                        : t.ink,
                },
              ]}
            >
              {room.status === 'FINISHED'
                ? room.winnerId === currentUserId
                  ? 'THẮNG!'
                  : 'XONG'
                : onlineTimer.phase === 'running'
                  ? formatMs(onlineTimer.elapsedMs)
                  : formatMs(onlineTimer.elapsedMs || 0)}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginTop: 8 }}>
              {room.status === 'WAITING'
                ? 'Đang chờ đối thủ vào phòng (hỗ trợ đấu chéo với bản Web)...'
                : room.status === 'FINISHED'
                  ? 'Trận đấu đã kết thúc!'
                  : meInRoom?.submittedCurrentRound
                    ? 'Đã gửi kết quả · Đang chờ đối thủ hoàn thành...'
                    : 'Nhấn giữ 0.3s → thả để bắt đầu ván đấu'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.onlineWrap}>
          <View style={[styles.onlineCard, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Swords size={28} color={t.blue} />
            <Text style={[styles.onlineTitle, { color: t.ink }]}>Phòng đấu Online 1v1</Text>
            <Text style={[styles.onlineSub, { color: t.muted }]}>
              Kết nối real-time SignalR tới máy chủ RubikTrainer — đấu trực tiếp giữa điện thoại và trình duyệt Web!
            </Text>

            <View style={[styles.seg, { backgroundColor: t.segmentBg, width: '100%', marginBottom: 12 }]}>
              {(['BO5', 'AO5'] as const).map((f) => (
                <Pressable
                  key={f}
                  style={[styles.segBtn, { flex: 1, alignItems: 'center' }, format === f && { backgroundColor: t.surface }]}
                  onPress={() => setFormat(f)}
                >
                  <Text style={[styles.segText, { color: format === f ? t.ink : t.muted }]}>
                    {f === 'BO5' ? 'Best of 5' : 'WCA Ao5'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={[styles.primaryBtn, { backgroundColor: t.blue }]}
              onPress={() => void handleCreateRoom()}
              disabled={connecting}
            >
              {connecting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={[styles.primaryBtnText, { color: t.mode === 'dark' ? '#000' : '#fff' }]}>
                  Tạo phòng mới ({format})
                </Text>
              )}
            </Pressable>

            <View style={styles.joinRow}>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink, fontFamily: t.mono },
                ]}
                placeholder="Nhập mã phòng (VD: AB12CD)"
                placeholderTextColor={t.muted}
                autoCapitalize="characters"
                value={roomInput}
                onChangeText={setRoomInput}
              />
              <Pressable
                style={[styles.joinBtn, { backgroundColor: t.ink }]}
                onPress={() => void handleJoinRoom()}
                disabled={connecting}
              >
                <Text style={[styles.joinBtnText, { color: t.bg }]}>Vào</Text>
              </Pressable>
            </View>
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
  title: { fontSize: 18, fontWeight: '900' },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 9 },
  segText: { fontSize: 11.5, fontWeight: '700' },
  splitWrap: {
    flex: 1,
    marginHorizontal: 14,
    marginBottom: 8,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
  },
  half: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  playerBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, marginBottom: 8 },
  playerBadgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  splitTime: { fontSize: 50, fontWeight: '800' },
  splitHint: { fontSize: 11, fontWeight: '600', marginTop: 4 },
  midBar: {
    backgroundColor: '#111214',
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scoreBox: { backgroundColor: '#262932', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  scoreText: { fontSize: 13, fontWeight: '900', color: '#fff' },
  midScramble: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#f4f4f6', textAlign: 'center', lineHeight: 18 },
  midRefresh: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#1f232c', alignItems: 'center', justifyContent: 'center' },
  onlineWrap: { flex: 1, paddingHorizontal: 14, justifyContent: 'center' },
  onlineCard: { borderWidth: 1, borderRadius: 20, padding: 20, alignItems: 'center' },
  onlineTitle: { fontSize: 17, fontWeight: '800', marginTop: 10 },
  onlineSub: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6, marginBottom: 14 },
  primaryBtn: { width: '100%', minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  primaryBtnText: { fontSize: 14, fontWeight: '800' },
  joinRow: { flexDirection: 'row', gap: 8, width: '100%' },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 13 },
  joinBtn: { minWidth: 68, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  joinBtnText: { fontSize: 13.5, fontWeight: '800' },
  roomActiveWrap: { flex: 1, paddingHorizontal: 14, paddingBottom: 8, gap: 10 },
  roomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  leaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    minHeight: 34,
    borderRadius: 999,
  },
  vsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vsCard: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 12, alignItems: 'center' },
  vsName: { fontSize: 13, fontWeight: '800' },
  vsScore: { fontSize: 28, fontWeight: '900', marginVertical: 2 },
  scrBox: { borderWidth: 1, borderRadius: 16, padding: 12 },
  onlinePad: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
