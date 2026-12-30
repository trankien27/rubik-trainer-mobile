import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  HttpTransportType,
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import { API_BASE_URL, api, ensureFreshAccessToken } from '../lib/api';
import type { FriendsOverviewDto, SoloRoomInvite } from '../types/api';

export type RealtimeConnectionState = 'connected' | 'reconnecting' | 'disconnected';

const EMPTY_FRIENDS: FriendsOverviewDto = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
};

interface RealtimeContextValue {
  connection: HubConnection | null;
  connectionState: RealtimeConnectionState;
  connected: boolean;
  reconnectNow: () => Promise<void>;
  friendsOverview: FriendsOverviewDto;
  refreshFriends: () => Promise<void>;
  incomingInvite: SoloRoomInvite | null;
  declineInvite: () => Promise<void>;
  pendingAutoJoinCode: string | null;
  requestAutoJoin: (roomCode: string) => void;
  consumeAutoJoinCode: () => string | null;
  soloBadgeCount: number;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({
  userId,
  isOnline,
  children,
}: {
  userId: string | null;
  isOnline: boolean;
  children: React.ReactNode;
}) {
  const [connection, setConnection] = useState<HubConnection | null>(null);
  const [connectionState, setConnectionState] =
    useState<RealtimeConnectionState>('disconnected');
  const [friendsOverview, setFriendsOverview] = useState<FriendsOverviewDto>(EMPTY_FRIENDS);
  const [incomingInvite, setIncomingInvite] = useState<SoloRoomInvite | null>(null);
  const [pendingAutoJoinCode, setPendingAutoJoinCode] = useState<string | null>(null);

  const connRef = useRef<HubConnection | null>(null);

  const refreshFriends = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await api.getFriends();
      setFriendsOverview(data);
    } catch {
      // ignore offline
    }
  }, [userId]);

  const startConnection = useCallback(async (conn: HubConnection) => {
    if (conn.state !== HubConnectionState.Disconnected) return;
    setConnectionState('reconnecting');
    try {
      await conn.start();
      setConnectionState('connected');
    } catch {
      setConnectionState('disconnected');
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setConnection(null);
      setConnectionState('disconnected');
      setFriendsOverview(EMPTY_FRIENDS);
      setIncomingInvite(null);
      setPendingAutoJoinCode(null);
      return;
    }

    void refreshFriends();

    const conn = new HubConnectionBuilder()
      .withUrl(`${API_BASE_URL}/hubs/solo`, {
        accessTokenFactory: () => ensureFreshAccessToken(),
        transport: HttpTransportType.WebSockets,
        skipNegotiation: true,
      })
      .withAutomaticReconnect([0, 1000, 2000, 5000, 10000])
      .configureLogging(LogLevel.Warning)
      .build();

    conn.onreconnecting(() => setConnectionState('reconnecting'));
    conn.onreconnected(() => {
      setConnectionState('connected');
      void refreshFriends();
    });
    conn.onclose(() => setConnectionState('disconnected'));

    conn.on('RoomInviteReceived', (invite: SoloRoomInvite) => {
      setIncomingInvite(invite);
    });

    conn.on('FriendUpdated', () => {
      void refreshFriends();
    });

    conn.on('FriendPresenceChanged', (friendUserId: string, online: boolean, inRoom: boolean) => {
      setFriendsOverview((prev) => {
        const updated = prev.friends.map((f) =>
          f.userId.toLowerCase() === friendUserId.toLowerCase()
            ? { ...f, isOnline: online, inRoom: online && inRoom }
            : f
        );
        updated.sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
        return { ...prev, friends: updated };
      });
    });

    connRef.current = conn;
    setConnection(conn);
    if (isOnline) {
      void startConnection(conn).then(() => {
        if (conn.state === HubConnectionState.Connected) {
          void refreshFriends();
        }
      });
    }

    const sub = AppState.addEventListener('change', (state) => {
      if (
        state === 'active' &&
        connRef.current &&
        connRef.current.state === HubConnectionState.Disconnected
      ) {
        void startConnection(connRef.current);
      }
    });

    return () => {
      sub.remove();
      conn.stop().catch(() => {});
      connRef.current = null;
      setConnection(null);
      setConnectionState('disconnected');
    };
  }, [userId, isOnline, refreshFriends, startConnection]);

  const reconnectNow = useCallback(async () => {
    if (!connRef.current) return;
    await startConnection(connRef.current);
    if (connRef.current.state === HubConnectionState.Connected) {
      void refreshFriends();
    }
  }, [startConnection, refreshFriends]);

  const declineInvite = useCallback(async () => {
    const inv = incomingInvite;
    setIncomingInvite(null);
    if (!inv || !connRef.current) return;
    connRef.current
      .invoke('DeclineRoomInvite', inv.roomCode, inv.fromUserId)
      .catch(() => {});
  }, [incomingInvite]);

  const requestAutoJoin = useCallback((roomCode: string) => {
    setIncomingInvite(null);
    setPendingAutoJoinCode(roomCode);
  }, []);

  const consumeAutoJoinCode = useCallback(() => {
    const code = pendingAutoJoinCode;
    if (code) setPendingAutoJoinCode(null);
    return code;
  }, [pendingAutoJoinCode]);

  const soloBadgeCount =
    friendsOverview.incomingRequests.length + (incomingInvite ? 1 : 0);

  const value = useMemo<RealtimeContextValue>(
    () => ({
      connection,
      connectionState,
      connected: connectionState === 'connected',
      reconnectNow,
      friendsOverview,
      refreshFriends,
      incomingInvite,
      declineInvite,
      pendingAutoJoinCode,
      requestAutoJoin,
      consumeAutoJoinCode,
      soloBadgeCount,
    }),
    [
      connection,
      connectionState,
      reconnectNow,
      friendsOverview,
      refreshFriends,
      incomingInvite,
      declineInvite,
      pendingAutoJoinCode,
      requestAutoJoin,
      consumeAutoJoinCode,
      soloBadgeCount,
    ]
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside <RealtimeProvider>');
  return ctx;
}
