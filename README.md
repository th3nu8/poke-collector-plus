# Poke Collector Plus

Scan, value, grade and collect Pokémon cards, and find them near you.

| Folder | What it is |
| --- | --- |
| `web/` | The app itself: scanner, grader, collection, binders, decks. Plain JavaScript, no build step. |
| `server/` | Self-hosted server: accounts, sync, daily prices, stores and stock nearby. See `server/README.md`. |
| `native/` | What the phone apps add: offline saving and the link to the one server in `server.json`. Change that address and rebuild to use your own server. |
| `android/` | Android shell. `KEY_PASS=... bash android/build.sh` makes the APK. |
| `ios/` | iPhone shell. `bash ios/build.sh` on a Mac makes the IPA. |
| `tools/` | Bundler, icons, card data builders and accuracy tests. |

`python3 tools/bundle.py` puts a ready server in `dist/server` and the phone files in `dist/www`.

## Builds

Every push to `main` that touches the app builds both. Open **Actions**, pick the newest run, and download from **Artifacts**.

The APK needs two repository secrets (Settings > Secrets and variables > Actions): `ANDROID_KEYSTORE` (the keystore file, base64) and `ANDROID_KEY_PASS`. Without them that job is skipped. Keep the same key forever: Android refuses updates signed with a different one.

The IPA is unsigned. Sideloadly or AltStore signs it with your Apple ID when installing.

## Credits

Card pictures are recognised from `web/looks.bin`, built by the "Build picture fingerprints" action (run it after adding cards, then copy the file from the `looks-result` branch).

Card data: Pokémon TCG Data, TCGdex (MIT), PokeAPI. Text reading: Tesseract.js (Apache 2.0). Stores: © OpenStreetMap contributors. Fonts: Red Hat Display and Text (OFL).
Unofficial fan app, not connected to Nintendo, Creatures, GAME FREAK or The Pokémon Company.
