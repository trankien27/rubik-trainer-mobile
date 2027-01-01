export const USER_ROLE = {
  ADMIN: 1,
  USER: 2,
} as const;

export interface UserDto {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: number;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
  refreshToken?: string | null;
}

export interface SessionDto {
  id: string;
  name: string;
  eventType: string;
  isDefault: boolean;
  solveCount: number;
  createdAt: string;
}

export type SolvePenalty = 'OK' | 'PLUS2' | 'DNF';

export interface SolveDto {
  id: string;
  sessionId: string;
  eventType: string;
  rawMs: number;
  penalty: SolvePenalty;
  effectiveMs: number | null;
  scramble: string;
  comment?: string | null;
  ao5Ms: number | null;
  ao5Dnf: boolean;
  ao12Ms: number | null;
  ao12Dnf: boolean;
  createdAt: string;
  inspectionMs?: number | null;
  ollCaseId?: string | null;
  pllCaseId?: string | null;
}

export interface SessionStatsDto {
  totalSolves: number;
  validSolves: number;
  bestSingleMs: number | null;
  worstSingleMs: number | null;
  meanMs: number | null;
  currentAo5Ms: number | null;
  currentAo5Dnf: boolean;
  bestAo5Ms: number | null;
  currentAo12Ms: number | null;
  currentAo12Dnf: boolean;
  bestAo12Ms: number | null;
  currentAo50Ms: number | null;
  currentAo50Dnf: boolean;
}

export interface SessionSolvesResponse {
  stats: SessionStatsDto;
  solves: SolveDto[];
}

export interface GlobalLeaderboardEntryDto {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  timeMs: number;
  totalSolves: number;
  soloWins: number;
  updatedAt: string;
}

export interface SoloPlayerView {
  userId: string;
  displayName: string;
  status: 'SCRAMBLING' | 'INSPECTING' | 'SOLVING' | 'DONE';
  score: number;
  submittedCurrentRound: boolean;
}

export interface SoloRoundRecord {
  roundNumber: number;
  scramble: string;
  p1EffectiveMs: number | null;
  p1Penalty: SolvePenalty;
  p2EffectiveMs: number | null;
  p2Penalty: SolvePenalty;
  winnerId: string | null;
}

export interface SoloChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  kind: 'text' | 'sticker' | 'system';
  sentAtUtc: string;
}

export type SoloMatchFormat = 'FIRST_TO_5' | 'BO5' | 'AO5' | 'AO12';

export interface SoloRoomInvite {
  roomCode: string;
  format: SoloMatchFormat;
  fromUserId: string;
  fromDisplayName: string;
  sentAtUtc: string;
}

export interface SoloSpectatorView {
  userId: string;
  displayName: string;
}

export interface SoloRoomSnapshot {
  roomCode: string;
  format: SoloMatchFormat;
  status: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
  currentRound: number;
  currentScramble: string;
  player1: SoloPlayerView | null;
  player2: SoloPlayerView | null;
  winnerId: string | null;
  p1Ao5Ms: number | null;
  p2Ao5Ms: number | null;
  rounds: SoloRoundRecord[];
  spectatorCount?: number;
  matchNumber?: number;
  rematchVotes?: string[];
  leftUserIds?: string[];
  chatMessages?: SoloChatMessage[];
  readyUserIds?: string[];
  hostUserId?: string;
  spectators?: SoloSpectatorView[];
}

export interface FriendItemDto {
  userId: string;
  username: string;
  displayName: string;
  isOnline: boolean;
  inRoom: boolean;
  soloWins: number;
  soloLosses: number;
  bestSingleMs: number | null;
  since: string;
}

export interface FriendRequestItemDto {
  friendshipId: string;
  userId: string;
  username: string;
  displayName: string;
  isOnline: boolean;
  createdAt: string;
}

export interface FriendsOverviewDto {
  friends: FriendItemDto[];
  incomingRequests: FriendRequestItemDto[];
  outgoingRequests: FriendRequestItemDto[];
}

