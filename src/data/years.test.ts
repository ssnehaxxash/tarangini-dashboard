/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFilings } from './parse';
import { buildYears, latestRevenueChange } from './years';

const text = readFileSync('public/filings.json', 'utf-8').replace(/^\uFEFF/, '');
const { filings } = parseFilings(text);
const { years, issues } = buildYears(filings);
const year = (fy: string) => years.find((y) => y.financialYear === fy);

const accounts = (start: number, revenue: number) => ({
  id: `A${start}`, form: 'Accounts', filed: `${start + 1}-10-01`,
  financial_year: `${start}-${String(start + 1).slice(2)}`,
  unit: 'lakhs', revenue, profit: 1,
});
const run = (...rows: unknown[]) => buildYears(parseFilings(JSON.stringify({ filings: rows })).filings);

describe('buildYears on the sample', () => {
  it('builds a continuous sequence with usable trend years', () => {
    expect(years).toHaveLength(9);
    expect(years.filter((y) => y.status === 'usable').map((y) => y.financialYear)).toEqual(
      ['2016-17', '2017-18', '2018-19', '2019-20', '2021-22', '2022-23', '2024-25'],
    );
  });

  it('selects the revision and keeps the original', () => {
    expect(year('2021-22')?.selected?.ref.id).toBe('S1171');
    expect(year('2021-22')?.superseded.map((f) => f.ref.id)).toEqual(['S1166']);
  });

  it('separates missing from withheld', () => {
    expect(year('2020-21')?.status).toBe('missing');
    expect(year('2023-24')?.status).toBe('withheld');
    expect(year('2023-24')?.candidates[0].revenue?.reportedValue).toBe(8.91);
  });

  it('flags the loan conflict', () => {
    const loan = issues.find((i) => i.code === 'LOAN_DATE_CONFLICT');
    expect(loan?.refs.map((r) => r.id)).toEqual(['S1190', 'S1102']);
  });

  it('reports a two-year change, not YoY', () => {
    const change = latestRevenueChange(years);
    expect(change?.yearsApart).toBe(2);
    expect(change?.percent.toFixed(1)).toBe('76.3');
  });
});

describe('unit check', () => {
  it('flags an outlier between two usable years', () => {
    const result = run(accounts(2019, 500), accounts(2020, 6), accounts(2021, 700));
    expect(result.years[1].status).toBe('withheld');
  });

  it('does not compare across a gap', () => {
    const result = run(accounts(2018, 500), accounts(2020, 6), accounts(2021, 700));
    expect(result.years[2].status).toBe('usable');
  });
});