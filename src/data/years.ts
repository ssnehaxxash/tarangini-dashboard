// Builds the year-by-year view. All rules depend on record content, never on specific IDs.
import type { Filing, SourceRef } from './parse';

// Judgement calls for the unit check. Explain these in the README.
const SUSPECT_RATIO = 10; // at least this far from BOTH neighbours
const PLAUSIBLE_RATIO = 3; // another unit must bring it this close to both
const UNIT_FACTORS = { rupees: 1, lakhs: 100_000, crores: 10_000_000 };
const MAX_YEAR_SPAN = 200;

export type Accounts = Filing & Required<Pick<Filing, 'revenue' | 'profit'>>;
export type TimelineEvent = { filing: Filing; derivedYear: boolean };

export type YearSummary = {
  financialYear: string;
  status: 'usable' | 'withheld' | 'missing';
  selected?: Accounts; // only when usable
  candidates: Filing[]; // the accounts in play for this year
  superseded: Filing[]; // replaced by a revision
  reason?: string; // why it was withheld
  events: TimelineEvent[];
};

export type YearIssue = {
  code: 'MISSING_ACCOUNTS' | 'ACCOUNTS_UNRESOLVED' | 'UNIT_SUSPECT' | 'LOAN_DATE_CONFLICT';
  certainty: 'confirmed' | 'suspected';
  financialYear: string;
  message: string;
  refs: SourceRef[];
};

const label = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
const startOf = (financialYear: string) => Number(financialYear.slice(0, 4));

// April–March: January to March belongs to the year that started the previous April.
function financialYearOfDate(date: string): string {
  const year = Number(date.slice(0, 4));
  return label(Number(date.slice(5, 7)) >= 4 ? year : year - 1);
}

const isAccounts = (f: Filing): f is Accounts => Boolean(f.revenue && f.profit);
const isRevision = (f: Filing) => String(f.raw.note ?? '').trim().toLowerCase() === 'revised';

function selectAccounts(financialYear: string, all: Filing[]): YearSummary {
  const base = { financialYear, events: [], superseded: [] as Filing[], candidates: all };
  if (all.length === 0) return { ...base, status: 'missing' };
  if (all.some((f) => f.conflicted)) {
    return { ...base, status: 'withheld', reason: 'Records with the same ID disagree.' };
  }

  // One record marked "Revised" replaces the others.
  const revised = all.filter(isRevision);
  const candidates = revised.length === 1 ? revised : all;
  const superseded = all.filter((f) => !candidates.includes(f));
  const result = { ...base, candidates, superseded };

  if (candidates.length > 1) {
    return { ...result, status: 'withheld', reason: 'Several accounts exist and none clearly replaces the others.' };
  }
  const only = candidates[0];
  return isAccounts(only)
    ? { ...result, status: 'usable', selected: only }
    : { ...result, status: 'withheld', reason: 'Revenue, profit or unit is unusable.' };
}

function explainUnit(year: Accounts, before?: Accounts, after?: Accounts): string | null {
  if (!before || !after) return null; // no comparison across gaps or at the ends
  const value = year.revenue.inr;
  const near = [before.revenue.inr, after.revenue.inr];
  if (value <= 0 || near.some((n) => n <= 0)) return null;

  const tooLow = near.every((n) => n / value >= SUSPECT_RATIO);
  const tooHigh = near.every((n) => value / n >= SUSPECT_RATIO);
  if (!tooLow && !tooHigh) return null;

  const { reportedValue, reportedUnit } = year.revenue;
  const unit = Object.entries(UNIT_FACTORS).find(([name, factor]) =>
    name !== reportedUnit &&
    near.every((n) => {
      const ratio = (reportedValue * factor) / n;
      return ratio <= PLAUSIBLE_RATIO && ratio >= 1 / PLAUSIBLE_RATIO;
    }),
  )?.[0];
  if (!unit) return null;

  const times = (n: number) => Math.round(tooLow ? n / value : value / n);
  return (
    `Revenue of ${reportedValue} ${reportedUnit} (${year.ref.id}) is about ` +
    `${times(near[0])}× ${tooLow ? 'lower' : 'higher'} than the year before (${before.ref.id}) and ` +
    `${times(near[1])}× than the year after (${after.ref.id}). Reading it as ${unit} would fit, ` +
    'but this is unconfirmed. The value is unchanged and withheld from trends.'
  );
}

