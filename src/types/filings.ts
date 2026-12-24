export type MoneyUnit = 'INR' | 'INR_LAKH' | 'INR_CRORE';

export type FilingStatus = 'active' | 'revised' | 'superseded' | 'duplicate' | 'flagged';

export interface RawFilingRecord {
  filingId: string;
  fy?: string;
  formType?: string;
  filingDate?: string;
  revenue?: number | null;
  profit?: number | null;
  unit?: MoneyUnit | string;
  loanRef?: string;
  [key: string]: unknown;
}

export interface DatasetState {
  sourceName: string;
  rawBytes: ArrayBuffer;
  records: RawFilingRecord[];
  isSample: boolean;
}
