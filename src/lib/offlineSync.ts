import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';
import type {
  DailyChallengeStateDto,
  DailySolveItemDto,
  SessionDto,
  SolveDto,
  SolvePenalty,
  UserDto,
} from '../types/api';

const QUEUE_KEY = 'rt_mobile_sync_queue_v1';
const CACHE_USER_KEY = 'rt_mobile_cache_user_v1';
const CACHE_SESSION_KEY = 'rt_mobile_cache_session_v1';
const CACHE_SOLVES_KEY = 'rt_mobile_cache_solves_v1';
const CACHE_DAILY_KEY = 'rt_mobile_cache_daily_v1';
const CACHE_DAILY_PROGRESS_KEY = 'rt_mobile_cache_daily_progress_v1';
const CACHE_LB_PREFIX = 'rt_mobile_cache_lb_v1_';

/** Matches backend DailyChallengeController.GetTodayKey() (UTC+7 Vietnam reset at 00:00 ICT) */
export function getVietnamDateKey(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export type SyncOp =
  | {
      type: 'create_solve';
      localId: string;
      sessionId: string | null;
      rawMs: number;
      penalty: SolvePenalty;
      scramble: string;
      inspectionMs?: number | null;
    }
  | {
      type: 'update_solve';
      solveId: string;
      penalty: SolvePenalty;
    }
  | {
      type: 'delete_solve';
      solveId: string;
    }
  | {
      type: 'set_alg_learned';
      caseId: string;
      category: 'f2l' | 'oll' | 'pll' | 'zbll';
      learned: boolean;
    }
  | {
      type: 'submit_daily';
      dateKey: string;
      solves: DailySolveItemDto[];
    };

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    if (value === null || value === undefined) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

// ==================== SYNC QUEUE ====================

export async function getSyncQueue(): Promise<SyncOp[]> {
  return (await readJson<SyncOp[]>(QUEUE_KEY)) ?? [];
}

export async function getPendingSyncCount(): Promise<number> {
  const q = await getSyncQueue();
  return q.length;
}

export async function clearSyncQueue(): Promise<void> {
  await AsyncStorage.removeItem(QUEUE_KEY);
}

export async function enqueueSyncOp(op: SyncOp): Promise<number> {
  const queue = await getSyncQueue();

  // Smart coalescing so offline edits stay minimal & consistent
  if (op.type === 'update_solve') {
    const pendingCreate = queue.find(
      (x): x is Extract<SyncOp, { type: 'create_solve' }> =>
        x.type === 'create_solve' && x.localId === op.solveId
    );
    if (pendingCreate) {
      pendingCreate.penalty = op.penalty;
      await writeJson(QUEUE_KEY, queue);
      return queue.length;
    }
    const existingUpdate = queue.find(
      (x): x is Extract<SyncOp, { type: 'update_solve' }> =>
        x.type === 'update_solve' && x.solveId === op.solveId
    );
    if (existingUpdate) {
      existingUpdate.penalty = op.penalty;
      await writeJson(QUEUE_KEY, queue);
      return queue.length;
    }
  }

  if (op.type === 'delete_solve') {
    const createIdx = queue.findIndex(
      (x) => x.type === 'create_solve' && x.localId === op.solveId
    );
    if (createIdx >= 0) {
      // Created and deleted offline before ever reaching server -> drop both
      queue.splice(createIdx, 1);
      await writeJson(QUEUE_KEY, queue);
      return queue.length;
    }
    // Remove any pending updates for this solve before queueing delete
    const filtered = queue.filter(
      (x) => !(x.type === 'update_solve' && x.solveId === op.solveId)
    );
    filtered.push(op);
    await writeJson(QUEUE_KEY, filtered);
    return filtered.length;
  }

  if (op.type === 'set_alg_learned') {
    const filtered = queue.filter(
      (x) => !(x.type === 'set_alg_learned' && x.caseId === op.caseId)
    );
    filtered.push(op);
    await writeJson(QUEUE_KEY, filtered);
    return filtered.length;
  }

  if (op.type === 'submit_daily') {
    const filtered = queue.filter(
      (x) => !(x.type === 'submit_daily' && x.dateKey === op.dateKey)
    );
    filtered.push(op);
    await writeJson(QUEUE_KEY, filtered);
    return filtered.length;
  }

  queue.push(op);
  await writeJson(QUEUE_KEY, queue);
  return queue.length;
}

let flushInFlight: Promise<{ synced: number; remaining: number }> | null = null;

export function flushSyncQueue(
  fallbackSessionId: string | null
): Promise<{ synced: number; remaining: number }> {
  if (flushInFlight) return flushInFlight;

  flushInFlight = (async () => {
    const queue = await getSyncQueue();
    if (queue.length === 0) return { synced: 0, remaining: 0 };

    let resolvedSessionId = fallbackSessionId;
    const remaining: SyncOp[] = [];
    let synced = 0;
    let networkBroken = false;

    for (let i = 0; i < queue.length; i++) {
      const op = queue[i];
      if (networkBroken) {
        remaining.push(op);
        continue;
      }

      try {
        if (op.type === 'create_solve') {
          let sid = op.sessionId || resolvedSessionId;
          if (!sid) {
            const sessions = await api.getSessions();
            sid = (sessions.find((s) => s.isDefault) ?? sessions[0])?.id ?? null;
            resolvedSessionId = sid;
          }
          if (!sid) {
            remaining.push(op);
            continue;
          }
          await api.createSolve({
            sessionId: sid,
            rawMs: op.rawMs,
            penalty: op.penalty,
            scramble: op.scramble,
            inspectionMs: op.inspectionMs ?? null,
          });
          synced++;
        } else if (op.type === 'update_solve') {
          if (!op.solveId.startsWith('local-')) {
            await api.updateSolve(op.solveId, { penalty: op.penalty });
          }
          synced++;
        } else if (op.type === 'delete_solve') {
          if (!op.solveId.startsWith('local-')) {
            await api.deleteSolve(op.solveId);
          }
          synced++;
        } else if (op.type === 'set_alg_learned') {
          await api.setAlgLearned(op.caseId, {
            category: op.category,
            learned: op.learned,
          });
          synced++;
        } else if (op.type === 'submit_daily') {
          await api.submitDailyChallenge(op.solves);
          synced++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        // If HTTP 4xx (e.g. already submitted daily or deleted solve), drop op so it doesn't block queue
        if (msg.includes('HTTP 400') || msg.includes('HTTP 404') || msg.includes('HTTP 409')) {
          synced++;
        } else {
          networkBroken = true;
          remaining.push(op);
        }
      }
    }

    await writeJson(QUEUE_KEY, remaining);
    return { synced, remaining: remaining.length };
  })().finally(() => {
    flushInFlight = null;
  });

  return flushInFlight;
}

// ==================== OFFLINE CACHES ====================

export const offlineCache = {
  getUser: () => readJson<UserDto>(CACHE_USER_KEY),
  setUser: (u: UserDto | null) => writeJson(CACHE_USER_KEY, u),

  getSession: () => readJson<SessionDto>(CACHE_SESSION_KEY),
  setSession: (s: SessionDto | null) => writeJson(CACHE_SESSION_KEY, s),

  getSolves: () => readJson<SolveDto[]>(CACHE_SOLVES_KEY),
  setSolves: (list: SolveDto[]) => writeJson(CACHE_SOLVES_KEY, list),

  getDailyState: () => readJson<DailyChallengeStateDto>(CACHE_DAILY_KEY),
  setDailyState: (d: DailyChallengeStateDto) => writeJson(CACHE_DAILY_KEY, d),

  getDailyProgress: () =>
    readJson<{ dateKey: string; solves: DailySolveItemDto[]; pendingSubmit?: boolean }>(
      CACHE_DAILY_PROGRESS_KEY
    ),
  setDailyProgress: (
    p: { dateKey: string; solves: DailySolveItemDto[]; pendingSubmit?: boolean } | null
  ) => writeJson(CACHE_DAILY_PROGRESS_KEY, p),

  getLeaderboard: <T,>(scope: string) =>
    readJson<{ updatedAt: string; rows: T[] }>(`${CACHE_LB_PREFIX}${scope}`),
  setLeaderboard: <T,>(scope: string, rows: T[]) =>
    writeJson(`${CACHE_LB_PREFIX}${scope}`, {
      updatedAt: new Date().toISOString(),
      rows,
    }),
};
