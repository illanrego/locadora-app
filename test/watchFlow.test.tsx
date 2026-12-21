// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StremioVideoController, StremioVideoState } from '../src/media/useStremioVideo';
import type { MediaResolution } from '../src/media/resolutionService';
import { normalizeDiscoveryTitle } from '../src/domain/content';
import { normalizeStreams } from '../src/media/normalization';
import { readResumePosition, writeResumePosition } from '../src/media/resumePositionStore';
import { videoDelayIdentity } from '../src/media/subtitleDelayStore';
import type { TapeRecord } from '../src/rentals/tapeManifest';

const mocks = vi.hoisted(() => ({
  controller: null as unknown as StremioVideoController,
  resolve: vi.fn(), subtitles: vi.fn(), configuration: vi.fn(), setWatched: vi.fn(),
  readEpisodes: vi.fn(), readProgress: vi.fn(),
  tapeRead: vi.fn(), tapeEnsure: vi.fn(), tapeRequest: vi.fn(),
}));
vi.mock('../src/platform/tape', () => ({
  readTapeManifest: mocks.tapeRead, ensureTapeEngine: mocks.tapeEnsure, requestTapeEngine: mocks.tapeRequest,
  TAPE_ENGINE_ORIGIN: 'http://127.0.0.1:11472',
}));
vi.mock('../src/media/useStremioVideo', () => ({ useStremioVideo: () => mocks.controller }));
vi.mock('../src/media/resolutionService', () => ({ resolveTitleMedia: mocks.resolve }));
vi.mock('../src/media/subtitleResolution', () => ({ resolveTitleSubtitles: mocks.subtitles }));
vi.mock('../src/platform/nativeBridge', () => ({ readMediaConfiguration: mocks.configuration }));
vi.mock('../src/locadora/localCache', () => ({
  setEpisodeWatched: mocks.setWatched,
  readLocalSeriesEpisodes: mocks.readEpisodes,
  readSeriesProgress: mocks.readProgress,
}));
import { WatchFlow } from '../src/components/WatchFlow';

