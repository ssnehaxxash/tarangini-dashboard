/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFilings } from './parse';

const sample = () => parseFilings(readFileSync('public/filings.json', 'utf-8').replace(/^\uFEFF/, ''));
const find = (id: string) => sample().filings.find((f) => f.ref.id === id);
const wrap = (...filings: unknown[]) => JSON.stringify({ filings });
const accounts = { id: 'A1', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'lakhs', revenue: 5, profit: 1 };

describe('parseFilings', () => {
  it('counts the two S1081 copies once', () => {
    const result = sample();
    expect(result.rawCount).toBe(19);
    expect(result.filings).toHaveLength(18);
    expect(find('S1081')?.duplicates).toHaveLength(1);
  });

  it('converts units to rupees and keeps the reported value', () => {
    expect(find('S1014')?.revenue?.inr).toBe(1_840_000);
    expect(find('S1042')?.revenue?.inr).toBe(9_640_000);
    expect(find('S1204')?.revenue).toEqual({ inr: 63_800_000, reportedValue: 6.38, reportedUnit: 'crores' });
  });

  it('does not use either record when one ID has different content', () => {
    const result = parseFilings(wrap(accounts, { ...accounts, revenue: 6 }));
    expect(result.filings.map((f) => f.conflicted)).toEqual([true, true]);
  });

  it('does not guess an unknown unit', () => {
    const result = parseFilings(wrap({ ...accounts, unit: 'millions' }));
    expect(result.filings[0].revenue).toEqual(undefined);
    expect(result.issues.map((i) => i.code)).toEqual(['BAD_MONEY']);
  });

  it('keeps good records and reports bad ones', () => {
    const result = parseFilings(wrap(accounts, null, { id: 'A2' }));
    expect(result.filings).toHaveLength(1);
    expect(result.issues).toHaveLength(2);
  });

  it('rejects unusable files', () => {
    expect(() => parseFilings('{oops')).toThrow(/not valid JSON/);
    expect(() => parseFilings('{"hello":1}')).toThrow(/filings/);
    expect(() => parseFilings(wrap())).toThrow(/empty/);
    expect(() => parseFilings(wrap(null))).toThrow(/No usable/);
  });
});