import { describe, expect, it } from 'vitest';
import {
  TAPE_DUE_STORAGE_KEY,
  clearTapeLease,
  findDueTapes,
  readTapeDueMap,
  renewTapeLease,
  tapeDueAt,
  type TapeLeaseStorage,
} from '../src/rentals/tapeLease';
import type { TapeManifest, TapeRecord } from '../src/rentals/tapeManifest';

const HASH_A = 'a'.repeat(40);
const HASH_B = 'b'.repeat(40);

function storage(initial?: string): TapeLeaseStorage & { value: () => string | null } {
  let value = initial ?? null;
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
    value: () => value,
  };
}

function tape(overrides: Partial<TapeRecord> = {}): TapeRecord {
  return {
    rentalId: 'rental-a',
    contentId: 'movie:tmdb:1',
    title: 'Fita A',
    infoHash: HASH_A,
    fileIdx: 0,
    fileName: 'feature.mkv',
    sizeBytes: 1_000,
    descriptor: { sources: [], magnet: `magnet:?xt=urn:btih:${HASH_A}` },
    torrentBytesB64: null,
    state: 'ready',
    addedAt: '2026-12-01T12:00:00.000Z',
    completedAt: null,
    lastPlayedAt: null,
    ...overrides,
  };
}

function manifest(...tapes: TapeRecord[]): TapeManifest {
  return { version: 1, tapes };
}

describe('desktop-local tape leases', () => {
  it('uses addedAt plus the configured days as the default deadline', () => {
    const row = tape();
    expect(tapeDueAt(row, 7)).toBe('2026-12-08T12:00:00.000Z');
    expect(findDueTapes(manifest(row), 7, new Date('2026-12-08T12:00:00.000Z'), storage()))
      .toEqual([{ tape: row, dueAt: '2026-12-08T12:00:00.000Z' }]);
  });

  it('lets a valid renewal override the addedAt deadline', () => {
    const row = tape();
    const store = storage(JSON.stringify({ [HASH_A]: '2026-12-20T12:00:00.000Z' }));
    expect(findDueTapes(manifest(row), 7, new Date('2026-12-10T00:00:00.000Z'), store)).toEqual([]);
    expect(tapeDueAt(row, 7, readTapeDueMap(manifest(row), store)))
      .toBe('2026-12-20T12:00:00.000Z');
  });

  it('treats an invalid addedAt as not due', () => {
    expect(findDueTapes(
      manifest(tape({ addedAt: 'not-a-date' })),
      7,
      new Date('2030-01-01T00:00:00.000Z'),
      storage(),
    )).toEqual([]);
  });

  it('ignores a corrupt due map and falls back to addedAt without throwing', () => {
    const store = storage('{broken');
    expect(findDueTapes(manifest(tape()), 7, new Date('2026-12-09T00:00:00.000Z'), store)).toHaveLength(1);
    expect(store.value()).toBe('{broken');
  });

  it('prunes invalid and stale renewal entries to current manifest hashes', () => {
    const rowB = tape({ rentalId: 'rental-b', infoHash: HASH_B, title: 'Fita B' });
    const store = storage(JSON.stringify({
      [HASH_A]: '2026-12-20T00:00:00.000Z',
      [HASH_B]: 'invalid',
      ['c'.repeat(40)]: '2026-12-21T00:00:00.000Z',
      nope: '2026-12-22T00:00:00.000Z',
    }));
    expect(readTapeDueMap(manifest(tape(), rowB), store)).toEqual({
      [HASH_A]: '2026-12-20T00:00:00.000Z',
    });
    expect(JSON.parse(store.value() ?? '{}')).toEqual({ [HASH_A]: '2026-12-20T00:00:00.000Z' });
  });

  it('renews from now plus the current number of days', () => {
    const store = storage();
    expect(renewTapeLease(HASH_A, 10, new Date('2026-12-21T10:00:00.000Z'), store))
      .toBe('2026-12-31T10:00:00.000Z');
    expect(JSON.parse(store.value() ?? '{}')).toEqual({ [HASH_A]: '2026-12-31T10:00:00.000Z' });
  });

  it('clears one renewal without disturbing another', () => {
    const store = storage(JSON.stringify({
      [HASH_A]: '2026-12-20T00:00:00.000Z',
      [HASH_B]: '2026-12-21T00:00:00.000Z',
    }));
    clearTapeLease(HASH_A, store);
    expect(JSON.parse(store.value() ?? '{}')).toEqual({ [HASH_B]: '2026-12-21T00:00:00.000Z' });
    expect(store.getItem(TAPE_DUE_STORAGE_KEY)).toBe(store.value());
  });

  it('skips an unexpected returned row', () => {
    expect(findDueTapes(
      manifest(tape({ state: 'returned' })),
      7,
      new Date('2030-01-01T00:00:00.000Z'),
      storage(),
    )).toEqual([]);
  });
});
