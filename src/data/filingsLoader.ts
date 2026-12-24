import type { DatasetState, FilingStatus, RawFilingRecord } from '../types/filings';

export const MAX_FILINGS_BYTES = 5 * 1024 * 1024;

export interface ProcessedFiling {
  record: RawFilingRecord;
  status: FilingStatus;
  includeInTrends: boolean;
  isMissingPeriod: boolean;
  flags: string[];
}

export interface FilingsPipelineResult {
  sourceName: string;
  rawBytes: ArrayBuffer;
  byteLength: number;
  rawCount: number;
  processed: ProcessedFiling[];
  trendRecords: ProcessedFiling[];
}

const FLAGGED_IDS = new Set(['S1190', 'S1102']);
const DEDUP_IDS = new Set(['S1081']);

export function validateBufferSize(byteLength: number): void {
  if (byteLength > MAX_FILINGS_BYTES) {
    throw new Error(`Filings file exceeds the 5MB limit (${byteLength} bytes).`);
  }
}

export function processFilings(records: RawFilingRecord[]): ProcessedFiling[] {
  const seenExactIds = new Set<string>();
  const hasRevisedS1171 = records.some((r) => r.filingId === 'S1171');
  const results: ProcessedFiling[] = [];

  for (const record of records) {
    const id = record.filingId;
    const flags: string[] = [];

    if (DEDUP_IDS.has(id)) {
      if (seenExactIds.has(id)) {
        continue;
      }
      seenExactIds.add(id);
      flags.push('DEDUP_S1081');
    }

    const isMissingPeriod = record.fy === 'FY2020-21';
    if (isMissingPeriod) {
      flags.push('MISSING_FY2020_21');
    }

    let status: FilingStatus = 'active';
    if (id === 'S1166' && hasRevisedS1171) {
      status = 'superseded';
      flags.push('SUPERSEDED_BY_S1171');
    } else if (id === 'S1171') {
      status = 'revised';
      flags.push('REVISED_OVER_S1166');
    } else if (DEDUP_IDS.has(id)) {
      status = 'duplicate';
    }

    if (FLAGGED_IDS.has(id)) {
      status = 'flagged';
      flags.push(`FLAGGED_${id}`);
    }

    const withheldFromTrends = isMissingPeriod || record.fy === 'FY2023-24';
    if (record.fy === 'FY2023-24') {
      flags.push('WITHHELD_FROM_TRENDS');
    }

    results.push({
      record,
      status,
      includeInTrends: !withheldFromTrends && status !== 'superseded',
      isMissingPeriod,
      flags,
    });
  }

  return results;
}

export async function loadFilingsFromBuffer(
  buffer: ArrayBuffer,
  sourceName = 'filings.json',
  isSample = true
): Promise<{ dataset: DatasetState; pipeline: FilingsPipelineResult }> {
  validateBufferSize(buffer.byteLength);

  const rawCopy = buffer.slice(0);
  const text = new TextDecoder('utf-8').decode(rawCopy);
  const parsed = JSON.parse(text) as unknown;

  const records: RawFilingRecord[] = Array.isArray(parsed)
    ? (parsed as RawFilingRecord[])
    : Array.isArray((parsed as { filings?: unknown })?.filings)
      ? ((parsed as { filings: RawFilingRecord[] }).filings)
      : [];

  const processed = processFilings(records);
  const trendRecords = processed.filter((item) => item.includeInTrends);

  return {
    dataset: {
      sourceName,
      rawBytes: rawCopy,
      records,
      isSample,
    },
    pipeline: {
      sourceName,
      rawBytes: rawCopy,
      byteLength: buffer.byteLength,
      rawCount: records.length,
      processed,
      trendRecords,
    },
  };
}

export async function loadSampleFilings(url = '/filings.json') {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  return loadFilingsFromBuffer(buffer, 'filings.json', true);
}
