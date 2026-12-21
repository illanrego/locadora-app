# Product and architecture decisions

This log records decisions that refine
`WILLS_LOCADORA_PLAYER_PLAN.md`. A provisional decision unblocks implementation
but can be replaced without changing the product's core boundaries.

## Accepted for v1 implementation

### D-001 — Source alias typo

`ytfs` is treated as YTS/YIFY for candidate normalization.

### D-002 — Weak 720p results

When no 1080p candidate qualifies and no 720p candidate has at least 10
seeders, Quick Watch produces no automatic winner. The manual source picker
shows valid candidates and the explanation states why autoplay was withheld.

### D-003 — Initial media configuration

Local compatible add-on manifest URLs remain available. Linux can also import
the installed official Stremio collection from its read-only browser storage,
without copying Stremio login, cookies, history, or account data. Stremio
account synchronization is deferred. Browsing never requires either Locadora
or media login.

### D-004 — Subtitle languages

Portuguese and English appear first. A deliberate “Other languages” action
reveals remaining tracks when present; they are not discarded.

### D-005 — Resume history

Local resume history is disabled initially. The player-state interface reserves
the capability, but nothing is persisted until retention and privacy behavior
are approved.

### D-006 — Series behavior

Series and episodes use the manual source picker. There is no episode autoplay,
season-pack selection, or reuse of movie size rules before Phase 8 approval.

### D-007 — Initial application stack

Use the existing Locadora React presentation for the visible product. Reuse the
official Stremio application modules for media behavior: pinned `stremio-core`
for add-on protocol/types/models and `stremio-video` for frontend player
coordination. Tauri remains the current narrowly allowlisted platform adapter,
not a replacement media engine. Locadora domain code must not depend directly
on either Tauri or Stremio state.

### D-008 — Stremio reuse boundary

The absence of Stremio catalogue UI does not mean reimplementing Stremio.
Stremio's visual routes are not exposed, while its official modular engine and
frontend media behavior are reused beneath the Locadora interface. Handwritten
protocol, media-state, or playback coordination code must be removed when an
appropriate licensed Stremio module supplies that behavior. This corrects the
overly narrow interpretation used in the initial spike.

### D-009 — Official local streaming service boundary

Historical milestone boundary, superseded by D-016 for delivery requirements.
The fixed endpoint below still describes current code until D-016 is implemented.

Torrent descriptors are converted by official Stremio Video through the
official Stremio Service loopback API at `127.0.0.1:11470`. The WebView CSP may
connect only to that fixed endpoint. The native player accepts only the
service's canonical hash/file playback path; arbitrary localhost URLs remain
blocked. Stremio Service is detected at runtime and is not silently installed,
started, linked, or bundled by this milestone.

### D-010 — Desktop Locadora session boundary

The desktop app reuses the existing Better Auth and private member-Worker
contracts through fixed, native-allowlisted HTTPS endpoints. Its bearer token is
stored in an OS-keyring service/account distinct from media configuration and is
never returned to the React layer. Browser builds remain anonymous, member
login stays optional until participation, and local logout succeeds even when
the remote sign-out request is unavailable.

### D-011 — Installed Stremio collection import

The desktop app may read only fixed official Stremio local-storage locations
and the exact add-on collection key. It reconstructs the newest live LevelDB
record with a read-only parser, validates every transport and official Core
manifest, and replaces Locadora's separate protected media configuration only
after at least one safe add-on is found. It never reads Stremio cookies or
copies its auth key. Catalog-only add-ons may be retained and shown for parity,
but Locadora exposes only stream, subtitle, and metadata resource requests.

### D-012 — Production bundle shim for Stremio Video's WebVTT parser

`@stremio/stremio-video` requires `vtt.js` for HTML subtitle rendering, and that
package ships script-style files whose UMD footer publishes its API on a
top-level `this`. In ES module output the bundler substitutes that `this` as
`undefined`, so the production bundle threw while evaluating and the desktop
window stayed empty. Locadora keeps the official dependency unmodified on disk
and applies a narrow build-time transform (`tools/vttGlobalShim.ts`) that passes
the real global to that footer for `node_modules/vtt.js` only. Development mode
was unaffected, and no runtime behavior of the parser changes.