const title = normalizeDiscoveryTitle({ id: 1, type: 'movie', name: 'Synthetic screening', year: 2020 })!;
const seriesTitle = normalizeDiscoveryTitle({ id: 2, imdbId: 'tt0182576', type: 'series', name: 'Synthetic series', year: 1999 })!;
const candidates = normalizeStreams([
  { url: 'https://media.example.invalid/first', name: 'First', resolution: 1080, seeders: 20, behaviorHints: { videoSize: 1_000_000_000 } },
  { url: 'https://media.example.invalid/second', name: 'Second', resolution: 720, seeders: 10, behaviorHints: { videoSize: 800_000_000 } },
], 'synthetic');
const resolution: MediaResolution = {
  status: 'resolved', imdbId: null, candidates, manualCandidates: candidates, diagnostics: [],
  quickWatch: { winner: candidates[0], tier: 1, reason: 'selected-preferred-1080p', rulesVersion: 'movie-v1', consideredCandidateIds: candidates.map((candidate) => candidate.stableId), manualCandidateIds: [] },
};
const seriesCandidates = [
  { ...candidates[0], sourceName: 'The Pirate Bay', sizeBytes: 350 * 1024 ** 2, seeders: 40 },
  { ...candidates[0], stableId: 'series-larger-1080p', sourceName: 'RARBG', sizeBytes: 700 * 1024 ** 2, seeders: 200 },
  { ...candidates[1], stableId: 'series-720p-fallback', sourceName: 'The Pirate Bay', sizeBytes: 300 * 1024 ** 2, seeders: 500 },
];
const seriesResolution: MediaResolution = {
  ...resolution, candidates: seriesCandidates, manualCandidates: seriesCandidates,
  quickWatch: { winner: seriesCandidates[0], tier: 1, reason: 'selected-preferred-1080p', rulesVersion: 'series-v1', consideredCandidateIds: [seriesCandidates[0].stableId], manualCandidateIds: seriesCandidates.map((candidate) => candidate.stableId) },
};
const seasonPackCandidate = { ...candidates[0], sizeBytes: 3 * 1024 ** 3 };
const seasonPackResolution: MediaResolution = {
  status: 'manual-selection-required', imdbId: 'tt0182576', candidates: [seasonPackCandidate], manualCandidates: [seasonPackCandidate], diagnostics: [],
  quickWatch: { winner: null, tier: null, reason: 'series-requires-manual-selection', rulesVersion: 'series-v1', consideredCandidateIds: [seasonPackCandidate.stableId], manualCandidateIds: [seasonPackCandidate.stableId] },
};
const unusableEpisodeCandidate = { ...candidates[0], sizeBytes: null, parseConfidence: 'partial' as const };
const unusableEpisodeResolution: MediaResolution = {
  status: 'manual-selection-required', imdbId: 'tt0182576', candidates: [unusableEpisodeCandidate], manualCandidates: [unusableEpisodeCandidate], diagnostics: [],
  quickWatch: { winner: null, tier: null, reason: 'series-requires-manual-selection', rulesVersion: 'series-v1', consideredCandidateIds: [], manualCandidateIds: [unusableEpisodeCandidate.stableId] },
};
const initialState: StremioVideoState = {
  loaded: true, paused: false, buffering: false, time: 10_000, duration: 120_000, buffered: 40_000,
  subtitleLoading: false, subtitleError: null, audioTracks: [], selectedAudioTrackId: null,
  subtitlesTracks: [{ id: 'EMBEDDED_1', lang: 'pt-BR', label: 'Português' }], selectedSubtitlesTrackId: null,
  subtitlesDelay: 0, extraSubtitlesTracks: [], selectedExtraSubtitlesTrackId: null, extraSubtitlesDelay: 0,
  streamingServiceAvailable: null, error: null, ended: false, fullscreen: false, volume: 70, muted: false,
};
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
});
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.configuration.mockResolvedValue([]);
  mocks.resolve.mockResolvedValue(resolution);
  mocks.subtitles.mockResolvedValue([]);
  mocks.readEpisodes.mockResolvedValue(null);
  mocks.readProgress.mockResolvedValue(null);
  mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [] });
  mocks.tapeEnsure.mockResolvedValue('http://127.0.0.1:11472');
  mocks.tapeRequest.mockResolvedValue({ status: 200, body: '{}', contentType: 'application/json' });
  mocks.controller = {
    viewportRef: { current: null }, containerRef: { current: null }, state: { ...initialState }, load: vi.fn().mockResolvedValue(undefined),
    unload: vi.fn(), setPaused: vi.fn(), seekRelative: vi.fn(), seekTo: vi.fn(), setFullscreen: vi.fn(),
    refreshBounds: vi.fn(),
    setVolume: vi.fn(), setMuted: vi.fn(), selectAudioTrack: vi.fn(), selectSubtitleTrack: vi.fn(),
    setSubtitleDelay: vi.fn(), addExtraSubtitlesTracks: vi.fn().mockReturnValue(true),
  };
});
afterEach(cleanup);

function mount(quickWatchEnabled = true, locale: 'pt-BR' | 'en-US' = 'en-US', episode: { season: number; episode: number; name?: string } | null = null, selectedTitle = title) {
  const onClose = vi.fn();
  const props = { title: selectedTitle, locale, mpvVersion: null, quickWatchEnabled, episode, onClose };
  return { ...render(<WatchFlow {...props} />), onClose, props };
}

const syntheticTape: TapeRecord = {
  rentalId: 'synthetic-rental', contentId: title.identity.canonicalKey, title: 'Synthetic tape',
  infoHash: 'a'.repeat(40), fileIdx: 7, fileName: 'synthetic.mkv', sizeBytes: 1000,
  descriptor: { sources: [], magnet: 'magnet:?xt=urn:btih:synthetic' },
  torrentBytesB64: null, state: 'ready', addedAt: '2026-10-19', completedAt: '2026-10-19', lastPlayedAt: null,
};

