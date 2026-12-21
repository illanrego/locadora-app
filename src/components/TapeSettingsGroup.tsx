/** Local-only rented-tape controls shared by Settings and the Carteirinha. */
import { useState } from 'react';
import type { Locale } from '../locadora/catalog';
import { readTapeSettings, writeTapeSettings, type TapeSettings } from '../rentals/tapeSettings';

interface TapeSettingsGroupProps {
  locale: Locale;
}

function persistTapeSettings(patch: Partial<TapeSettings>): TapeSettings {
  // Re-read before every write so controls mounted in different surfaces never
  // overwrite each other with a stale snapshot.
  return writeTapeSettings({ ...readTapeSettings(), ...patch });
}

export function TapeSettingsGroup({ locale }: TapeSettingsGroupProps) {
  const pt = locale === 'pt-BR';
  const initial = readTapeSettings();
  const [settings, setSettings] = useState<TapeSettings>(initial);
  const [daysDraft, setDaysDraft] = useState(String(initial.days));

  function commitDays() {
    const raw = daysDraft.trim();
    const parsed = raw === '' ? Number.NaN : Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 365) {
      setDaysDraft(String(settings.days));
      return;
    }
    const accepted = persistTapeSettings({ days: parsed });
    setSettings(accepted);
    setDaysDraft(String(accepted.days));
  }

  return (
    <fieldset className="tape-settings-group">
      <legend>{pt ? 'Fitas alugadas' : 'Rented tapes'}</legend>

      <label className="tape-settings-toggle" htmlFor="tape-setting-enabled">
        <input
          id="tape-setting-enabled"
          type="checkbox"
          checked={settings.enabled}
          onChange={(event) => setSettings(persistTapeSettings({ enabled: event.target.checked }))}
        />
        <span>{pt ? 'Baixar e guardar fitas alugadas' : 'Download and keep rented tapes'}</span>
      </label>
      <p className="tape-settings-hint">
        {settings.enabled
          ? (pt ? 'Baixa e compartilha enquanto a Locadora está aberta.' : 'Downloads and shares while Locadora is open.')
          : (pt ? 'Desligado: nada é baixado nem compartilhado.' : 'Off: nothing is downloaded or shared.')}
      </p>
      <label className="tape-settings-toggle" htmlFor="tape-setting-auto-return">
        <input
          id="tape-setting-auto-return"
          type="checkbox"
          checked={settings.autoReturn}
          onChange={(event) => setSettings(persistTapeSettings({ autoReturn: event.target.checked }))}
        />
        <span>{pt ? 'Devolver automaticamente' : 'Return automatically'}</span>
      </label>
      <label htmlFor="tape-setting-days">
        {pt ? 'Prazo da locação (dias)' : 'Rental period (days)'}
      </label>
      <input
        id="tape-setting-days"
        type="number"
        min={1}
        max={365}
        step={1}
        inputMode="numeric"
        value={daysDraft}
        disabled={!settings.autoReturn}
        aria-describedby="tape-setting-expiry-hint"
        onChange={(event) => setDaysDraft(event.target.value)}
        onBlur={commitDays}
        onKeyDown={(event) => { if (event.key === 'Enter') commitDays(); }}
      />
      <p id="tape-setting-expiry-hint" className="tape-settings-hint">
        {settings.autoReturn
          ? (pt
            ? 'Depois do prazo, a fita é devolvida e apagada ao abrir a Locadora.'
            : 'After the period, the tape is returned and deleted when Locadora opens.')
          : (pt
            ? 'Desligado: as fitas ficam neste aparelho até você devolver.'
            : 'Off: tapes stay on this device until you return them.')}
      </p>
      {/* Ratio and peer-port controls are intentionally hidden pending an
          owner-approved placement; their tapeSettings keys remain unchanged. */}
    </fieldset>
  );
}

export function TapeSpaceCeiling({ locale }: TapeSettingsGroupProps) {
  const pt = locale === 'pt-BR';
  const initial = readTapeSettings();
  const [acceptedMaxGb, setAcceptedMaxGb] = useState(initial.maxGb);
  const [draft, setDraft] = useState(String(initial.maxGb));

  function commit() {
    const raw = draft.trim();
    const parsed = raw === '' ? Number.NaN : Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(String(acceptedMaxGb));
      return;
    }
    const accepted = persistTapeSettings({ maxGb: parsed });
    setAcceptedMaxGb(accepted.maxGb);
    setDraft(String(accepted.maxGb));
  }

  return (
    <div className="tape-space-setting">
      <label htmlFor="tape-setting-max-gb">{pt ? 'Espaço para fitas (GB)' : 'Space for tapes (GB)'}</label>
      <input
        id="tape-setting-max-gb"
        type="number"
        min={0}
        step={0.5}
        inputMode="decimal"
        value={draft}
        aria-describedby="tape-setting-max-gb-hint"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === 'Enter') commit(); }}
      />
      <p id="tape-setting-max-gb-hint" className="tape-settings-hint">
        {pt ? '0 = sem limite de espaço.' : '0 = no storage limit.'}
      </p>
    </div>
  );
}