### D-013 — Local-first catalogue and bounded artwork cache

The desktop Locadora catalogue persists stable title metadata and artwork URLs
locally after the first successful shelf/detail response. Cached shelf pages and
complete inspection records are reused without a network request. Posters are
stored in a bounded local artwork cache for shelf browsing; backdrops are cached
only when a tape is inspected and have a smaller bound. Streaming-provider
availability is not part of the tape presentation. Catalogue refresh remains an
explicit future operation, while member and media-engine requests stay remote.
Inspection artwork crosses a native, TMDB-image-only boundary and reaches the
WebGL canvas as local blob data; it does not depend on browser CORS or a Worker
origin allowlist.

### D-014 — Separate-window subtitle rendering and buffer policy

Until playback is embedded, downloaded subtitles render in native mpv. The
HTML subtitle overlay cannot display over a separate native window. A bounded
HTTPS subtitle fetch validates public destinations/redirects, accepts at most
2 MiB of SRT/VTT/ASS-like text, and writes only into the private player session.
Selection tokens reject stale downloads after another selection/load/stop.
Only the latest 16 temporary files are retained; session shutdown removes them.
Stremio Video continues to own stream resolution and embedded-track controls.
Both external and embedded delay controls use milliseconds in React and seconds
at mpv's boundary. Delay persistence uses video/file identity, never source rank
or changing seeder descriptions; unknown torrent file identity is session-only.

mpv reads ahead toward 60 seconds, bounded by 128 MiB forward/32 MiB backward
demuxer caches, and targets 5 seconds before resuming from a cache pause. These
are targets, not bandwidth guarantees or a cap on the whole process's memory.
Automatic synchronization remains a feasibility proposal only.

### D-015 — Embedded Linux video surface

Linux playback uses the installed libmpv client and OpenGL render APIs inside a
GTK GLArea layered into Tauri's existing main window. React reports the bounded
video-frame geometry; the native widget draws only there and leaves Locadora's
controls in the WebView. As of the 2026-09-29 fullscreen correction, the GTK
stack is an opaque black base, native video, then a transparent WebView. React
owns scoped transparency only while Watch is mounted, hiding the catalogue
beneath it and restoring normal backgrounds on close. Stremio's ancestor
background mutation stays bypassed via `appOwnsVideoBackground`.

Fullscreen uses the complete native window regardless of control/panel
visibility. The compact strip and right-side drawer paint above the picture;
they do not resize it. Windowed playback still follows the app-owned frame.
Bounds reports identify their presentation mode; a fullscreen report cannot
be reused after restoring the window. Native window state overrides stale
windowed measurements on entry. Controls retain activity auto-hide and
keyboard/panel retention. Escape restores the windowed Locadora layout.
Source resolution remains owned by official Stremio
Video, while existing IPC continues to own bounded controls, events, buffering
and subtitle delivery. No second mpv process or top-level playback window is
created in embedded mode.

The outer React frame owns geometry; Stremio may mutate only the inner host.
This avoids its HTML subtitle wrapper changing the measured surface to a
zero-height relative-positioned element.

The GL render context is created and destroyed on GTK's main thread and is
released before libmpv and before the application window. X11 resolves OpenGL
through GLX and Wayland through EGL. Geometry and fullscreen events contain no
playback descriptors. Windows will need its own native render adapter in Phase
7; this decision applies to the current Linux build.

Tauri 2.11's Linux WebView installs an undecorated-resize click handler that
assumes the original `WebView -> GtkBox -> GtkWindow` ancestry even for a
decorated window. The embedded overlay necessarily changes that ancestry, and
the upstream handler panics before checking whether decorations make it a
no-op. Locadora patches the pinned `tauri-runtime-wry` 2.11.4 dependency so
both its mouse and touch handlers return normally when the expected GtkWindow
downcast is unavailable. This keeps Wry's separate synthetic back/forward mouse
handler installed and follows the fallible-downcast behavior in Tauri's current
development source. Native GTK decorations continue to own window resize and
WebKit's normal event dispatch remains intact.

