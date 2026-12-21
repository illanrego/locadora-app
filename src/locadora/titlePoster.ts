/**
 * Poster lookup for member titles (saved lists, Carteirinha rows).
 *
 * Member records carry only identity (tmdb id, name, year), so the poster is
 * hydrated the same way the web version does it: ask the existing title
 * metadata path once per title, cache the answer for the session and keep
 * misses silent (a row still renders its branded placeholder).
 */
import { useEffect, useState } from 'react';
import type { DiscoveryTitle } from '../domain/content';
import type { Locale } from '../locadora/catalog';
import { loadTitleDetails } from './discovery';

const posters = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

function keyFor(title: DiscoveryTitle, locale: Locale): string {
  return `${locale}:${title.identity.canonicalKey}`;
}

export function cachedPosterUrl(title: DiscoveryTitle, locale: Locale): string {
  return title.posterUrl || posters.get(keyFor(title, locale)) || '';
}

export function loadPosterUrl(title: DiscoveryTitle, locale: Locale): Promise<string> {
  if (title.posterUrl) return Promise.resolve(title.posterUrl);
  const key = keyFor(title, locale);
  const cached = posters.get(key);
  if (cached) return Promise.resolve(cached);
  let request = pending.get(key);
  if (!request) {
    request = loadTitleDetails(title, locale)
      .then((details) => {
        const poster = details.posterUrl || '';
        if (poster) posters.set(key, poster);
        return poster;
      })
      .catch(() => '')
      .finally(() => { pending.delete(key); });
    pending.set(key, request);
  }
  return request;
}

export function useTitlePoster(title: DiscoveryTitle | null | undefined, locale: Locale): string {
  const key = title ? keyFor(title, locale) : '';
  const [poster, setPoster] = useState(() => (title ? cachedPosterUrl(title, locale) : ''));

  useEffect(() => {
    if (!title) {
      setPoster('');
      return;
    }
    const initial = cachedPosterUrl(title, locale);
    setPoster(initial);
    if (initial) return;
    let active = true;
    void loadPosterUrl(title, locale).then((url) => { if (active) setPoster(url); });
    return () => { active = false; };
    // The canonical key + locale are the identity; a re-render with the same
    // title object must not re-run the lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, locale]);

  return poster;
}
