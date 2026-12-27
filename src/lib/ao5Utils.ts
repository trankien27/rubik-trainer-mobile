import { formatMs } from './cubeEngine';
import type { SessionStatsDto, SolveDto } from '../types/api';

export const EMPTY_STATS: SessionStatsDto = {
  totalSolves: 0,
  validSolves: 0,
  bestSingleMs: null,
  worstSingleMs: null,
  meanMs: null,
  currentAo5Ms: null,
  currentAo5Dnf: false,
  bestAo5Ms: null,
  currentAo12Ms: null,
  currentAo12Dnf: false,
  bestAo12Ms: null,
  currentAo50Ms: null,
  currentAo50Dnf: false,
};

export interface WcaAo5Summary {
  count: number;
  ao5Ms: number | null;
  isDnf: boolean;
  bestIndex: number | null;
  worstIndex: number | null;
  bestSingleMs: number | null;
}

export function evaluateWcaAo5(times: (number | null)[]): WcaAo5Summary {
  const slice = times.slice(0, 5);
  const count = slice.length;
  const validValues = slice.filter((t): t is number => t !== null);
  const bestSingleMs = validValues.length > 0 ? Math.min(...validValues) : null;

  if (count < 5) {
    return { count, ao5Ms: null, isDnf: false, bestIndex: null, worstIndex: null, bestSingleMs };
  }

  const indexed = slice.map((val, idx) => ({
    idx,
    sortVal: val === null ? Number.MAX_SAFE_INTEGER : val,
  }));
  indexed.sort((a, b) => a.sortVal - b.sortVal);

  const dnfCount = slice.filter((t) => t === null).length;
  if (dnfCount > 1) {
    return {
      count: 5,
      ao5Ms: null,
      isDnf: true,
      bestIndex: indexed[0].idx,
      worstIndex: indexed[4].idx,
      bestSingleMs,
    };
  }

  const ao5Ms = Math.round((indexed[1].sortVal + indexed[2].sortVal + indexed[3].sortVal) / 3);
  return {
    count: 5,
    ao5Ms,
    isDnf: false,
    bestIndex: indexed[0].idx,
    worstIndex: indexed[4].idx,
    bestSingleMs,
  };
}

export function formatAo5Value(ao5Ms: number | null, isDnf: boolean): string {
  if (isDnf) return 'DNF';
  if (ao5Ms === null) return '—';
  return formatMs(ao5Ms);
}

function calcTrimmedAvg(values: (number | null)[]): { value: number | null; dnf: boolean } | null {
  const n = values.length;
  if (n < 3) return null;
  const trim = n <= 12 ? 1 : Math.ceil(n * 0.05);
  const dnfCount = values.filter((v) => v === null).length;
  if (dnfCount > trim) return { value: null, dnf: true };
  const sorted = values.map((v) => (v === null ? Number.MAX_SAFE_INTEGER : v)).sort((a, b) => a - b);
  let sum = 0;
  for (let i = trim; i < n - trim; i++) sum += sorted[i];
  return { value: Math.round(sum / (n - 2 * trim)), dnf: false };
}

export function recomputeSolves(solvesDesc: SolveDto[]): { solves: SolveDto[]; stats: SessionStatsDto } {
  const asc = [...solvesDesc].reverse();
  const windowTimes: (number | null)[] = [];
  let bestAo5: number | null = null;
  let bestAo12: number | null = null;

  const updatedAsc = asc.map((s) => {
    const eff = s.penalty === 'DNF' ? null : s.penalty === 'PLUS2' ? s.rawMs + 2000 : s.rawMs;
    windowTimes.push(eff);
    const ao5 = windowTimes.length >= 5 ? calcTrimmedAvg(windowTimes.slice(-5)) : null;
    const ao12 = windowTimes.length >= 12 ? calcTrimmedAvg(windowTimes.slice(-12)) : null;
    if (ao5?.value != null && (bestAo5 === null || ao5.value < bestAo5)) bestAo5 = ao5.value;
    if (ao12?.value != null && (bestAo12 === null || ao12.value < bestAo12)) bestAo12 = ao12.value;
    return {
      ...s,
      effectiveMs: eff,
      ao5Ms: ao5?.value ?? null,
      ao5Dnf: ao5?.dnf ?? false,
      ao12Ms: ao12?.value ?? null,
      ao12Dnf: ao12?.dnf ?? false,
    };
  });

  const valid = windowTimes.filter((t): t is number => t !== null);
  const last = updatedAsc[updatedAsc.length - 1];
  const ao50 = windowTimes.length >= 50 ? calcTrimmedAvg(windowTimes.slice(-50)) : null;

  const stats: SessionStatsDto = {
    totalSolves: updatedAsc.length,
    validSolves: valid.length,
    bestSingleMs: valid.length ? Math.min(...valid) : null,
    worstSingleMs: valid.length ? Math.max(...valid) : null,
    meanMs: valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null,
    currentAo5Ms: last?.ao5Ms ?? null,
    currentAo5Dnf: last?.ao5Dnf ?? false,
    bestAo5Ms: bestAo5,
    currentAo12Ms: last?.ao12Ms ?? null,
    currentAo12Dnf: last?.ao12Dnf ?? false,
    bestAo12Ms: bestAo12,
    currentAo50Ms: ao50?.value ?? null,
    currentAo50Dnf: ao50?.dnf ?? false,
  };

  return { solves: updatedAsc.reverse(), stats };
}
