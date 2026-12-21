/** Desktop-local lease clock for retained rented tapes. */
import { isInfoHash, MAX_TAPES, type TapeManifest, type TapeRecord } from './tapeManifest';

export const TAPE_DUE_STORAGE_KEY = 'locadora.tapes.due';
export const TAPE_LEASE_DAY_MS = 86_400_000;

export type TapeLeaseStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type TapeDueMap = Readonly<Record<string, string>>;

export interface DueTape {
  tape: TapeRecord;
  dueAt: string;
}

function browserStorage(): TapeLeaseStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asIsoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

function readStoredObject(storage: TapeLeaseStorage | null): Record<string, unknown> | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(TAPE_DUE_STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeMap(map: TapeDueMap, storage: TapeLeaseStorage | null): void {
  if (!storage) return;
  try {
    storage.setItem(TAPE_DUE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Lease persistence is best effort. A storage failure must never delete a tape.
  }
}

/**
 * Reads renewal dates and prunes valid storage to the current bounded manifest.
 * Corrupt storage is ignored without being overwritten, preserving the safe
 * fallback to each row's `addedAt` clock.
 */
export function readTapeDueMap(
  manifest: TapeManifest,
  storage: TapeLeaseStorage | null = browserStorage(),
): TapeDueMap {
  const stored = readStoredObject(storage);
  if (!stored) return {};

  const currentHashes = new Set(manifest.tapes.slice(0, MAX_TAPES).map((tape) => tape.infoHash));
  const accepted: Record<string, string> = {};
  for (const [infoHash, value] of Object.entries(stored)) {
    if (Object.keys(accepted).length >= MAX_TAPES) break;
    const dueAt = asIsoDate(value);
    if (currentHashes.has(infoHash) && isInfoHash(infoHash) && dueAt) accepted[infoHash] = dueAt;
  }

  const storedEntries = Object.entries(stored);
  const acceptedEntries = Object.entries(accepted);
  const changed = storedEntries.length !== acceptedEntries.length
    || acceptedEntries.some(([key, value]) => stored[key] !== value);
  if (changed) writeMap(accepted, storage);
  return accepted;
}

export function tapeDueAt(tape: TapeRecord, days: number, dueMap: TapeDueMap = {}): string | null {
  const renewed = asIsoDate(dueMap[tape.infoHash]);
  if (renewed) return new Date(renewed).toISOString();
  if (!Number.isSafeInteger(days) || days < 1 || days > 365) return null;
  const addedAt = Date.parse(tape.addedAt);
  if (!Number.isFinite(addedAt)) return null;
  return new Date(addedAt + days * TAPE_LEASE_DAY_MS).toISOString();
}

/** Every non-returned row whose deadline is at or before `now`. */
export function findDueTapes(
  manifest: TapeManifest,
  days: number,
  now: Date | number = Date.now(),
  storage: TapeLeaseStorage | null = browserStorage(),
): DueTape[] {
  const dueMap = readTapeDueMap(manifest, storage);
  const nowMs = typeof now === 'number' ? now : now.getTime();
  if (!Number.isFinite(nowMs)) return [];

  return manifest.tapes.flatMap((tape) => {
    if (tape.state === 'returned') return [];
    const dueAt = tapeDueAt(tape, days, dueMap);
    return dueAt !== null && Date.parse(dueAt) <= nowMs ? [{ tape, dueAt }] : [];
  });
}

/** Stores a fresh deadline of `now + days`, bounded to ten valid entries. */
export function renewTapeLease(
  infoHash: string,
  days: number,
  now: Date | number = Date.now(),
  storage: TapeLeaseStorage | null = browserStorage(),
): string | null {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  if (!isInfoHash(infoHash)
    || !Number.isSafeInteger(days)
    || days < 1
    || days > 365
    || !Number.isFinite(nowMs)) return null;

  const dueAt = new Date(nowMs + days * TAPE_LEASE_DAY_MS).toISOString();
  const stored = readStoredObject(storage) ?? {};
  const next: Record<string, string> = { [infoHash]: dueAt };
  for (const [key, value] of Object.entries(stored)) {
    if (Object.keys(next).length >= MAX_TAPES) break;
    const accepted = asIsoDate(value);
    if (key !== infoHash && isInfoHash(key) && accepted) next[key] = accepted;
  }
  writeMap(next, storage);
  return dueAt;
}

export function clearTapeLease(
  infoHash: string,
  storage: TapeLeaseStorage | null = browserStorage(),
): void {
  const stored = readStoredObject(storage);
  if (!stored || !(infoHash in stored)) return;
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(stored)) {
    const accepted = asIsoDate(value);
    if (key !== infoHash && isInfoHash(key) && accepted && Object.keys(next).length < MAX_TAPES) {
      next[key] = accepted;
    }
  }
  writeMap(next, storage);
}
