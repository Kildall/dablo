# Dablo rebrand: design

Date: 2026-12-07. Decided with the owner in conversation; the pictures he approved
are in `2026-12-07-dablo-rebrand-assets/`.

## Intent

Dablo runs on Stoat's code and today looks and reads like "just another Stoat
instance": the interface says "Stoat", shows Stoat's lettering, advertises Stoat's
Android app and communities, and has upstream's exact shapes. The owner wants the
app to feel like his own project. The name is an inside joke (Discord + Pablo).

Success: a person who opens Dablo (web or desktop) never sees the word "Stoat"
or a link to Stoat's sites, sees Dablo's own mark and lettering, and
sees a look that is recognisably not stock Stoat, while colours and layout stay
as they are.

## Goals

1. **Name.** Every user-visible "Stoat" reads "Dablo" (capital D), in every
   language, in the web app, the desktop app and account emails.
2. **Mark and lettering.** The approved "d·b" mark and "Dablo" lettering replace
   the purple-circle placeholder and Stoat's wordmark everywhere they appear.
3. **Look.** Five decided changes (section "The look").
4. **Wording.** Texts about Stoat's own service are removed or re-pointed
   (section "Wording").
5. **Upstream stays untouched.** The rebrand is applied as a Dablo layer at build
   time (section "Approaches"). Files under `web/`, `server/`, `desktop/` are not
   edited for it, with the listed exceptions.
6. **A guard** that shows when an upstream refresh has broken any of the above.

## Non-goals

- Colours, palette generation, layout, spacing, shadows, density, motion.
- Renaming identifiers inside the code (function names, package names, CSS
  variable names). Nobody sees them.
- Sounds (still waiting on the owner's files), the test-stack teardown.
- A new typeface or icon set beyond what the app already bundles.

## Anti-goals

- The word "Stoat", or a link to a Stoat-run site, visible anywhere in the web
  app, the desktop app or the emails (owner, 2026-12-07: "remove all stoat
  references"). This is about what users see. Licence and copyright notices in
  the source tree stay exactly as they are (AGPL requires it), and code
  identifiers are not renamed (non-goal).
- A rebrand that silently half-disappears after an upstream refresh.
- Removing people's own choices: the Appearance settings (typeface, avatar shape,
  colours) must keep working. Dablo changes defaults, not options.
- Dropping the source link: the running app must link to its own source
  (`Kildall/dablo`), which is what the AGPL requires. An in-app credit to Stoat
  is not required and the owner chose not to have one.

## The look

Reference pictures: `approved-chat.png`, `approved-settings.png`. They were made
by the preview script `preview-spike.spec.ts.txt` (same folder), which reshapes
the running app; its numbers are the approved values.

1. **Corners: "soft square".** Upstream's radius, as rendered, maps to:

   | Upstream radius | Dablo |
   |---|---|
   | up to 4px | 3px |
   | up to 8px | 6px |
   | up to 12px | 8px |
   | up to 16px | 10px |
   | up to 28px | 12px |
   | larger | 16px |
   | pill (radius ≥ half the short side, not square) | 10px |
   | circle 22px across or more (avatars, server icons, round icon buttons) | 32% |
   | circle under 22px (status dots, slider thumbs, small badges) | unchanged |

2. **Option selectors** (connected button groups, e.g. Light / Dark / System):
   one shape with 2px gaps. Outer ends 10px, every inner corner 0, and the
   chosen option keeps that same shape and differs by colour only. Upstream's
   behaviour of giving the chosen option fully rounded corners is removed.
3. **Icons:** Material Symbols Rounded, filled (`FILL 1`), instead of Outlined.
4. **Typeface:** IBM Plex Sans (already bundled as "IBM Plex Sans Variable") is
   the default interface font. Inter remains selectable.
5. **Open channel marker:** unchanged (filled block).

Defaults that follow from 1 and 4: the avatar-shape setting stays, with soft
square (32) as the default, and the setting's middle preset ("rounded", 15
upstream) becomes 32 so the default shows as a preset, not as "Custom".

