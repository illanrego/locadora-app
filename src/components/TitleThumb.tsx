import type { DiscoveryTitle } from '../domain/content';
import type { Locale } from '../locadora/catalog';
import { useTitlePoster } from '../locadora/titlePoster';

interface TitleThumbProps {
  title: DiscoveryTitle | null | undefined;
  locale: Locale;
}

/** Decorative poster thumbnail for saved and member rows. */
export function TitleThumb({ title, locale }: TitleThumbProps) {
  const poster = useTitlePoster(title, locale);
  return (
    <span className="title-thumb" aria-hidden="true">
      {poster ? <img src={poster} alt="" loading="lazy" /> : <span className="title-thumb-placeholder">▣</span>}
    </span>
  );
}
