import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowLeftRight,
  Check,
  Crown,
  Eye,
  LogOut,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Share2,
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
import { BotSoloPanel } from '../components/BotSoloPanel';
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

const FORMAT_OPTIONS = [
  { id: 'FIRST_TO_5' as const, label: 'FT5', sub: 'Chạm 5 điểm' },
  { id: 'BO5' as const, label: 'BO5', sub: 'Thắng 3/5 ván' },
  { id: 'AO5' as const, label: 'WCA Ao5', sub: 'TB 5 ván' },
  { id: 'AO12' as const, label: 'WCA Ao12', sub: 'TB 12 ván' },
] as const;

function formatSoloRoundTime(ms: number | null, penalty: SolvePenalty): string {
  if (penalty === 'DNF') return 'DNF';
  if (ms === null) return '—';
  return penalty === 'PLUS2' ? `${formatMs(ms)}+` : formatMs(ms);
}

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

  const [mode, setMode] = useState<'local' | 'bot' | 'online'>(() => (currentUserId ? 'online' : 'bot'));
  const [scramble, setScramble] = useState(() => generateScramble3x3());

  // Local 1v1 state
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [p1Ms, setP1Ms] = useState<number | null>(null);
  const [p2Ms, setP2Ms] = useState<number | null>(null);
  const [p1Penalty, setP1Penalty] = useState<SolvePenalty>('OK');
  const [p2Penalty, setP2Penalty] = useState<SolvePenalty>('OK');
  const localRoundWinnerRef = useRef<'p1' | 'p2' | null>(null);

  const calcLocalEff = (rawMs: number | null, penalty: SolvePenalty): number | null => {
    if (rawMs === null || penalty === 'DNF') return null;
    return penalty === 'PLUS2' ? rawMs + 2000 : rawMs;
  };

  const reconcileLocalRoundScore = (
    nextP1Ms: number | null,
    nextP1Pen: SolvePenalty,
    nextP2Ms: number | null,
    nextP2Pen: SolvePenalty
  ) => {
    const prevWinner = localRoundWinnerRef.current;
    let nextWinner: 'p1' | 'p2' | null = null;
    if (nextP1Ms !== null && nextP2Ms !== null) {
      const e1 = calcLocalEff(nextP1Ms, nextP1Pen);
      const e2 = calcLocalEff(nextP2Ms, nextP2Pen);
      if (e1 !== null && (e2 === null || e1 < e2)) nextWinner = 'p1';
      else if (e2 !== null && (e1 === null || e2 < e1)) nextWinner = 'p2';
    }
    if (prevWinner === nextWinner) return;
    if (prevWinner === 'p1') setP1Score((s) => Math.max(0, s - 1));
    if (prevWinner === 'p2') setP2Score((s) => Math.max(0, s - 1));
    if (nextWinner === 'p1') setP1Score((s) => s + 1);
    if (nextWinner === 'p2') setP2Score((s) => s + 1);
    localRoundWinnerRef.current = nextWinner;
  };

  const applyLocalPenalty = (side: 'p1' | 'p2', penalty: SolvePenalty) => {
    if (side === 'p1') {
      const nextMs = p1Ms === null && penalty === 'DNF' ? 0 : p1Ms;
      if (nextMs === null) return;
      setP1Ms(nextMs);
      setP1Penalty(penalty);
      reconcileLocalRoundScore(nextMs, penalty, p2Ms, p2Penalty);
    } else {
      const nextMs = p2Ms === null && penalty === 'DNF' ? 0 : p2Ms;
      if (nextMs === null) return;
      setP2Ms(nextMs);
      setP2Penalty(penalty);
      reconcileLocalRoundScore(p1Ms, p1Penalty, nextMs, penalty);
    }
  };

  // Online SignalR Solo 1v1 state
  const [roomInput, setRoomInput] = useState('');
  const [format, setFormat] = useState<'FIRST_TO_5' | 'BO5' | 'AO5' | 'AO12'>('BO5');
  const [rematchFormat, setRematchFormat] = useState<'FIRST_TO_5' | 'BO5' | 'AO5' | 'AO12'>('BO5');
  const [connecting, setConnecting] = useState(false);
  const [room, setRoom] = useState<SoloRoomSnapshot | null>(null);
  const [oppDisconnectedSec, setOppDisconnectedSec] = useState<number | null>(null);
  const [pendingSolve, setPendingSolve] = useState<{
    roomCode: string;
    rawMs: number;
    penalty: SolvePenalty;
  } | null>(null);
  const [draftSolve, setDraftSolve] = useState<{
    roundNumber: number;
    rawMs: number;
    penalty: SolvePenalty;
  } | null>(null);
  const [submittingDraft, setSubmittingDraft] = useState(false);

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
    onFinish: (ms, pen) => {
      setP1Ms(ms);
      setP1Penalty(pen);
      reconcileLocalRoundScore(ms, pen, p2Ms, p2Penalty);
    },
  });

  const p2Timer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    onFinish: (ms, pen) => {
      setP2Ms(ms);
      setP2Penalty(pen);
      reconcileLocalRoundScore(p1Ms, p1Penalty, ms, pen);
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

  const submitOnlineSolve = async (rawMs: number, penalty: SolvePenalty) => {
    if (!room) return;
    setSubmittingDraft(true);
    try {
      if (!connection || !connected) {
        setPendingSolve({ roomCode: room.roomCode, rawMs, penalty });
        setDraftSolve(null);
        Alert.alert('Mạng chập chờn', 'Đã lưu tạm kết quả và sẽ tự động gửi khi nối lại!');
        return;
      }
      await connection.invoke('SubmitSolve', room.roomCode, rawMs, penalty);
      setPendingSolve(null);
      setDraftSolve(null);
    } catch (err) {
      setPendingSolve({ roomCode: room.roomCode, rawMs, penalty });
      setDraftSolve(null);
      Alert.alert('Lỗi gửi kết quả', err instanceof Error ? err.message : 'Đã lưu tạm để gửi lại.');
    } finally {
      setSubmittingDraft(false);
    }
  };

  useEffect(() => {
    if (!room || room.status !== 'IN_PROGRESS' || meInRoom?.submittedCurrentRound) {
      setDraftSolve(null);
      return;
    }
    setDraftSolve((cur) => (cur && cur.roundNumber !== room.currentRound ? null : cur));
  }, [room?.roomCode, room?.currentRound, room?.status, meInRoom?.submittedCurrentRound]);

  const onlineTimer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    disabled:
      !room ||
      room.status !== 'IN_PROGRESS' ||
      !meInRoom ||
      Boolean(meInRoom.submittedCurrentRound) ||
      draftSolve !== null,
    onFinish: (rawMs, penalty) => {
      if (!room || room.status !== 'IN_PROGRESS') return;
      setDraftSolve({ roundNumber: room.currentRound, rawMs, penalty });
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
    setP1Penalty('OK');
    setP2Penalty('OK');
    localRoundWinnerRef.current = null;
    setScramble(generateScramble3x3());
  };

  const handleShareRoomCode = async () => {
    if (!room) return;
    try {
      await Share.share({
        message: `Vào phòng đấu RubikTrainer Solo 1v1 của mình nhé! Mã phòng: ${room.roomCode}`,
      });
    } catch {}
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
        <View style={[styles.seg, { backgroundColor: t.segmentBg, borderWidth: 1, borderColor: t.border }]}>
          <Pressable
            style={[styles.segBtn, mode === 'local' && [styles.segBtnActive, { backgroundColor: t.surface }]]}
            onPress={() => setMode('local')}
          >
            <Text style={[styles.segText, { color: mode === 'local' ? t.ink : t.muted }]}>
              Cùng 1 máy
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, mode === 'bot' && [styles.segBtnActive, { backgroundColor: t.surface }]]}
            onPress={() => setMode('bot')}
          >
            <Text style={[styles.segText, { color: mode === 'bot' ? t.ink : t.muted }]}>
              Đấu Bot
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, mode === 'online' && [styles.segBtnActive, { backgroundColor: t.surface }]]}
            onPress={() => setMode('online')}
          >
            <Text style={[styles.segText, { color: mode === 'online' ? t.ink : t.muted }]}>
              Solo Online
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Connection Health & Opponent Disconnect Banners */}
      {mode === 'online' && currentUserId && connectionState !== 'connected' && (
        <View style={[styles.inviteBanner, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <WifiOff size={15} color={t.orange} />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>
              {connectionState === 'reconnecting'
                ? 'Đang kết nối lại máy chủ...'
                : 'Mất kết nối máy chủ.'}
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

      {mode === 'bot' ? (
        <BotSoloPanel currentUserId={currentUserId} hapticEnabled={hapticEnabled} />
      ) : mode === 'local' ? (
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
                        : p2Ms !== null && p2Penalty === 'DNF'
                          ? t.red
                          : p2Ms !== null && p2Penalty === 'PLUS2'
                            ? t.orange
                            : t.ink,
                },
              ]}
            >
              {p2Timer.phase === 'running'
                ? formatMs(p2Timer.elapsedMs)
                : p2Ms !== null
                  ? formatSoloRoundTime(calcLocalEff(p2Ms, p2Penalty), p2Penalty)
                  : '0.00'}
            </Text>
            <Text style={[styles.splitHint, { color: t.muted }]}>Nhấn giữ 0.3s để bấm giờ</Text>
            {p2Timer.phase === 'idle' && (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                {p2Ms !== null && p2Ms > 0 && (
                  <>
                    <Pressable
                      onPress={() => applyLocalPenalty('p2', 'OK')}
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: p2Penalty === 'OK' ? t.green : t.surface,
                          borderWidth: 1,
                          borderColor: p2Penalty === 'OK' ? t.green : t.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '900', color: p2Penalty === 'OK' ? '#fff' : t.ink }}>
                        OK
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => applyLocalPenalty('p2', p2Penalty === 'PLUS2' ? 'OK' : 'PLUS2')}
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: p2Penalty === 'PLUS2' ? t.orange : t.surface,
                          borderWidth: 1,
                          borderColor: p2Penalty === 'PLUS2' ? t.orange : t.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '900', color: p2Penalty === 'PLUS2' ? '#fff' : t.orange }}>
                        +2
                      </Text>
                    </Pressable>
                  </>
                )}
                <Pressable
                  onPress={() =>
                    applyLocalPenalty('p2', p2Ms !== null && p2Ms > 0 && p2Penalty === 'DNF' ? 'OK' : 'DNF')
                  }
                  style={[
                    styles.pillBtn,
                    {
                      backgroundColor: p2Ms !== null && p2Penalty === 'DNF' ? t.red : t.surface,
                      borderWidth: 1,
                      borderColor: p2Ms !== null && p2Penalty === 'DNF' ? t.red : t.redBorder,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '900',
                      color: p2Ms !== null && p2Penalty === 'DNF' ? '#fff' : t.red,
                    }}
                  >
                    DNF
                  </Text>
                </Pressable>
              </View>
            )}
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
                        : p1Ms !== null && p1Penalty === 'DNF'
                          ? t.red
                          : p1Ms !== null && p1Penalty === 'PLUS2'
                            ? t.orange
                            : t.ink,
                },
              ]}
            >
              {p1Timer.phase === 'running'
                ? formatMs(p1Timer.elapsedMs)
                : p1Ms !== null
                  ? formatSoloRoundTime(calcLocalEff(p1Ms, p1Penalty), p1Penalty)
                  : '0.00'}
            </Text>
            <Text style={[styles.splitHint, { color: t.muted }]}>Nhấn giữ 0.3s để bấm giờ</Text>
            {p1Timer.phase === 'idle' && (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                {p1Ms !== null && p1Ms > 0 && (
                  <>
                    <Pressable
                      onPress={() => applyLocalPenalty('p1', 'OK')}
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: p1Penalty === 'OK' ? t.green : t.surface,
                          borderWidth: 1,
                          borderColor: p1Penalty === 'OK' ? t.green : t.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '900', color: p1Penalty === 'OK' ? '#fff' : t.ink }}>
                        OK
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => applyLocalPenalty('p1', p1Penalty === 'PLUS2' ? 'OK' : 'PLUS2')}
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: p1Penalty === 'PLUS2' ? t.orange : t.surface,
                          borderWidth: 1,
                          borderColor: p1Penalty === 'PLUS2' ? t.orange : t.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '900', color: p1Penalty === 'PLUS2' ? '#fff' : t.orange }}>
                        +2
                      </Text>
                    </Pressable>
                  </>
                )}
                <Pressable
                  onPress={() =>
                    applyLocalPenalty('p1', p1Ms !== null && p1Ms > 0 && p1Penalty === 'DNF' ? 'OK' : 'DNF')
                  }
                  style={[
                    styles.pillBtn,
                    {
                      backgroundColor: p1Ms !== null && p1Penalty === 'DNF' ? t.red : t.surface,
                      borderWidth: 1,
                      borderColor: p1Ms !== null && p1Penalty === 'DNF' ? t.red : t.redBorder,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '900',
                      color: p1Ms !== null && p1Penalty === 'DNF' ? '#fff' : t.red,
                    }}
                  >
                    DNF
                  </Text>
                </Pressable>
              </View>
            )}
          </Pressable>
        </View>
      ) : room ? (
        <View style={styles.roomActiveWrap}>
          {/* Room Header */}
          <View style={[styles.roomBar, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.muted }}>
                {(room.matchNumber ?? 1) > 1 ? `Trận #${room.matchNumber} · ` : ''}
                {room.format === 'FIRST_TO_5' ? 'FT5' : room.format} · Ván #{room.currentRound}
                {lobbySpectators.length > 0 ? ` · ${lobbySpectators.length} khán giả` : ''}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 }}>
                <Text style={{ fontFamily: t.mono, fontSize: 18, fontWeight: '900', color: t.ink, letterSpacing: 1 }}>
                  {room.roomCode}
                </Text>
                <Pressable
                  style={[styles.iconChipBtn, { backgroundColor: t.surfaceMuted, borderColor: t.border }]}
                  onPress={() => void handleShareRoomCode()}
                  accessibilityLabel="Chia sẻ mã phòng"
                >
                  <Share2 size={12} color={t.ink} />
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: t.ink }}>Mời</Text>
                </Pressable>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                style={[styles.chatBtn, { backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border }]}
                onPress={() => {
                  setChatOpen(true);
                  setUnreadChat(0);
                }}
              >
                <MessageCircle size={15} color={t.ink} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>Chat</Text>
                {unreadChat > 0 && (
                  <View style={[styles.badgeDot, { backgroundColor: t.red }]}>
                    <Text style={{ fontSize: 10, fontWeight: '900', color: '#fff' }}>{unreadChat}</Text>
                  </View>
                )}
              </Pressable>
              <Pressable
                style={[styles.leaveBtn, { backgroundColor: t.redSoft, borderWidth: 1, borderColor: t.redBorder }]}
                onPress={() => void handleLeaveRoom()}
                accessibilityLabel="Rời phòng"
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

          {/* Players Scoreboard (hidden in WAITING since Custom Lobby already displays both sides) */}
          {room.status !== 'WAITING' && (
            <View style={styles.vsRow}>
              <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: t.borderStrong }]}>
                <Text style={[styles.vsName, { color: t.ink }]} numberOfLines={1}>
                  {meInRoom?.displayName || room.player1?.displayName || 'Bên Xanh (P1)'}
                </Text>
                <Text style={[styles.vsScore, { fontFamily: t.mono, color: t.ink }]}>
                  {meInRoom?.score ?? room.player1?.score ?? 0}
                </Text>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: meInRoom?.submittedCurrentRound ? t.green : t.muted }}>
                  {meInRoom?.submittedCurrentRound ? 'Đã xong ✓' : meInRoom?.status || 'READY'}
                </Text>
              </View>

              <Text style={{ fontFamily: t.mono, fontWeight: '900', fontSize: 13, color: t.muted }}>
                VS
              </Text>

              <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Text style={[styles.vsName, { color: t.ink }]} numberOfLines={1}>
                  {opponentInRoom ? opponentInRoom.displayName : 'Đang chờ...'}
                </Text>
                <Text style={[styles.vsScore, { fontFamily: t.mono, color: t.ink }]}>
                  {opponentInRoom ? opponentInRoom.score : '—'}
                </Text>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: opponentInRoom?.submittedCurrentRound ? t.green : t.muted }}>
                  {opponentInRoom
                    ? opponentInRoom.submittedCurrentRound
                      ? 'Đã xong ✓'
                      : opponentInRoom.status
                    : 'Chia sẻ mã phòng'}
                </Text>
              </View>
            </View>
          )}

          {/* Round History Strip (IN_PROGRESS / FINISHED) */}
          {room.status !== 'WAITING' && room.rounds && room.rounds.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 36 }}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                {room.rounds.map((r) => (
                  <View
                    key={r.roundNumber}
                    style={[styles.roundChip, { backgroundColor: t.surface, borderColor: t.border }]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: t.muted }}>V{r.roundNumber}</Text>
                    <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: '800', color: t.ink }}>
                      {formatSoloRoundTime(r.p1EffectiveMs, r.p1Penalty)}
                    </Text>
                    <Text style={{ fontSize: 10, color: t.muted }}>·</Text>
                    <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: '800', color: t.ink }}>
                      {formatSoloRoundTime(r.p2EffectiveMs, r.p2Penalty)}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}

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
              <View style={[styles.onlineCard, { backgroundColor: t.surface, borderColor: t.border, gap: 12 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <View>
                    <Text style={{ fontSize: 14.5, fontWeight: '900', color: t.ink }}>
                      Đội hình thi đấu 1v1
                    </Text>
                    <Text style={{ fontSize: 11, color: t.muted, marginTop: 1 }}>
                      Chọn bên hoặc xuống Khán giả trước khi bắt đầu
                    </Text>
                  </View>
                  {isHost && (
                    <Pressable
                      style={[styles.pillBtn, { backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border }]}
                      onPress={() => void handleSwapSides()}
                    >
                      <ArrowLeftRight size={12} color={t.ink} />
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>Đổi bên</Text>
                    </Pressable>
                  )}
                </View>

                <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                  {([
                    { key: 'p1' as const, label: 'Bên Xanh · P1', player: room.player1, dot: '#2563eb' },
                    { key: 'p2' as const, label: 'Bên Đỏ · P2', player: room.player2, dot: '#e11d48' },
                  ]).map((side) => {
                    const sideReady = Boolean(
                      side.player &&
                        readyUserIds.some((id) => id.toLowerCase() === side.player!.userId.toLowerCase())
                    );
                    const sideIsHost = Boolean(
                      side.player &&
                        ((room.hostUserId && side.player.userId.toLowerCase() === room.hostUserId.toLowerCase()) ||
                          (!room.hostUserId && side.key === 'p1'))
                    );
                    const isMeHere = Boolean(
                      side.player &&
                        currentUserId &&
                        side.player.userId.toLowerCase() === currentUserId.toLowerCase()
                    );
                    if (!side.player) {
                      return (
                        <Pressable
                          key={side.key}
                          style={[
                            styles.vsCard,
                            {
                              backgroundColor: t.bg,
                              borderColor: t.borderStrong,
                              borderStyle: 'dashed',
                              paddingVertical: 16,
                            },
                          ]}
                          onPress={() => void handleSwitchSlot(side.key)}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: side.dot }} />
                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: t.muted }}>
                              {side.label}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.ink, marginTop: 6 }}>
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
                            borderColor: sideReady ? t.greenBorder : isMeHere ? t.ink : t.border,
                            paddingVertical: 12,
                          },
                        ]}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: side.dot }} />
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: t.muted }}>
                            {side.label}
                          </Text>
                          {sideIsHost && <Crown size={11} color={t.orange} />}
                        </View>
                        <Text style={{ fontSize: 13.5, fontWeight: '900', color: t.ink, marginTop: 4 }} numberOfLines={1}>
                          {side.player.displayName}
                        </Text>
                        <View
                          style={[
                            styles.statusPill,
                            {
                              backgroundColor: sideReady ? t.green : t.surfaceMuted,
                              marginTop: 6,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: sideReady ? '#fff' : t.muted }}>
                            {sideReady ? '✓ Sẵn sàng' : 'Đang chờ'}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>

                {/* Spectator Bench */}
                <View style={{ width: '100%', paddingTop: 10, borderTopWidth: 1, borderTopColor: t.border, gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Eye size={13} color={t.muted} />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>
                        Khán giả ({lobbySpectators.length})
                      </Text>
                    </View>
                    {meInRoom && (
                      <Pressable
                        style={[styles.pillBtn, { backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border }]}
                        onPress={() => void handleSwitchSlot('spectator')}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: t.ink }}>Xuống Khán giả</Text>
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
                <View style={{ width: '100%', gap: 8, marginTop: 2 }}>
                  {meInRoom ? (
                    <Pressable
                      style={[
                        styles.primaryBtn,
                        {
                          backgroundColor: myReady ? t.green : t.surfaceMuted,
                          borderWidth: 1,
                          borderColor: myReady ? t.green : t.borderStrong,
                          marginBottom: 0,
                        },
                      ]}
                      onPress={() => void handleSetReady(!myReady)}
                    >
                      <Text style={[styles.primaryBtnText, { color: myReady ? '#fff' : t.ink }]}>
                        {myReady ? '✓ Đã sẵn sàng (Bấm để hủy)' : 'Xác nhận Sẵn sàng'}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={{ fontSize: 12, fontWeight: '700', color: t.muted, textAlign: 'center' }}>
                      Bạn đang ở khu vực Khán giả — trận đấu sẽ tự hiển thị khi bắt đầu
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
                          backgroundColor: t.ink,
                          marginBottom: 0,
                          opacity:
                            room.player1 &&
                            room.player2 &&
                            readyUserIds.some((id) => id.toLowerCase() === room.player1!.userId.toLowerCase()) &&
                            readyUserIds.some((id) => id.toLowerCase() === room.player2!.userId.toLowerCase())
                              ? 1
                              : 0.4,
                        },
                      ]}
                      onPress={() => void handleStartMatch()}
                    >
                      <Text style={[styles.primaryBtnText, { color: t.bg }]}>Bắt đầu trận đấu</Text>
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
                    {(['FIRST_TO_5', 'BO5', 'AO5', 'AO12'] as const).map((f) => (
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
                if (draftSolve || !meInRoom || meInRoom.submittedCurrentRound) return;
                if (room.status === 'IN_PROGRESS' && connection) {
                  connection.invoke('UpdateStatus', room.roomCode, 'SOLVING').catch(() => {});
                }
                onlineTimer.handlePressIn();
              }}
              onPressOut={() => {
                if (draftSolve || !meInRoom || meInRoom.submittedCurrentRound) return;
                onlineTimer.handlePressOut();
              }}
            >
              <Text
                style={[
                  styles.splitTime,
                  {
                    fontFamily: t.mono,
                    fontSize: 58,
                    color: draftSolve
                      ? draftSolve.penalty === 'DNF'
                        ? t.red
                        : draftSolve.penalty === 'PLUS2'
                          ? t.orange
                          : t.ink
                      : onlineTimer.phase === 'holding'
                        ? t.red
                        : onlineTimer.phase === 'ready'
                          ? t.green
                          : t.ink,
                  },
                ]}
              >
                {meInRoom?.submittedCurrentRound
                  ? 'DONE'
                  : draftSolve
                    ? formatSoloRoundTime(
                        draftSolve.penalty === 'DNF'
                          ? null
                          : draftSolve.penalty === 'PLUS2'
                            ? draftSolve.rawMs + 2000
                            : draftSolve.rawMs,
                        draftSolve.penalty
                      )
                    : onlineTimer.phase === 'running'
                      ? formatMs(onlineTimer.elapsedMs)
                      : formatMs(onlineTimer.elapsedMs || 0)}
              </Text>

              {draftSolve && meInRoom && !meInRoom.submittedCurrentRound ? (
                <View style={{ alignItems: 'center', gap: 10, marginTop: 12, width: '100%' }}>
                  <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    {draftSolve.rawMs > 0 && (
                      <>
                        <Pressable
                          style={[
                            styles.pillBtn,
                            {
                              backgroundColor: draftSolve.penalty === 'OK' ? t.green : t.surfaceMuted,
                              borderWidth: 1,
                              borderColor: draftSolve.penalty === 'OK' ? t.green : t.border,
                              paddingHorizontal: 14,
                              paddingVertical: 7,
                            },
                          ]}
                          onPress={() => setDraftSolve((cur) => (cur ? { ...cur, penalty: 'OK' } : null))}
                        >
                          <Text
                            style={{
                              fontSize: 12.5,
                              fontWeight: '900',
                              color: draftSolve.penalty === 'OK' ? '#fff' : t.ink,
                            }}
                          >
                            OK
                          </Text>
                        </Pressable>
                        <Pressable
                          style={[
                            styles.pillBtn,
                            {
                              backgroundColor: draftSolve.penalty === 'PLUS2' ? t.orange : t.surfaceMuted,
                              borderWidth: 1,
                              borderColor: draftSolve.penalty === 'PLUS2' ? t.orange : t.orangeBorder,
                              paddingHorizontal: 14,
                              paddingVertical: 7,
                            },
                          ]}
                          onPress={() =>
                            setDraftSolve((cur) =>
                              cur ? { ...cur, penalty: cur.penalty === 'PLUS2' ? 'OK' : 'PLUS2' } : null
                            )
                          }
                        >
                          <Text
                            style={{
                              fontSize: 12.5,
                              fontWeight: '900',
                              color: draftSolve.penalty === 'PLUS2' ? '#fff' : t.orange,
                            }}
                          >
                            +2
                          </Text>
                        </Pressable>
                      </>
                    )}
                    <Pressable
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: draftSolve.penalty === 'DNF' ? t.red : t.surfaceMuted,
                          borderWidth: 1,
                          borderColor: draftSolve.penalty === 'DNF' ? t.red : t.redBorder,
                          paddingHorizontal: 14,
                          paddingVertical: 7,
                        },
                      ]}
                      onPress={() =>
                        setDraftSolve((cur) =>
                          cur
                            ? {
                                ...cur,
                                penalty: cur.rawMs === 0 ? 'DNF' : cur.penalty === 'DNF' ? 'OK' : 'DNF',
                              }
                            : null
                        )
                      }
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: '900',
                          color: draftSolve.penalty === 'DNF' ? '#fff' : t.red,
                        }}
                      >
                        DNF
                      </Text>
                    </Pressable>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, width: '88%' }}>
                    {draftSolve.rawMs === 0 && (
                      <Pressable
                        disabled={submittingDraft}
                        style={[
                          styles.pillBtn,
                          {
                            backgroundColor: t.surfaceMuted,
                            borderWidth: 1,
                            borderColor: t.border,
                            paddingVertical: 11,
                            paddingHorizontal: 16,
                            justifyContent: 'center',
                          },
                        ]}
                        onPress={() => setDraftSolve(null)}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '800', color: t.ink }}>Hủy</Text>
                      </Pressable>
                    )}
                    <Pressable
                      disabled={submittingDraft}
                      style={[
                        styles.primaryBtn,
                        {
                          backgroundColor: t.ink,
                          marginBottom: 0,
                          flex: 1,
                          paddingVertical: 11,
                        },
                      ]}
                      onPress={() => void submitOnlineSolve(draftSolve.rawMs, draftSolve.penalty)}
                    >
                      <Text style={[styles.primaryBtnText, { color: t.bg }]}>
                        {submittingDraft ? 'Đang gửi...' : 'Gửi kết quả'}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: t.muted, textAlign: 'center' }}>
                    {draftSolve.rawMs === 0
                      ? 'Xác nhận bỏ lượt (DNF) cho ván này hoặc bấm Hủy.'
                      : 'Kiểm tra +2 / DNF rồi bấm Gửi kết quả'}
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginTop: 8, textAlign: 'center' }}>
                    {!meInRoom
                      ? 'Bạn đang xem trực tiếp trận đấu'
                      : meInRoom.submittedCurrentRound
                        ? 'Đã gửi kết quả · Đang chờ đối thủ hoàn thành...'
                        : 'Nhấn giữ 0.3s → thả để bắt đầu ván đấu'}
                  </Text>
                  {meInRoom && !meInRoom.submittedCurrentRound && onlineTimer.phase === 'idle' && (
                    <Pressable
                      style={[
                        styles.pillBtn,
                        {
                          marginTop: 12,
                          backgroundColor: t.redSoft,
                          borderWidth: 1,
                          borderColor: t.redBorder,
                          paddingHorizontal: 14,
                          paddingVertical: 6,
                        },
                      ]}
                      onPress={() =>
                        setDraftSolve({
                          roundNumber: room.currentRound,
                          rawMs: 0,
                          penalty: 'DNF',
                        })
                      }
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '900', color: t.red }}>Bỏ lượt (DNF)</Text>
                    </Pressable>
                  )}
                </>
              )}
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
          <View style={[styles.onlineCard, { backgroundColor: t.surface, borderColor: t.border, alignItems: 'stretch' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <View style={[styles.heroIconBox, { backgroundColor: t.surfaceMuted, borderColor: t.border }]}>
                <Swords size={20} color={t.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.onlineTitle, { color: t.ink, marginTop: 0 }]}>Đấu trường Solo 1v1</Text>
                <Text style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>
                  Chọn bên &amp; Khán giả · Chung Scramble · Chat trực tiếp
                </Text>
              </View>
            </View>

            <Text style={[styles.fieldKicker, { color: t.muted }]}>CHỌN THỂ THỨC THI ĐẤU</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    style={[
                      styles.formatCard,
                      {
                        backgroundColor: active ? t.surface : t.bg,
                        borderColor: active ? t.ink : t.border,
                        borderWidth: active ? 1.5 : 1,
                      },
                    ]}
                    onPress={() => setFormat(opt.id)}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '900', color: active ? t.ink : t.muted }}>
                      {opt.label}
                    </Text>
                    <Text style={{ fontSize: 10.5, fontWeight: '600', color: t.muted, marginTop: 2 }} numberOfLines={1}>
                      {opt.sub}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              style={[styles.primaryBtn, { backgroundColor: t.ink, marginBottom: 14 }]}
              onPress={() => void handleCreateRoom()}
              disabled={connecting}
            >
              {connecting ? (
                <ActivityIndicator size="small" color={t.bg} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: t.bg }]}>
                  Tạo phòng &amp; Lấy mã mời
                </Text>
              )}
            </Pressable>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
              <Text style={{ fontSize: 11, fontWeight: '600', color: t.muted }}>
                hoặc vào bằng mã phòng 6 ký tự
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
            </View>

            <View style={styles.joinRow}>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink, fontFamily: t.mono, letterSpacing: 1.5 },
                ]}
                placeholder="Nhập mã (VD: AB12CD)"
                placeholderTextColor={t.muted}
                autoCapitalize="characters"
                maxLength={8}
                value={roomInput}
                onChangeText={setRoomInput}
              />
              <Pressable
                style={[
                  styles.joinBtn,
                  { backgroundColor: t.ink, opacity: roomInput.trim() ? 1 : 0.45 },
                ]}
                onPress={() => void handleJoinRoom()}
                disabled={connecting || !roomInput.trim()}
              >
                <Text style={[styles.joinBtnText, { color: t.bg }]}>Vào phòng</Text>
              </Pressable>
            </View>
          </View>

          {/* Friends & Online Invites Card */}
          {currentUserId && (
            <View style={[styles.friendsCard, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.friendsHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Users size={16} color={t.ink} />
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
                                { backgroundColor: invited ? t.greenSoft : t.ink },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: '800',
                                  color: invited ? t.green : t.bg,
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
                          style={[styles.pillBtn, { backgroundColor: t.ink }]}
                          onPress={() => void handleAddFriendById(u.userId)}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: t.bg }}>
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
                                  ? t.ink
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
                                  ? t.bg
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

            {/* Inline Quick Sticker & Emoji Strip (always reachable, matching web) */}
            <View style={{ gap: 6 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {STICKER_PACK.map((st) => (
                    <Pressable
                      key={st}
                      style={[styles.stickerChip, { backgroundColor: t.bg, borderColor: t.border }]}
                      onPress={() => void handleSendChat(st, 'sticker')}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>{st}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
              {showStickers && (
                <View style={[styles.stickerTray, { backgroundColor: t.bg, borderColor: t.border }]}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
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
            </View>

            <View style={styles.chatInputRow}>
              <Pressable
                style={[
                  styles.pillBtn,
                  {
                    backgroundColor: showStickers ? t.ink : t.surfaceMuted,
                    borderWidth: 1,
                    borderColor: showStickers ? t.ink : t.border,
                  },
                ]}
                onPress={() => setShowStickers((v) => !v)}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: showStickers ? t.bg : t.ink }}>😀</Text>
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
                style={[styles.sendBtn, { backgroundColor: t.ink }]}
                onPress={() => void handleSendChat(chatText, 'text')}
              >
                <Send size={15} color={t.bg} />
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
  segBtnActive: {
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segText: { fontSize: 11.5, fontWeight: '700' },
  heroIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldKicker: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  formatCard: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  iconChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  roundChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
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
  joinBtn: { paddingHorizontal: 16, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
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
