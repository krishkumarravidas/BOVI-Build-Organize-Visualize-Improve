/**
 * IPCC (integrated theory + lab) marks for BMSIT, 2025 scheme, semester 3 onwards.
 *
 *   CIE /50 = (ia1 + ia2) / 80 × 25  +  avg(lab experiments) / 30 × 15  +  labTest / 50 × 10
 *   SEE /50 = (seeTheory + seeLab / 50 × 20) / 2
 *   Total /100 = CIE + SEE
 *
 * Pass only if CIE ≥ 20, SEE ≥ 18, SEE theory ≥ 28/80, scaled SEE lab ≥ 7/20 and total ≥ 40.
 * Failing SEE theory or SEE lab means grade F and reappearing for both.
 *
 * A field that hasn't been entered is pending, never 0. No rounding: values are kept exact.
 */

export interface IpccMarks {
  ia1?: number | null;
  ia2?: number | null;
  /** One score per lab experiment (each out of 30). */
  labExp: number[];
  labTest?: number | null;
  seeTheory?: number | null;
  seeLab?: number | null;
}

export const IPCC_MAX = { ia1: 40, ia2: 40, labExp: 30, labTest: 50, seeTheory: 80, seeLab: 50 } as const;
export type IpccField = keyof typeof IPCC_MAX;

export const IPCC_RULES = {
  cie: 20,
  see: 18,
  seeTheory: 28,
  labScaled: 7,
  total: 40,
} as const;

export type RuleKey = keyof typeof IPCC_RULES;
export type RuleStatus = 'pass' | 'fail' | 'pending';

export interface IpccRule {
  key: RuleKey;
  label: string;
  /** e.g. "CIE ≥ 20 / 50" */
  requirement: string;
  value: number | null;
  status: RuleStatus;
}

export interface IpccResult {
  ia: number | null;
  exp: number | null;
  lt: number | null;
  cie: number | null;
  /** Sum of the CIE parts entered so far. */
  cieSoFar: number;
  /** CIE parts still missing, e.g. ["IA2", "lab test"]. */
  ciePending: string[];
  labScaled: number | null;
  see: number | null;
  total: number | null;
  rules: IpccRule[];
  status: RuleStatus;
  /** "F" when any rule fails. */
  grade: 'F' | null;
  /** SEE theory or SEE lab failed: reappear for both. */
  reappearBoth: boolean;
  seeTheoryNeeded: SeeTarget;
  /** Least SEE lab mark (out of 50) for the scaled lab to reach 7/20. */
  seeLabNeeded: number;
}

export interface SeeTarget {
  /** Least whole SEE theory mark (out of 80) that passes every rule, or null when it can't be worked out yet. */
  marks: number | null;
  /** False when even 80/80 isn't enough, or CIE is under 20 (not eligible). */
  possible: boolean;
  /** SEE lab not entered yet: the target assumes the minimum passing lab (7/20). */
  assumesMinLab: boolean;
  /** Why there's no number yet. */
  reason?: string;
}

const EPS = 1e-9;
const has = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
const atLeast = (v: number, min: number) => v + EPS >= min;

export function emptyIpcc(): IpccMarks {
  return { labExp: [] };
}