// A repayment dated before every matching registration cannot be paired reliably.
function findLoanConflicts(filings: Filing[]): YearIssue[] {
  const loans = filings.filter((f) => !f.conflicted && f.filedOn);
  const issues: YearIssue[] = [];
  for (const repaid of loans.filter((f) => f.form === 'Loan repaid')) {
    const matches = loans.filter(
      (f) =>
        f.form === 'Loan registered' &&
        f.raw.lender === repaid.raw.lender &&
        f.raw.amount_inr === repaid.raw.amount_inr,
    );
    if (matches.length && matches.every((m) => repaid.filedOn! < m.filedOn!)) {
      issues.push({
        code: 'LOAN_DATE_CONFLICT',
        certainty: 'confirmed',
        financialYear: financialYearOfDate(repaid.filedOn!),
        message: `${repaid.ref.id}: repayment is dated before the matching registration. Loan status unclear.`,
        refs: [repaid.ref, ...matches.map((m) => m.ref)],
      });
    }
  }
  return issues;
}

export function buildYears(filings: Filing[]): { years: YearSummary[]; issues: YearIssue[] } {
  const placed = filings.flatMap((filing) => {
    if (filing.financialYear) return [{ filing, year: filing.financialYear, derivedYear: false }];
    if (filing.filedOn) return [{ filing, year: financialYearOfDate(filing.filedOn), derivedYear: true }];
    return []; // undated events cannot be placed; the parser already reports them
  });
  if (placed.length === 0) return { years: [], issues: [] };

  const starts = placed.map((p) => startOf(p.year));
  const first = Math.min(...starts);
  const last = Math.max(...starts);
  if (last - first > MAX_YEAR_SPAN) throw new Error('Filing years span an implausible range.');

  const years: YearSummary[] = [];
  for (let start = first; start <= last; start++) {
    const financialYear = label(start);
    const inYear = placed.filter((p) => p.year === financialYear);
    const summary = selectAccounts(
      financialYear,
      inYear.filter((p) => p.filing.form === 'Accounts').map((p) => p.filing),
    );
    summary.events = inYear
      .filter((p) => p.filing.form !== 'Accounts')
      .sort((a, b) => (a.filing.filedOn ?? '').localeCompare(b.filing.filedOn ?? ''))
      .map(({ filing, derivedYear }) => ({ filing, derivedYear }));
    years.push(summary);
  }

  const issues: YearIssue[] = findLoanConflicts(filings);
  // Judge every year against the supplied selections first, so one flag cannot trigger another.
  const reasons = years.map((y, i) =>
    y.selected ? explainUnit(y.selected, years[i - 1]?.selected, years[i + 1]?.selected) : null,
  );
  years.forEach((year, i) => {
    const { financialYear } = year;
    const refs = year.candidates.map((f) => f.ref);
    const reason = reasons[i];
    if (reason) {
      Object.assign(year, { status: 'withheld', selected: undefined, reason });
      issues.push({ code: 'UNIT_SUSPECT', certainty: 'suspected', financialYear, message: reason, refs });
    } else if (year.status === 'withheld') {
      issues.push({ code: 'ACCOUNTS_UNRESOLVED', certainty: 'confirmed', financialYear, message: year.reason!, refs });
    } else if (year.status === 'missing') {
      issues.push({ code: 'MISSING_ACCOUNTS', certainty: 'confirmed', financialYear, message: `No accounts for FY ${financialYear} in this file.`, refs: [] });
    }
  });

  return { years, issues };
}

// Compares the two most recent usable years. yearsApart > 1 means it is NOT year-on-year.
export function latestRevenueChange(years: YearSummary[]) {
  const usable = years.filter((y) => y.selected);
  const [from, to] = usable.slice(-2);
  if (!to || from.selected!.revenue.inr <= 0) return null;
  return {
    from: from.financialYear,
    to: to.financialYear,
    yearsApart: startOf(to.financialYear) - startOf(from.financialYear),
    percent: (to.selected!.revenue.inr / from.selected!.revenue.inr - 1) * 100,
    refs: [from.selected!.ref, to.selected!.ref],
  };
}