describe('finished tape playback branch', () => {
  it.each(['ready', 'seeding'] as const)('plays an exact %s episode without stream resolution or Quick Watch', async (state) => {
    const episode = { season: 2, episode: 3 };
    const manifest = { version: 1, tapes: [{ ...syntheticTape, contentId: 'tt0182576:2:3', state }] };
    const before = structuredClone(manifest);
    mocks.tapeRead.mockResolvedValue(manifest);
    mount(false, 'en-US', episode, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledExactlyOnceWith(
      { url: `http://127.0.0.1:11472/${syntheticTape.infoHash}/7` }, 0,
    ));
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.tapeEnsure).toHaveBeenCalledTimes(1);
    expect(mocks.tapeEnsure.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(mocks.controller.load).mock.invocationCallOrder[0]);
    await waitFor(() => expect(mocks.subtitles).toHaveBeenCalledWith(seriesTitle, [], {
      signal: expect.any(AbortSignal), episode,
    }));
    expect(mocks.setWatched).not.toHaveBeenCalled();
    expect(manifest).toEqual(before);
  });

  it('plays a movie copy even without an IMDb mapping or stream configuration', async () => {
    mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [syntheticTape] });
    mocks.configuration.mockRejectedValueOnce(new Error('Unavailable'));
    mount(false);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledExactlyOnceWith(
      { url: `http://127.0.0.1:11472/${syntheticTape.infoHash}/7` }, 0,
    ));
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(screen.queryByText('Unavailable')).not.toBeInTheDocument();
  });

  it('matches a movie copy stored under the member spelling (movie:<tmdbId>)', async () => {
    mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [{ ...syntheticTape, contentId: 'movie:1' }] });
    mount(false);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledExactlyOnceWith(
      { url: `http://127.0.0.1:11472/${syntheticTape.infoHash}/7` }, 0,
    ));
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it('silently uses the normal stream when the tape engine has not registered the tape', async () => {
    mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [syntheticTape] });
    mocks.tapeRequest.mockResolvedValueOnce({ status: 404, body: '{}', contentType: 'application/json' });
    mount();
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledWith(
      { url: 'https://media.example.invalid/first' }, 0,
    ));
    expect(mocks.controller.load).not.toHaveBeenCalledWith(expect.objectContaining({
      url: `http://127.0.0.1:11472/${syntheticTape.infoHash}/7`,
    }), expect.anything());
  });

  it.each(['absent', 'queued', 'resolving', 'downloading', 'failed', 'returned', 'unverified',
    'corrupt', 'invalid-hash', 'invalid-index', 'other-title', 'lookup-failure', 'engine-failure'])(
    'keeps the normal calls for %s', async (condition) => {
      let value: unknown = { version: 1, tapes: [{ ...syntheticTape, state: condition }] };
      if (condition === 'absent') value = null;
      if (condition === 'corrupt') value = { version: 2, tapes: [syntheticTape] };
      if (condition === 'invalid-hash') value = { version: 1, tapes: [{ ...syntheticTape, infoHash: 'invalid' }] };
      if (condition === 'invalid-index') value = { version: 1, tapes: [{ ...syntheticTape, fileIdx: -1 }] };
      if (condition === 'other-title') value = { version: 1, tapes: [{ ...syntheticTape, contentId: 'movie:tmdb:999' }] };
      if (condition === 'engine-failure') value = { version: 1, tapes: [syntheticTape] };
      mocks.tapeRead.mockResolvedValue(value);
      if (condition === 'lookup-failure') mocks.tapeRead.mockRejectedValueOnce(new Error('Private lookup failure'));
      if (condition === 'engine-failure') mocks.tapeEnsure.mockRejectedValueOnce(new Error('Private engine failure'));
      mount();
      await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledExactlyOnceWith(
        { url: 'https://media.example.invalid/first' }, 0,
      ));
      expect(mocks.configuration).toHaveBeenCalledTimes(1);
      expect(mocks.subtitles).toHaveBeenCalledExactlyOnceWith(title, [], { signal: expect.any(AbortSignal), episode: null });
      expect(mocks.resolve).toHaveBeenCalledExactlyOnceWith(title, [], { signal: expect.any(AbortSignal), episode: null });
      const calls = [mocks.configuration, mocks.subtitles, mocks.resolve, vi.mocked(mocks.controller.load)]
        .map((mock) => mock.mock.invocationCallOrder[0]);
      expect(calls).toEqual([...calls].sort((a, b) => a - b));
      expect(mocks.tapeEnsure).toHaveBeenCalledTimes(condition === 'engine-failure' ? 1 : 0);
      expect(screen.queryByText(/Private .* failure/)).not.toBeInTheDocument();
    },
  );

  it.each(['tt0182576:2:4', 'tt0182576:3:3', 'tt9999999:2:3', 'series:tmdb:2'])(
    'never substitutes the episode with a tape identified as %s', async (contentId) => {
      const episode = { season: 2, episode: 3 };
      mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [{ ...syntheticTape, contentId }] });
      mount(true, 'en-US', episode, seriesTitle);
      await waitFor(() => expect(mocks.resolve).toHaveBeenCalledExactlyOnceWith(seriesTitle, [], {
        signal: expect.any(AbortSignal), episode,
      }));
      expect(mocks.tapeEnsure).not.toHaveBeenCalled();
    },
  );

  it('silently uses the normal stream if the direct tape load rejects', async () => {
    mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [syntheticTape] });
    vi.mocked(mocks.controller.load).mockRejectedValueOnce(new Error('Private tape load failure'));
    mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenLastCalledWith(
      { url: 'https://media.example.invalid/first' }, 0,
    ));
    expect(mocks.resolve).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Private tape load failure')).not.toBeInTheDocument();
  });

  it('does not load or resolve streams after closing during tape engine startup', async () => {
    let finish!: () => void;
    mocks.tapeRead.mockResolvedValue({ version: 1, tapes: [syntheticTape] });
    mocks.tapeEnsure.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const view = mount();
    await waitFor(() => expect(mocks.tapeEnsure).toHaveBeenCalled());
    view.unmount();
    await act(async () => finish());
    expect(mocks.controller.load).not.toHaveBeenCalled();
    expect(mocks.resolve).not.toHaveBeenCalled();
  });
});

