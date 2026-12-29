import AsyncStorage from '@react-native-async-storage/async-storage';
import { CFOP_HANDBOOK, type CfopCase } from '../data/cfopHandbook';

export const DAILY_OLL_PLL_STORAGE_KEY = 'rt_mobile_daily_oll_pll_v2';

export interface CfopCaseWithGroup {
  item: CfopCase;
  groupTitle: string;
}

export const ALL_OLL_CASES: CfopCaseWithGroup[] = CFOP_HANDBOOK.oll.flatMap((g) =>
  g.cases.map((item) => ({ item, groupTitle: g.title }))
);

export const ALL_PLL_CASES: CfopCaseWithGroup[] = CFOP_HANDBOOK.pll.flatMap((g) =>
  g.cases.map((item) => ({ item, groupTitle: g.title }))
);

export const OLL_BY_ID: Record<string, CfopCaseWithGroup> = Object.fromEntries(
  ALL_OLL_CASES.map((entry) => [entry.item.id, entry])
);

export const PLL_BY_ID: Record<string, CfopCaseWithGroup> = Object.fromEntries(
  ALL_PLL_CASES.map((entry) => [entry.item.id, entry])
);

export type DailyOllPllStep = 'setup' | 'learn' | 'practice';

export interface DailyOllPllState {
  dateKey: string;
  ollCaseId: string;
  pllCaseId: string;
  /** True when all 57 OLLs are learned -> random review/check mode */
  ollReviewMode: boolean;
  /** True when all 21 PLLs are learned -> random review/check mode */
  pllReviewMode: boolean;
  setupScramble: string;
  timesMs: number[];
  /** Current workflow step: setup -> learn -> practice */
  step: DailyOllPllStep;
  /** Untimed study reps completed for today's OLL in step 2 (Learn) */
  ollLearnReps: number;
  /** Untimed study reps completed for today's PLL in step 2 (Learn) */
  pllLearnReps: number;
}

const AUF_CHOICES = ['', 'U', "U'", 'U2'] as const;

interface MoveToken {
  base: string;
  turns: number; // 1 = CW, 2 = 180, 3 = CCW
}

function parseMoveTokens(raw: string): MoveToken[] {
  const parts = raw
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const out: MoveToken[] = [];
  for (const rawTok of parts) {
    const tok = rawTok.replace(/^([XYZ])/, (m) => m.toLowerCase());
    const match = tok.match(/^([RLUDFBrludfbMESxyz])(2'?|'|2)?$/);
    if (!match) continue;
    const base = match[1];
    const mod = match[2] ?? '';
    const turns = mod === '2' || mod === "2'" ? 2 : mod === "'" ? 3 : 1;
    out.push({ base, turns });
  }
  return out;
}

function invertTokens(tokens: MoveToken[]): MoveToken[] {
  const out: MoveToken[] = [];
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    out.push({ base: t.base, turns: (4 - t.turns) % 4 });
  }
  return out;
}

function simplifyTokens(tokens: MoveToken[]): MoveToken[] {
  const stack: MoveToken[] = [];
  for (const t of tokens) {
    if (t.turns === 0) continue;
    const top = stack[stack.length - 1];
    if (top && top.base === t.base) {
      const merged = (top.turns + t.turns) % 4;
      if (merged === 0) stack.pop();
      else top.turns = merged;
    } else {
      stack.push({ ...t });
    }
  }
  return stack;
}

function formatTokens(tokens: MoveToken[]): string {
  return tokens
    .map((t) => (t.turns === 2 ? `${t.base}2` : t.turns === 3 ? `${t.base}'` : t.base))
    .join(' ');
}

function pickRandomAuf(enabled: boolean): MoveToken[] {
  if (!enabled) return [];
  const auf = AUF_CHOICES[Math.floor(Math.random() * AUF_CHOICES.length)];
  return auf ? parseMoveTokens(auf) : [];
}

/**
 * Generates an exact Setup Scramble for a SINGLE algorithm from a Solved cube so that:
 * Solved --(Setup)--> Target Case State --(Algorithm)--> Solved.
 */
export function buildSingleCaseSetupScramble(algorithm: string): string {
  return formatTokens(simplifyTokens(invertTokens(parseMoveTokens(algorithm))));
}

/**
 * Generates an exact Setup Scramble from a Solved cube so that:
 * Solved --(Setup)--> Target LL State --(OLL + AUF + PLL + AUF)--> Solved.
 */
