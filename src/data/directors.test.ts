/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { directorsFromFilings } from './directors';
import { parseFilings } from './parse';

it('derives directors from the sample filings', () => {
  const { filings } = parseFilings(readFileSync('public/filings.json', 'utf-8').replace(/^\uFEFF/, ''));
  const result = directorsFromFilings(filings);
  expect(result.names).toEqual(['Meera Joshi', 'Farah Khan']);
  expect(result.refs.map((r) => r.id)).toEqual(['S1001', 'S1130', 'S1131']);
});
