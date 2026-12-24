import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import styles from './App.module.css';
import {
  loadFilingsFromBuffer,
  loadSampleFilings,
  MAX_FILINGS_BYTES,
  type ProcessedFiling,
} from './data/filingsLoader';
import { normalizeToCrore, summarizeFilings } from './data/metrics';
import type { DatasetState } from './types/filings';

export function App() {
  const [dataset, setDataset] = useState<DatasetState | null>(null);
  const [processed, setProcessed] = useState<ProcessedFiling[]>([]);
  const [rawCount, setRawCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadSampleFilings('/filings.json')
      .then(({ dataset: ds, pipeline }) => {
        setDataset(ds);
        setProcessed(pipeline.processed);
        setRawCount(pipeline.rawCount);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load filings.');
      });
  }, []);

  const summary = useMemo(
    () => summarizeFilings(rawCount, processed),
    [rawCount, processed]
  );

  const chartData = useMemo(() => {
    const byFy = new Map<string, { fy: string; revenueCr: number }>();
    for (const item of processed) {
      if (!item.includeInTrends) continue;
      const fy = item.record.fy ?? 'Unknown';
      const val = normalizeToCrore(item.record.revenue, item.record.unit) ?? 0;
      const existing = byFy.get(fy) ?? { fy, revenueCr: 0 };
      existing.revenueCr += val;
      byFy.set(fy, existing);
    }
    return Array.from(byFy.values());
  }, [processed]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (file.size > MAX_FILINGS_BYTES) {
      setError('File exceeds the 5MB limit.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const { dataset: ds, pipeline } = await loadFilingsFromBuffer(
        buffer,
        file.name,
        false
      );
      setDataset(ds);
      setProcessed(pipeline.processed);
      setRawCount(pipeline.rawCount);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid JSON upload.');
    }
  }

  function downloadOriginalBytes() {
    if (!dataset) return;
    const blob = new Blob([dataset.rawBytes], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = dataset.sourceName || 'filings.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Tarangini Packaging Private Limited</h1>
          <p>
            Source: <strong>{dataset?.sourceName ?? 'Loading...'}</strong>{' '}
            {dataset?.isSample ? '(Sample)' : '(Uploaded)'}
          </p>
        </div>
        <div>
          <input type="file" accept="application/json,.json" onChange={handleFileChange} />
          <button type="button" onClick={downloadOriginalBytes} disabled={!dataset}>
            Download Raw JSON
          </button>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      <section className={styles.kpis}>
        <div className={styles.card}>
          <div className={styles.label}>Raw Records</div>
          <div className={styles.value}>{summary.totalRawRecords}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Trend Included</div>
          <div className={styles.value}>{summary.trendCount}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Superseded</div>
          <div className={styles.value}>{summary.supersededCount}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Missing FY2020-21</div>
          <div className={styles.value}>{summary.missingPeriodCount}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Flagged</div>
          <div className={styles.value}>{summary.flaggedCount}</div>
        </div>
      </section>

      <section className={styles.chartBox}>
        <h2>Revenue Trend (Excludes FY2020-21 &amp; FY2023-24)</h2>
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="fy" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="revenueCr" name="Revenue (₹ Cr)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Filing ID</th>
              <th>FY</th>
              <th>Status</th>
              <th>In Trends</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {processed.map((row) => (
              <tr key={`${row.record.filingId}-${row.record.fy ?? ''}`}>
                <td>{row.record.filingId}</td>
                <td>{row.record.fy ?? '—'}</td>
                <td>{row.status}</td>
                <td>{row.includeInTrends ? 'Yes' : 'No'}</td>
                <td>{row.flags.join(', ') || 'None'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}

export default App;
