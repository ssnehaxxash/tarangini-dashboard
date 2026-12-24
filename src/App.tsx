import { useEffect, useState, type ChangeEvent } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import styles from './App.module.css';
import { Sources } from './components/Sources';
import { Timeline } from './components/Timeline';
import { directorsFromFilings } from './data/directors';
import { MAX_BYTES, readDataset, type Dataset } from './data/load';
import { latestRevenueChange, type YearSummary } from './data/years';

const PAGE = 50;

const lakhs = (inr: number) => (inr / 100_000).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const margin = (profit: number, revenue: number) =>
  revenue > 0 ? `${((profit / revenue) * 100).toFixed(1)}%` : '—';

function download(data: Dataset) {
  const url = URL.createObjectURL(new Blob([data.bytes], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = data.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function YearRow({ year }: { year: YearSummary }) {
  const { selected, candidates, superseded } = year;
  return (
    <tr>
      <th scope="row">{year.financialYear}</th>
      <td>{selected ? lakhs(selected.revenue.inr) : '—'}</td>
      <td>{selected ? lakhs(selected.profit.inr) : '—'}</td>
      <td>{selected ? margin(selected.profit.inr, selected.revenue.inr) : '—'}</td>
      <td className={styles.note}>
        {year.status === 'missing' && <span className={styles.badge}>Not in file</span>}
        {year.status === 'withheld' && (
          <>
            <span className={`${styles.badge} ${styles.amber}`}>Withheld</span> {year.reason}
            {candidates.map((f) => (
              <div key={f.ref.index}>
                As reported: revenue {String(f.raw.revenue)}, profit {String(f.raw.profit)} ({String(f.raw.unit)})
              </div>
            ))}
          </>
        )}
        {superseded.map((f) => (
          <div key={f.ref.index}>
            Revised. Replaces <Sources refs={[f.ref]} /> (revenue {String(f.raw.revenue)}, profit{' '}
            {String(f.raw.profit)} {String(f.raw.unit)})
          </div>
        ))}
      </td>
      <td><Sources refs={candidates.map((f) => f.ref)} /></td>
    </tr>
  );
}

const jumpToYear = (year: string) =>
  document.getElementById(`fy-${year}`)?.scrollIntoView({ block: 'center' });

type Point = { year: string; Revenue: number | null; Profit: number | null };

function TrendChart({ title, data, dataKey }: { title: string; data: Point[]; dataKey: 'Revenue' | 'Profit' }) {
  // Blue for revenue; green for profit and red for losses.
  const colour = (value: number | null) =>
    dataKey === 'Revenue' ? '#2563eb' : (value ?? 0) < 0 ? '#dc2626' : '#059669';
  return (
    <figure className={styles.chart}>
      <figcaption>{title} (₹ lakhs)</figcaption>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="year" fontSize={12} />
          <YAxis width={56} fontSize={12} />
          <Tooltip />
          <ReferenceLine y={0} stroke="#52525b" />
          <Bar
            dataKey={dataKey}
            name={title}
            radius={[4, 4, 0, 0]}
            cursor="pointer"
            onClick={(_: unknown, index: number) => jumpToYear(data[index].year)}
          >
            {data.map((point) => <Cell key={point.year} fill={colour(point[dataKey])} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

function Report({ data }: { data: Dataset }) {
  const [shown, setShown] = useState(PAGE);
  const { years, parsed } = data;
  const latest = [...years].reverse().find((y) => y.selected);
  const change = latestRevenueChange(years);
  const directors = directorsFromFilings(parsed.filings);
  const issues = [...data.yearIssues, ...parsed.issues];
  const chartData = years.map((y) => ({
    year: y.financialYear,
    Revenue: y.selected ? y.selected.revenue.inr / 100_000 : null,
    Profit: y.selected ? y.selected.profit.inr / 100_000 : null,
  }));

  return (
    <>
      {latest?.selected && (
        <section id="overview">
          <h2>Latest usable year: FY {latest.financialYear}</h2>
          <div className={styles.kpis}>
            <div className={styles.blue}>
              <span>Revenue</span>
              <strong>₹{lakhs(latest.selected.revenue.inr)} lakhs</strong>
              <Sources refs={[latest.selected.ref]} />
            </div>
            <div className={latest.selected.profit.inr < 0 ? styles.red : styles.green}>
              <span>Profit</span>
              <strong>₹{lakhs(latest.selected.profit.inr)} lakhs</strong>
              <Sources refs={[latest.selected.ref]} />
            </div>
            <div className={latest.selected.profit.inr < 0 ? styles.red : styles.green}>
              <span>Margin (profit ÷ revenue)</span>
              <strong>{margin(latest.selected.profit.inr, latest.selected.revenue.inr)}</strong>
              <Sources refs={[latest.selected.ref]} />
            </div>
            {change && (
              <div className={change.percent < 0 ? styles.red : styles.violet}>
                <span>
                  Revenue change, FY {change.from} to {change.to}{' '}
                  ({change.yearsApart === 1 ? 'year-on-year' : `${change.yearsApart}-year change, not YoY`})
                </span>
                <strong>{change.percent > 0 ? '+' : ''}{change.percent.toFixed(1)}%</strong>
                <Sources refs={change.refs} />
              </div>
            )}
          </div>
        </section>
      )}

      {directors.refs.length > 0 && (
        <p>
          <strong>Directors, based on the available filings:</strong>{' '}
          {directors.names.join(', ') || 'none recorded'} <Sources refs={directors.refs} />
          <span className={styles.note}> Not a verified current list.</span>
        </p>
      )}

      {issues.length > 0 && (
        <p className={styles.callout}><a href="#data-quality">Read with care: {issues.length} data quality notes</a></p>
      )}

      <section id="performance">
        <h2>Performance</h2>
        <p className={styles.note}>Select a bar to jump to that year in the timeline.</p>
        <p className={styles.note}>
          No bar means no usable figure.{' '}
          {years.filter((y) => !y.selected)
            .map((y) => `FY ${y.financialYear}: ${y.status === 'missing' ? 'not in file' : 'withheld'}`)
            .join('; ')}
        </p>
        <TrendChart title="Revenue" data={chartData} dataKey="Revenue" />
        <TrendChart title="Profit" data={chartData} dataKey="Profit" />
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr><th>FY</th><th>Revenue (₹ lakhs)</th><th>Profit (₹ lakhs)</th><th>Margin</th><th>Notes</th><th>Source</th></tr>
            </thead>
            <tbody>{years.map((y) => <YearRow key={y.financialYear} year={y} />)}</tbody>
          </table>
        </div>
      </section>

      <Timeline data={data} />

      <section id="data-quality">
        <h2>Data quality ({issues.length})</h2>
        <ul>
          {issues.slice(0, PAGE).map((issue, i) => (
            <li key={i}>{issue.message} <Sources refs={issue.refs} /></li>
          ))}
        </ul>
        {issues.length > PAGE && <p>{issues.length - PAGE} more issues not shown.</p>}
      </section>

      <section id="register">
        <h2>Filing register</h2>
        <p className={styles.note}>
          {parsed.rawCount} records in the file, {parsed.filings.length} after combining identical copies.
        </p>
        {parsed.filings.slice(0, shown).map((f) => (
          <details key={f.ref.index} className={styles.record}>
            {/* Anchors sit in the summary so links work while the record is closed. */}
            <summary>
              {[f.ref, ...f.duplicates].map((r) => <span key={r.index} id={`record-${r.index}`} />)}
              {f.ref.id} · {f.form} · filed {f.filedOn ?? 'unknown'}
              {f.duplicates.length > 0 && ` · ${f.duplicates.length + 1} copies`}
            </summary>
            <pre>{JSON.stringify(f.raw, null, 2)}</pre>
          </details>
        ))}
        {shown < parsed.filings.length && (
          <button type="button" onClick={() => setShown(shown + PAGE)}>Show more</button>
        )}
      </section>
    </>
  );
}

export default function App() {
  const [sample, setSample] = useState<Dataset | null>(null);
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadSample() {
      const response = await fetch('/filings.json');
      if (!response.ok) throw new Error('The sample file could not be loaded.');
      const loaded = readDataset(await response.arrayBuffer(), 'filings.json');
      setSample(loaded);
      setData((current) => current ?? loaded);
    }
    loadSample().catch((err: Error) => setError(err.message));
  }, []);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_BYTES) throw new Error('The file is larger than the 5 MB limit.');
      setData(readDataset(await file.arrayBuffer(), file.name));
      setError('');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'The file could not be read.';
      setError(`${file.name} was not loaded. ${reason}`);
    } finally {
      input.value = ''; // lets the same file be chosen again
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>{data?.parsed.company ?? 'Company report'}</h1>
          {data && (
            <p className={styles.note}>
              {data === sample ? 'Fictional sample data' : `Uploaded file: ${data.fileName}`}
              {data.years.length > 0 && ` · FY ${data.years[0].financialYear} to ${data.years[data.years.length - 1].financialYear}`}
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <label>Load file <input type="file" accept=".json,application/json" onChange={upload} /></label>
          {data && <button type="button" onClick={() => download(data)}>Download original JSON</button>}
          {sample && data !== sample && (
            <>
              <button type="button" onClick={() => { setData(sample); setError(''); }}>Return to sample</button>
              <button type="button" onClick={() => download(sample)}>Download sample</button>
            </>
          )}
        </div>
      </header>
      {data && (
        <nav className={styles.nav} aria-label="Sections">
          <a href="#overview">Overview</a>
          <a href="#performance">Performance</a>
          <a href="#timeline">Timeline</a>
          <a href="#data-quality">Data quality</a>
          <a href="#register">Filings</a>
        </nav>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {/* The key resets the register's paging when the dataset changes. */}
      {data ? <Report key={data.fileName + data.bytes.byteLength} data={data} /> : !error && <p>Loading…</p>}
    </main>
  );
}