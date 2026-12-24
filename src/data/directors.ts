import type { Filing, SourceRef } from './parse';

// Replays director filings in date order. It reflects these filings only,
// and is not a verified current list.
export function directorsFromFilings(filings: Filing[]): { names: string[]; refs: SourceRef[] } {
  const names = new Set<string>();
  const refs: SourceRef[] = [];
  const dated = filings
    .filter((f) => !f.conflicted && f.filedOn)
    .sort((a, b) => a.filedOn!.localeCompare(b.filedOn!));

  for (const { form, raw, ref } of dated) {
    if (form === 'Incorporation' && Array.isArray(raw.directors)) {
      raw.directors.filter((n) => typeof n === 'string').forEach((n) => names.add(n));
    } else if (form === 'Director joined' && typeof raw.name === 'string') {
      names.add(raw.name);
    } else if (form === 'Director left' && typeof raw.name === 'string') {
      names.delete(raw.name);
    } else {
      continue;
    }
    refs.push(ref);
  }
  return { names: [...names], refs };
}