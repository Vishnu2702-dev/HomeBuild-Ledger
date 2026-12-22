# Third-party notices

HomeBuild Ledger's own source code is released under the [MIT License](LICENSE).
The vendored libraries and assets below keep their original licenses.

| Component | Version / source | License |
| --- | --- | --- |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | `assets/vendor/pdf-lib.min.js` (includes `tslib`) | MIT; `tslib` is Apache-2.0 |
| [fontkit](https://github.com/foliojs/fontkit) | `assets/vendor/fontkit.umd.min.js` | MIT |
| [Manrope](https://github.com/googlefonts/manrope) | `assets/fonts/Manrope-*.ttf` | SIL Open Font License 1.1 — full text in [`assets/fonts/OFL.txt`](assets/fonts/OFL.txt) |
| [Instrument Serif](https://fonts.google.com/specimen/Instrument+Serif) and [Manrope](https://fonts.google.com/specimen/Manrope) web fonts | Loaded from Google Fonts at runtime (not bundled) | SIL Open Font License 1.1 |
| [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/) | Optional, loaded from Cloudflare only when `captchaSiteKey` is set | Cloudflare terms of service |

`pdf-lib` and `fontkit` are vendored so the app can build its one-page A4 PDF
entirely in the browser with no build step and no server-side renderer.