### D-016 — One-install standalone application

Accepted 2026-09-27. Locadora must supply and supervise the official streaming
engine and its runtime dependencies. End users must not install or run Stremio
Desktop, Stremio Service, Node or mpv separately. This supersedes D-009's external
service detection as a delivery solution. Bundling/startup is now authorized,
subject to establishing the exact artifact's redistribution/build requirements.

Use an app-owned engine process with bounded readiness/recovery, isolated storage
and ownership-aware shutdown. Endpoint selection, CSP and native playback URL
validation must agree. Reuse official Core/Video behavior and preserve the narrow
platform adapter. An existing Stremio installation may support optional add-on
import but cannot be required for playback. D-018 refines the engine choice; see
`STANDALONE_PLAYER_PLAN.md` for milestones and acceptance criteria.

### D-017 — Modern Locadora playback presentation

Accepted 2026-09-27. Redesign the player around the video, compact transport
controls and secondary audio/subtitle/source panels. Use restrained dark blue
chrome and Locadora border details with readable contemporary typography. Keep
same-window native rendering, video-only fullscreen, accessible keyboard controls,
buffering/retry feedback and immediate subtitle delay adjustment. Respect native
GTK/WebView stacking when designing overlays. This is approved work, not a claim
that the current Watch UI has been redesigned. Automatic subtitle sync remains
assessment-only under `AUTO_SUBTITLE_SYNC_FEASIBILITY.md`.

### D-018 — Bundled compatible engine

D-018 (2026-09-27): the user's renewed instruction to implement the whole
standalone app authorizes the compatible-engine route. Pin MIT-licensed
`M0Rf30/stremio-server-go` v0.16.1 for Linux x86_64; retain official Stremio
Core/Video. This refines D-016's byte-serving component: it is an unofficial
compatible engine, not the closed-source official server. Download/verify only
at build time, embed the engine in the executable, supervise an owned loopback
process at port 11471, and never adopt/terminate a separately running Stremio.
Development and packaged builds must use the same startup path. Distribution
includes engine license/provenance/SBOM; no Node or Stremio install is required.

### D-019 — Full-window immersive parity and subtle fullscreen controls

Accepted 2026-09-28 by direct user request. Immersive mode replaces the normal
2D browsing page. Adapt the existing MIT Locadora web room/VHS scene locally,
retaining geometry, lighting, plaque, camera and interaction behavior; keep the
web checkout read-only. Desktop catalogue identities and cached native artwork
remain authoritative. Maintain accessible controls and automatic 2D fallback.
Fullscreen uses a compact neutral transport strip without the windowed title
header or routine buffer status. Activity auto-hide and secondary player panels
remain. The 2026-09-29 D-015 composition correction supersedes the earlier
space-reservation workaround: fullscreen controls now paint above native video.

### D-020 — Shared account rental limit and compact membership previews

Accepted 2026-10-06. User chooses 1–10 simultaneous active titles in desktop or
web Carteirinha, default 3. This supersedes the fixed three-title rule. The member
profile is authoritative; SQL serializes renting against profile updates and
enforces the chosen limit. Lowering it never returns existing rentals. Desktop
and web retain all active entries and block additional rentals when at/over the
limit. The user authorized changes to the web/backend repository for this work
and will run its production SQL migration manually.

Carteirinha previews show three watch-later and three favorite titles, with
explicit navigation to complete lists. Playback remains independent.

### D-021 — Desktop 2D presentation becomes the web styling reference

Accepted 2026-10-06. Bring the desktop navy header, bright brand colors, labelled
header actions and shelf spacing to web normal mode. Keep immersive scenes and
web provider/member contracts independent. Remove desktop shelf search and web
header search; retain the separate web Counter catalogue search.

