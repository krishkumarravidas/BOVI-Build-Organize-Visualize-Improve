import { computeIpcc, fmtMark, parseMark, sanitizeIpcc, seeTheoryTarget, type IpccMarks } from './ipcc';

const marks = (m: Partial<IpccMarks>): IpccMarks => ({ labExp: [], ...m });
const statuses = (m: IpccMarks) => Object.fromEntries(computeIpcc(m).rules.map((r) => [r.key, r.status]));

describe('IPCC formulas', () => {
  it('computes CIE, SEE and total', () => {
    const r = computeIpcc(marks({ ia1: 30, ia2: 34, labExp: [25, 27, 26], labTest: 40, seeTheory: 40, seeLab: 35 }));
    expect(r.ia).toBeCloseTo(20); // 64 / 80 × 25
    expect(r.exp).toBeCloseTo(13); // avg 26 / 30 × 15
    expect(r.lt).toBeCloseTo(8); // 40 / 50 × 10
    expect(r.cie).toBeCloseTo(41);
    expect(r.labScaled).toBeCloseTo(14); // 35 / 50 × 20
    expect(r.see).toBeCloseTo(27); // (40 + 14) / 2
    expect(r.total).toBeCloseTo(68);
    expect(r.status).toBe('pass');
    expect(r.grade).toBeNull();
    expect(r.reappearBoth).toBe(false);
  });

  it('keeps fractions exact (no rounding)', () => {
    const r = computeIpcc(marks({ ia1: 21, ia2: 22, labExp: [17, 20], labTest: 33 }));
    expect(r.cie).toBeCloseTo((43 / 80) * 25 + (18.5 / 30) * 15 + (33 / 50) * 10, 10);
    expect(fmtMark(r.cie!)).toBe('29.29');
  });
});

describe('pass rules', () => {
  const base = { ia1: 30, ia2: 34, labExp: [25, 27, 26], labTest: 40 }; // CIE 41

  it('fails CIE under 20 and says you are not eligible for the SEE', () => {
    const m = marks({ ia1: 10, ia2: 12, labExp: [15], labTest: 20 }); // 6.875 + 7.5 + 4
    const r = computeIpcc(m);
    expect(r.cie).toBeCloseTo(18.375);
    expect(statuses(m).cie).toBe('fail');
    expect(r.status).toBe('fail');
    expect(r.grade).toBe('F');
    expect(r.seeTheoryNeeded).toMatchObject({ marks: null, possible: false });
    expect(r.seeTheoryNeeded.reason).toMatch(/not eligible/);
  });

  it('SEE theory under 28 is F and reappear for both', () => {
    const r = computeIpcc(marks({ ...base, seeTheory: 27, seeLab: 50 }));
    expect(r.rules.find((x) => x.key === 'seeTheory')?.status).toBe('fail');
    expect(r.grade).toBe('F');
    expect(r.reappearBoth).toBe(true);
  });

  it('scaled SEE lab under 7 is F and reappear for both', () => {
    const r = computeIpcc(marks({ ...base, seeTheory: 70, seeLab: 17 })); // 6.8 / 20
    expect(r.rules.find((x) => x.key === 'labScaled')?.status).toBe('fail');
    expect(r.reappearBoth).toBe(true);
    expect(computeIpcc(marks({ ...base, seeTheory: 70, seeLab: 18 })).rules.find((x) => x.key === 'labScaled')?.status).toBe('pass'); // 7.2
  });

  it('exactly on every line passes those lines; the total can still fail', () => {
    // CIE exactly 20 (10 + 10 + 0), SEE exactly 18 ((28 + 8) / 2) → total 38.
    const m = marks({ ia1: 16, ia2: 16, labExp: [20], labTest: 0, seeTheory: 28, seeLab: 20 });
    const s = statuses(m);
    expect(s).toEqual({ cie: 'pass', see: 'pass', seeTheory: 'pass', labScaled: 'pass', total: 'fail' });
    const r = computeIpcc(m);
    expect(r.total).toBeCloseTo(38);
    expect(r.grade).toBe('F');
    expect(r.reappearBoth).toBe(false);
  });

  it('SEE under 18 fails even when theory and lab each pass', () => {
    const r = computeIpcc(marks({ ...base, seeTheory: 28, seeLab: 18 })); // (28 + 7.2) / 2 = 17.6
    expect(r.rules.find((x) => x.key === 'see')?.status).toBe('fail');
  });
});

describe('pending fields', () => {
  it('shows empty fields as pending, not 0', () => {
    const r = computeIpcc(marks({ ia1: 30 }));
    expect(r.cie).toBeNull();
    expect(r.ciePending).toEqual(['IA2', 'lab experiments', 'lab test']);
    expect(r.cieSoFar).toBeCloseTo(9.375);
    expect(r.see).toBeNull();
    expect(r.total).toBeNull();
    expect(r.status).toBe('pending');
    expect(r.rules.every((x) => x.status === 'pending')).toBe(true);
  });

  it('a 0 that was entered counts as 0', () => {
    expect(computeIpcc(marks({ ia1: 30, ia2: 30, labExp: [20], labTest: 0 })).cie).not.toBeNull();
  });

  it('a known failure shows even while other fields are pending', () => {
    const r = computeIpcc(marks({ seeTheory: 20 }));
    expect(r.status).toBe('fail');
    expect(r.reappearBoth).toBe(true);
  });
});

describe('SEE theory needed to pass', () => {
  it('takes the strictest of the theory, SEE and total rules', () => {
    // CIE 41, lab 14: theory ≥ 28 wins.
    expect(seeTheoryTarget(41, 14)).toEqual({ marks: 28, possible: true, assumesMinLab: false });
    // CIE 20, lab 8: total needs 2 × 20 − 8 = 32.
    expect(seeTheoryTarget(20, 8).marks).toBe(32);
    // CIE 30, lab 7.2: SEE needs 36 − 7.2 = 28.8 → 29.
    expect(seeTheoryTarget(30, 7.2).marks).toBe(29);
  });

  it('assumes the minimum passing lab when SEE lab is pending', () => {
    expect(seeTheoryTarget(41, null)).toEqual({ marks: 29, possible: true, assumesMinLab: true }); // 36 − 7
  });

  it('needs CIE first', () => {
    expect(seeTheoryTarget(null, 14).marks).toBeNull();
  });

  it('says the SEE lab mark needed', () => {
    expect(computeIpcc(marks({})).seeLabNeeded).toBe(18); // 17.5 → 18 / 50
  });
});

describe('input', () => {
  it('parses marks with ranges; empty is pending', () => {
    expect(parseMark('', 'ia1')).toEqual({ value: null });
    expect(parseMark(' 35 ', 'ia1')).toEqual({ value: 35 });
    expect(parseMark('41', 'ia1')).toEqual({ error: 'Between 0 and 40' });
    expect(parseMark('80', 'seeTheory')).toEqual({ value: 80 });
    expect(parseMark('abc', 'labTest')).toEqual({ error: 'Enter a number' });
    expect(parseMark('-1', 'labExp')).toEqual({ error: 'Between 0 and 30' });
  });

  it('cleans stored data', () => {
    expect(sanitizeIpcc({ dsa: { ia1: 30, ia2: 99, labExp: [10, 'x', 40, 25], seeTheory: null } })).toEqual({
      dsa: { ia1: 30, ia2: null, labExp: [10, 25], labTest: null, seeTheory: null, seeLab: null },
    });
    expect(sanitizeIpcc('nope')).toBeUndefined();
  });
});
