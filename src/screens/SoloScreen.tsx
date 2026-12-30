import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  LogOut,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Swords,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useRealtime } from '../contexts/RealtimeContext';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { api } from '../lib/api';
import { formatMs, generateScramble3x3 } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';
import type {
  FriendItemDto,
  SoloChatMessage,
  SoloRoomSnapshot,
  SolvePenalty,
  UserSearchItemDto,
} from '../types/api';

const STICKER_PACK = [
  '🔥 Gắt quá!',
  '👏 GG WP!',
  '😱 Sub-10!',
  '💀 DNF rồi!',
  '⚡ Siêu tốc!',
  '😂 Hú hồn!',
  '🧊 Cháy tay!',
  '🤝 Đấu lại!',
  '🏆 Quá đỉnh!',
  '😎 Ez game!',
  '🤯 Scramble ảo!',
  '💪 Cố lên!',
] as const;

const EMOJI_ROW = ['😀', '😂', '😎', '🤯', '😱', '💀', '🔥', '⚡', '🏆', '👏', '🤝', '💪'] as const;

interface SoloScreenProps {
  currentUserId: string | null;
  hapticEnabled: boolean;
  onOpenLogin: () => void;
}

export function SoloScreen({ currentUserId, hapticEnabled, onOpenLogin }: SoloScreenProps) {
  const t = useTheme();
  const {
    connection,
    connectionState,
    connected,
    reconnectNow,
    friendsOverview,
    refreshFriends,
    pendingAutoJoinCode,
    consumeAutoJoinCode,
  } = useRealtime();

  const [mode, setMode] = useState<'local' | 'online'>(() => (currentUserId ? 'online' : 'local'));
  const [scramble, setScramble] = useState(() => generateScramble3x3());

  // Local 1v1 state
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [p1Ms, setP1Ms] = useState<number | null>(null);
  const [p2Ms, setP2Ms] = useState<number | null>(null);

  // Online SignalR Solo 1v1 state
  const [roomInput, setRoomInput] = useState('');
  const [format, setFormat] = useState<'FIRST_TO_5' | 'BO5' | 'AO5'>('BO5');
  const [rematchFormat, setRematchFormat] = useState<'FIRST_TO_5' | 'BO5' | 'AO5'>('BO5');
  const [connecting, setConnecting] = useState(false);
  const [room, setRoom] = useState<SoloRoomSnapshot | null>(null);
  const [oppDisconnectedSec, setOppDisconnectedSec] = useState<number | null>(null);
  const [pendingSolve, setPendingSolve] = useState<{
    roomCode: string;
    rawMs: number;
    penalty: SolvePenalty;
  } | null>(null);

  const chatOpenRef = useRef(false);
  const roomRef = useRef<SoloRoomSnapshot | null>(null);
  const pendingSolveRef = useRef<{ roomCode: string; rawMs: number; penalty: SolvePenalty } | null>(
    null
  );
  roomRef.current = room;
  pendingSolveRef.current = pendingSolve;

  // Chat & Sticker state
  const [chatMessages, setChatMessages] = useState<SoloChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatText, setChatText] = useState('');
  const [showStickers, setShowStickers] = useState(false);
  const [floatingReaction, setFloatingReaction] = useState<string | null>(null);

  // Friends & Invites state
  const [friendsTab, setFriendsTab] = useState<'friends' | 'requests' | 'search'>('friends');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchItemDto[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});

  chatOpenRef.current = chatOpen;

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
      ? room.player1?.userId === currentUserId
        ? room.player1
        : room.player2?.userId === currentUserId
          ? room.player2
          : null
      : null;

  const opponentInRoom =
    room && currentUserId
      ? room.player1?.userId === currentUserId
        ? room.player2
        : room.player2?.userId === currentUserId
          ? room.player1
          : null
      : null;

  const lobbySpectators = room?.spectators ?? [];
  const isHost = Boolean(
    room &&
      currentUserId &&
      ((room.hostUserId && room.hostUserId.toLowerCase() === currentUserId.toLowerCase()) ||
        (!room.hostUserId && room.player1?.userId.toLowerCase() === currentUserId.toLowerCase()))
  );

  const onlineTimer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    disabled:
      !room ||
      room.status !== 'IN_PROGRESS' ||
      Boolean(meInRoom?.submittedCurrentRound),
    onFinish: async (rawMs, penalty) => {
      if (!room) return;
      if (!connection || !connected) {
        setPendingSolve({ roomCode: room.roomCode, rawMs, penalty });
        Alert.alert('Mạng chập chờn', 'Đã lưu tạm kết quả và sẽ tự động gửi khi nối lại!');
        return;
      }
      try {
        await connection.invoke('SubmitSolve', room.roomCode, rawMs, penalty);
        setPendingSolve(null);
      } catch (err) {
        setPendingSolve({ roomCode: room.roomCode, rawMs, penalty });
        Alert.alert('Lỗi gửi kết quả', err instanceof Error ? err.message : 'Đã lưu tạm để gửi lại.');
      }
    },
  });

  // Subscribe to room events on shared global SignalR connection
  useEffect(() => {
    if (!connection || !currentUserId) return;

    const onRoomStateUpdated = (snapshot: SoloRoomSnapshot) => {
      setRoom(snapshot);
      setRematchFormat(snapshot.format);
      if (snapshot.chatMessages) setChatMessages(snapshot.chatMessages);
      if (snapshot.status === 'IN_PROGRESS') setInvitedIds({});
      if (snapshot.status === 'FINISHED') setOppDisconnectedSec(null);
    };

    const onRoomChatMessage = (msg: SoloChatMessage) => {
      setChatMessages((prev) => {
        if (prev.some((x) => x.id === msg.id)) return prev;
        const filtered = prev.filter(
          (x) => !(x.id.startsWith('opt-') && x.senderId === msg.senderId && x.content === msg.content)
        );
        return [...filtered.slice(-99), msg];
      });
      if (
        !chatOpenRef.current &&
        msg.senderId.toLowerCase() !== currentUserId.toLowerCase()
      ) {
        setUnreadChat((c) => c + 1);
      }
    };

    const onRoomReaction = (_fromUserId: string, text: string) => {
      setFloatingReaction(text);
      setTimeout(() => setFloatingReaction((cur) => (cur === text ? null : cur)), 2400);
    };

    const onRoomInviteDeclined = (_roomCode: string, friendId: string, friendName: string) => {
      setInvitedIds((prev) => {
        const next = { ...prev };
        delete next[friendId];
        return next;
      });
      Alert.alert('Từ chối lời mời', `${friendName} đã từ chối lời mời vào phòng.`);
    };

    const onOpponentConnectionChanged = (
      otherUserId: string,
      isDisconnected: boolean,
      graceSeconds: number
    ) => {
      if (otherUserId.toLowerCase() === currentUserId.toLowerCase()) return;
      setOppDisconnectedSec(isDisconnected ? graceSeconds || 45 : null);
    };

    connection.on('RoomStateUpdated', onRoomStateUpdated);
    connection.on('RoomChatMessage', onRoomChatMessage);
    connection.on('RoomReaction', onRoomReaction);
    connection.on('RoomInviteDeclined', onRoomInviteDeclined);
    connection.on('OpponentConnectionChanged', onOpponentConnectionChanged);

    return () => {
      connection.off('RoomStateUpdated', onRoomStateUpdated);
      connection.off('RoomChatMessage', onRoomChatMessage);
      connection.off('RoomReaction', onRoomReaction);
      connection.off('RoomInviteDeclined', onRoomInviteDeclined);
      connection.off('OpponentConnectionChanged', onOpponentConnectionChanged);
    };
  }, [connection, currentUserId]);

  // Auto-rejoin active room & flush pending solve on reconnect
  useEffect(() => {
    if (!connected || !connection) return;
    const active = roomRef.current;
    if (active && active.status !== 'FINISHED') {
      connection
        .invoke<SoloRoomSnapshot>('JoinRoom', active.roomCode)
        .then(async (snap) => {
          setRoom(snap);
          if (snap.chatMessages) setChatMessages(snap.chatMessages);
          const pending = pendingSolveRef.current;
          if (pending && pending.roomCode === snap.roomCode) {
            try {
              await connection.invoke('SubmitSolve', pending.roomCode, pending.rawMs, pending.penalty);
            } catch {}
            setPendingSolve(null);
          }
        })
        .catch(() => {});
    }
  }, [connected, connection]);

  // Auto-join room from GlobalInviteBar
  useEffect(() => {
    if (!connected || !connection || !pendingAutoJoinCode) return;
    const code = consumeAutoJoinCode();
    if (!code) return;
    setMode('online');
    (async () => {
      try {
        if (roomRef.current) {
          await connection.invoke('LeaveRoom', roomRef.current.roomCode).catch(() => {});
        }
        const snapshot = (await connection.invoke('JoinRoom', code)) as SoloRoomSnapshot;
        setRoom(snapshot);
        setRematchFormat(snapshot.format);
        setChatMessages(snapshot.chatMessages ?? []);
        setUnreadChat(0);
      } catch (err) {
        Alert.alert('Không thể vào phòng', err instanceof Error ? err.message : 'Phòng đã đóng hoặc đủ người.');
      }
    })();
  }, [connected, connection, pendingAutoJoinCode, consumeAutoJoinCode]);

  useEffect(() => {
    if (friendsTab !== 'search') return;
    const q = searchQuery.trim();
    if (q.length < 1) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .searchUsers(q)
        .then(setSearchResults)
        .catch(() => setSearchResults([]));
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQuery, friendsTab]);

  const handleCreateRoom = async () => {
    if (!currentUserId) {
      Alert.alert('Cần đăng nhập', 'Đăng nhập tài khoản để tạo phòng Online 1v1.', [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Đăng nhập', onPress: onOpenLogin },
      ]);
      return;
    }
    if (!connection || !connected) {
      await reconnectNow();
      return;
    }
    setConnecting(true);
    try {
      const snapshot = (await connection.invoke('CreateRoom', format)) as SoloRoomSnapshot;
      setRoom(snapshot);
      setRematchFormat(snapshot.format);
      setChatMessages(snapshot.chatMessages ?? []);
      setUnreadChat(0);
    } catch (err) {
      Alert.alert('Không thể tạo phòng', err instanceof Error ? err.message : 'Lỗi kết nối SignalR.');
    } finally {
      setConnecting(false);
    }
  };

  const handleJoinRoom = async (overrideCode?: string) => {
    const code = (overrideCode ?? roomInput).trim().toUpperCase();
    if (!code) return;
    if (!currentUserId) {
      Alert.alert('Cần đăng nhập', 'Đăng nhập tài khoản để vào phòng Online 1v1.', [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Đăng nhập', onPress: onOpenLogin },
      ]);
      return;
    }
    if (!connection || !connected) {
      await reconnectNow();
      return;
    }
    setConnecting(true);
    try {
      const snapshot = (await connection.invoke('JoinRoom', code)) as SoloRoomSnapshot;
      setRoom(snapshot);
      setRematchFormat(snapshot.format);
      setChatMessages(snapshot.chatMessages ?? []);
      setUnreadChat(0);
    } catch (err) {
      Alert.alert('Không thể vào phòng', err instanceof Error ? err.message : 'Mã phòng không tồn tại.');
    } finally {
      setConnecting(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (room && connection) {
      try {
        await connection.invoke('LeaveRoom', room.roomCode);
      } catch {}
    }
    setRoom(null);
    setChatMessages([]);
    setUnreadChat(0);
    setInvitedIds({});
    setOppDisconnectedSec(null);
    setPendingSolve(null);
  };

  const handleSetReady = async (ready: boolean) => {
    if (!room || !connection) return;
    try {
      await connection.invoke('SetReady', room.roomCode, ready);
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xác nhận sẵn sàng.');
    }
  };

  const handleSwitchSlot = async (targetSlot: 'p1' | 'p2' | 'spectator') => {
    if (!room || !connection) return;
    try {
      await connection.invoke('SwitchSlot', room.roomCode, targetSlot);
    } catch (err) {
      Alert.alert('Không thể đổi vị trí', err instanceof Error ? err.message : 'Thử lại sau.');
    }
  };

  const handleSwapSides = async () => {
    if (!room || !connection) return;
    try {
      await connection.invoke('SwapSides', room.roomCode);
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể đổi bên.');
    }
  };

  const handleStartMatch = async () => {
    if (!room || !connection) return;
    try {
      await connection.invoke('StartMatch', room.roomCode);
    } catch (err) {
      Alert.alert('Chưa thể bắt đầu', err instanceof Error ? err.message : 'Thử lại sau.');
    }
  };

  const handleSendChat = async (content: string, kind: 'text' | 'sticker') => {
    const trimmed = content.trim();
    if (!trimmed || !room || !connection || !currentUserId) return;
    const optId = `opt-${Date.now()}`;
    const optimistic: SoloChatMessage = {
      id: optId,
      senderId: currentUserId,
      senderName: meInRoom?.displayName ?? 'Bạn',
      content: trimmed,
      kind,
      sentAtUtc: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev.slice(-99), optimistic]);
    if (kind === 'text') setChatText('');
    try {
      await connection.invoke('SendChatMessage', room.roomCode, trimmed, kind);
    } catch {
      setChatMessages((prev) => prev.filter((x) => x.id !== optId));
    }
  };

  const handleRequestRematch = async () => {
    if (!room || !connection) return;
    try {
      await connection.invoke('RequestRematch', room.roomCode, rematchFormat);
    } catch (err) {
      Alert.alert('Không thể đấu lại', err instanceof Error ? err.message : 'Thử lại sau.');
    }
  };

  const handleCancelRematch = async () => {
    if (!room || !connection) return;
    try {
      await connection.invoke('CancelRematch', room.roomCode);
    } catch {}
  };

  const handleInviteFriend = async (friend: FriendItemDto) => {
    if (!connection || !connected) {
      await reconnectNow();
      return;
    }
    try {
      let code = room?.roomCode;
      if (!code) {
        const snap = (await connection.invoke('CreateRoom', format)) as SoloRoomSnapshot;
        setRoom(snap);
        setRematchFormat(snap.format);
        setChatMessages(snap.chatMessages ?? []);
        code = snap.roomCode;
      }
      await connection.invoke('InviteFriendToRoom', code, friend.userId);
      setInvitedIds((prev) => ({ ...prev, [friend.userId]: true }));
      Alert.alert('Đã gửi lời mời', `Đã mời ${friend.displayName} vào phòng #${code}!`);
    } catch (err) {
      Alert.alert('Không thể mời', err instanceof Error ? err.message : 'Thử lại sau.');
    }
  };

  const handleAddFriendById = async (targetUserId: string) => {
    try {
      const res = await api.sendFriendRequest({ targetUserId });
      Alert.alert('Kết bạn', res.message);
      void refreshFriends();
      setSearchResults((prev) =>
        prev.map((u) =>
          u.userId === targetUserId
            ? { ...u, relationStatus: res.status === 'ACCEPTED' ? 'FRIEND' : 'PENDING_OUT' }
            : u
        )
      );
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể gửi lời mời.');
    }
  };

  const nextLocalRound = () => {
    setP1Ms(null);
    setP2Ms(null);
    setScramble(generateScramble3x3());
  };

  const readyUserIds = room?.readyUserIds ?? [];
  const myReady = Boolean(
    currentUserId && readyUserIds.some((id) => id.toLowerCase() === currentUserId.toLowerCase())
  );
  const oppReady = Boolean(
    opponentInRoom &&
      readyUserIds.some((id) => id.toLowerCase() === opponentInRoom.userId.toLowerCase())
  );
  const rematchVotes = room?.rematchVotes ?? [];
  const leftUserIds = room?.leftUserIds ?? [];
  const myRematchVoted = Boolean(
    currentUserId && rematchVotes.some((id) => id.toLowerCase() === currentUserId.toLowerCase())
  );
  const oppRematchVoted = Boolean(
    opponentInRoom &&
      rematchVotes.some((id) => id.toLowerCase() === opponentInRoom.userId.toLowerCase())
  );
  const opponentLeftRoom = Boolean(
    opponentInRoom &&
      leftUserIds.some((id) => id.toLowerCase() === opponentInRoom.userId.toLowerCase())
  );
  const onlineAvailableFriends = friendsOverview.friends.filter((f) => f.isOnline && !f.inRoom);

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

      {/* Connection Health & Opponent Disconnect Banners */}
      {mode === 'online' && currentUserId && connectionState !== 'connected' && (
        <View style={[styles.inviteBanner, { backgroundColor: t.orangeSoft, borderColor: t.orange }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <WifiOff size={15} color={t.orange} />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>
              {connectionState === 'reconnecting'
                ? 'Đang kết nối lại Realtime...'
                : 'Mất kết nối Realtime.'}
            </Text>
          </View>
          {connectionState === 'disconnected' && (
            <Pressable
              style={[styles.pillBtn, { backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }]}
              onPress={() => void reconnectNow()}
            >
              <RefreshCw size={12} color={t.ink} />
              <Text style={{ fontSize: 11, fontWeight: '800', color: t.ink }}>Thử lại</Text>
            </Pressable>
          )}
        </View>
      )}
      {oppDisconnectedSec !== null && room && room.status === 'IN_PROGRESS' && (
        <View style={[styles.inviteBanner, { backgroundColor: t.redSoft, borderColor: t.red }]}>
          <WifiOff size={15} color={t.red} />
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.red, flex: 1 }}>
            Đối thủ đang mất kết nối (chờ {oppDisconnectedSec}s để nối lại)...
          </Text>
        </View>
      )}
      {pendingSolve && (
        <View style={[styles.inviteBanner, { backgroundColor: t.blueSoft, borderColor: t.blue }]}>
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.blue, flex: 1 }}>
            ⏱ Đã lưu tạm kết quả ({formatMs(pendingSolve.rawMs)}) — tự gửi khi có mạng!
          </Text>
        </View>
      )}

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
                {(room.matchNumber ?? 1) > 1 ? `TRẬN #${room.matchNumber} · ` : ''}
                {room.format} · VÁN #{room.currentRound}
              </Text>
              <Text style={{ fontFamily: t.mono, fontSize: 18, fontWeight: '900', color: t.blue }}>
                {room.roomCode}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                style={[styles.chatBtn, { backgroundColor: t.blueSoft }]}
                onPress={() => {
                  setChatOpen(true);
                  setUnreadChat(0);
                }}
              >
                <MessageCircle size={15} color={t.blue} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: t.blue }}>Chat</Text>
                {unreadChat > 0 && (
                  <View style={[styles.badgeDot, { backgroundColor: t.red }]}>
                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#fff' }}>{unreadChat}</Text>
                  </View>
                )}
              </Pressable>
              <Pressable
                style={[styles.leaveBtn, { backgroundColor: t.redSoft }]}
                onPress={() => void handleLeaveRoom()}
              >
                <LogOut size={15} color={t.red} />
              </Pressable>
            </View>
          </View>

          {/* Floating sticker reaction */}
          {floatingReaction && (
            <View style={[styles.reactToast, { backgroundColor: t.orangeSoft, borderColor: t.orange }]}>
              <Text style={{ fontSize: 14, fontWeight: '900', color: t.ink }}>{floatingReaction}</Text>
            </View>
          )}

          {/* Players Scoreboard */}
          <View style={styles.vsRow}>
            <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: t.blue }]}>
              <Text style={[styles.vsName, { color: t.ink }]} numberOfLines={1}>
                {meInRoom?.displayName || room.player1?.displayName || 'Bên Xanh (P1)'}
              </Text>
              <Text style={[styles.vsScore, { fontFamily: t.mono, color: t.blue }]}>
                {meInRoom?.score ?? room.player1?.score ?? 0}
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

          {/* Waiting room quick online friend invite */}
          {room.status === 'WAITING' && onlineAvailableFriends.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40 }}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                {onlineAvailableFriends.slice(0, 8).map((f) => {
                  const invited = Boolean(invitedIds[f.userId]);
                  return (
                    <Pressable
                      key={f.userId}
                      disabled={invited}
                      onPress={() => void handleInviteFriend(f)}
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: invited ? t.greenSoft : t.surface,
                          borderWidth: 1,
                          borderColor: invited ? t.green : t.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: t.ink }}>
                        ● {f.displayName} {invited ? '✓' : '· Mời'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {/* Shared Scramble */}
          {room.status !== 'FINISHED' && (
            <View style={[styles.scrBox, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text
                style={{
                  fontFamily: t.mono,
                  fontSize: 14.5,
                  fontWeight: '700',
                  color: t.ink,
                  textAlign: 'center',
                  lineHeight: 22,
                }}
              >
                {room.currentScramble || 'Đang chờ bắt đầu...'}
              </Text>
            </View>
          )}

          {/* Custom Lobby Panel when in WAITING room */}
          {room.status === 'WAITING' ? (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ gap: 10, paddingBottom: 12 }}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.onlineCard, { backgroundColor: t.surface, borderColor: t.border, gap: 10 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <Text style={{ fontSize: 14, fontWeight: '900', color: t.ink }}>
                    Đội hình thi đấu (1v1)
                  </Text>
                  {isHost && (
                    <Pressable
                      style={[styles.pillBtn, { backgroundColor: t.segmentBg }]}
                      onPress={() => void handleSwapSides()}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>⇄ Đổi bên</Text>
                    </Pressable>
                  )}
                </View>

                <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                  {([
                    { key: 'p1' as const, label: 'Bên Xanh · P1', player: room.player1, accent: '#0071e3' },
                    { key: 'p2' as const, label: 'Bên Đỏ · P2', player: room.player2, accent: '#ef4444' },
                  ]).map((side) => {
                    const sideReady = Boolean(
                      side.player &&
                        readyUserIds.some((id) => id.toLowerCase() === side.player!.userId.toLowerCase())
                    );
                    if (!side.player) {
                      return (
                        <Pressable
                          key={side.key}
                          style={[
                            styles.vsCard,
                            {
                              backgroundColor: t.bg,
                              borderColor: side.accent,
                              borderStyle: 'dashed',
                              paddingVertical: 14,
                            },
                          ]}
                          onPress={() => void handleSwitchSlot(side.key)}
                        >
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: side.accent }}>
                            {side.label}
                          </Text>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink, marginTop: 4 }}>
                            + Nhấn để vào
                          </Text>
                        </Pressable>
                      );
                    }
                    return (
                      <View
                        key={side.key}
                        style={[
                          styles.vsCard,
                          {
                            backgroundColor: sideReady ? t.greenSoft : t.bg,
                            borderColor: sideReady ? t.green : side.accent,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: side.accent }}>
                          {side.label}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '900', color: t.ink, marginTop: 3 }} numberOfLines={1}>
                          {side.player.displayName}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: sideReady ? t.green : t.muted, marginTop: 2 }}>
                          {sideReady ? '✓ Sẵn sàng' : '○ Đang chờ'}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* Spectator Bench */}
                <View style={{ width: '100%', paddingTop: 6, borderTopWidth: 1, borderTopColor: t.border, gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>
                      Khán giả ({lobbySpectators.length})
                    </Text>
                    {meInRoom && (
                      <Pressable
                        style={[styles.pillBtn, { backgroundColor: t.segmentBg }]}
                        onPress={() => void handleSwitchSlot('spectator')}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: t.ink }}>↓ Xuống Khán giả</Text>
                      </Pressable>
                    )}
                  </View>
                  {lobbySpectators.length === 0 ? (
                    <Text style={{ fontSize: 11.5, color: t.muted }}>Chưa có khán giả nào trong phòng.</Text>
                  ) : (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {lobbySpectators.map((s) => (
                        <View
                          key={s.userId}
                          style={[styles.stickerChip, { backgroundColor: t.bg, borderColor: t.border }]}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: t.ink }}>{s.displayName}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                {/* Ready & Host Start Buttons */}
                <View style={{ width: '100%', gap: 8, marginTop: 4 }}>
                  {meInRoom ? (
                    <Pressable
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: myReady ? t.green : t.segmentBg, marginBottom: 0 },
                      ]}
                      onPress={() => void handleSetReady(!myReady)}
                    >
                      <Text style={[styles.primaryBtnText, { color: myReady ? '#fff' : t.ink }]}>
                        {myReady ? '✓ Đã sẵn sàng (Bấm để hủy)' : 'Xác nhận Sẵn sàng'}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={{ fontSize: 12, fontWeight: '700', color: t.muted, textAlign: 'center' }}>
                      Bạn đang ở khu vực Khán giả (sẽ tự động xem live khi trận bắt đầu)
                    </Text>
                  )}

                  {isHost && (
                    <Pressable
                      disabled={
                        !room.player1 ||
                        !room.player2 ||
                        !readyUserIds.some((id) => id.toLowerCase() === room.player1!.userId.toLowerCase()) ||
                        !readyUserIds.some((id) => id.toLowerCase() === room.player2!.userId.toLowerCase())
                      }
                      style={[
                        styles.primaryBtn,
                        {
                          backgroundColor: '#ef4444',
                          marginBottom: 0,
                          opacity:
                            room.player1 &&
                            room.player2 &&
                            readyUserIds.some((id) => id.toLowerCase() === room.player1!.userId.toLowerCase()) &&
                            readyUserIds.some((id) => id.toLowerCase() === room.player2!.userId.toLowerCase())
                              ? 1
                              : 0.45,
                        },
                      ]}
                      onPress={() => void handleStartMatch()}
                    >
                      <Text style={[styles.primaryBtnText, { color: '#fff' }]}>Bắt đầu trận đấu</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </ScrollView>
          ) : room.status === 'FINISHED' ? (
            <View style={[styles.onlinePad, { backgroundColor: t.surface, borderColor: t.border, gap: 10 }]}>
              <Text style={{ fontSize: 22, fontWeight: '900', color: room.winnerId === currentUserId ? t.green : t.ink }}>
                {room.winnerId === currentUserId
                  ? '🏆 BẠN CHIẾN THẮNG!'
                  : room.winnerId === null
                    ? '🤝 TRẬN ĐẤU HÒA!'
                    : 'BẠN ĐÃ THUA TRẬN NÀY'}
              </Text>

              {opponentLeftRoom ? (
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: t.red }}>
                  Đối thủ đã rời phòng — không thể đấu lại.
                </Text>
              ) : (
                <>
                  {oppRematchVoted && !myRematchVoted && (
                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: t.orange }}>
                      🔥 {opponentInRoom?.displayName} muốn đấu lại ngay!
                    </Text>
                  )}

                  <View style={[styles.seg, { backgroundColor: t.segmentBg }]}>
                    {(['FIRST_TO_5', 'BO5', 'AO5'] as const).map((f) => (
                      <Pressable
                        key={f}
                        disabled={myRematchVoted}
                        style={[styles.segBtn, rematchFormat === f && { backgroundColor: t.surface }]}
                        onPress={() => setRematchFormat(f)}
                      >
                        <Text style={[styles.segText, { color: rematchFormat === f ? t.ink : t.muted }]}>
                          {f === 'FIRST_TO_5' ? 'FT5' : f}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {myRematchVoted ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: t.green }}>
                        ✓ Đã sẵn sàng (1/2) · Chờ đối thủ...
                      </Text>
                      <Pressable
                        style={[styles.pillBtn, { backgroundColor: t.segmentBg }]}
                        onPress={() => void handleCancelRematch()}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>Hủy</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      style={[styles.primaryBtn, { backgroundColor: t.green, marginBottom: 0, width: '90%' }]}
                      onPress={() => void handleRequestRematch()}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <RotateCcw size={16} color="#fff" />
                        <Text style={[styles.primaryBtnText, { color: '#fff' }]}>
                          {oppRematchVoted ? 'Chấp nhận đấu lại ngay!' : 'Đấu lại (giữ nguyên phòng)'}
                        </Text>
                      </View>
                    </Pressable>
                  )}
                </>
              )}

              {opponentInRoom &&
                !friendsOverview.friends.some(
                  (f) => f.userId.toLowerCase() === opponentInRoom.userId.toLowerCase()
                ) && (
                  <Pressable
                    style={[styles.pillBtn, { backgroundColor: t.orangeSoft, borderWidth: 1, borderColor: t.orange }]}
                    onPress={() => void handleAddFriendById(opponentInRoom.userId)}
                  >
                    <UserPlus size={13} color={t.orange} />
                    <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>
                      Kết bạn với {opponentInRoom.displayName}
                    </Text>
                  </Pressable>
                )}
            </View>
          ) : (
            <Pressable
              style={[styles.onlinePad, { backgroundColor: t.surface, borderColor: t.border }]}
              onPressIn={() => {
                if (room.status === 'IN_PROGRESS' && connection) {
                  connection.invoke('UpdateStatus', room.roomCode, 'SOLVING').catch(() => {});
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
                    fontSize: 58,
                    color:
                      onlineTimer.phase === 'holding'
                        ? t.red
                        : onlineTimer.phase === 'ready'
                          ? t.green
                          : t.ink,
                  },
                ]}
              >
                {onlineTimer.phase === 'running'
                  ? formatMs(onlineTimer.elapsedMs)
                  : formatMs(onlineTimer.elapsedMs || 0)}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginTop: 8, textAlign: 'center' }}>
                {!meInRoom
                  ? 'Bạn đang xem trực tiếp trận đấu'
                  : meInRoom.submittedCurrentRound
                    ? 'Đã gửi kết quả · Đang chờ đối thủ hoàn thành...'
                    : 'Nhấn giữ 0.3s → thả để bắt đầu ván đấu'}
              </Text>
            </Pressable>
          )}

          {/* Quick Sticker Bar */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38 }}>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              {STICKER_PACK.slice(0, 6).map((st) => (
                <Pressable
                  key={st}
                  style={[styles.stickerChip, { backgroundColor: t.surface, borderColor: t.border }]}
                  onPress={() => void handleSendChat(st, 'sticker')}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>{st}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.lobbyScroll} showsVerticalScrollIndicator={false}>
          {/* Create / Join Card */}
          <View style={[styles.onlineCard, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Swords size={26} color={t.blue} />
            <Text style={[styles.onlineTitle, { color: t.ink }]}>Phòng đấu Online 1v1</Text>
            <Text style={[styles.onlineSub, { color: t.muted }]}>
              Đấu trực tiếp giữa điện thoại và Web — hỗ trợ Chat, Icon, Đấu lại và Mời bạn Online!
            </Text>

            <View style={[styles.seg, { backgroundColor: t.segmentBg, width: '100%', marginBottom: 12 }]}>
              {(['FIRST_TO_5', 'BO5', 'AO5'] as const).map((f) => (
                <Pressable
                  key={f}
                  style={[
                    styles.segBtn,
                    { flex: 1, alignItems: 'center' },
                    format === f && { backgroundColor: t.surface },
                  ]}
                  onPress={() => setFormat(f)}
                >
                  <Text style={[styles.segText, { color: format === f ? t.ink : t.muted }]}>
                    {f === 'FIRST_TO_5' ? 'FT5' : f === 'BO5' ? 'BO5' : 'WCA Ao5'}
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
                  Tạo phòng mới ({format === 'FIRST_TO_5' ? 'FT5' : format})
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

          {/* Friends & Online Invites Card */}
          {currentUserId && (
            <View style={[styles.friendsCard, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.friendsHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Users size={16} color={t.blue} />
                  <Text style={{ fontSize: 14, fontWeight: '900', color: t.ink }}>
                    Bạn bè ({friendsOverview.friends.filter((f) => f.isOnline).length} online)
                  </Text>
                </View>
                <View style={[styles.seg, { backgroundColor: t.segmentBg }]}>
                  {(
                    [
                      { k: 'friends', l: 'Bạn bè' },
                      {
                        k: 'requests',
                        l:
                          friendsOverview.incomingRequests.length > 0
                            ? `Lời mời (${friendsOverview.incomingRequests.length})`
                            : 'Lời mời',
                      },
                      { k: 'search', l: 'Thêm' },
                    ] as const
                  ).map((item) => (
                    <Pressable
                      key={item.k}
                      style={[
                        styles.segBtn,
                        { paddingHorizontal: 9 },
                        friendsTab === item.k && { backgroundColor: t.surface },
                      ]}
                      onPress={() => setFriendsTab(item.k)}
                    >
                      <Text
                        style={[
                          styles.segText,
                          { fontSize: 11, color: friendsTab === item.k ? t.ink : t.muted },
                        ]}
                      >
                        {item.l}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {friendsTab === 'friends' ? (
                friendsOverview.friends.length === 0 ? (
                  <Text style={{ fontSize: 12, color: t.muted, textAlign: 'center', paddingVertical: 12 }}>
                    Chưa có bạn bè. Chọn tab "Thêm" để tìm username và kết bạn!
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {friendsOverview.friends.map((f) => {
                      const invited = Boolean(invitedIds[f.userId]);
                      return (
                        <View
                          key={f.userId}
                          style={[styles.friendRow, { backgroundColor: t.bg, borderColor: t.border }]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>
                              {f.isOnline ? '🟢 ' : '⚪ '}
                              {f.displayName}
                            </Text>
                            <Text style={{ fontSize: 11, color: t.muted }}>
                              @{f.username} · {f.soloWins}W-{f.soloLosses}L
                              {f.inRoom ? ' · Đang trong phòng' : ''}
                            </Text>
                          </View>
                          {f.isOnline && !f.inRoom && (
                            <Pressable
                              disabled={!connected || invited}
                              onPress={() => void handleInviteFriend(f)}
                              style={[
                                styles.pillBtn,
                                { backgroundColor: invited ? t.greenSoft : t.blue },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: '800',
                                  color: invited ? t.green : t.mode === 'dark' ? '#000' : '#fff',
                                }}
                              >
                                {invited ? 'Đã mời ✓' : 'Mời đấu'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )
              ) : friendsTab === 'requests' ? (
                friendsOverview.incomingRequests.length === 0 ? (
                  <Text style={{ fontSize: 12, color: t.muted, textAlign: 'center', paddingVertical: 12 }}>
                    Không có lời mời kết bạn nào.
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {friendsOverview.incomingRequests.map((req) => (
                      <View
                        key={req.friendshipId}
                        style={[styles.friendRow, { backgroundColor: t.bg, borderColor: t.border }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>
                            {req.displayName}
                          </Text>
                          <Text style={{ fontSize: 11, color: t.muted }}>@{req.username}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <Pressable
                            style={[styles.pillBtn, { backgroundColor: t.green }]}
                            onPress={async () => {
                              await api.acceptFriendRequest(req.friendshipId);
                              void refreshFriends();
                            }}
                          >
                            <Check size={13} color="#fff" />
                          </Pressable>
                          <Pressable
                            style={[styles.pillBtn, { backgroundColor: t.redSoft }]}
                            onPress={async () => {
                              await api.declineFriendRequest(req.friendshipId);
                              void refreshFriends();
                            }}
                          >
                            <X size={13} color={t.red} />
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                )
              ) : (
                <View style={{ gap: 8 }}>
                  <View style={[styles.searchBox, { backgroundColor: t.bg, borderColor: t.border }]}>
                    <Search size={14} color={t.muted} />
                    <TextInput
                      style={{ flex: 1, color: t.ink, fontSize: 12.5, paddingVertical: 6 }}
                      placeholder="Tìm tên hiển thị (có/không dấu) hoặc username..."
                      placeholderTextColor={t.muted}
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                    />
                  </View>
                  {searchResults.map((u) => (
                    <View
                      key={u.userId}
                      style={[styles.friendRow, { backgroundColor: t.bg, borderColor: t.border }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>
                          {u.isOnline ? '🟢 ' : '⚪ '}
                          {u.displayName}
                        </Text>
                        <Text style={{ fontSize: 11, color: t.muted }}>@{u.username}</Text>
                      </View>
                      {u.relationStatus === 'FRIEND' ? (
                        <Text style={{ fontSize: 11, fontWeight: '800', color: t.green }}>Bạn bè ✓</Text>
                      ) : u.relationStatus === 'PENDING_OUT' ? (
                        <Text style={{ fontSize: 11, fontWeight: '700', color: t.muted }}>Đã gửi</Text>
                      ) : (
                        <Pressable
                          style={[styles.pillBtn, { backgroundColor: t.blue }]}
                          onPress={() => void handleAddFriendById(u.userId)}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: t.mode === 'dark' ? '#000' : '#fff' }}>
                            Kết bạn
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* In-Match Chat & Sticker Modal */}
      <Modal visible={chatOpen} animationType="slide" transparent onRequestClose={() => setChatOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.chatSheet, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={styles.chatHeader}>
              <Text style={{ fontSize: 15, fontWeight: '900', color: t.ink }}>
                Chat trong trận ({chatMessages.length})
              </Text>
              <Pressable onPress={() => setChatOpen(false)} hitSlop={8}>
                <X size={20} color={t.ink} />
              </Pressable>
            </View>

            <ScrollView style={styles.chatList} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
              {chatMessages.length === 0 ? (
                <Text style={{ fontSize: 12, color: t.muted, textAlign: 'center', marginTop: 24 }}>
                  Chưa có tin nhắn. Gửi lời chào hoặc chọn bộ Icon bên dưới!
                </Text>
              ) : (
                chatMessages.map((m) => {
                  if (m.kind === 'system') {
                    return (
                      <View key={m.id} style={{ alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: t.orange }}>
                          {m.content}
                        </Text>
                      </View>
                    );
                  }
                  const isMe =
                    currentUserId && m.senderId.toLowerCase() === currentUserId.toLowerCase();
                  return (
                    <View key={m.id} style={{ alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: t.muted, marginBottom: 2 }}>
                        {isMe ? 'Bạn' : m.senderName}
                      </Text>
                      <View
                        style={[
                          styles.chatBubble,
                          {
                            backgroundColor:
                              m.kind === 'sticker'
                                ? t.orangeSoft
                                : isMe
                                  ? t.blue
                                  : t.segmentBg,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: m.kind === 'sticker' ? 14 : 13,
                            fontWeight: m.kind === 'sticker' ? '900' : '600',
                            color:
                              m.kind === 'sticker'
                                ? t.ink
                                : isMe
                                  ? t.mode === 'dark'
                                    ? '#000'
                                    : '#fff'
                                  : t.ink,
                          }}
                        >
                          {m.content}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Sticker / Emoji Tray */}
            {showStickers && (
              <View style={[styles.stickerTray, { backgroundColor: t.bg, borderColor: t.border }]}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {STICKER_PACK.map((st) => (
                    <Pressable
                      key={st}
                      style={[styles.stickerChip, { backgroundColor: t.surface, borderColor: t.border }]}
                      onPress={() => {
                        void handleSendChat(st, 'sticker');
                        setShowStickers(false);
                      }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>{st}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {EMOJI_ROW.map((em) => (
                    <Pressable
                      key={em}
                      style={[styles.emojiBtn, { backgroundColor: t.surface, borderColor: t.border }]}
                      onPress={() => setChatText((prev) => `${prev}${em}`)}
                    >
                      <Text style={{ fontSize: 17 }}>{em}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.chatInputRow}>
              <Pressable
                style={[styles.pillBtn, { backgroundColor: showStickers ? t.orangeSoft : t.segmentBg }]}
                onPress={() => setShowStickers((v) => !v)}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>😀 Icon</Text>
              </Pressable>
              <TextInput
                style={[styles.chatInput, { backgroundColor: t.bg, borderColor: t.border, color: t.ink }]}
                placeholder="Nhập tin nhắn..."
                placeholderTextColor={t.muted}
                value={chatText}
                onChangeText={setChatText}
                maxLength={300}
                onSubmitEditing={() => void handleSendChat(chatText, 'text')}
              />
              <Pressable
                style={[styles.sendBtn, { backgroundColor: t.blue }]}
                onPress={() => void handleSendChat(chatText, 'text')}
              >
                <Send size={15} color={t.mode === 'dark' ? '#000' : '#fff'} />
              </Pressable>
            </View>
          </View>
        </View>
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
    paddingBottom: 10,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '900' },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 9 },
  segText: { fontSize: 11.5, fontWeight: '700' },
  inviteBanner: {
    marginHorizontal: 14,
    marginBottom: 8,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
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
  lobbyScroll: { paddingHorizontal: 14, paddingBottom: 24, gap: 12 },
  onlineCard: { borderWidth: 1, borderRadius: 20, padding: 18, alignItems: 'center' },
  onlineTitle: { fontSize: 17, fontWeight: '800', marginTop: 8 },
  onlineSub: { fontSize: 12.5, lineHeight: 18, textAlign: 'center', marginTop: 6, marginBottom: 12 },
  primaryBtn: { width: '100%', minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  primaryBtnText: { fontSize: 14, fontWeight: '800' },
  joinRow: { flexDirection: 'row', gap: 8, width: '100%' },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 13 },
  joinBtn: { minWidth: 68, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  joinBtnText: { fontSize: 13.5, fontWeight: '800' },
  friendsCard: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 10 },
  friendsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  roomActiveWrap: { flex: 1, paddingHorizontal: 14, paddingBottom: 8, gap: 8 },
  roomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    minHeight: 34,
    borderRadius: 999,
  },
  badgeDot: {
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  leaveBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactToast: {
    alignSelf: 'center',
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  vsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vsCard: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 10, alignItems: 'center' },
  vsName: { fontSize: 13, fontWeight: '800' },
  vsScore: { fontSize: 26, fontWeight: '900', marginVertical: 2 },
  scrBox: { borderWidth: 1, borderRadius: 16, padding: 11 },
  onlinePad: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  stickerChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  chatSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    padding: 14,
    maxHeight: '78%',
    gap: 10,
  },
  chatHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chatList: { minHeight: 180, maxHeight: 300 },
  chatBubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  stickerTray: { borderWidth: 1, borderRadius: 14, padding: 10 },
  emojiBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chatInput: { flex: 1, minHeight: 40, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 13 },
  sendBtn: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
