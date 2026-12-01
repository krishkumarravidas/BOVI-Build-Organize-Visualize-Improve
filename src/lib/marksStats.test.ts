import { emptyCollege, type CollegeState } from './college';
import { marksByAssessment, marksBySemester, marksBySubject, marksOverview } from './marksStats';

const college = (): CollegeState => ({
  ...emptyCollege(),
  grade: { internalWeight: 50, finalMax: 100, target: 60 },
  subjects: [
    { id: 'dsa', name: 'DSA', short: 'DSA', color: '#000' },
    { id: 'ai', name: 'AI', short: 'AI', color: '#000' },
    { id: 'java', name: 'Java', short: 'Java', color: '#000' },
    { id: 'none', name: 'No marks', short: 'NM', color: '#000' },
  ],
  marks: [
    { id: '1', subjectId: 'dsa', label: 'IA1', scored: 45, outOf: 50 },
    { id: '2', subjectId: 'dsa', label: 'IA2', scored: 40, outOf: 50 },
    { id: '3', subjectId: 'ai', label: 'IA 1', scored: 10, outOf: 50 },
    { id: '4', subjectId: 'java', label: 'ia1', scored: 30, outOf: 50 },
  ],
});

describe('marksBySubject', () => {
  it('works out internals and what the final needs', () => {
    const rows = marksBySubject(college());
    const by = Object.fromEntries(rows.map((r) => [r.subject.id, r]));
    expect(by.dsa).toMatchObject({ percent: 85, status: 'ok', neededInFinal: 35 });
    expect(by.java.percent).toBe(60);
    expect(by.java).toMatchObject({ neededInFinal: 60, status: 'ok' });
    // AI: 20% internals → needs 100/100 for 60% overall.
    expect(by.ai).toMatchObject({ percent: 20, neededInFinal: 100, status: 'hard' });
    expect(by.none).toMatchObject({ percent: null, status: 'none' });
  });

  it('says covered when internals alone reach the target', () => {
    const c = { ...college(), grade: { internalWeight: 80, finalMax: 100, target: 60 } };
    expect(marksBySubject(c).find((r) => r.subject.id === 'dsa')?.status).toBe('covered');
  });

  it('flags a target that is out of reach', () => {
    const c = { ...college(), grade: { internalWeight: 50, finalMax: 100, target: 70 } };
    expect(marksBySubject(c).find((r) => r.subject.id === 'ai')?.status).toBe('impossible');
  });
});

describe('marksOverview', () => {
  it('finds overall %, best and weakest', () => {
    const o = marksOverview(marksBySubject(college()));
    expect(Math.round(o.percent!)).toBe(63); // 125/200
    expect(o.best?.subject.id).toBe('dsa');
    expect(o.weakest?.subject.id).toBe('ai');
    expect(o.subjectsWithMarks).toBe(3);
    expect(o.atRisk).toBe(1);
  });
});

describe('marksByAssessment', () => {
  it('groups labels loosely and averages each entry equally', () => {
    const a = marksByAssessment(college().marks);
    expect(a.map((x) => [x.label, Math.round(x.percent), x.count])).toEqual([
      ['IA1', 57, 3],
      ['IA2', 80, 1],
    ]);
  });
});

describe('marksBySemester', () => {
  it('lists semesters with marks, current last', () => {
    const c = college();
    const withPast: CollegeState = {
      ...c,
      semester: { id: 's4', name: 'Sem 4' },
      pastSemesters: [
        { id: 's3', name: 'Sem 3', data: { ...emptyCollege(), marks: [{ id: 'x', subjectId: 'a', label: 'IA1', scored: 35, outOf: 50 }] } },
        { id: 's2', name: 'Sem 2', data: { ...emptyCollege(), marks: [] } },
      ],
    };
    expect(marksBySemester(withPast).map((s) => [s.name, Math.round(s.percent), s.current])).toEqual([
      ['Sem 3', 70, false],
      ['Sem 4', 63, true],
    ]);
  });
});
