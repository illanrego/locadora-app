/**
 * P6: the read-only tape dashboard (§11.1), rendered inside the Carteirinha
 * between the active rentals and the collapsed history.
 *
 * It explains state and never changes it: no return, delete, retry, pause or
 * reprioritise control exists here. The only interactive element is "inspect
 * this title", and only when the tape's canonical content id matches a title the
 * panel already knows — otherwise the row is plain text, because inventing a
 * title to make a button would be worse than no button.
 *
 * Rows come from the local manifest and nothing else. The uploaded figure is
 * best-effort: one allowlisted read of the engine's `/<hash>/<fileIdx>/stats.json`
 * per tape, with any refusal, non-200 answer or malformed body becoming a dash.
 * The engine is never started from here (`requestTapeEngine` is not `ensure`).
 */
import { useEffect, useState } from 'react';
import type { DiscoveryTitle } from '../domain/content';
import type { Locale } from '../locadora/catalog';
import { requestTapeEngine, readTapeManifest, TAPE_ENGINE_ORIGIN } from '../platform/tape';
import { tapeCeilingBytes } from '../rentals/tapeAdmission';
import {
  TAPE_DISCLOSURE,
  buildTapeDashboard,
  formatTapeBytes,
  formatTapeDate,
  formatTapeTotal,
  readTapeStats,
  tapePresentedState,
  tapeStateLabel,
  type TapeDashboardEntry,
  type TapeEngineReading,
} from '../rentals/tapeDashboard';
import { tapeDiagnostics, type TapeDiagnostics } from '../rentals/tapeDiagnostics';
import type { TapeState } from '../rentals/tapeManifest';
import { readTapeSettings } from '../rentals/tapeSettings';
import { tapeContentKeysForTitle } from '../media/tapePlayback';
import { normalizeDiscoveryTitle } from '../domain/content';
import { TitleThumb } from './TitleThumb';

interface TapeDashboardProps {
  locale: Locale;
  onInspect: (title: DiscoveryTitle) => void;
  knownTitles?: readonly DiscoveryTitle[];
}

const EMPTY_TITLES: readonly DiscoveryTitle[] = [];

/**
 * One best-effort stats read per tape. Failures are per-tape and silent: an
 * engine that is off is the normal case, not an error the user must see. The
 * reading carries both the uploaded figure and the engine's seeder flag; the
 * dashboard *derives* the sharing state from them and writes nothing back.
 */
async function readEngineReadings(
  tapes: readonly { infoHash: string; fileIdx: number; state: TapeState }[],
  diagnostics: Pick<TapeDiagnostics, 'record'>,
): Promise<Map<string, TapeEngineReading | null>> {
  const observed = new Set<string>();
  const readings = await Promise.all(tapes.map(async (tape) => {
    try {
      const response = await requestTapeEngine(
        `${TAPE_ENGINE_ORIGIN}/${tape.infoHash}/${tape.fileIdx}/stats.json`,
        'GET',
      );
      if (response.status !== 200) return [tape.infoHash, null] as const;
      const reading = readTapeStats(response.body);
      if (
        !observed.has(tape.infoHash)
        && tapePresentedState(tape.state, reading) === 'seeding'
        && tape.state === 'ready'
      ) {
        observed.add(tape.infoHash);
        diagnostics.record({ event: 'seed-observed', infoHash: tape.infoHash, state: 'seeding' });
      }
      return [tape.infoHash, reading] as const;
    } catch {
      return [tape.infoHash, null] as const;
    }
  }));
  return new Map(readings);
}

export function TapeDashboard({ locale, onInspect, knownTitles = EMPTY_TITLES }: TapeDashboardProps) {
  const pt = locale === 'pt-BR';
  const [entries, setEntries] = useState<TapeDashboardEntry[] | null>(null);
  const [ceilingBytes, setCeilingBytes] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setEntries(null);
    void readTapeManifest()
      .then(async (manifest) => {
        if (!active) return;
        // A manifest read that the platform refuses reads as "nothing to show";
        // the dashboard is an explanation, never a startup error.
        const rows = buildTapeDashboard(manifest);
        if (!rows.length) {
          setCeilingBytes(null);
          setEntries([]);
          return;
        }
        const uploaded = await readEngineReadings(manifest.tapes, tapeDiagnostics());
        if (!active) return;
        setCeilingBytes(tapeCeilingBytes({ maxGb: readTapeSettings().maxGb }));
        setEntries(buildTapeDashboard(manifest, uploaded));
      })
      .catch(() => {
        if (active) setEntries([]);
      });
    return () => { active = false; };
  }, []);

  // Empty, loading and unreadable all render nothing at all: the section is an
  // explanation of retained tapes, not a fixture of the Carteirinha.
  if (!entries || entries.length === 0) return null;

  // Titles are keyed by every canonical spelling: tape rows carry the member
  // Worker's `movie:<tmdbId>`, while DiscoveryTitle uses `movie:tmdb:<tmdbId>`.
  const titlesByKey = new Map<string, DiscoveryTitle>();
  for (const title of knownTitles) {
    for (const key of tapeContentKeysForTitle(title)) titlesByKey.set(key, title);
  }

  return (
    <section className="member-section tape-dashboard" aria-labelledby="tape-dashboard-heading">
      <h3 id="tape-dashboard-heading">{pt ? 'Fitas neste aparelho' : 'Tapes on this device'}</h3>
      <table className="tape-dashboard-table">
        <caption className="sr-only">
          {pt ? 'Fitas alugadas guardadas neste aparelho' : 'Rented tapes kept on this device'}
        </caption>
        <thead>
          <tr>
            <th scope="col">{pt ? 'Título' : 'Title'}</th>
            <th scope="col">{pt ? 'Estado' : 'State'}</th>
            <th scope="col">{pt ? 'Tamanho' : 'Size'}</th>
            <th scope="col">{pt ? 'Enviado' : 'Uploaded'}</th>
            <th scope="col">{pt ? 'Último play' : 'Last played'}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const title = titlesByKey.get(entry.contentId);
            const idMatch = /^(movie|series):([1-9]\d*)$/.exec(entry.contentId);
            const thumbTitle = title ?? (idMatch
              ? normalizeDiscoveryTitle({ tmdbId: Number(idMatch[2]), type: idMatch[1], name: entry.title }) ?? undefined
              : undefined);
            return (
              <tr key={entry.infoHash}>
                <th scope="row">
                  <span className="tape-dashboard-title">
                    <TitleThumb title={thumbTitle} locale={locale} />
                    {title
                      ? <button type="button" className="member-title-link"
                          aria-label={pt ? `Inspecionar ${entry.title}` : `Inspect ${entry.title}`}
                          onClick={() => onInspect(title)}>{entry.title}</button>
                      : <span>{entry.title}</span>}
                  </span>
                </th>
                <td>{tapeStateLabel(entry.state, locale)}</td>
                <td>{formatTapeBytes(entry.sizeBytes, locale)}</td>
                <td>
                  {entry.uploadedBytes === null
                    ? <span aria-label={pt ? 'envio desconhecido' : 'upload unknown'}>—</span>
                    : formatTapeBytes(entry.uploadedBytes, locale)}
                </td>
                <td>{formatTapeDate(entry.lastPlayedAt, locale)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="tape-dashboard-total">{formatTapeTotal(entries, ceilingBytes, locale)}</p>
      <p className="tape-dashboard-disclosure">{TAPE_DISCLOSURE[locale]}</p>
    </section>
  );
}
