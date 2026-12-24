import { describe, expect, it } from 'vitest';
import {
  loadFilingsFromBuffer,
  MAX_FILINGS_BYTES,
  processFilings,
} from './filingsLoader';
import type { RawFilingRecord } from '../types/filings';

describe('filingsLoader', () => {
  it('enforces the 5MB buffer limit', async () => {
    const oversized = new ArrayBuffer(MAX_FILINGS_BYTES + 1);
    await expect(
      loadFilingsFromBuffer(oversized, 'big.json', false)
    ).rejects.toThrow(/5MB/);
  });

  it('preserves raw bytes without mutating the source buffer', async () => {
    const sample = JSON.stringify([{ filingId: 'S1001', fy: 'FY2021-22' }]);
    const encoder = new TextEncoder();
    const original = encoder.encode(sample).buffer;

    const { dataset, pipeline } = await loadFilingsFromBuffer(
      original,
      'filings.json',
      true
    );

    expect(dataset.rawBytes.byteLength).toBe(original.byteLength);
    expect(pipeline.byteLength).toBe(original.byteLength);
    expect(new TextDecoder().decode(dataset.rawBytes)).toBe(sample);
  });

  it('applies S1081 dedup, S1171/S1166 revision, FY2020-21 missing, FY2023-24 withholding, and S1190/S1102 flags', () => {
    const records: RawFilingRecord[] = [
      { filingId: 'S1081', fy: 'FY2021-22', revenue: 100 },
      { filingId: 'S1081', fy: 'FY2021-22', revenue: 100 },
      { filingId: 'S1166', fy: 'FY2022-23', revenue: 120 },
      { filingId: 'S1171', fy: 'FY2022-23', revenue: 125 },
      { filingId: 'S1000', fy: 'FY2020-21', revenue: null },
      { filingId: 'S1200', fy: 'FY2023-24', revenue: 150 },
      { filingId: 'S1190', fy: 'FY2022-23', revenue: 999 },
      { filingId: 'S1102', fy: 'FY2021-22', revenue: -50 },
    ];

    const processed = processFilings(records);
    const byId = new Map(processed.map((p) => [p.record.filingId, p]));

    expect(processed.filter((p) => p.record.filingId === 'S1081')).toHaveLength(1);
    expect(byId.get('S1166')?.status).toBe('superseded');
    expect(byId.get('S1166')?.includeInTrends).toBe(false);
    expect(byId.get('S1171')?.status).toBe('revised');
    expect(byId.get('S1171')?.includeInTrends).toBe(true);
    expect(byId.get('S1000')?.isMissingPeriod).toBe(true);
    expect(byId.get('S1000')?.includeInTrends).toBe(false);
    expect(byId.get('S1200')?.includeInTrends).toBe(false);
    expect(byId.get('S1190')?.status).toBe('flagged');
    expect(byId.get('S1102')?.status).toBe('flagged');
  });
});