describe('cinema player interactions', () => {
  it('scopes native video transparency to the player lifetime', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    expect(document.documentElement).toHaveClass('player-open');
    expect(screen.getByRole('dialog')).toHaveClass('has-video');
    view.unmount();
    expect(document.documentElement).not.toHaveClass('player-open');
  });

  it('shows a recovery message during a fullscreen stall and clears it on resume or user pause', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    mocks.controller.state = { ...initialState, fullscreen: true, buffering: true };
    view.rerender(<WatchFlow {...view.props} />);
    expect(screen.getByText('Waiting for more video before continuing.')).toBeInTheDocument();
    mocks.controller.state = { ...initialState, fullscreen: true };
    view.rerender(<WatchFlow {...view.props} />);
    expect(screen.queryByText('Waiting for more video before continuing.')).not.toBeInTheDocument();
    mocks.controller.state = { ...initialState, fullscreen: true, buffering: true, paused: true };
    view.rerender(<WatchFlow {...view.props} />);
    expect(screen.queryByText('Waiting for more video before continuing.')).not.toBeInTheDocument();
  });

  it('toggles fullscreen in both directions by double-clicking the picture', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    fireEvent.doubleClick(screen.getByLabelText('Synthetic screening video'));
    expect(mocks.controller.setFullscreen).toHaveBeenLastCalledWith(true);
    mocks.controller.state = { ...initialState, fullscreen: true };
    view.rerender(<WatchFlow {...view.props} />);
    fireEvent.doubleClick(screen.getByLabelText('Synthetic screening video'));
    expect(mocks.controller.setFullscreen).toHaveBeenLastCalledWith(false);
  });

  it('keeps successful playback uncluttered and switches sources through a secondary panel', async () => {
    const user = userEvent.setup();
    mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(1));
    expect(mocks.controller.load).toHaveBeenCalledWith({ url: 'https://media.example.invalid/first' }, 0);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sources' }));
    const panel = screen.getByRole('complementary', { name: 'Available sources' });
    const sourceButtons = within(panel).getAllByRole('listitem').map((li) => within(li).getByRole('button'));
    expect(sourceButtons[0]).toBeDisabled();
    await user.click(sourceButtons[1]);
    expect(mocks.controller.load).toHaveBeenLastCalledWith({ url: 'https://media.example.invalid/second' }, 0);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('resumes only the same release and offers an accessible start-over escape', async () => {
    const firstIdentity = videoDelayIdentity(candidates[0])!;
    writeResumePosition(firstIdentity, 750, 3_600);
    const user = userEvent.setup();
    mount();

    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledWith(
      { url: 'https://media.example.invalid/first' },
      750_000,
    ));
    expect(screen.getByText('Playback resumed at 12:30')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start from the beginning' }));
    expect(mocks.controller.seekTo).toHaveBeenCalledWith(0);
    expect(readResumePosition(firstIdentity)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sources' }));
    const sourceButtons = within(screen.getByRole('complementary', { name: 'Available sources' }))
      .getAllByRole('listitem').map((item) => within(item).getByRole('button'));
    await user.click(sourceButtons[1]);
    expect(mocks.controller.load).toHaveBeenLastCalledWith(
      { url: 'https://media.example.invalid/second' },
      0,
    );
  });

  it('persists an actually started position on pause and unmount', async () => {
    const firstIdentity = videoDelayIdentity(candidates[0])!;
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());

    mocks.controller.state = { ...initialState, paused: true, time: 25_000 };
    view.rerender(<WatchFlow {...view.props} />);
    await waitFor(() => expect(readResumePosition(firstIdentity)).toMatchObject({ positionSeconds: 25 }));

    mocks.controller.state = { ...initialState, time: 40_000 };
    view.rerender(<WatchFlow {...view.props} />);
    view.unmount();
    expect(readResumePosition(firstIdentity)).toMatchObject({ positionSeconds: 40 });
  });

  it('filters sources by resolution and keeps the selected source when switching filters', async () => {
    const user = userEvent.setup();
    mount(false, 'pt-BR');
    const filter = await screen.findByRole('combobox', { name: 'Resolução' });
    expect(filter).toHaveValue('all');
    await user.selectOptions(filter, '720');
    const list = screen.getByRole('list', { name: 'Fontes disponíveis' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(list).toHaveTextContent('720p');
    expect(mocks.controller.load).not.toHaveBeenCalled();
    await user.click(within(list).getByRole('button'));
    expect(mocks.controller.load).toHaveBeenLastCalledWith({ url: 'https://media.example.invalid/second' }, 0);
  });

  it('reveals fullscreen controls on movement and retains them while options are open', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    vi.useFakeTimers();
    try {
      mocks.controller.state = { ...initialState, fullscreen: true };
      view.rerender(<WatchFlow {...view.props} />);
      const dialog = screen.getByRole('dialog');
      act(() => vi.advanceTimersByTime(3000));
      expect(dialog).toHaveClass('controls-hidden');
      expect(dialog).toHaveClass('fullscreen-idle');
      fireEvent.pointerMove(dialog);
      expect(dialog).not.toHaveClass('controls-hidden');
      expect(dialog).toHaveClass('fullscreen-controls-visible');
      fireEvent.click(screen.getByRole('button', { name: 'Sources' }));
      expect(dialog).toHaveClass('fullscreen-panel-open');
      act(() => vi.advanceTimersByTime(5000));
      expect(dialog).not.toHaveClass('controls-hidden');
      expect(mocks.controller.refreshBounds).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not carry windowed control hover into fullscreen auto-hide', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    fireEvent.pointerMove(screen.getByRole('button', { name: 'Fullscreen' }));
    vi.useFakeTimers();
    try {
      mocks.controller.state = { ...initialState, fullscreen: true };
      view.rerender(<WatchFlow {...view.props} />);
      act(() => vi.advanceTimersByTime(3000));
      expect(screen.getByRole('dialog')).toHaveClass('fullscreen-idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('restarts fullscreen auto-hide when the pointer leaves the player', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    mocks.controller.state = { ...initialState, fullscreen: true };
    view.rerender(<WatchFlow {...view.props} />);
    vi.useFakeTimers();
    try {
      fireEvent.pointerMove(screen.getByRole('button', { name: 'Exit fullscreen' }));
      fireEvent.pointerLeave(screen.getByRole('dialog'));
      act(() => vi.advanceTimersByTime(3000));
      expect(screen.getByRole('dialog')).toHaveClass('fullscreen-idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes a windowed options panel when entering fullscreen', async () => {
    const user = userEvent.setup();
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: 'Sources' }));
    expect(screen.getByRole('complementary', { name: 'Available sources' })).toBeVisible();
    mocks.controller.state = { ...initialState, fullscreen: true };
    view.rerender(<WatchFlow {...view.props} />);
    await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog')).toHaveClass('fullscreen-controls-visible');
  });

  it('loads the series evaluator winner for an episode when Quick Watch is enabled', async () => {
    mocks.resolve.mockResolvedValue(seriesResolution);
    mount(true, 'en-US', { season: 16, episode: 5, name: 'Family Guy' }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledWith({ url: 'https://media.example.invalid/first' }, 0));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(mocks.resolve).toHaveBeenCalledWith(
      expect.anything(), expect.anything(),
      expect.objectContaining({ episode: { season: 16, episode: 5, name: 'Family Guy' } }),
    );
  });

  it.each([
    ['en-US', 'Available sources', 'Resolution', 'No episode-appropriate source was found: only season packs are available. Select a source.'],
    ['pt-BR', 'Fontes disponíveis', 'Resolução', 'Nenhuma fonte adequada para este episódio: somente pacotes de temporada. Selecione uma fonte.'],
  ] as const)('opens the picker without loading when an episode has only a season pack (%s)', async (locale, listName, filterName, message) => {
    mocks.resolve.mockResolvedValue(seasonPackResolution);
    mount(true, locale, { season: 16, episode: 5 }, seriesTitle);
    await screen.findByRole('list', { name: listName });
    expect(mocks.controller.load).not.toHaveBeenCalled();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: filterName })).toHaveValue('1080');
  });

  it.each([
    ['en-US', 'Resolution', 'Quick Watch episode rules selected a source.'],
    ['pt-BR', 'Resolução', 'As regras de episódio do Quick Watch selecionaram uma fonte.'],
  ] as const)('keeps every returned resolution reachable from an episode picker (%s)', async (locale, filterName, message) => {
    mocks.resolve.mockResolvedValue(seriesResolution);
    mount(false, locale, { season: 16, episode: 5 }, seriesTitle);
    const filter = await screen.findByRole('combobox', { name: filterName });
    expect(filter).toHaveValue('1080');
    expect(within(filter).getAllByRole('option').map((option) => (option as HTMLOptionElement).value)).toEqual(['all', '1080', '720']);
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it.each([
    ['en-US', 'Available sources', 'Quick Watch episode rules found nothing usable. Select a source.'],
    ['pt-BR', 'Fontes disponíveis', 'As regras de episódio do Quick Watch não encontraram nenhuma fonte utilizável. Selecione uma fonte.'],
  ] as const)('explains an unusable episode result and keeps the picker as the fallback (%s)', async (locale, listName, message) => {
    mocks.resolve.mockResolvedValue(unusableEpisodeResolution);
    mount(true, locale, { season: 16, episode: 5 }, seriesTitle);
    await screen.findByRole('list', { name: listName });
    expect(mocks.controller.load).not.toHaveBeenCalled();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('auto-marks at the threshold only once per episode player session', async () => {
    const view = mount(true, 'en-US', { season: 16, episode: 5 }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());

    mocks.controller.state = { ...initialState, time: 89_000, duration: 100_000 };
    view.rerender(<WatchFlow {...view.props} />);
    expect(mocks.setWatched).not.toHaveBeenCalled();
    mocks.controller.state = { ...initialState, time: 90_000, duration: 100_000 };
    view.rerender(<WatchFlow {...view.props} />);
    await waitFor(() => expect(mocks.setWatched).toHaveBeenCalledTimes(1));
    expect(mocks.setWatched).toHaveBeenCalledWith('tt0182576', { season: 16, episode: 5 }, true);
    mocks.controller.state = { ...initialState, time: 99_000, duration: 100_000 };
    view.rerender(<WatchFlow {...view.props} />);
    expect(mocks.setWatched).toHaveBeenCalledTimes(1);
  });

  it('does not auto-mark from a resumed threshold until playback advances 30 seconds', async () => {
    const firstIdentity = videoDelayIdentity(seriesCandidates[0])!;
    writeResumePosition(firstIdentity, 890, 1_000, {
      seriesId: 'tt0182576', season: 16, episode: 5,
    });
    mocks.resolve.mockResolvedValue(seriesResolution);
    const view = mount(true, 'en-US', { season: 16, episode: 5 }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledWith(
      { url: 'https://media.example.invalid/first' },
      890_000,
    ));

    mocks.controller.state = { ...initialState, time: 900_000, duration: 1_000_000 };
    view.rerender(<WatchFlow {...view.props} />);
    expect(mocks.setWatched).not.toHaveBeenCalled();

    mocks.controller.state = { ...initialState, time: 920_000, duration: 1_000_000 };
    view.rerender(<WatchFlow {...view.props} />);
    await waitFor(() => expect(mocks.setWatched).toHaveBeenCalledWith(
      'tt0182576', { season: 16, episode: 5 }, true,
    ));
  });

  it('offers the next episode when one ends, and never starts it on its own', async () => {
    const view = mount(true, 'en-US', { season: 16, episode: 5, name: 'Family Guy' }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(1));
    mocks.readEpisodes.mockResolvedValue({ seasons: [
      { season: 16, episodes: [
        { season: 16, episode: 5, name: 'Family Guy' },
        { season: 16, episode: 6, name: 'Next one' },
      ] },
    ] });
    mocks.readProgress.mockResolvedValue({
      seriesId: 'tt0182576', season: 16, episode: 5,
      watched: { '16:5': '2026-10-19T00:00:00.000Z' }, updatedAt: '2026-10-19T00:00:00.000Z',
    });

    mocks.controller.state = { ...initialState, ended: true };
    view.rerender(<WatchFlow {...view.props} />);

    const offer = await screen.findByRole('button', { name: 'Next T16E06' });
    expect(mocks.controller.load).toHaveBeenCalledTimes(1);
    expect(mocks.resolve).toHaveBeenCalledTimes(1);
    expect(offer.closest('[role="group"]')).toHaveAccessibleName('Next episode');
  });

  it('resolves and plays the next episode only after the offer is taken', async () => {
    mocks.resolve.mockResolvedValue(seriesResolution);
    const view = mount(true, 'en-US', { season: 16, episode: 5, name: 'Family Guy' }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(1));
    mocks.readEpisodes.mockResolvedValue({ seasons: [
      { season: 16, episodes: [
        { season: 16, episode: 5, name: 'Family Guy' },
        { season: 16, episode: 6, name: 'Next one' },
      ] },
    ] });
    mocks.readProgress.mockResolvedValue(null);
    mocks.controller.state = { ...initialState, ended: true };
    view.rerender(<WatchFlow {...view.props} />);

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Next T16E06' }));

    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(2));
    expect(mocks.resolve).toHaveBeenLastCalledWith(
      expect.anything(), expect.anything(),
      expect.objectContaining({ episode: { season: 16, episode: 6, name: 'Next one' } }),
    );
    expect(screen.queryByRole('button', { name: 'Next T16E06' })).not.toBeInTheDocument();
  });

  it('dismisses the offer without resolving anything and stays offered once', async () => {
    const view = mount(true, 'en-US', { season: 16, episode: 5 }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(1));
    mocks.readEpisodes.mockResolvedValue({ seasons: [
      { season: 16, episodes: [{ season: 16, episode: 5 }, { season: 16, episode: 6 }] },
    ] });
    mocks.controller.state = { ...initialState, ended: true };
    view.rerender(<WatchFlow {...view.props} />);

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Dismiss next episode' }));
    expect(screen.queryByRole('button', { name: 'Next T16E06' })).not.toBeInTheDocument();
    view.rerender(<WatchFlow {...view.props} />);
    expect(screen.queryByRole('button', { name: 'Next T16E06' })).not.toBeInTheDocument();
    expect(mocks.controller.load).toHaveBeenCalledTimes(1);
  });

  it('never offers when the series is finished, the list is unknown or playback did not end', async () => {
    const view = mount(true, 'en-US', { season: 16, episode: 5 }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(1));
    const finished = { seasons: [{ season: 16, episodes: [{ season: 16, episode: 5 }] }] };
    mocks.readEpisodes.mockResolvedValue(finished);
    mocks.readProgress.mockResolvedValue({
      seriesId: 'tt0182576', season: 16, episode: 5,
      watched: { '16:5': '2026-10-19T00:00:00.000Z' }, updatedAt: '2026-10-19T00:00:00.000Z',
    });

    // Ended, but the cached list has no next episode.
    mocks.controller.state = { ...initialState, ended: true };
    view.rerender(<WatchFlow {...view.props} />);
    await waitFor(() => expect(mocks.readEpisodes).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('group', { name: 'Next episode' })).not.toBeInTheDocument();

    // A cache that cannot answer the question offers nothing either.
    mocks.readEpisodes.mockResolvedValue(null);
    mocks.controller.state = { ...initialState, ended: true, time: 1_000 };
    view.rerender(<WatchFlow {...view.props} />);
    expect(screen.queryByRole('group', { name: 'Next episode' })).not.toBeInTheDocument();
  });

  it('keeps the offer unreachable while playback has not ended', async () => {
    const view = mount(true, 'en-US', { season: 16, episode: 5 }, seriesTitle);
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalledTimes(1));
    mocks.readEpisodes.mockResolvedValue({ seasons: [
      { season: 16, episodes: [{ season: 16, episode: 5 }, { season: 16, episode: 6 }] },
    ] });
    mocks.controller.state = { ...initialState, ended: false, time: 90_000, duration: 100_000 };
    view.rerender(<WatchFlow {...view.props} />);
    await Promise.resolve();
    expect(mocks.readEpisodes).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Next episode' })).not.toBeInTheDocument();
  });

  it('opens sources without autoplay when Quick Watch is off and allows retry after load failure', async () => {
    const user = userEvent.setup();
    mocks.controller.load = vi.fn().mockRejectedValueOnce(new Error('Source unavailable')).mockResolvedValue(undefined);
    mount(false);
    const list = await screen.findByRole('list', { name: 'Available sources' });
    expect(mocks.controller.load).not.toHaveBeenCalled();
    await user.click(within(list).getAllByRole('button')[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Source unavailable');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(mocks.controller.load).toHaveBeenCalledTimes(2);
  });

  it('keeps subtitle sync visible after selection and does not close the movie when escaping a panel', async () => {
    const user = userEvent.setup();
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: 'Audio & subtitles' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Subtitles' }), 'embedded:EMBEDDED_1');
    expect(mocks.controller.selectSubtitleTrack).toHaveBeenCalledWith('EMBEDDED_1', false);
    mocks.controller.state = { ...initialState, selectedSubtitlesTrackId: 'EMBEDDED_1' };
    view.rerender(<WatchFlow {...view.props} />);
    expect(screen.getByRole('spinbutton', { name: 'Subtitle delay in seconds' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Earlier −0.5s' }));
    expect(mocks.controller.setSubtitleDelay).toHaveBeenLastCalledWith(-500, false);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } });
    expect(mocks.controller.setSubtitleDelay).not.toHaveBeenCalledWith(NaN, false);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(view.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Audio & subtitles' })).toHaveFocus();
  });

  it('commits scrubbing, handles cancelled drags and preserves native button keyboard activation', async () => {
    const user = userEvent.setup();
    mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    const seek = screen.getByRole('slider', { name: 'Playback position' });
    fireEvent.change(seek, { target: { value: '25000' } });
    expect(mocks.controller.seekTo).not.toHaveBeenCalled();
    fireEvent.pointerUp(seek);
    expect(mocks.controller.seekTo).toHaveBeenLastCalledWith(25_000);
    fireEvent.change(seek, { target: { value: '60000' } });
    fireEvent.pointerCancel(seek);
    expect(seek).toHaveValue('10000');
    screen.getByRole('button', { name: 'Pause' }).focus();
    await user.keyboard(' ');
    expect(mocks.controller.setPaused).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(mocks.controller.seekRelative).toHaveBeenCalledWith(10);
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '45' } });
    expect(mocks.controller.setVolume).toHaveBeenCalledWith(45);
    await user.click(screen.getByRole('button', { name: 'Mute' }));
    expect(mocks.controller.setMuted).toHaveBeenCalledWith(true);
  });

  it('returns from fullscreen before dismissing the dialog and offers replay after ending', async () => {
    const view = mount();
    await waitFor(() => expect(mocks.controller.load).toHaveBeenCalled());
    mocks.controller.state = { ...initialState, fullscreen: true };
    view.rerender(<WatchFlow {...view.props} />);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(mocks.controller.setFullscreen).toHaveBeenCalledWith(false);
    expect(view.onClose).not.toHaveBeenCalled();
    mocks.controller.state = { ...initialState, ended: true };
    view.rerender(<WatchFlow {...view.props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(mocks.controller.load).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Locadora' }));
    expect(mocks.controller.unload).toHaveBeenCalled();
    expect(view.onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps cancellation available while resolving and ignores late results after unmount', async () => {
    let resolve!: (value: MediaResolution) => void;
    mocks.resolve.mockImplementation(() => new Promise<MediaResolution>((done) => { resolve = done; }));
    const view = mount(true, 'pt-BR');
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(view.onClose).toHaveBeenCalled();
    view.unmount();
    resolve(resolution);
    await Promise.resolve();
    expect(mocks.controller.load).not.toHaveBeenCalled();
  });
});
