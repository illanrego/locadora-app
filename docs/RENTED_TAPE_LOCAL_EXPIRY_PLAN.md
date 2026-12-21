# Rented tape local expiry (lease) plan

Status: accepted — owner-directed 2026-12-21 ("take the easy way, desktop-local,
no server check, no background process"), owner-approved 2026-12-21 ("lets do
it"), and amended by the owner 2026-12-21: the period is user-configurable
(default 7 days) and the automatic return can be switched off in Settings.
Owner: Illan
Scope: `locadora-app` only. No change to the web repo, `locadora-data`, or any
server rental contract.

## What the owner decided

- The rental period is a **desktop-local clock**. The server's open-ended rental
  row is untouched: expiry does not call `returnMemberRental` and no server is
  consulted to decide whether a tape has expired.
- The period defaults to **7 days**, is **user-configurable** in Settings, and
  **automatic returning can be switched off** (then tapes stay until the user
  returns them manually).
- A tape that falls due while the app is closed simply stays on disk (and is not
  seeding, because engine B is a child process that dies with the app) until the
  next app launch.
- On launch, with automatic returning on, the app warns that due tapes are being
  returned and gives the user a chance to renew instead. Renewing aborts the
  return for that tape.
- No background process, timer, scheduler or daemon. No manifest-schema change,
  no Rust change. Easy and small on purpose.

## Frozen facts (verified in this tree)

- `src/rentals/tapeManifest.ts:68-83` — `TapeRecord` has `addedAt`,
  `completedAt`, `lastPlayedAt` and **no due/expiry field**.
- `src/rentals/tapeManifest.ts:90-100` and `:190` — the manifest editor refuses
  unknown keys, matching `src-tauri/src/tape_store.rs:18,25,43`
  (`#[serde(deny_unknown_fields)]`). Adding a field to `tape-store.json` would
  be a TS + Rust + rebuild change; this plan deliberately does not do that.
- `src/rentals/tapeSettings.ts:12-17` — existing local keys
  (`locadora.tapes.enabled`, `.maxGb`, `.ratio`, `.peerPort`) and
  `DEFAULT_TAPE_SETTINGS`; localStorage is the established home for
  desktop-local tape preferences.
- `src/components/TapeSettingsGroup.tsx` — `TapeSettingsGroup` (mounted in
  Settings, `src/App.tsx:452`) holds only the master switch today;
  `TapeSpaceCeiling` (mounted in the Carteirinha) shows the draft + commit on
  blur/Enter numeric-input pattern to copy. `test/tapeSettingsControls.test.tsx`
  currently asserts the group holds *only* the master switch and pins
  `DEFAULT_TAPE_SETTINGS` — both assertions must move with this feature.
- `src/App.tsx:114-120` — hydration runs once the shelf settles:
  `useEffect(() => { if (status === 'loading') return; void hydrateRetainedTapes(); }, [status])`.
  Expiry must resolve **before** this starts, otherwise hydration re-registers a
  torrent that is about to be removed.
- `src/rentals/rentalTapePipeline.ts:607-648` — `release(rentalId)` is the
  complete local-removal path: cancels the drain, calls `/{hash}/remove` on
  engine B, deletes the manifest row, emits the `return` diagnostic.
  `releaseReturnedTape(rentalId)` (`:694`) is the existing fire-and-forget hook.
- `src/rentals/rentalTapePipeline.ts:709` + `src/rentals/tapeHydration.ts` — the
  hydration rules: master switch off or empty manifest starts no engine, nothing
  is thrown or rendered, manifest writes go through `touchTape`/`writeManifest`.
- `src/components/Modal.tsx:4-10` — dialog primitive: `label`, `onClose`,
  `children`, optional `className`; Escape and backdrop click call `onClose`.
- `src/App.tsx:555-572` — all modal surfaces mount at the end of the app return.
- `docs/RENTED_TAPE_DOWNLOAD_AND_SEEDING_PLAN.md` §5 and §11 already contain an
  "expiry" concept, but only as server-rental removal (rental limit lowered,
  etc.). This feature is the **time-based local lease** on top of that, with the
  server deliberately out of the loop.

## Design (one small feature)

### Settings (two new keys in `tapeSettings.ts`)

| key | type | default | rule |
|---|---|---|---|
| `locadora.tapes.days` | integer days | `7` | 1–365; invalid/absent reads as 7 |
| `locadora.tapes.autoReturn` | boolean | `true` | `'true'` / `'false'`, absent = default |

- `TapeSettings` gains `days: number` and `autoReturn: boolean`;
  `DEFAULT_TAPE_SETTINGS` gains `days: 7, autoReturn: true`; `readTapeSettings`
  and `writeTapeSettings` normalize both like the existing fields.
- UI in `TapeSettingsGroup` (the Ajustes "Fitas alugadas" fieldset), below the
  master switch:
  - checkbox `tape-setting-auto-return`:
    "Devolver automaticamente" / "Return automatically";
  - numeric input `tape-setting-days`:
    "Prazo da locação (dias)" / "Rental period (days)", `min=1 max=365 step=1`,
    using the draft + commit-on-blur/Enter pattern (out-of-range or empty input
    reverts the draft to the stored value, exactly like the GB field);
  - while "Devolver automaticamente" is unchecked the days input is disabled;
  - a one-line hint: on = "Depois do prazo, a fita é devolvida e apagada ao abrir a Locadora." /
    "After the period, the tape is returned and deleted when Locadora opens.";
    off = "Desligado: as fitas ficam neste aparelho até você devolver." /
    "Off: tapes stay on this device until you return them."
- Nothing else changes in Settings; GB/rental-limit placement, hidden ratio and
  peer-port controls stay as they are.

### Lease clock

- Lease length is read from `readTapeSettings().days` at check time and at
  renewal time. Changing it applies to non-renewed tapes on the next launch
  check and to future renewals; it does not rewrite saved renewal dates.
- Default due date of a row: `addedAt + days`.
- Renewals are kept in a **localStorage map**, not in `tape-store.json`:
  key `locadora.tapes.due`, value a JSON object `{ "<infoHash>": "<ISO-8601>" }`.
  A renewal writes `now + days` using the configured value at that moment.
  Entries are pruned to infohashes that still exist in the manifest, and the
  map is bounded by the manifest's ten-row ceiling. A missing/invalid/corrupt
  map means "no renewals" (fall back to `addedAt + days`) — never a crash,
  never a deletion.
- Every manifest row is subject to the lease regardless of state (`queued`,
  `resolving`, `downloading`, `ready`, `seeding`, `failed`, `unverified`): the
  file or partial download is still disk being held. `returned` rows are not
  expected in the manifest; if present they are ignored.
- An unparseable `addedAt` means "not due" (never delete on bad data).
- The expiry pass only runs when `locadora.tapes.enabled` is on (same guard as
  hydration) **and** `locadora.tapes.autoReturn` is on. Either off → expiry is
  treated as resolved immediately: no manifest read for expiry, no dialog, no
  deletion, hydration proceeds as today. Turning the master switch off freezes
  retention; turning automatic returning off keeps tapes until a manual return.

### Launch check

- On app open, before hydration:
  1. Read settings; if tapes are disabled or automatic returning is off, mark
     expiry resolved (no manifest read for expiry, no dialog).
  2. Read the manifest and the due map; compute `dueAt` for every row using
     `days`.
  3. If no row is due: mark expiry resolved. Hydration proceeds exactly as today.
  4. If rows are due: mount one dialog (`TapeExpiryDialog.tsx`) listing them
     (title + due date) and hold hydration until every due row is resolved.
- The dialog offers per row:
  - **Renovar** — write `now + days` to the due map; row stays; drop it from the
    dialog. Hydration re-attaches it normally.
  - **Devolver** — `releaseReturnedTape(rentalId)` (existing local removal path,
    so files, torrent and manifest row all go) and delete its due-map entry.
  - Closing the dialog (×, Escape, backdrop) without renewing **returns every
    remaining due row** — the warning is the window to abort by renewing; the
    default is the return.
- Once the dialog closes with no unresolved due rows, expiry is resolved and
  hydration starts. A tape that becomes due while the app is open is not touched
  until the next launch (owner's rule: only on open).
- The dialog is plain existing `Modal` styling, PT/EN copy inline with the
  `pt ? ... : ...` pattern used by every component. Dates via
  `toLocaleDateString(locale)`.
- No new diagnostic event types (the existing `release` path already records
  `return`); no server/member call anywhere in this flow.

## Must not

- No change under `src-tauri/**`, no Rust build, no manifest/`tape-store.json`
  schema change, no new native command.
- No member/server API call (`returnMemberRental`, rentals, session) — expiry is
  local-only by owner decision; the rental row stays as the account sees it.
- No timers, intervals, background threads, daemons or checks while the app is
  open past a deadline (launch only).
- No other new settings key and no other Settings UI row beyond `days` +
  `autoReturn` in `TapeSettingsGroup`; the hidden ratio/peer-port controls and
  the GB/rental-limit placement stay exactly as they are.
- No new diagnostics event variant (keep the `EMITTERS` union closed).
- No change to playback selection, the download queue, admission or the return
  flow used by the Carteirinha; reuse `releaseReturnedTape` as-is.
- No web-repo change.

## Implementation parts

### Part 1 (single part) — local lease settings, launch warning dialog, local removal

Files: new `src/rentals/tapeLease.ts`; new
`src/components/TapeExpiryDialog.tsx`; edit `src/rentals/tapeSettings.ts`
(`days` + `autoReturn` key/default/validation); edit
`src/components/TapeSettingsGroup.tsx` (checkbox + days input + hint);
edit `src/App.tsx` (launch check, gate the hydration effect, mount the dialog);
edit `src/styles.css` only if the dialog/fields need layout rules; new tests
`test/tapeLease.test.ts` and `test/tapeExpiryLaunch.test.tsx`; update
`test/tapeSettings.test.ts` and `test/tapeSettingsControls.test.tsx` for the
changed `DEFAULT_TAPE_SETTINGS` shape and the group's new controls (its
"only the master switch" assertion becomes "master switch + auto-return +
period; still no GB/ratio/peer-port controls in this group").

Scope:
- `tapeSettings.ts`: `days` (`locadora.tapes.days`, integer 1–365, default 7)
  and `autoReturn` (`locadora.tapes.autoReturn`, boolean, default true),
  normalized on read/write;
- `TapeSettingsGroup.tsx`: auto-return checkbox + days numeric input (draft /
  commit on blur + Enter, revert invalid), days disabled while unchecked,
  PT/EN hint;
- `tapeLease.ts` (pure TS): due-date computation from `addedAt` + `days`,
  due-map storage read/write/validation/pruning, due-row finder, renew, clear;
- launch check in `App.tsx` gated on `enabled && autoReturn`, ordered before
  hydration;
- `TapeExpiryDialog.tsx`: lists due rows (title + due date), per-row
  Renovar / Devolver, close = return remaining due rows;
- hydration gated until expiry resolves.

Exit criteria:
- With nothing due (or no manifest, or `autoReturn` off, or `enabled` off), the
  app behaves exactly as before and hydration starts without any dialog, and no
  manifest read is added for expiry when the feature is off.
- With a due row: the dialog lists it before hydration; Renovar keeps it and
  extends the lease by the configured days; Devolver removes torrent + manifest
  row via `releaseReturnedTape`; dismissing returns the remaining due rows.
- Setting the period to N days changes a non-renewed tape's due date to
  `addedAt + N days`, persists in `locadora.tapes.days`, reads back on reload,
  and invalid/out-of-range input leaves the stored value unchanged (default 7).
- Unchecking auto-return persists `false`; with it off no expiry pass runs and
  no tape is deleted; the days input is disabled.
- Corrupt due map / invalid `addedAt`: treated as no renewal / not due; no crash.
- `npm run check` green (TypeScript, Vitest, Vite build), with the new tests
  covering each bullet above.

Verification: `npm run check`; `npx vitest run test/tapeLease.test.ts
test/tapeExpiryLaunch.test.tsx test/tapeSettings.test.ts
test/tapeSettingsControls.test.tsx`; owner visual check of the Settings controls
and the dialog.

## Open decisions — settled by the owner 2026-12-21

1. **Lease length** — configurable in Settings, default **7 days**
   (`locadora.tapes.days`, integer 1–365).
2. **Automatic return** — on by default, can be unchecked
   (`locadora.tapes.autoReturn`); off means no launch check and no automatic
   deletion.
3. **Renewal length** — `now + current lease length` at the moment of renewing.
4. **Which rows** — every non-returned manifest row, any state.
5. **Dismissal** — closing the dialog without renewing returns every remaining
   due row (the warning exists so renewing can abort it).

Record this decision in `docs/DECISIONS.md` as the next free `D-0NN` and the
priority change in `IMPLEMENTATION_PROGRESS.md` during the implementation run.
