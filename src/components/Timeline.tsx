import type { Dataset } from '../data/load';
import type { Filing } from '../data/parse';
import type { YearSummary } from '../data/years';
import { Sources } from './Sources';
import styles from './Timeline.module.css';

const EVENTS_PER_YEAR = 20;

const rupees = (value: unknown) =>
  typeof value === 'number' ? `₹${value.toLocaleString('en-IN')}` : 'amount not stated';
const lakhs = (inr: number) =>
  `${inr < 0 ? '−' : ''}₹${(Math.abs(inr) / 100_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} lakhs`;

// Fixed wording built from the record, so nothing is inferred.
function describe({ form, raw }: Filing): string {
  const name = String(raw.name ?? 'name not stated');
  const lender = String(raw.lender ?? 'lender not stated');
  switch (form) {
    case 'Incorporation': {
      const directors = Array.isArray(raw.directors) ? raw.directors.join(', ') : 'not stated';
      return `Incorporated with capital of ${rupees(raw.capital_inr)}. Directors: ${directors}.`;
    }
    case 'Annual return':
      return `Annual return: ${String(raw.shareholders ?? 'unknown number of')} shareholders.`;
    case 'Share allotment':
      return `${String(raw.shares ?? 'Unknown number of')} shares allotted, raising ${rupees(raw.raised_inr)}.`;
    case 'Loan registered':
      return `Loan of ${rupees(raw.amount_inr)} registered (${lender}).`;
    case 'Loan repaid':
      return `Loan of ${rupees(raw.amount_inr)} recorded as repaid (${lender}).`;
    case 'Director joined':
      return `${name} joined as director.`;
    case 'Director left':
      return `${name} left as director.`;
    default:
      return `${form} filed.`;
  }
}

function accountsLine({ status, selected, superseded }: YearSummary): string {
  if (status === 'missing') return 'No accounts for this year in the file.';
  if (!selected) return 'Accounts withheld from trends.';
  const revised = superseded.length > 0 ? ' (revised accounts)' : '';
  return `Revenue ${lakhs(selected.revenue.inr)}, profit ${lakhs(selected.profit.inr)}${revised}.`;
}

export function Timeline({ data }: { data: Dataset }) {
  return (
    <section id="timeline">
      <h2>Year by year</h2>
      <p className={styles.hint}>
        Financial years run April to March. “Year derived” means it was worked out from the filing date.
      </p>
      <ol className={styles.timeline}>
        {data.years.map((year) => {
          // Show a warning in every year that holds one of its records.
          const rows = new Set(year.events.map((e) => e.filing.ref.index));
          const warnings = data.yearIssues.filter(
            (issue) =>
              issue.code !== 'MISSING_ACCOUNTS' &&
              (issue.financialYear === year.financialYear || issue.refs.some((r) => rows.has(r.index))),
          );
          return (
            <li key={year.financialYear} id={`fy-${year.financialYear}`} className={styles[year.status]}>
              <h3>
                FY {year.financialYear}
                {year.status !== 'usable' && (
                  <span className={styles.badge}>{year.status === 'missing' ? 'Not in file' : 'Withheld'}</span>
                )}
                {year.selected && year.superseded.length > 0 && <span className={styles.badge}>Revised</span>}
              </h3>
              <p>
                {accountsLine(year)} <Sources refs={year.candidates.map((f) => f.ref)} />
              </p>
              <ul>
                {year.events.slice(0, EVENTS_PER_YEAR).map(({ filing, derivedYear }) => (
                  <li key={filing.ref.index}>
                    {describe(filing)} <Sources refs={[filing.ref]} />
                    <span className={styles.hint}>
                      {' '}Filed {filing.filedOn}{derivedYear && ' · year derived'}
                    </span>
                  </li>
                ))}
              </ul>
              {year.events.length > EVENTS_PER_YEAR && (
                <p>{year.events.length - EVENTS_PER_YEAR} more filings in the register.</p>
              )}
              {warnings.map((issue) => (
                <p key={issue.message} className={styles.warning}>
                  ⚠ {issue.message} <Sources refs={issue.refs} />
                </p>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}