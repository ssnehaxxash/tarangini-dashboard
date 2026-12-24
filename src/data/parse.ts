// Turns the text of a filings file into typed records. The source is never edited:
// every parsed filing keeps its original object in `raw`.

export const MAX_RECORDS = 10_000;

const RUPEES_PER_UNIT: Record<string, number> = {
  rupees: 1,
  lakhs: 100_000,
  crores: 10_000_000,
};

export type SourceRef = { index: number; id: string };

export type Money = { inr: number; reportedValue: number; reportedUnit: string };

export type Filing = {
  ref: SourceRef;
  duplicates: SourceRef[]; // identical copies, counted once
  conflicted: boolean; // same ID, different content: do not use in figures
  raw: Readonly<Record<string, unknown>>;
  form: string;
  filedOn: string | null; // YYYY-MM-DD
  financialYear: string | null; // exactly as supplied
  revenue?: Money;
  profit?: Money;
};

export type Issue = {
  code: 'RECORD_REJECTED' | 'BAD_DATE' | 'DATE_FORMAT' | 'BAD_MONEY' | 'DUPLICATE' | 'ID_CONFLICT';
  message: string;
  refs: SourceRef[];
};

export type ParseResult = {
  company: string;
  rawCount: number;
  filings: Filing[];
  issues: Issue[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Accepts YYYY-MM-DD, or DD/MM/YYYY (the usual Indian order).
function parseDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso = local ? `${local[3]}-${local[2]}-${local[1]}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  // Rejects impossible dates such as 2021-02-30.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

// "2019-20" is valid; "2019-22" and "FY2019" are not.
function isFinancialYear(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  return match !== null && (Number(match[1]) + 1) % 100 === Number(match[2]);
}

function toMoney(value: unknown, unit: unknown): Money | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (typeof unit !== 'string' || !Object.hasOwn(RUPEES_PER_UNIT, unit)) return undefined;
  // Rounding removes floating-point noise from the multiplication.
  return { inr: Math.round(value * RUPEES_PER_UNIT[unit]), reportedValue: value, reportedUnit: unit };
}

// Same content in a different key order gives the same string.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isObject(value)) {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

export function parseFilings(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isObject(data) || !Array.isArray(data.filings)) {
    throw new Error('Expected an object with a "filings" list.');
  }
  const rows: unknown[] = data.filings;
  if (rows.length === 0) throw new Error('The filings list is empty.');
  if (rows.length > MAX_RECORDS) {
    throw new Error(`The file has more than ${MAX_RECORDS} records.`);
  }

  const issues: Issue[] = [];
  const filings: Filing[] = [];
  // id -> content signature -> the filing kept for that content
  const seen = new Map<string, Map<string, Filing>>();

  rows.forEach((row, index) => {
    const reject = (reason: string, id = '') =>
      issues.push({
        code: 'RECORD_REJECTED',
        message: `Record ${index + 1}: ${reason}`,
        refs: [{ index, id }],
      });

    if (!isObject(row)) return reject('not an object.');
    const { id, form, financial_year: year = null } = row;
    if (typeof id !== 'string' || !id) return reject('no filing ID.');
    if (typeof form !== 'string' || !form) return reject('no form type.', id);
    if (year !== null && !isFinancialYear(year)) return reject('invalid financial year.', id);
    if (form === 'Accounts' && year === null) return reject('accounts without a financial year.', id);

    const ref = { index, id };
    const filedOn = parseDate(row.filed);
    const signature = stableStringify({ ...row, filed: filedOn ?? row.filed });
    const versions = seen.get(id) ?? new Map<string, Filing>();
    seen.set(id, versions);

    const original = versions.get(signature);
    if (original) {
      original.duplicates.push(ref);
      return;
    }

    const filing: Filing = {
      ref,
      duplicates: [],
      conflicted: false,
      raw: row,
      form,
      filedOn,
      financialYear: year,
    };

    if (filedOn === null) {
      issues.push({ code: 'BAD_DATE', message: `${id}: filing date is missing or invalid.`, refs: [ref] });
    }

    if (form === 'Accounts') {
      filing.revenue = toMoney(row.revenue, row.unit);
      filing.profit = toMoney(row.profit, row.unit);
      if (!filing.revenue || !filing.profit) {
        issues.push({ code: 'BAD_MONEY', message: `${id}: revenue, profit or unit is unusable.`, refs: [ref] });
      }
    }

    versions.set(signature, filing);
    filings.push(filing);
  });

  if (filings.length === 0) throw new Error('No usable filing records were found.');

  // Report odd date formats from the source rows, including duplicate copies.
  rows.forEach((row, index) => {
    if (isObject(row) && typeof row.id === 'string' && typeof row.filed === 'string') {
      if (row.filed.includes('/') && parseDate(row.filed)) {
        issues.push({
          code: 'DATE_FORMAT',
          message: `${row.id}: date "${row.filed}" was read as DD/MM/YYYY.`,
          refs: [{ index, id: row.id }],
        });
      }
    }
  });

  for (const [id, versions] of seen) {
    const group = [...versions.values()];
    const refs = group.flatMap((f) => [f.ref, ...f.duplicates]);
    if (group.length > 1) {
      group.forEach((f) => (f.conflicted = true));
      issues.push({ code: 'ID_CONFLICT', message: `${id}: records share an ID but differ.`, refs });
    } else if (refs.length > 1) {
      issues.push({ code: 'DUPLICATE', message: `${id}: ${refs.length} identical records, counted once.`, refs });
    }
  }

  const company = typeof data.company === 'string' && data.company ? data.company : 'Unnamed company';
  return { company, rawCount: rows.length, filings, issues };
}