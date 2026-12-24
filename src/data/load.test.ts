import { describe, expect, it } from 'vitest';
import { MAX_BYTES, readDataset } from './load';

describe('readDataset', () => {
  it('rejects files over 5 MB', () => {
    expect(() => readDataset(new ArrayBuffer(MAX_BYTES + 1), 'big.json')).toThrow(/5 MB/);
  });

  it('keeps the original bytes, including a byte-order mark and spacing', () => {
    const text = '\uFEFF{ "filings": [ {"id":"A1","form":"Incorporation","filed":"2016-07-11"} ] }\r\n';
    const source = new TextEncoder().encode(text);
    const result = readDataset(source.buffer, 'a.json');
    expect(Array.from(new Uint8Array(result.bytes))).toEqual(Array.from(source));
  });
});