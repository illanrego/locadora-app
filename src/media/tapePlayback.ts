import { externalId, type DiscoveryTitle } from '../domain/content';
import { ensureTapeEngine, readTapeManifest, requestTapeEngine, TAPE_ENGINE_ORIGIN } from '../platform/tape';
import { readTapeSettings } from '../rentals/tapeSettings';
import { normalizeManifest } from '../rentals/tapeManifest';
import { episodeVideoId, type BoundedEpisode } from './seriesEpisodes';
import type { StreamCandidate } from './types';

/** A read-only snapshot: playback never repairs or advances a tape job. */
export function tapeContentKeysForTitle(title: DiscoveryTitle): string[] {
  const type = title.identity.type;
  const tmdbId = externalId(title.identity, 'tmdb');
  const keys = new Set<string>([title.identity.canonicalKey]);
  if (tmdbId) {
    keys.add(`${type}:tmdb:${tmdbId}`);
    keys.add(`${type}:${tmdbId}`);
  }
  return [...keys];
}

export async function resolveReadyTape(
  title: DiscoveryTitle,
  episode?: Pick<BoundedEpisode, 'season' | 'episode'> | null,
  signal?: AbortSignal,
): Promise<StreamCandidate | null> {
  try {
    if (signal?.aborted) return null;
    // v1 has no episode fields. Its contentId must identify the actual video;
    // a series-level rental key cannot prove which episode the file contains.
    const imdbId = externalId(title.identity, 'imdb');
    // Rentals and the member Worker key a title as `movie:<tmdbId>`; a
    // DiscoveryTitle key is `movie:tmdb:<tmdbId>`. Tape rows carry the former,
    // so match every canonical spelling instead of silently missing the copy.
    const contentKeys = title.identity.type === 'series'
      ? (episode && imdbId ? [episodeVideoId(imdbId, episode)] : [])
      : tapeContentKeysForTitle(title);
    if (!contentKeys.length) return null;
    const manifest = normalizeManifest(await readTapeManifest());
    if (signal?.aborted) return null;
    const tape = manifest.tapes.find((row) => contentKeys.includes(row.contentId)
      && (row.state === 'ready' || row.state === 'seeding'));
    if (!tape) return null;
    if (!readTapeSettings().enabled) return null;
    await ensureTapeEngine();
    if (signal?.aborted) return null;
    // Only commit to the local file when the engine actually holds the torrent
    // (hydration re-registers rows after launch). A 404 here would otherwise
    // dispatch a dead URL to mpv instead of silently using the normal stream.
    const stats = await requestTapeEngine(`${TAPE_ENGINE_ORIGIN}/${tape.infoHash}/${tape.fileIdx}/stats.json`, 'GET')
      .catch(() => null);
    if (signal?.aborted || !stats || stats.status !== 200) return null;
    return {
      stableId: `tape:${tape.infoHash}:${tape.fileIdx}`,
      addonId: 'local-tape',
      sourceName: tape.title,
      displayName: tape.title,
      resolution: null,
      sizeBytes: tape.sizeBytes,
      seeders: null,
      transportType: 'http',
      playbackDescriptor: { kind: 'url', url: `${TAPE_ENGINE_ORIGIN}/${tape.infoHash}/${tape.fileIdx}` },
      parseConfidence: 'complete',
      rejectionReasons: [],
    };
  } catch {
    // The optional local copy must never cost the user their normal stream.
    return null;
  }
}
