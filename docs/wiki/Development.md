# Development

The card is a single file of plain JavaScript, `dist/heatpump-flow-card.js`.
There is no build step and no dependency at runtime — what is in the repository
is what Home Assistant loads.

```bash
git clone https://github.com/Xerolux/heatpump-flow-card
cd heatpump-flow-card
npm install          # playwright, for the tests and screenshots
```

## Preview in a plain browser

```bash
npm run site         # assembles _site/
xdg-open _site/index.html
```

![The demo page](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/demo-site.png)

The same page is published to
[GitHub Pages](https://xerolux.github.io/heatpump-flow-card/) on every push to
`main`.

`tools/preview.html` is the smaller variant used by the tests. Both load
`tools/demo-hass.js`, a Home Assistant stand-in with a full set of demo
entities, and `tools/preview-config.js`, which holds one configuration per
layout.

Query parameters of `preview.html`:

| Parameter | Values |
| --- | --- |
| `layout` | `compact`, `single`, `dual`, `full`, `advanced`, `circuits` |
| `theme` | `light` (default) or `dark` |
| `lang` | `de` (default) or `en` |

## Tests

```bash
npm run check        # syntax
npm run check:docs   # versions, screenshots, examples, wiki links
npm test             # renders the card in Chromium and checks behaviour
```

The tests drive the real card in a real browser: every layout renders without
console errors, taps toggle, press, open option lists and steppers, idle
circuits stay idle, pipes get their colours, and the editor round-trips a
configuration without losing YAML-only options.

```bash
npm run check:overlaps   # nothing sits on anything, in any language or theme
```

The workflow repeats the whole check nightly, so that a browser whose text
metrics moved under a card that did not change is seen before a release.

The overlap check renders all twenty-three demo layouts in all seven languages and both
themes, plus thirteen stress configurations it mounts itself — long names, every heat
pump readout at once, seven circuits, circuits without any optional field, a
hot-water panel with every field, three hot-water layers with an element in a
wide panel and in the one-column scene with a buffer, hot water charged from the
heat pump above the one-column plant, a fresh-water station with every field,
a combined storage with three layers, an element in each zone and a circulation
loop, the fullest bus, and a circuit's rooms —
five under a deviation bar on a dense panel, and eight one to a line in the
one-column scene. It measures texts, plates
(badges, tank pills, chips, the aux plate), icons (pump, valve, status dot) and
running heat waves with their travel, and fails on a text over another text, a
text over a plate, an icon or a wave, a badge on anything, a chip's text leaving
its chip, a text leaving its panel, a node leaving the canvas, a pipe through a
status chip or a hub route through a caption. A finding on a new drawing is a
defect: fix the drawing, not the rule.

## Screenshots

```bash
npm run screenshots  # regenerates docs/images/*.png
npm run brand        # regenerates docs/brand/*.png from icon.svg
```

`docs/brand/icon.svg` is the single source for the icon: the ring is the card's
temperature ramp, the dots are its flow animation and the fan is the heat pump.
Everything else — the app icons, the favicon, both wordmarks and the social
preview — is rendered from it.

Every image in the README and the wiki comes from this script, so they never
drift away from the actual rendering.

## Layout of the source

| Section | What lives there |
| --- | --- |
| Helpers | state access, number formatting, temperature colours |
| Actions | tap and hold, the control model per entity domain |
| Building blocks | panels, readouts, badges, chips, pipes |
| Components | heat pump, tank, hot water, PV, solar, circuits |
| The last 24 hours | the minute-by-minute record, its storage, the strip |
| Configuration | normalisation, layout presets, field aliases, presets, the diagnostic report |
| Scene | geometry, pipe routing |
| Card | the custom element, the popover |
| Editor | `ha-form` schema and the config round-trip |

Drawing happens once; afterwards only the registered update functions run on
every state change, so animations never restart.

## The wiki

`docs/wiki/*.md` is the source; the documentation workflow copies it into the
GitHub wiki on every push to `main` that touches those files.

GitHub only creates the wiki repository once a first page has been saved by
hand, so on a fresh repository: open the **Wiki** tab, create any page, save
it, and re-run **Actions → Documentation → Run workflow**. From then on the
sync overwrites everything and nobody edits the wiki directly - changes made
there are lost on the next push.

## Release Notes Style

The changelog section of a version becomes the release notes verbatim — the
release workflow extracts it, and those notes are what users read in the HACS
update dialog. Write them for that reader, not as an internal audit log:

- Open with one or two sentences of narrative that say *why the release
  matters*, not just what it contains.
- Follow the narrative with `### ⚠️ Upgrade notes`, and keep that block to at
  most five bullets: one-time resets (a model that relearns), counters that
  start fresh with the new version, new options or entities worth enabling,
  and whether rolling back to the previous version is safe. When nothing
  else applies, the rollback bullet alone is a valid block. The upgrade block
  is the first section heading of every release's notes.
- Group the remaining entries under these emoji headers and no others:
  `### ✨ New`, `### 🐛 Bugfixes`, `### 💼 Maintenance`, `### ❤️ Thanks`.
- Lead every bullet with a short bold phrase, then explain in one or two
  sentences — about 60 words at most. Link the issue (`#42`) instead of
  restating the report.
- Credit reporters and contributors by @mention under `### ❤️ Thanks`
  whenever a release was shaped by field data.
- Keep the technical depth, but keep it readable — a user should understand
  the first screen without scrolling.
- `test/changelog-style.test.mjs` fails the build when a section newer than
  1.16.0 opens without the upgrade block, uses a header outside the set
  above, or carries a bullet beyond 60 words. Sections already released keep
  the shape they were published with.
- Section headings inside a version stay `###` so the `## [version]` heading
  keeps its hierarchy; never rename the `## [version] - date` headings, the
  release workflow matches them exactly.

## Releasing

1. Bump `CARD_VERSION` in `dist/heatpump-flow-card.js` and `version` in
   `package.json`, and add a CHANGELOG section for that version.
2. Merge to `main`.
3. Either push a tag — `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z` —
   or start **Actions → Release → Run workflow**, which creates the tag for you
   from the version in the card.

Either way the workflow refuses to publish unless `CARD_VERSION`,
`package.json`, the tag and the CHANGELOG all agree, and then publishes the
release with `heatpump-flow-card.js` attached.


### Opt-in automatic stable patch releases (canonical repository only)

The existing **Release** workflow can publish a prepared stable patch without
another interactive sign-in. This is **not** release-on-every-push: the author
must explicitly opt in for that one version.

1. Prepare the version in `CARD_VERSION`, `package.json`, and both version
   fields in `package-lock.json`; add its meaningful changelog section.
2. In the **same commit** that is intended for release, add or update
   `.github/release-ready.json` with exactly one field, for example
   `{ "version": "1.31.3" }`. The example assumes 1.31.2 remains the newest
   published stable version; use the actual next patch at the time.
3. Get that exact commit onto `main` through the usual repository protections.
   The successful `Validate`, `Security` and `Documentation` push runs are
   checked again against that commit SHA. A failed, missing, canceled or
   outdated run cannot authorize the release.

The marker must change relative to the commit's first parent; leaving an old
marker in a later ordinary commit does nothing. Only the exact next stable
patch after the latest published stable tag is eligible, and that previous tag
must point to a strict ancestor of the prepared commit. If the intended numeric
patch already has any tag or release (including a prerelease, draft or build
variant), leave it to the manual workflow for review and promotion. Major/minor
releases, prereleases, forks, pull requests, scheduled and manual test runs do
not trigger an automatic release. If `main` advances while checks run, explicitly prepare
and review a new release-ready commit instead of publishing with stale checks.

The existing publisher atomically creates the new tag at the tested SHA only
after rechecking current `main` and all gates. It never force-pushes or changes a
tag, never automatically updates an existing release or draft, and does not
overwrite automatic release assets. The release tag, attached bundle digest and
public release type are checked after publication. This uses the workflow's
short-lived `GITHUB_TOKEN` only; no personal access token or saved password is
required. Ref creation by this token does not recursively start a tag-push run.

Manual tag pushes and **Run workflow** remain available. If publication fails
after tag reservation, the automatic path stops; inspect the tag and release,
then use the manual workflow on that exact commit to finish (never move a tag).
Do not manually publish the same version while its automatic publisher is
running. Remove the release marker or don't change it to opt out; an already
published tag is never automatically released again.