export function computeIpcc(m: IpccMarks): IpccResult {
  // ----- CIE -----
  const ia = has(m.ia1) && has(m.ia2) ? ((m.ia1 + m.ia2) / 80) * 25 : null;
  const exps = m.labExp.filter(has);
  const exp = exps.length ? (exps.reduce((a, b) => a + b, 0) / exps.length / 30) * 15 : null;
  const lt = has(m.labTest) ? (m.labTest / 50) * 10 : null;
  const cie = ia !== null && exp !== null && lt !== null ? ia + exp + lt : null;
  const ciePending = [
    ...(has(m.ia1) ? [] : ['IA1']),
    ...(has(m.ia2) ? [] : ['IA2']),
    ...(exps.length ? [] : ['lab experiments']),
    ...(has(m.labTest) ? [] : ['lab test']),
  ];
  // What the entered parts add up to so far (each IA test is worth 12.5 of the 25).
  const iaSoFar = (has(m.ia1) ? (m.ia1 / 80) * 25 : 0) + (has(m.ia2) ? (m.ia2 / 80) * 25 : 0);
  const cieSoFar = iaSoFar + (exp ?? 0) + (lt ?? 0);

  // ----- SEE -----
  const labScaled = has(m.seeLab) ? (m.seeLab / 50) * 20 : null;
  const see = has(m.seeTheory) && labScaled !== null ? (m.seeTheory + labScaled) / 2 : null;
  const total = cie !== null && see !== null ? cie + see : null;

  const rule = (key: RuleKey, label: string, requirement: string, value: number | null): IpccRule => ({
    key,
    label,
    requirement,
    value,
    status: value === null ? 'pending' : atLeast(value, IPCC_RULES[key]) ? 'pass' : 'fail',
  });
  const rules: IpccRule[] = [
    rule('cie', 'CIE', 'at least 20 / 50', cie),
    rule('see', 'SEE', 'at least 18 / 50', see),
    rule('seeTheory', 'SEE theory', 'at least 28 / 80', has(m.seeTheory) ? m.seeTheory : null),
    rule('labScaled', 'SEE lab (scaled)', 'at least 7 / 20', labScaled),
    rule('total', 'Total', 'at least 40 / 100', total),
  ];
  const status: RuleStatus = rules.some((r) => r.status === 'fail') ? 'fail' : rules.every((r) => r.status === 'pass') ? 'pass' : 'pending';
  const reappearBoth = rules.some((r) => (r.key === 'seeTheory' || r.key === 'labScaled') && r.status === 'fail');

  return {
    ia,
    exp,
    lt,
    cie,
    cieSoFar,
    ciePending,
    labScaled,
    see,
    total,
    rules,
    status,
    grade: status === 'fail' ? 'F' : null,
    reappearBoth,
    seeTheoryNeeded: seeTheoryTarget(cie, labScaled),
    // seeLab / 50 × 20 ≥ 7  →  seeLab ≥ 17.5
    seeLabNeeded: Math.ceil((IPCC_RULES.labScaled / 20) * 50 - EPS),
  };
}

/**
 * Least SEE theory mark that passes every rule:
 *   theory ≥ 28;  (theory + lab) / 2 ≥ 18  →  theory ≥ 36 − lab;  cie + (theory + lab) / 2 ≥ 40  →  theory ≥ 80 − 2·cie − lab
 */
export function seeTheoryTarget(cie: number | null, labScaled: number | null): SeeTarget {
  if (cie === null) return { marks: null, possible: true, assumesMinLab: labScaled === null, reason: 'Enter all CIE marks first.' };
  if (!atLeast(cie, IPCC_RULES.cie)) return { marks: null, possible: false, assumesMinLab: labScaled === null, reason: 'CIE is under 20, so you are not eligible for the SEE.' };
  const lab = labScaled ?? IPCC_RULES.labScaled;
  const raw = Math.max(IPCC_RULES.seeTheory, 2 * IPCC_RULES.see - lab, 2 * (IPCC_RULES.total - cie) - lab);
  const marks = Math.ceil(raw - EPS);
  if (marks > IPCC_MAX.seeTheory) return { marks, possible: false, assumesMinLab: labScaled === null, reason: 'Even 80/80 in theory isn’t enough with this lab mark.' };
  return { marks, possible: true, assumesMinLab: labScaled === null };
}

/** Accepts a typed value: "" → pending (null); otherwise a number in range, or an error. */
export function parseMark(text: string, field: IpccField): { value: number | null } | { error: string } {
  const t = text.trim();
  if (!t) return { value: null };
  const n = Number(t);
  if (!Number.isFinite(n)) return { error: 'Enter a number' };
  if (n < 0 || n > IPCC_MAX[field]) return { error: `Between 0 and ${IPCC_MAX[field]}` };
  return { value: n };
}

/** Cleans stored IPCC marks (old or hand-edited data). */
export function sanitizeIpcc(value: unknown): Record<string, IpccMarks> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const out: Record<string, IpccMarks> = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const num = (k: IpccField) => (typeof r[k] === 'number' && Number.isFinite(r[k]) && (r[k] as number) >= 0 && (r[k] as number) <= IPCC_MAX[k] ? (r[k] as number) : null);
    out[id] = {
      ia1: num('ia1'),
      ia2: num('ia2'),
      labExp: Array.isArray(r.labExp) ? r.labExp.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= IPCC_MAX.labExp) : [],
      labTest: num('labTest'),
      seeTheory: num('seeTheory'),
      seeLab: num('seeLab'),
    };
  }
  return out;
}

/** "23.13" style: up to 2 decimals, no trailing zeros. */
export function fmtMark(n: number): string {
  return String(Math.round(n * 100) / 100);
}
