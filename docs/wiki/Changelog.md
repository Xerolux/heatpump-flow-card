# Changelog

The full history lives in
[CHANGELOG.md](https://github.com/Xerolux/heatpump-flow-card/blob/main/CHANGELOG.md)
in the repository, and every tagged version has its own
[release page](https://github.com/Xerolux/heatpump-flow-card/releases) with the
`heatpump-flow-card.js` bundle attached.

## [1.33.3](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.33.3)

Recognize the actual iDM Web valve state `Vorrang` as DHW, so the upper combined-storage inlet animates during charging (#81). No configuration change or generic operating-mode alias.

## [1.33.2](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.33.2)

The configured heating/hot-water changeover valve now routes combined-storage charging into the correct zone (#81), with the fresh-water station loop independent and neither charging branch active in standby. No new configuration field.

## [1.33.1](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.33.1)

Tall heat-pump panels sit closer to the top of the combined storage with a cooling buffer in the wide layout (#74). A separate common return lane keeps the two branches distinct; all readings, controls and charging/distribution decisions are unchanged. No configuration edits needed.

## [1.33.0](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.33.0)

Two graphic styles for the same drawing: `technical`, a schematic with hairlines and square-capped pipes, and `soft`, a model with generous corners and light on the vessels — chosen in YAML, in the editor or on the live demo. Nothing moves, and cards without `style` look as before.

## [1.32.0](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.32.0)

The visual editor's pickers offer what each field can read, the preset says what it found and what it did not, and a circuit's rooms are picked in one picker instead of counted. Nothing changes for the card's YAML or for saved configurations.

## [1.31.3](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.31.3)

The IDM preset uses running/cooling feedback for cold-buffer charging, not the distribution valve M61 or unverified raw M62 values. Older plain YAML saved with those fields should remove or replace the `charging` binding with confirmed primary routing feedback; other explicit configuration is unchanged.

## [1.31.2](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.31.2)

The cooling buffer uses neutral colour without valid readings, the status strip clears the complete heat-pump panel, and the room list no longer drops entries after the eighth (#74, #75). Existing configurations need no changes.

## [1.31.1](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.31.1)

A small follow-up to [1.31.0](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.31.0): beside a mode and a boost chip, the hot water panel's title keeps its word instead of being cut short — the consumers' column takes 24 pixels more where both chips are configured. The [cooling buffer](Configuration#cooling_buffer) and the refreshed IDM preset of 1.31.0 are unchanged; existing configurations need no changes.

## [1.31.0](https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.31.0)

The card can draw a [cooling buffer](Configuration#cooling_buffer) beside the heating storage — a second tank for chilled water that the heat pump charges while it cools and a circuit draws from while it cools too — and `preset: idm` now finds every installation the IDM integration is named in, a cold storage included. Existing configurations need no changes; see the second tank in the [live demo](https://xerolux.github.io/heatpump-flow-card/) under the *cooling buffer* layout.

## How versions work here

The project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html):

* **Major** — a configuration written for the previous version would have to be
  changed. There has not been one yet.
* **Minor** — new options, new layouts, new things the card can draw or operate.
  Existing configurations keep working untouched.
* **Patch** — fixes and documentation, no new options.

Four places state the version and a release refuses to publish unless they
agree: `CARD_VERSION` in `dist/heatpump-flow-card.js`, `package.json`, the git
tag and the section heading in the changelog.

## How the notes read

Since 1.16.1 every changelog section follows one style — a short narrative
intro, the upgrade notes first, then fixed emoji groups (`✨ New`, `🐛
Bugfixes`, `💼 Maintenance`, `❤️ Thanks`) with short bullets that link the
issue instead of restating it. A test pins that style, and the rules live
beside the release steps in [Development](Development).

## Updating

In Home Assistant: **HACS → Dashboard → Heat Pump Flow Card → Redownload**, pick
the version, then reload the browser once (Ctrl+F5) so the new bundle is
actually loaded instead of the cached one. The card prints its version to the
browser console on start, which is the quickest way to check what is running.

## Support

The card is free and stays free. If it helps you and you would like to support
the work, any of these is hugely motivating — and none of them is expected:

* [Buy Me a Coffee](https://buymeacoffee.com/xerolux)
* [Ko-fi](https://ko-fi.com/xerolux)
* [PayPal](https://paypal.me/xerolux)
* [GitHub Sponsors](https://github.com/sponsors/Xerolux)
* [Tesla Referral](https://ts.la/sebastian564489)
* Star the [repository](https://github.com/Xerolux/heatpump-flow-card)

Every contribution is a huge motivation. Thank you!
