import type { FlowReport } from '@omniboard/contracts';
import { buildReportCsvRows, reportCsvFileName, toCsv } from './analytics-csv';

const BOM = '﻿';

const BACKLOG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DONE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BOARD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const USER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const report: FlowReport = {
  from: '2026-11-01',
  to: '2026-11-02',
  columns: [
    { columnId: BACKLOG, boardId: BOARD, name: 'Бэклог', wipLimit: null, isDone: false },
    { columnId: DONE, boardId: BOARD, name: 'Готово', wipLimit: null, isDone: true },
  ],
  throughput: {
    daily: [
      { date: '2026-11-01', completed: 1 },
      { date: '2026-11-02', completed: 0 },
    ],
    weekly: [{ weekStart: '2026-10-26', completed: 1 }],
  },
  leadTime: { count: 1, medianHours: 30, p85Hours: 30, averageHours: 30 },
  cycleTime: { count: 1, medianHours: 20, p85Hours: 20, averageHours: 20 },
  cumulativeFlow: {
    dates: ['2026-11-01', '2026-11-02'],
    series: [
      { columnId: BACKLOG, counts: [3, 2] },
      { columnId: DONE, counts: [0, 1] },
    ],
  },
  wipByColumn: [{ columnId: BACKLOG, count: 2, wipLimit: null }],
  byAssignee: [
    {
      userId: USER,
      displayName: '=HYPERLINK("http://evil.example")',
      completed: 1,
      medianCycleTimeHours: 20,
      inProgress: 0,
    },
    { userId: null, displayName: null, completed: 0, medianCycleTimeHours: null, inProgress: 1 },
  ],
};

describe('toCsv', () => {
  it('начинается с BOM, строки заканчиваются CRLF', () => {
    expect(
      toCsv([
        ['a', 'b'],
        ['c', 'd'],
      ]),
    ).toBe(`${BOM}a,b\r\nc,d\r\n`);
  });

  it('пустой набор строк — один BOM', () => {
    expect(toCsv([])).toBe(BOM);
  });

  it('ячейка с запятой, кавычкой или переводом строки берётся в кавычки, кавычки удваиваются', () => {
    const csv = toCsv([['a,b', 'говорит "да"', 'две\nстроки', 'и\r\nэти']]);
    expect(csv).toBe(`${BOM}"a,b","говорит ""да""","две\nстроки","и\r\nэти"\r\n`);
  });

  it('юникод и эмодзи проходят без изменений', () => {
    expect(toCsv([['Дарья Лаврова', 'naïve — 日本語', '🙂']])).toBe(
      `${BOM}Дарья Лаврова,naïve — 日本語,🙂\r\n`,
    );
  });

  it.each(['=1+1', '+7', '-2', '@SUM(A1)', '\tтаб', '\rвозврат'])(
    'текст %j, который читается как формула, получает префикс апостроф',
    (cell) => {
      const csv = toCsv([[cell]]);
      expect(csv.startsWith(`${BOM}'`) || csv.startsWith(`${BOM}"'`)).toBe(true);
      expect(csv).toContain(`'${cell}`);
    },
  );

  it('защита формул срабатывает до кавычек: префикс внутри кавычек', () => {
    expect(toCsv([['=A1,B1']])).toBe(`${BOM}"'=A1,B1"\r\n`);
  });

  it('формула не в начале ячейки и обычный текст не меняются', () => {
    expect(toCsv([['a=b', 'x-y', 'email@example.org']])).toBe(
      `${BOM}a=b,x-y,email@example.org\r\n`,
    );
  });

  it('числа, в том числе отрицательные, остаются числами без префикса; null — пустая ячейка', () => {
    expect(toCsv([[-5, 0, 3.4, null, 'x']])).toBe(`${BOM}-5,0,3.4,,x\r\n`);
  });
});

describe('buildReportCsvRows', () => {
  it('первая строка — заголовок, дальше разделы отчёта с названиями колонок', () => {
    const rows = buildReportCsvRows(report);

    expect(rows[0]).toEqual(['Раздел', 'Группа', 'Показатель', 'Значение']);
    expect(rows).toContainEqual(['Закрыто за неделю', '2026-10-26', 'Карточек', 1]);
    expect(rows).toContainEqual(['Накопительный поток', '2026-11-02', 'Готово', 1]);
    expect(rows).toContainEqual(['WIP по колонкам', 'Бэклог', 'Карточек', 2]);
    expect(rows).toContainEqual(['Сводка', '2026-11-01', 'Время цикла, медиана, ч', 20]);
  });

  it('группа без исполнителя названа по-русски и стоит после людей', () => {
    const groups = buildReportCsvRows(report)
      .filter((row) => row[0] === 'По исполнителям')
      .map((row) => row[1]);

    expect(groups.at(-1)).toBe('Без исполнителя');
  });

  it('имя исполнителя с формулой попадает в файл с защитой', () => {
    const csv = toCsv(buildReportCsvRows(report));

    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
  });
});

describe('reportCsvFileName', () => {
  it('содержит период отчёта', () => {
    expect(reportCsvFileName(report)).toBe('analytics_2026-11-01_2026-11-02.csv');
  });
});
