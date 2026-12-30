import { CFOP_HANDBOOK, type CfopCase } from '../data/cfopHandbook';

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

export const ALL_ZBLL_CASES: CfopCaseWithGroup[] = CFOP_HANDBOOK.zbll.flatMap((g) =>
  g.cases.map((item) => ({ item, groupTitle: g.title }))
);

export const OLL_BY_ID: Record<string, CfopCaseWithGroup> = Object.fromEntries(
  ALL_OLL_CASES.map((entry) => [entry.item.id, entry])
);

export const PLL_BY_ID: Record<string, CfopCaseWithGroup> = Object.fromEntries(
  ALL_PLL_CASES.map((entry) => [entry.item.id, entry])
);

const AUF_CHOICES = ['', 'U', "U'", 'U2'] as const;

interface MoveToken {
  base: string;
  turns: number;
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

export function buildSingleCaseSetupScramble(algorithm: string): string {
  return formatTokens(simplifyTokens(invertTokens(parseMoveTokens(algorithm))));
}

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