export function buildComboSetupScramble(
  ollAlgorithm: string,
  pllAlgorithm: string,
  randomAuf = true
): string {
  const seq: MoveToken[] = [
    ...pickRandomAuf(randomAuf),
    ...invertTokens(parseMoveTokens(pllAlgorithm)),
    ...pickRandomAuf(randomAuf),
    ...invertTokens(parseMoveTokens(ollAlgorithm)),
    ...pickRandomAuf(randomAuf),
  ];
  return formatTokens(simplifyTokens(seq));
}

function pickCase(
  allCases: CfopCaseWithGroup[],
  learnedIds: Set<string>,
  excludeId?: string
): { caseId: string; reviewMode: boolean } {
  const unlearned = allCases.filter((c) => !learnedIds.has(c.item.id));
  if (unlearned.length > 0) {
    const filtered = excludeId ? unlearned.filter((c) => c.item.id !== excludeId) : unlearned;
    const pool = filtered.length > 0 ? filtered : unlearned;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    return { caseId: picked.item.id, reviewMode: false };
  }

  // All cases in this category are learned -> random check/review mode
  const filtered = excludeId ? allCases.filter((c) => c.item.id !== excludeId) : allCases;
  const pool = filtered.length > 0 ? filtered : allCases;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  return { caseId: picked.item.id, reviewMode: true };
}

function buildSetupForIds(ollCaseId: string, pllCaseId: string): string {
  const ollAlg = OLL_BY_ID[ollCaseId]?.item.algorithm ?? '';
  const pllAlg = PLL_BY_ID[pllCaseId]?.item.algorithm ?? '';
  return buildComboSetupScramble(ollAlg, pllAlg, true);
}

export function generateDailyOllPll(
  dateKey: string,
  learnedIds: Set<string>,
  exclude?: { ollCaseId?: string; pllCaseId?: string },
  initialStep?: DailyOllPllStep
): DailyOllPllState {
  const oll = pickCase(ALL_OLL_CASES, learnedIds, exclude?.ollCaseId);
  const pll = pickCase(ALL_PLL_CASES, learnedIds, exclude?.pllCaseId);
  const defaultStep: DailyOllPllStep =
    initialStep ?? (oll.reviewMode && pll.reviewMode ? 'practice' : 'setup');
  return {
    dateKey,
    ollCaseId: oll.caseId,
    pllCaseId: pll.caseId,
    ollReviewMode: oll.reviewMode,
    pllReviewMode: pll.reviewMode,
    setupScramble: buildSetupForIds(oll.caseId, pll.caseId),
    timesMs: [],
    step: defaultStep,
    ollLearnReps: 0,
    pllLearnReps: 0,
  };
}

export function rerollSingleDailyCase(
  current: DailyOllPllState,
  target: 'oll' | 'pll',
  learnedIds: Set<string>
): DailyOllPllState {
  const nextOll =
    target === 'oll'
      ? pickCase(ALL_OLL_CASES, learnedIds, current.ollCaseId)
      : { caseId: current.ollCaseId, reviewMode: current.ollReviewMode };
  const nextPll =
    target === 'pll'
      ? pickCase(ALL_PLL_CASES, learnedIds, current.pllCaseId)
      : { caseId: current.pllCaseId, reviewMode: current.pllReviewMode };

  return {
    ...current,
    ollCaseId: nextOll.caseId,
    pllCaseId: nextPll.caseId,
    ollReviewMode: nextOll.reviewMode,
    pllReviewMode: nextPll.reviewMode,
    setupScramble: buildSetupForIds(nextOll.caseId, nextPll.caseId),
    timesMs: [],
    ollLearnReps: target === 'oll' ? 0 : current.ollLearnReps,
    pllLearnReps: target === 'pll' ? 0 : current.pllLearnReps,
  };
}

export interface ReconcileResult {
  state: DailyOllPllState;
  changed: boolean;
  ollSwapped: boolean;
  pllSwapped: boolean;
}

/**
 * Reconciles today's Daily OLL+PLL pair against the latest learnedIds:
 * - New day -> generates 1 fresh pair.
 * - Any case marked as learned is NEVER kept in learning mode; it is immediately swapped
 *   to another unlearned case (or enters random review mode once 100% of that category is learned).
 * - If user un-learns a case while in review mode -> switches back to learning mode with that unlearned pool.
 */
