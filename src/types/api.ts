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

export interface SoloRoomSnapshot {
  roomCode: string;
  format: 'FIRST_TO_5' | 'BO5' | 'AO5';
  status: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
  currentRound: number;
  currentScramble: string;
  player1: SoloPlayerView;
  player2: SoloPlayerView | null;
  winnerId: string | null;
  p1Ao5Ms: number | null;
  p2Ao5Ms: number | null;
  rounds: SoloRoundRecord[];
  spectatorCount?: number;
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
    category: 'f2l' | 'oll' | 'pll';
    rawMs: number;
    penalty: SolvePenalty;
    effectiveMs: number | null;
    createdAt: string;
  }>;
}