### D-022 — Nonblocking GTK video timing

Embedded mpv rendering disables target-time blocking to keep GTK responsive.
Pair that with `video-timing-offset=0`, as required by mpv's render API when the
caller does not wait for the target time itself. This fixes premature frame
presentation, not a verified diagnosis of every source-dependent audio/video
hiccup. Playback acceptance and any source-specific cache/decoder diagnosis
remain separate from the option regression test.

Reference: [mpv render API timing contract](https://github.com/mpv-player/mpv/blob/master/include/mpv/render.h),
`MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME`; also checked against installed
`/usr/include/mpv/render.h`.

### D-023 — Network buffering reserve

Accepted 2026-10-06 after the user requested resilience to uneven internet.
Supersedes D-014's five-second resume and 128 MiB forward-cache policy.
Use one native policy for embedded and diagnostic child playback: automatic
initial/underrun cache pauses, 15-second resume target, explicit 120-second
cache/read-ahead target, 256 MiB forward and 32 MiB backward ceilings. EOF or
reaching the byte ceiling may resume earlier, as defined by mpv. Explicit
`cache-secs` avoids its default overriding `demuxer-readahead-secs`. This is
bounded RAM buffering, not persistent media storage. mpv owns recovery so user
pause remains independent; do not add frontend timers that force play.
Show a localized recovery overlay over loaded video, including fullscreen;
remove it when recovery completes or the user pauses. Engine settings remain
unchanged: the bundled compatible Go engine is not identical to desktop
Stremio's engine. This mitigates brief starvation; it does not establish the
reported source's root cause or guarantee playback below sustained bitrate.

Reference: [mpv cache options](https://mpv.io/manual/stable/#cache).

### D-024 — Desktop person stands

Accepted 2026-10-09 by the owner priority change. Person stands are now the
active desktop catalogue milestone; the source-dependent network-buffering
investigation is paused pending the owner's playback retest. Clickable title
credits use TMDB person ids; cached title records without ids retain plain
names. Person roles aggregate job counts by department, and a stand filters
only by department (`job=`), always requests `type=all`, and keeps the year
window disabled (`ignoreStoreYear=true`). The desktop has no provider
preference, so it sends `providers=` from the first request. The empty-stand
action repeats the unfiltered request without changing any saved preference.
The same stand pages feed both the 2D and immersive shelves, with 2D remaining
the required fallback. The immersive plaque shows the person stand label. The
sort choices are the same in both modes, and sorting is a local browse
preference applied by Ir and sent to aisle and person-stand requests; changing
browse filters returns to the aisle. Amended 2026-12-21 by the owner: a person
stand carries no sort control (the plaque hides its sort tile and sends
relevance; the 2D sort field hides and the caption omits sort), while genre
aisles offer relevance, year and rating. Public metadata calls use fixed native routes to the existing Locadora
Worker origin; no member or media state participates.

### D-025 — Dialog-based desktop title search

Accepted 2026-10-10 by the owner's title-search request. This supersedes only
D-021's removal of desktop title search. Normal mode has a header action;
immersive mode has the same action inside its existing "Buscar fitas" filter
menu. Search opens a separate modal and never changes the active shelf filters,
person stand, rentals or player state. Submit requests the fixed public Worker
`/v1/search` route with a trimmed 2–80-character query and allowed locale.
At most 12 validated TMDB titles are offered, and selection enters the
existing inspection flow. Search results are transient rather than added to
the local shelf cache; inspection still fetches its full title record.

### D-026 — Desktop people search

Accepted 2026-10-11 by the owner's request. A people mode was added to the
existing title search instead of a second search surface: one input, one switch,
and the existing `PersonView` as the destination. The desktop requests the fixed
public Worker `/v1/person-search` route through a deny-by-default native command
(trimmed 2–80-character query, allowed locale), and parses the untrusted payload
in `src/locadora/personSearch.ts` — numeric TMDB ids, a bounded name, a
TMDB-image-only portrait, a department from the credit-stand allowlist with an
`Acting` fallback, at most eight rows. Results are always a pick list, never an
auto-jump: a `woody allen` query returns both "Woody Allen" and "Allen Woody",
so the choice stays with the visitor. No member, rental or player state
participates, and the web storefront ships the identical contract.

### D-027 — Measured playback hiccups and decode fallback

Accepted 2026-10-17 by owner priority change. Playback hiccups are the active
milestone ahead of title-search visual acceptance; this resumes the playback
investigation paused by D-024. D-022 timing and D-023 buffering changes did not
establish the cause of source-dependent interruptions. Embedded libmpv now has
opt-in `LOCADORA_PLAYBACK_DIAGNOSTICS=1` diagnostics: one-second property samples,
bounded classified warning lines, per-playback capped files in app cache, and
redacted `[locadora-video]` start/end summaries. The setting is off by default.
Raw mpv messages and arbitrary string property values cannot enter the file or
stderr. The owner will retest a hiccuping source before further timing changes.

The embedded decode policy uses `auto-copy-safe`, the documented union of
`auto-safe` and `auto-copy`; the Stremio `auto-copy` request follows the same
closed policy. The previous `auto` choice could fall straight to software after
its first direct method failed on the X11/GLX render context. Copy-back VAAPI
works in a null-output probe, but that probe does not prove which method the
embedded renderer will select. `hwdec-current` in the new trace provides that
evidence.

Pending the diagnostic retest, investigate render API advanced control and
swap timing as a separate package. Installed `/usr/include/mpv/render.h` says
`MPV_RENDER_PARAM_ADVANCED_CONTROL` is "strongly recommended" and "Correct
functionality is impossible if the update callback is not set, or not set soon
enough". It requires `mpv_render_context_set_update_callback()`; the
`MPV_RENDER_FRAME_INFO_BLOCK_VSYNC` contract says vsync can be reported by
"making a call to `mpv_render_context_report_swap()` at vsync time". The
`MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME` docs describe the matching nonblocking
timing choice. Do not enable advanced control, change D-022's block/offset pair,
or change `vd-lavc-dr` without the new evidence and a complete callback/swap
implementation.

### D-028 — Complete, redacted playback timeline

Accepted 2026-10-17 after the owner's two-movie retest. The original 180-line
ring retained only about 17 seconds. Its `hwdec-current` allowlist also mapped
mpv's empty software value and direct interop backends to `unknown`, so the
trace could not test D-027. Both movies showed full buffers and no cache pause
in the retained window; the hiccuping source's eight output drops predated that
window. The smooth source's one counted underrun came from initial cache fill.

The opt-in trace now writes one compact sample line per second to a private,
flushed, 2 MiB per-playback file. It records bounded decode method and pixel
format, output/decoder/delayed frames, cache duration, buffer percentage,
cache pause, position and estimated video-frame rate. Unsupported or null
property replies say `unavailable`; a value rejected by the safe vocabulary
says `unknown`. A source line records dimensions, video format and codec,
video bitrate, audio codec and bitrate; it updates only when those safe facts
change. Initial fill and later cache pauses have separate durations and only
later pauses count as underruns. Classified mpv warnings stay redacted. The
file retains source, MARK and summary lines even if old timeline lines must be
evicted. The exact opt-in gate and D-027 decode policy remain unchanged.

The player accepts Shift+M as a hiccup MARK while video is loaded. It reaches
the running native session through a zero-argument allowlisted command and
records wall-clock milliseconds, the already observed playback position, and
the latest safe counters. With diagnostics disabled it prints one redacted
stderr line and writes no file or extra mpv property request. The existing
player has no transient confirmation pattern, so MARK adds no visual overlay.

### D-029 — Native media capabilities for direct playback

Accepted 2026-10-17 by owner priority change, continuing D-027 and D-028.
The owner measured a recurring 80 ms video timeline gap at each four-second
boundary of the engine's HLS route; the same file's direct URL had no video or
audio timestamp gaps. Declare the Linux shell's libmpv capabilities in the
Stremio Video load command so its probe uses native demuxers and decoders rather
than WebKit's HTML media-element sniffer. The container names are `mp4`,
`matroska,webm`, and `mpegts`; codec names follow FFmpeg probe spelling. Eight
audio channels cover native 7.1 output. Keep the existing decode, rendering,
timing and buffering policies unchanged.

The upstream `withStreamingServer` predicate also forces HLS when a file has
any embedded subtitle stream or two supported audio streams, even when libmpv
can play both. Capability fields cannot override those two checks. Its direct
branch does not attach the HLS branch's subtitle tracks or embedded ASS source
URLs, but the app already resolves external tracks independently and uses
native `sub-add`; mpv discovers embedded tracks and fonts from the direct file
and ShellVideo reports them through `track-list`. A minimal idempotent local
patch to the installed MIT-licensed dependency therefore exempts only
`nativePlayer: true` from the HTML-video subtitle/audio-track limits. Browser
callers retain the original predicate, and format, codec, and channel checks
remain mandatory for all callers. `postinstall` and `prepare:engine` apply the
patch; a Vitest regression fails when it is missing or upstream changes its
predicate. Public release notices record the adaptation. Real-stream playback
and a 25-second direct-route timeline require the owner's retest.

### D-030 — Buffering middle term and honest cache accounting

Accepted 2026-10-18 by the owner, superseding D-023's numbers. The buffering
policy is deliberately biased towards weak connections: a good connection plays
well with a deep reserve, a bad one fails without it. Read-ahead and the forward
ceiling stay deep (`cache-secs` and `demuxer-readahead-secs` 120 s, 256 MiB
forward). The resume target becomes the middle term at 8 s: a starving source
stumbles for a few seconds instead of freezing for a quarter of a minute, while
still riding out a dip. The backward cache doubles to 64 MiB so stepping back
replays from memory instead of asking the swarm again. mpv still owns recovery;
no UI timer forces play. The embedded read-back regression carries the new
values, and the resume target is the only knob any future retest needs to judge.

The opt-in playback diagnostics no longer count the opening cache fill as an
underrun. `paused-for-cache` reports false at load, before the initial fill
pause, so a pause is now counted only once a `time-pos` sample shows real
progress while not paused for cache; the first pause is still recorded, as
`initial-buffer`. Every playback before this change ended with
`cache-underruns=1 cache-pause=7.5s initial-buffer=0.000` on sources that never
starved, which made a healthy trace look faulty.

The native child-player path (`VideoOutput::Window` / `Null`, its own mpv
process) is deliberately kept: only the test suite and the documented diagnostic
route use it, and it is how a player-side question is isolated from the shell.

### D-031 — Series episode identity, metadata and local progress

Accepted 2026-10-18 for the three-part series episode milestone. A series
remains the Locadora rental, review and save entity; an episode is a playback
entity identified as `tt…:S:E`, composed from a confirmed IMDb series ID and
integer season and episode numbers. Episode lists come from a bundled public
meta add-on through the existing native resource path, with no Worker route.
The default is seeded only for an empty media configuration and never replaces
an existing user configuration or the read-only installed Stremio import.
Episode-level watched progress will be local-only in Part 3, narrowing D-005
for episode bookkeeping. Playback position remains unpersisted. D-006 still
requires manual series source selection; this decision creates no series Quick
Watch or autoplay rules.

### D-032 — Named sources and episode Quick Watch v1

Accepted 2026-10-19 by owner priority change for series follow-up P1. This
supersedes the episode source-selection half of D-006: episode candidates may
be selected automatically under `SERIES_QUICK_WATCH_V1`. D-031 identity and
progress contracts stay unchanged; playback wiring is the next P2 milestone.

The source alias table recognizes ThePirateBay, The-Pirate-Bay, piratebay, TPB
and The Pirate Bay case-insensitively, retaining RARBG, YTS/YIFY (including
D-001's ytfs) and 1337x. EZTV, TorrentGalaxy and LimeTorrents are also named,
with word boundaries and bounded spacing/hyphen variants. Unknown names retain
the trimmed structured source, otherwise the supplied display text. Only absent
source/display text becomes Other; generated display labels are not source
names. Thus the unknown bucket no longer swallows named sources.

`SERIES_QUICK_WATCH_V1` uses the existing config/result shapes and the movie
ladder: 1080p at 100–500 MB inclusive, then above 500 MB through 1 GB inclusive,
then 720p with those same two size buckets. All tiers require 20 seeders.
MB/GB retain the existing binary byte convention (1024 squared/cubed). Nothing
above 1 GB qualifies, including when a caller passes a movie config; this
rejects multi-GB season packs without inspecting pack names. Source order is
identical to movies: The Pirate Bay, RARBG, YTS/YIFY, 1337x, then other named
sources. Inside each episode tier/size bucket, unnamed sources come last at
any seeder count; named candidates use seeders, source rank, smaller size,
then stable ID. Unnamed candidates remain eligible when no named candidate is
available in that bucket. The movie comparator and thresholds are unchanged.

Results keep the existing reason vocabulary and expose `rulesVersion:
'series-v1'`; `series-requires-manual-selection` means no episode-appropriate
candidate exists, including incomplete or empty input. P2 owns UI explanation
copy and player integration. This does not implement next-episode behavior.

### D-033 — Local resume positions

Accepted 2026-10-19 by owner decision. This supersedes D-005's disabled resume
history and D-031's statement that playback position remains unpersisted.
Resume positions are desktop-local media state: they never reach the Worker,
Locadora API, analytics or synchronization. A position is keyed by the exact
video/file identity returned by `videoDelayIdentity()`, matching D-014's
subtitle-delay boundary; source rank and changing seeder descriptions never
participate.

Each localStorage record under `locadora:resume:v1:` contains a validated
position and measured duration in seconds, its write time, and optional complete
series/season/episode context. Records expire after 90 days, are capped at 300,
and prune oldest-write-first on every write. Malformed, negative, non-finite or
at/after-duration positions are never trusted. Positions at or beyond 95%, or
within 30 seconds of the end, count as finished and are not resumed.

Opening the same video identity resumes automatically and briefly shows a
localized, accessible start-from-beginning action. Taking it seeks to zero and
clears that identity's record. Playback writes at a bounded cadence and on
pause or exit, but only after playback has actually advanced. Marking an
episode watched clears every retained release position for that episode;
marking a season clears its episodes; forgetting series progress clears every
position carrying that series id; clearing the local cache clears all resume
positions. Movies use the same store without episode context.

The existing episode auto-mark rule (ended or at least 90%) gains a resume
guard: after a resumed load, it cannot mark the episode until reported playback
has advanced at least 30 seconds beyond the resumed point. Merely reopening
near the watched threshold is never enough. Resume state remains independent
from rentals, returns, reviews, collections and donations.

### D-034 — Rented tapes and an independent persistent engine

Accepted 2026-10-19 by the owner's Rental tapes P1 brief: “Start the
rented-tape milestone (design is settled in the plan).”
`docs/RENTED_TAPE_DOWNLOAD_AND_SEEDING_PLAN.md` §§18/20 govern delivery:

1. Finished-copy playback uses Option A, the tape engine's HTTP URL.
2. The peer port is pinned, default 6881, configurable in settings.
3. Engine disk budget is unlimited; app admission uses the smaller of the
   user's GB ceiling and free space minus a 2 GiB reserve.
4. Default upload cap is about 40% of measured upstream; unlimited is opt-in.
   P4 still owns the measurement mechanism.
5. Seed ratio is unlimited while rented, with an optional cap.
6. Public add-ons are bundled for every user as bare manifests only.
7. Seeding runs only while Locadora is open.
8. Rental disk ceiling defaults to 6 GB, configurable; 0 means no ceiling.
9. Tape count follows the rental limit by default; an optional separate cap
   cannot exceed that limit.
10. A master switch disables downloading and keeping tapes; default is on.

The standing weak-connection constraint (§2.1) is binding: target a modest
laptop and a weak-to-medium Brazilian residential connection. Schedule one
substantial network activity at a time, playback > queue download > seeding;
no concurrent queue, prefetch, background catalogue refresh or eager per-title
metadata during streaming. Upload allowance is a fraction of available upstream;
small contributions are successful. Progress and wait estimates must reflect
actual throughput.

P1 supplies only the native surface. Engine A keeps its port 11471, RAM cache,
30-second reclaim, ephemeral session and teardown unchanged, including D-030
buffering. Engine B uses the same pinned D-018 artifact in a separate process
on fixed port 11472, starts only on explicit `tape_engine_ensure`, stores pieces
in private app data and never deletes that store on shutdown. Only its bounded,
independently allowlisted request bridge can request per-tape removal. Startup
sets unlimited disk cache and seeding on through native-only `/settings`.
The private v1 manifest is app-owned, atomically replaced, and never logged.
Player policy, queue/manifest lifecycle logic, UI and seeding scheduling remain
later parts; playback never mutates rentals or returns.

### D-035 — Bundled defaults are seeded per resource

Accepted 2026-10-19 by the Rental tapes P7 brief
(`docs/RENTED_TAPE_DOWNLOAD_AND_SEEDING_PLAN.md` §12, §21 P7). Three bare public
manifests ship and are appended, never replacing or reordering anything the user
configured:

- `meta` — `https://v3-cinemeta.strem.io/manifest.json`, unchanged (D-031);
- `stream` — `https://torrentio.strem.fun/manifest.json`;
- `subtitles` — `https://opensubtitles-v3.strem.io/manifest.json`, the key-less
  v3 add-on; §12's no-credential rule is what selects it.

A default is appended only when no configured add-on declares that resource, so
a user's own Torrentio — debrid-configured or not — is never doubled by a public
one, and each resource is decided on its own. Each decision is recorded under
its own key `locadora:default-media-seed-v1:<resource>`; removing an add-on
records the resources it declared and disconnecting records all three, so a
deliberate removal is never undone by a later read. A failed add records nothing
for that resource and is attempted at most once per read. The single pre-P7 key
is no longer read: it could not say which resource it had settled, so the
configuration itself decides. The read-only Stremio import and the manual add
path still record nothing (D-011).

### D-036 — Desktop-local rented-tape lease

Accepted 2026-12-21 by owner direction, ahead of the prior live-acceptance next
task. Retained tapes use a launch-only desktop-local lease: seven days by
default, configurable from 1–365 days under `locadora.tapes.days`. Automatic
return defaults on under `locadora.tapes.autoReturn` and may be switched off.
Either that switch or the rented-tape master switch being off skips the entire
expiry pass, including its manifest read.

The manifest schema and native store remain unchanged. A valid renewal deadline
is held in the bounded localStorage map `locadora.tapes.due`; otherwise the
deadline is `addedAt + current days`. Invalid dates never cause deletion. Every
non-returned manifest state participates. On launch, due tapes are shown before
hydration: renew stores `now + current days`, return uses the existing local
`releaseReturnedTape` path, and closing the warning returns every unresolved
row; hydration stays gated until that local release promise settles so it cannot
re-register a torrent being removed. No timer, Rust change, new native command, diagnostics variant, dependency,
member call or server rental mutation is part of this flow; the server rental
row remains untouched.

## Non-negotiable boundaries

- The public Locadora repository remains unchanged and contains no playback,
  torrent, subtitle, debrid, or Stremio-account implementation.
- No secret-bearing manifest or playback URL may enter logs, fixtures, crash
  reports, analytics, screenshots, or Locadora services.
- Playback never changes a rental or return watched status automatically;
  local episode progress follows D-031 and D-033.
- Normal accessible browsing remains fully functional without WebGL.