Existing users are moved to the new style once (owner's decision): at first
load after the rollout, a stored typeface of Inter becomes IBM Plex Sans and a
stored round avatar (50) becomes soft square (32). Other stored choices are
left alone, and it must run once per profile only, so someone who then switches
back to Inter or circles keeps that. (The app cannot tell "never chose" from
"chose Inter / circle": the theme store saves every field as soon as any
appearance setting is touched, `components/state/index.tsx`,
`components/state/stores/Theme.ts:152,158`.)

## The mark

Approved direction: "B · d·b", sketch in `mark-sketch.svg`: a lowercase d and b,
mirrored (bowl, stem, stem, bowl), white on purple `#8a25ea`, on a soft-square
tile. It also reads as dB. Lettering: "Dablo" in IBM Plex Sans Bold, slight
negative tracking, as outlines (no font dependency in the SVG).

The sketch is to be refined (optical spacing; stroke weight that survives 16px)
and the owner sees the final once before it ships. Deliverables:

- Web: the files the client already reads from its brand folder
  (`web/packages/client/assets/web/`: `icon.ico`, `android-chrome-192x192.png`,
  `android-chrome-512x512.png`, `masking-512x512.png`, `monochrome.svg`,
  `wordmark.svg`). The wordmark is used on the login page, the home screen and
  the desktop title bar; it must work on dark and light.
- Desktop: app icon set (Windows `.ico`, macOS `.icns`, Linux hicolor PNGs
  16–512), installer icon, one-colour tray icon.

## Wording

Mechanical: "Stoat" → "Dablo" in all displayed text.

By hand:

| Today | Decision |
|---|---|
| "Get Stoat for Android", "Stoat works best as an app" (app upsell) | Remove |
| "Join the Stoat Lounge", "Discover Stoat" on the home screen | Remove |
| Stoat founder / developer / translator / donor badges | Hide |
| Links to stoat.chat privacy policy and community guidelines (login page) | Remove |
| "Give feedback", "Suggest features on GitHub" | Point at issues on `https://github.com/Kildall/dablo` |
| "Source Code" in settings | Point at `https://github.com/Kildall/dablo` |
| Translation links to Stoat's translation site | Remove |
| Neutral taglines ("Welcome back" …) | Leave |
| "Donate to Stoat" on the home screen (opens Stoat's Ko-fi, `src/interface/Home.tsx`) | Remove |
| Login footer (`components/auth/src/AuthPage.tsx`): Terms, Privacy, Help (support.stoat.chat), Bluesky | Remove |
| Login footer: GitHub | Point at `https://github.com/Kildall/dablo` |
| "Bug Tracker" in feedback settings (`settings/user/Feedback.tsx`) | Point at Dablo's issues |
| "Learn more about how to create bots on Stoat" | Rename the text; remove the link to Stoat's developer docs |
| "Stoat Mail" in the mail-provider shortcut (`MailProvider.tsx`) | Remove the entry |
| Any other user-visible link to a Stoat-run site (stoat.chat, revolt.wtf, Stoat's GitHub, Ko-fi, Bluesky) | Remove, or point at `Kildall/dablo` where a destination is needed |
| Android nag (`AndroidNag`, mounted globally in `src/index.tsx`) | Remove |

Emails: the live server has an SMTP section and runs with top-level
`production = false`, so it sends the plain "whitelabel" text templates
(`server/crates/core/database/templates/*.whitelabel.txt`, chosen in
`src/util/email.rs`). All four end with "This email has no association with
Stoat or Revolt Platforms Ltd." and link to `developers.stoat.chat`. Decision:
edit those four files directly to remove the sentence and the link (accepted
exception to goal 5). It goes live with the next server rollout; no rollout is
made for this alone.

## Desktop app

Name "Dablo", author the owner's GitHub name (not "Revolt Platforms LTD"), own
executable name, application id, link scheme (`dablo://`), icons; update feed
unchanged (Dablo's own GitHub releases). The desktop app is edited directly,
wherever its identity lives: this is the accepted exception to goal 5. Known
places: `desktop/forge.config.ts`, `desktop/package.json`,
`src/native/deepLink.ts` (`PROTOCOL`), `src/main.ts`, `src/native/autoLaunch.ts`,
`src/native/tray.ts`, `src/native/servers.ts`, `src/selector/index.html`, the
`chat.stoat.StoatDesktop.desktop` and `.metainfo.xml` files, and the artifact
paths in `.github/workflows/desktop-build.yml`.

Consequences, to be stated in the release notes:

- An installed "Stoat"-named Dablo build will not update itself into the
  renamed app. Users install Dablo once, fresh (accepted by the owner).
- The renamed app has a new data folder, so each person logs in again once.
  No migration of the old folder.

Discord presence (`src/native/discordRpc.ts`, "Join Stoat" with a stoat.chat
button shown to the user's Discord contacts, under Stoat's registered Discord
application): turned off, and its setting ("Rep Stoat using Discord rich
presence") hidden.

## Approaches

1. **Edit upstream's files wherever needed.** Exact, but well over a hundred
   touched places in files upstream keeps changing: conflicts at every refresh,
   and new upstream text or components arrive un-rebranded unnoticed.
2. **A Dablo layer applied at build time, upstream untouched. (Chosen by the
   owner.)** See below.
3. **Edit the few central upstream files, plus a guard.** Fewer edits than 1,
   still a standing merge cost.

The owner chose 2. When it was first laid out it was described as unable to
deliver the look; inspecting the built stylesheet showed that was wrong: the
styles are atomic (one rule per distinct value; about forty distinct corner
values in the main sheet), so a build step can rewrite them centrally. That is
how the approved previews behave, too: by value and geometry, not by component.

### The layer (decided shape, details left to the builder)

All of it lives in Dablo-owned paths (e.g. `docker/web/` or a new `brand/`
directory), never under `web/`:

- **Build entry.** Dablo's web build uses its own Vite config that imports
  upstream's config and adds Dablo's plugins. Upstream's `vite.config.ts` is not
  edited.
- **Text rename.** A step that rewrites "Stoat" → "Dablo" in displayed text
  (the compiled message catalogs for all 69 languages, source-string fallbacks,
  `index.html` title and manifest name). It must not touch URLs or code
  identifiers (links to Stoat-run sites are handled by the wording table).
- **Stylesheet rewrite.** A step over the generated CSS that applies the corner
  table and the selector rule. Radius tokens set from script
  (`--borderRadius-*` on `body`) are overridden to the same table.
- **Anchored substitutions.** A small, explicit table of exact source
  replacements for what CSS and text cannot reach: default typeface, default
  avatar shape, icon family and fill, the removed and re-pointed texts and
  links, the hidden badges, the one-time move of existing users. Each entry names its file and the
  exact text it expects, and **the build fails, naming the entry, if the text is
  not found exactly once.** Drift after a refresh is therefore a loud build
  failure, not a silent regression.
- **Assets.** The brand folder, as today.

Known bluntness, accepted: the corner table works by value, so two components
that share a radius cannot be treated differently. If a specific spot looks
wrong it gets an anchored substitution.

### Risk and fallback

This layer has not been built yet. The first task is a proof on the test stack
that reproduces the two approved pictures from a real build. If a specific item
cannot be reached from the layer, that single item becomes a direct edit in
`web/`, listed in the plan with the reason, and the owner is told. The approach
as a whole is not abandoned for one stubborn item.

## The guard

Two parts:

- **Automatic, at every build (CI included):** the anchored substitutions and
  the text rename fail the build when their targets move.
- **By hand, on the test stack** with the existing Playwright harness
  (`teststack/e2e/run.sh`; no CI job runs this harness today and none is added):
  run after each upstream refresh and before each rollout. It needs the test
  stack to stay up, or be redeployed, for those runs.
  - "Stoat" is not visible on: login, sign-up, home, a server channel, each
    settings page. No allowed exceptions. No link on those screens points at
    a Stoat-run site.
  - The tab title, manifest name and favicon are Dablo's.
  - Shape checks on named elements (a button, an avatar, a selector group's
    middle and end options) against the table.
  - The computed interface font and icon font on a fresh profile.
  - It saves the chat and settings screenshots for eyeballing against the
    approved pictures. No pixel-diff gate (too brittle for the Pi).

## Constraints

- Web builds happen in CI and on the Pi; the Mac mini has no Node. The VM cannot
  pull images; images go Pi → `docker save` → VM (see `CLAUDE.md`).
- Merging to `main` moves `:latest` and drafts a desktop release. Rollout to
  live and publishing a desktop release are the owner's calls, each asked for
  when the work is ready.
- AGPL: the running app must link to the source of what is running
  (`Kildall/dablo`, public).
- Dablo's existing own features (plans 2–5) live inside `web/`; this work does
  not move them.
- No secrets in git. CI is run once at the end of a piece of work, not per task.

## Left to the builder

- Where the layer lives and how the stylesheet rewrite is implemented (PostCSS
  plugin, Vite `generateBundle`, or other), as long as upstream files are not
  edited and failures are loud.
- How the text rename hooks into Lingui's catalogs.
- The exact anchored-substitution table.
- The refined geometry of the mark, within the approved direction.
- Whether the guard is one spec or several.

## Calls made without the owner (for him to check)

- The mark keeps the placeholder purple `#8a25ea`.
- Desktop application id / executable / link scheme names (proposed:
  `ar.kildall.Dablo`, `dablo`, `dablo://`).
- No pixel-diff gate in the guard.
- New defaults apply to existing users who never changed the setting.
- Items the first wording table did not name (Donate, login footer, bug tracker,
  bots text, Stoat Mail, Android nag): decided as in the table.
- The avatar "rounded" preset becomes 32.
- People log in again once in the renamed desktop app; no data-folder migration.
- The guard's browser part is run by hand, not in CI.
- "Remove all stoat references" read as: everything users see (text, links, emails, Discord presence), not licence notices or code identifiers.
