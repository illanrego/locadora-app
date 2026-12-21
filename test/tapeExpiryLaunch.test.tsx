// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const launch = vi.hoisted(() => ({
  readManifest: vi.fn(),
  hydrate: vi.fn(),
  release: vi.fn(),
  returnMemberRental: vi.fn(),
}));

vi.mock('../src/platform/tape', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/platform/tape')>(),
  readTapeManifest: launch.readManifest,
}));

vi.mock('../src/rentals/rentalTapePipeline', () => ({
  hydrateRetainedTapes: launch.hydrate,
  releaseReturnedTape: launch.release,
  offerConfirmedRentalToTapes: vi.fn(),
  pumpRentalTapes: vi.fn(),
  rentalTapeQueue: () => ({ pause: vi.fn(), resume: vi.fn() }),
}));

vi.mock('../src/platform/nativeBridge', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/platform/nativeBridge')>(),
  returnMemberRental: launch.returnMemberRental,
}));

import App from '../src/App';
import { TAPE_DUE_STORAGE_KEY } from '../src/rentals/tapeLease';
import type { TapeManifest, TapeRecord } from '../src/rentals/tapeManifest';
import { writeTapeSettings } from '../src/rentals/tapeSettings';

const HASH_A = 'a'.repeat(40);
const HASH_B = 'b'.repeat(40);

function tape(overrides: Partial<TapeRecord> = {}): TapeRecord {
  return {
    rentalId: 'rental-a',
    contentId: 'movie:tmdb:1',
    title: 'A Fita Vencida',
    infoHash: HASH_A,
    fileIdx: 0,
    fileName: 'feature.mkv',
    sizeBytes: 1_000,
    descriptor: { sources: [], magnet: `magnet:?xt=urn:btih:${HASH_A}` },
    torrentBytesB64: null,
    state: 'ready',
    addedAt: '2000-01-01T00:00:00.000Z',
    completedAt: null,
    lastPlayedAt: null,
    ...overrides,
  };
}

function manifest(...tapes: TapeRecord[]): TapeManifest {
  return { version: 1, tapes };
}

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value() { this.setAttribute('open', ''); },
  });
});

beforeEach(() => {
  window.localStorage.clear();
  launch.readManifest.mockResolvedValue(manifest());
  launch.hydrate.mockResolvedValue({ status: 'skipped' });
  launch.release.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('launch-only rented-tape expiry', () => {
  it('queues no dialog when nothing is due and hydrates as before', async () => {
    launch.readManifest.mockResolvedValue(manifest(tape({ addedAt: '2999-01-01T00:00:00.000Z' })));
    render(<App />);

    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
    expect(launch.readManifest).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'Fitas com prazo vencido' })).not.toBeInTheDocument();
    expect(launch.release).not.toHaveBeenCalled();
    expect(launch.returnMemberRental).not.toHaveBeenCalled();
  });

  it('lists a due tape before hydration and renewing extends it from now without returning it', async () => {
    const nowBefore = Date.now();
    writeTapeSettings({ days: 12 });
    launch.readManifest.mockResolvedValue(manifest(tape()));
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('dialog', { name: 'Fitas com prazo vencido' });
    expect(within(dialog).getByText('A Fita Vencida')).toBeInTheDocument();
    expect(launch.hydrate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Renovar' }));
    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
    expect(launch.release).not.toHaveBeenCalled();
    const dueMap = JSON.parse(window.localStorage.getItem(TAPE_DUE_STORAGE_KEY) ?? '{}') as Record<string, string>;
    const renewedMs = Date.parse(dueMap[HASH_A]);
    expect(renewedMs).toBeGreaterThanOrEqual(nowBefore + 12 * 86_400_000);
    expect(renewedMs).toBeLessThanOrEqual(Date.now() + 12 * 86_400_000);
    expect(launch.returnMemberRental).not.toHaveBeenCalled();
  });

  it('returns one due tape locally and clears its renewal entry', async () => {
    window.localStorage.setItem(TAPE_DUE_STORAGE_KEY, JSON.stringify({ [HASH_A]: '2000-01-02T00:00:00.000Z' }));
    launch.readManifest.mockResolvedValue(manifest(tape()));
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('dialog', { name: 'Fitas com prazo vencido' });
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));

    expect(launch.release).toHaveBeenCalledWith('rental-a');
    expect(JSON.parse(window.localStorage.getItem(TAPE_DUE_STORAGE_KEY) ?? '{}')).toEqual({});
    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
    expect(launch.returnMemberRental).not.toHaveBeenCalled();
  });

  it('closing returns every remaining due tape but not one already renewed', async () => {
    const second = tape({ rentalId: 'rental-b', infoHash: HASH_B, title: 'Outra Fita' });
    launch.readManifest.mockResolvedValue(manifest(tape(), second));
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('dialog', { name: 'Fitas com prazo vencido' });
    const firstRow = within(dialog).getByText('A Fita Vencida').closest('li');
    expect(firstRow).not.toBeNull();
    await user.click(within(firstRow as HTMLLIElement).getByRole('button', { name: 'Renovar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Fechar e devolver as fitas restantes' }));

    expect(launch.release).toHaveBeenCalledTimes(1);
    expect(launch.release).toHaveBeenCalledWith('rental-b');
    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
    expect(launch.returnMemberRental).not.toHaveBeenCalled();
  });

  it.each([
    ['automatic return', { autoReturn: false }],
    ['the tape master switch', { enabled: false }],
  ])('skips the entire expiry read when %s is off', async (_label, settings) => {
    writeTapeSettings(settings);
    render(<App />);

    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
    expect(launch.readManifest).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Fitas com prazo vencido' })).not.toBeInTheDocument();
    expect(launch.release).not.toHaveBeenCalled();
    expect(launch.returnMemberRental).not.toHaveBeenCalled();
  });

  it('keeps hydration gated until a pending local removal settles', async () => {
    let finishRelease: () => void = () => undefined;
    launch.release.mockReturnValue(new Promise<void>((resolve) => { finishRelease = resolve; }));
    launch.readManifest.mockResolvedValue(manifest(tape()));
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('dialog', { name: 'Fitas com prazo vencido' });
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));
    expect(launch.release).toHaveBeenCalledWith('rental-a');

    // The manifest row is still present until release() finishes; hydrating now
    // would re-attach the very torrent being removed.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(launch.hydrate).not.toHaveBeenCalled();

    finishRelease();
    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
  });

  it('keeps hydration gated while a dismissed dialog is releasing its remaining rows', async () => {
    let finishRelease: () => void = () => undefined;
    launch.release.mockReturnValue(new Promise<void>((resolve) => { finishRelease = resolve; }));
    launch.readManifest.mockResolvedValue(manifest(tape()));
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('dialog', { name: 'Fitas com prazo vencido' });
    await user.click(within(dialog).getByRole('button', { name: 'Fechar e devolver as fitas restantes' }));
    expect(screen.queryByRole('dialog', { name: 'Fitas com prazo vencido' })).not.toBeInTheDocument();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(launch.hydrate).not.toHaveBeenCalled();

    finishRelease();
    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
  });

  it('resolves a manifest read failure quietly and still hydrates', async () => {
    launch.readManifest.mockRejectedValue(new Error('read failed'));
    render(<App />);

    await waitFor(() => expect(launch.hydrate).toHaveBeenCalledOnce());
    expect(screen.queryByRole('dialog', { name: 'Fitas com prazo vencido' })).not.toBeInTheDocument();
    expect(launch.release).not.toHaveBeenCalled();
    expect(launch.returnMemberRental).not.toHaveBeenCalled();
  });
});