export function reconcileDailyOllPll(
  existing: DailyOllPllState | null,
  dateKey: string,
  learnedIds: Set<string>
): ReconcileResult {
  if (!existing || existing.dateKey !== dateKey) {
    return {
      state: generateDailyOllPll(dateKey, learnedIds),
      changed: true,
      ollSwapped: false,
      pllSwapped: false,
    };
  }

  const hasUnlearnedOll = ALL_OLL_CASES.some((c) => !learnedIds.has(c.item.id));
  const hasUnlearnedPll = ALL_PLL_CASES.some((c) => !learnedIds.has(c.item.id));

  let nextOllId = existing.ollCaseId;
  let nextOllReview = existing.ollReviewMode;
  let ollSwapped = false;

  const ollMissing = !OLL_BY_ID[nextOllId];
  const ollNowLearnedWhileUnlearnedExists = hasUnlearnedOll && learnedIds.has(nextOllId);
  const ollShouldEnterReview = !hasUnlearnedOll && !existing.ollReviewMode;
  const ollShouldExitReview = hasUnlearnedOll && existing.ollReviewMode;

  if (ollMissing || ollNowLearnedWhileUnlearnedExists || ollShouldExitReview) {
    const picked = pickCase(ALL_OLL_CASES, learnedIds, nextOllId);
    nextOllId = picked.caseId;
    nextOllReview = picked.reviewMode;
    ollSwapped = true;
  } else if (ollShouldEnterReview) {
    const picked = pickCase(ALL_OLL_CASES, learnedIds, nextOllId);
    nextOllId = picked.caseId;
    nextOllReview = true;
    ollSwapped = true;
  }

  let nextPllId = existing.pllCaseId;
  let nextPllReview = existing.pllReviewMode;
  let pllSwapped = false;

  const pllMissing = !PLL_BY_ID[nextPllId];
  const pllNowLearnedWhileUnlearnedExists = hasUnlearnedPll && learnedIds.has(nextPllId);
  const pllShouldEnterReview = !hasUnlearnedPll && !existing.pllReviewMode;
  const pllShouldExitReview = hasUnlearnedPll && existing.pllReviewMode;

  if (pllMissing || pllNowLearnedWhileUnlearnedExists || pllShouldExitReview) {
    const picked = pickCase(ALL_PLL_CASES, learnedIds, nextPllId);
    nextPllId = picked.caseId;
    nextPllReview = picked.reviewMode;
    pllSwapped = true;
  } else if (pllShouldEnterReview) {
    const picked = pickCase(ALL_PLL_CASES, learnedIds, nextPllId);
    nextPllId = picked.caseId;
    nextPllReview = true;
    pllSwapped = true;
  }

  if (!ollSwapped && !pllSwapped) {
    return {
      state: existing,
      changed: false,
      ollSwapped: false,
      pllSwapped: false,
    };
  }

  const nextStep: DailyOllPllStep =
    nextOllReview && nextPllReview
      ? 'practice'
      : existing.step === 'practice'
        ? 'learn'
        : existing.step;

  return {
    state: {
      dateKey,
      ollCaseId: nextOllId,
      pllCaseId: nextPllId,
      ollReviewMode: nextOllReview,
      pllReviewMode: nextPllReview,
      setupScramble: buildSetupForIds(nextOllId, nextPllId),
      timesMs: [],
      step: nextStep,
      ollLearnReps: ollSwapped ? 0 : existing.ollLearnReps,
      pllLearnReps: pllSwapped ? 0 : existing.pllLearnReps,
    },
    changed: true,
    ollSwapped,
    pllSwapped,
  };
}

export async function loadDailyOllPllState(): Promise<DailyOllPllState | null> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_OLL_PLL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyOllPllState>;
    if (!parsed || typeof parsed.dateKey !== 'string' || !parsed.ollCaseId || !parsed.pllCaseId) {
      return null;
    }
    const ollReviewMode = Boolean(parsed.ollReviewMode);
    const pllReviewMode = Boolean(parsed.pllReviewMode);
    const validStep: DailyOllPllStep =
      parsed.step === 'setup' || parsed.step === 'learn' || parsed.step === 'practice'
        ? parsed.step
        : ollReviewMode && pllReviewMode
          ? 'practice'
          : 'setup';
    return {
      dateKey: parsed.dateKey,
      ollCaseId: parsed.ollCaseId,
      pllCaseId: parsed.pllCaseId,
      ollReviewMode,
      pllReviewMode,
      setupScramble: typeof parsed.setupScramble === 'string' ? parsed.setupScramble : buildSetupForIds(parsed.ollCaseId, parsed.pllCaseId),
      timesMs: Array.isArray(parsed.timesMs) ? parsed.timesMs : [],
      step: validStep,
      ollLearnReps: typeof parsed.ollLearnReps === 'number' && parsed.ollLearnReps >= 0 ? parsed.ollLearnReps : 0,
      pllLearnReps: typeof parsed.pllLearnReps === 'number' && parsed.pllLearnReps >= 0 ? parsed.pllLearnReps : 0,
    };
  } catch {
    return null;
  }
}

export async function saveDailyOllPllState(state: DailyOllPllState): Promise<void> {
  try {
    await AsyncStorage.setItem(DAILY_OLL_PLL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}
