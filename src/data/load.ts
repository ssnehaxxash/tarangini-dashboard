import { parseFilings, type ParseResult } from './parse';
import { buildYears, type YearIssue, type YearSummary } from './years';

export const MAX_BYTES = 5 * 1024 * 1024;

export type Dataset = {
  fileName: string;
  bytes: ArrayBuffer; // the untouched original, used for download
  parsed: ParseResult;
  years: YearSummary[];
  yearIssues: YearIssue[];
};

// Throws on any unusable file, so the caller can keep what it is already showing.
export function readDataset(bytes: ArrayBuffer, fileName: string): Dataset {
  if (bytes.byteLength > MAX_BYTES) throw new Error('The file is larger than the 5 MB limit.');
  const original = bytes.slice(0);
  const parsed = parseFilings(new TextDecoder('utf-8').decode(original));
  const { years, issues } = buildYears(parsed.filings);
  return { fileName, bytes: original, parsed, years, yearIssues: issues };
}