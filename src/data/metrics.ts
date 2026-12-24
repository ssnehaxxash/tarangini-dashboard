import type { ProcessedFiling } from './filingsLoader';
import type { MoneyUnit } from '../types/filings';

export interface DashboardSummary {
  totalRawRecords: number;
  processedCount: number;
  trendCount: number;
  flaggedCount: number;
  supersededCount: number;
  missingPeriodCount: number;
}

export function normalizeToCrore(value: number | null | undefined, unit?: MoneyUnit | string): number | null {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return null;
  }
  switch (unit) {
    case 'INR_CRORE':
      return value;
    case 'INR_LAKH':
      return value / 100;
    case 'INR':
      return value / 10_000_000;
    default:
      return value;
  }
}

export function summarizeFilings(rawCount: number, processed: ProcessedFiling[]): DashboardSummary {
  return {
    totalRawRecords: rawCount,
    processedCount: processed.length,
    trendCount: processed.filter((p) => p.includeInTrends).length,
    flaggedCount: processed.filter((p) => p.status === 'flagged').length,
    supersededCount: processed.filter((p) => p.status === 'superseded').length,
    missingPeriodCount: processed.filter((p) => p.isMissingPeriod).length,
  };
}
