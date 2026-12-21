// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const discovery = vi.hoisted(() => ({ loadTitleDetails: vi.fn() }));
vi.mock('../src/locadora/discovery', () => discovery);

import { TitleThumb } from '../src/components/TitleThumb';
import { normalizeDiscoveryTitle } from '../src/domain/content';

function title(tmdbId: number, extra: Record<string, unknown> = {}) {
  return normalizeDiscoveryTitle({ tmdbId, type: 'movie', name: `Tape ${tmdbId}`, year: 1999, ...extra })!;
}

beforeEach(() => {
  discovery.loadTitleDetails.mockReset();
});

afterEach(cleanup);

it('shows the placeholder, hydrates a member poster once and reuses the cached URL', async () => {
  const member = title(901);
  discovery.loadTitleDetails.mockResolvedValue(title(901, { posterUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg' }));
  const view = render(<TitleThumb title={member} locale="pt-BR" />);
  expect(view.container.querySelector('.title-thumb-placeholder')).toBeTruthy();
  await waitFor(() => expect(view.container.querySelector('img')?.getAttribute('src'))
    .toBe('https://image.tmdb.org/t/p/w500/poster.jpg'));
  expect(discovery.loadTitleDetails).toHaveBeenCalledOnce();
  expect(discovery.loadTitleDetails).toHaveBeenCalledWith(expect.objectContaining({ identity: expect.objectContaining({ canonicalKey: 'movie:tmdb:901' }) }), 'pt-BR');

  // Another row for the same title reuses the session cache with no new lookup.
  render(<TitleThumb title={member} locale="pt-BR" />);
  expect(document.querySelectorAll('.title-thumb img')).toHaveLength(2);
  expect(discovery.loadTitleDetails).toHaveBeenCalledOnce();
});

it('uses an existing poster directly and keeps a miss silent', async () => {
  const direct = title(902, { posterUrl: 'https://image.tmdb.org/t/p/w500/direct.jpg' });
  const view = render(<TitleThumb title={direct} locale="pt-BR" />);
  expect(view.container.querySelector('img')?.getAttribute('src')).toBe('https://image.tmdb.org/t/p/w500/direct.jpg');
  expect(discovery.loadTitleDetails).not.toHaveBeenCalled();
  cleanup();

  discovery.loadTitleDetails.mockRejectedValue(new Error('offline'));
  render(<TitleThumb title={title(903)} locale="pt-BR" />);
  await waitFor(() => expect(discovery.loadTitleDetails).toHaveBeenCalledOnce());
  expect(document.querySelector('.title-thumb-placeholder')).toBeTruthy();
});
