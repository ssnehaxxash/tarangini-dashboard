# Tarangini Packaging · Company Intelligence

Turns a fictional company’s raw MCA filing data into a year-by-year story. The company and every figure are made up.

**Live:** https://tarangini-dashboard.vercel.app/

## Run locally

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
npm test
npm run build
```

## What it shows

- Latest usable revenue, profit, margin and change, with source filing IDs
- Revenue and profit charts with a table
- A timeline, oldest first
- Data quality notes and a register of the original records
- Upload of another filings file, processed entirely in the browser
- Download of the original file, byte for byte

## How data problems are handled

The source is never edited. Converted values are stored beside the original record.

| Problem | Handling |
|---|---|
| Mixed units (rupees, lakhs, crores) | Converted to rupees, shown in lakhs. Unknown units are not guessed. |
| Identical records (S1081) | Compared by content after normalising dates, then counted once. |
| Same ID, different content | Neither record is used in figures. |
| Revised accounts (S1171 over S1166) | The single record marked `Revised` is used. The original stays visible. |
| Missing year (FY 2020-21) | Shown as “not in file”, never as zero. |
| Suspected wrong unit (FY 2023-24) | Withheld from trends, with reported values shown. |
| Loan repaid before registration | Flagged. The loan’s status is not inferred. |
| Date written as `29/10/2019` | Read as DD/MM/YYYY and noted. |

**Unit check:** a year is flagged when its revenue is at least 10× from both neighbouring years in the same direction, and another unit would bring it within 3× of both. These thresholds are judgement calls.

## Assumptions

- Financial years run April to March. Years for events are derived from filing dates.
- Directors are worked out from the available filings. This is not a verified current list.
- A filing date is not necessarily the date the event happened.

## Structure

```text
src/data/        parsing, year rules, directors and tests
src/components/  timeline and source links
src/App.tsx      page layout, charts, upload and download
public/          the original sample file
```

The data rules are plain TypeScript with no React, so they can be tested directly.

## Limitations

- Uploads are limited to 5 MB and 10,000 records. Performance near these limits has not been measured.
- The unit check cannot assess the first or last year, or a year beside a gap.
- The register shows 50 records at a time, so a source link to a later record works only after using “Show more”.
- For identical copies, the register displays one. The download contains all of them.
- There are no automated interface tests. Layout and upload behaviour were checked by hand.

## AI assistance

Gemini was used for setup and the first implementation. Claude was used to assess the data, plan, review that implementation and write much of the replacement data and interface code. The review found that the first version expected different field names from the supplied file, although its tests passed. The tests now read the real sample.

- Gemini conversation: https://share.gemini.google/R8aEoSMISi1I
- Claude conversation: https://claude.ai/share/91b1840b-aa35-4aad-896f-3c90ab68a15a
