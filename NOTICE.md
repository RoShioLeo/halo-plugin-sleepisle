# Third-party notices

SleepIsle Lab / 眠岛研究所 is an unofficial, noncommercial learning project. Original plugin code is MIT licensed. Game names and imagery are not included in that grant.

## Game data and calculation references

- [nitoyon/pokesleep-tool](https://github.com/nitoyon/pokesleep-tool), revision `660dcbdcfe848bde02cd6ee1f7f162cc264401f3`, MIT. Species parameters, multilingual names, natures, berries and main skill tables are adapted into a generated catalog. The efficiency grading approach is informed by `src/util/PokemonRating.ts`; SleepIsle uses its own legal-configuration maximum and makes no claim to reproduce that tool's displayed score. Copyright and license: `licenses/nitoyon-MIT.txt`.
- [nerolis-lab/nerolis-lab](https://github.com/nerolis-lab/nerolis-lab), revision `fe88bbbe96a35c8b97d200704e0a68f3f88ed76a`, Apache-2.0. Ingredient and recipe tables, recipe levels, capacity rules and image path references are adapted. Generated files are modified representations, not original source files. License and original NOTICE: `licenses/nerolis-lab-Apache-2.0.txt`, `licenses/nerolis-lab-NOTICE.txt`.

## Artwork

The Pokémon Sleep sprites and game resource images under `web/img/{pokemon,ingredient,berries,recipe,mainskill,type}` are mirrored from the pinned Neroli repository. Its [credits source](https://github.com/nerolis-lab/nerolis-lab/blob/fe88bbbe96a35c8b97d200704e0a68f3f88ed76a/frontend/src/pages/credits/credits-page.vue) also credits RaenonX for game graphics resources. Their upstream code license does **not** establish permission to relicense the game artwork. Pokémon and Pokémon Sleep names and game images belong to their respective rights holders, including Nintendo, Creatures, GAME FREAK and The Pokémon Company. They are used here as identification/reference material in an unofficial learning tool; no affiliation or endorsement is claimed. `web/data/assets.json` records individual paths, revision and byte counts.

The SleepIsle moon, palm and island mark is project artwork supplied as an approved vector. Its lower shoreline and presentation palette have been adapted for the interface; the remaining geometry is preserved. The module box and team pictograms are original SVG artwork; raster companions are generated from those SVG files. Earlier logo experiments used supplied references and a Lucide Lab palm-tree reference; the latter's license is retained in licenses/lucide-lab-ISC.txt. The shared design token adapter derives from the LemonSlice theme; its license is retained under design/LICENSE.

## Display names and field presets

Traditional Chinese recipe names and recipe numbers are transcribed from the game data tables at [52Poké Wiki](https://wiki.52poke.com/zh-hant/料理（Pokémon_Sleep）). Names are converted with the locally maintained GlyphLens dictionary 1.0.0; original Traditional and English aliases remain available. This is a transcription source, not an official game API. Field berries and EX modifiers are adapted from the pinned nitoyon / Neroli sources above. data/game-details.json and data/extra-assets.json record the separate display-data provenance; the four deferred species parameter discrepancies are unchanged.
