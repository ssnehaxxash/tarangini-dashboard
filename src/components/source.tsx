import type { SourceRef } from '../data/parse';
import styles from '../App.module.css';

// Each ID links to its original record in the register.
export function Sources({ refs }: { refs: SourceRef[] }) {
  return (
    <span className={styles.sources}>
      {refs.slice(0, 6).map((r) => (
        <a key={r.index} href={`#record-${r.index}`}>{r.id || `row ${r.index + 1}`}</a>
      ))}
    </span>
  );
}