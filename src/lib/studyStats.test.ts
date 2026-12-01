import { emptyProjects, type ProjectsState } from './projects';
import { studyByDayPart, studyDayMap, studyLevel, studySessionStats, weeklyStudy } from './studyStats';

const at = (d: number, h: number, minutes: number, subjectId: string | null = 'dsa') => ({ id: `${d}-${h}`, start: new Date(2026, 11, d, h).getTime(), minutes, ...(subjectId ? { subjectId } : { projectId: 'p' }) });
const p = (): ProjectsState => ({
  ...emptyProjects(),
  focus: [at(1, 9, 25), at(1, 20, 50, 'ai'), at(3, 2, 15), at(8, 14, 90), at(9, 19, 25), at(9, 21, 120, null)],
});
const ms = (d: number) => new Date(2026, 11, d).getTime();

describe('studyStats', () => {
  it('maps minutes per day and skips project focus', () => {
    const m = studyDayMap(p(), '2026-12-01', '2026-12-09');
    expect([...m.entries()]).toEqual([
      ['2026-12-01', 75],
      ['2026-12-03', 15],
      ['2026-12-08', 90],
      ['2026-12-09', 25],
    ]);
  });

  it('totals Monday-start weeks, oldest first', () => {
    // 2026-12-09 is a Wednesday; weeks start Mon 23 Nov, 30 Nov, 7 Dec.
    expect(weeklyStudy(p(), '2026-12-09', 3)).toEqual([
      { start: '2026-11-23', minutes: 0 },
      { start: '2026-11-30', minutes: 90 },
      { start: '2026-12-07', minutes: 115 },
    ]);
  });

  it('splits by part of the day', () => {
    expect(studyByDayPart(p(), ms(1), ms(10))).toEqual([15, 25, 90, 75]);
  });

  it('summarises sessions', () => {
    expect(studySessionStats(p(), ms(1), ms(10))).toEqual({ sessions: 5, totalMin: 205, avgMin: 41, longestMin: 90, bestDay: { day: '2026-12-08', minutes: 90 }, activeDays: 4 });
    expect(studySessionStats(p(), ms(20), ms(21))).toMatchObject({ sessions: 0, avgMin: 0, bestDay: null });
  });

  it('shades heatmap days by minutes', () => {
    expect([0, 10, 30, 59, 60, 119, 120, 300].map(studyLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });
});