export interface UserSearchItemDto {
  userId: string;
  username: string;
  displayName: string;
  isOnline: boolean;
  relationStatus: 'NONE' | 'FRIEND' | 'PENDING_OUT' | 'PENDING_IN';
}

export interface DailySolveItemDto {
  rawMs: number;
  penalty: SolvePenalty;
  effectiveMs: number | null;
}

export interface DailyLeaderboardEntryDto {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  ao5Ms: number | null;
  ao5Dnf: boolean;
  bestSingleMs: number | null;
  submittedAt: string;
}

export interface DailyChallengeStateDto {
  dateKey: string;
  scrambles: string[];
  myEntry: DailyLeaderboardEntryDto | null;
  mySolves: DailySolveItemDto[] | null;
  leaderboard: DailyLeaderboardEntryDto[];
}

export interface AlgPracticeStateResponse {
  learnedCaseIds: string[];
  solves: Array<{
    id: string;
    caseId: string;
    category: 'f2l' | 'oll' | 'pll' | 'zbll';
    rawMs: number;
    penalty: SolvePenalty;
    effectiveMs: number | null;
    createdAt: string;
  }>;
}

export interface LlComboSolveDto {
  id: string;
  ollCaseId: string;
  pllCaseId: string;
  setupScramble: string;
  rawMs: number;
  inspectionMs?: number | null;
  penalty: SolvePenalty;
  effectiveMs: number | null;
  createdAt: string;
}

export interface LlComboStateResponse {
  solves: LlComboSolveDto[];
}

export interface AnalyticsInsightDto {
  badge: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  text: string;
  targetTab: string;
}

export interface AnalyticsKpiDto {
  totalSolves: number;
  validSolves: number;
  bestSingleMs: number | null;
  bestAo5Ms: number | null;
  bestAo12Ms: number | null;
  currentAo50Ms: number | null;
  previousAo50Ms: number | null;
  meanMs: number | null;
  stdDevMs: number | null;
  cvPct: number | null;
  okCount: number;
  plus2Count: number;
  dnfCount: number;
  currentStreakDays: number;
  longestStreakDays: number;
}

export interface AnalyticsInspectionBucketDto {
  label: string;
  tone: string;
  count: number;
  pct: number;
  avgSolveMs: number | null;
}

export interface AnalyticsAlgMasteryItemDto {
  category: string;
  label: string;
  learnedCount: number;
  totalCount: number;
  slowCount: number;
}

export interface AnalyticsWeakCaseDto {
  caseId: string;
  category: string;
  avgMs: number;
  diffMs: number;
  count: number;
  penaltyRatePct: number;
  daysSinceLastPractice: number | null;
  tag: string;
}

export interface AnalyticsHeadToHeadDto {
  opponentName: string;
  matches: number;
  wins: number;
  losses: number;
  winratePct: number;
  myAvgMs: number | null;
  opponentAvgMs: number | null;
}

export interface PlayerAnalyticsResponse {
  eventType: string;
  range: string;
  sessionId: string | null;
  kpi: AnalyticsKpiDto;
  insights: AnalyticsInsightDto[];
  inspection: {
    sampleCount: number;
    avgInspectionMs: number | null;
    buckets: AnalyticsInspectionBucketDto[];
  };
  cfop: {
    mastery: AnalyticsAlgMasteryItemDto[];
    llCombo: {
      comboCount: number;
      avgComboMs: number | null;
      avgSeparateSumMs: number | null;
      transitionOverheadMs: number | null;
    };
    weakCases: AnalyticsWeakCaseDto[];
  };
  battle: {
    totalMatches: number;
    wins: number;
    losses: number;
    winratePct: number;
    practiceAvgMs: number | null;
    battleAvgMs: number | null;
    pressureDeltaMs: number | null;
    headToHead: AnalyticsHeadToHeadDto[];
  };
}
