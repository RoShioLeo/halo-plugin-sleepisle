# Third-party notices

SleepIsle Lab / 眠岛研究所 is an unofficial, noncommercial learning project. Original plugin code is MIT licensed. Game names and imagery are not included in that grant.

## Local search

The offline phonetic table in `web/core/pinyin-data.js` is generated from [pinyin-pro](https://github.com/zh-lx/pinyin-pro) 3.29.5. The generated file includes its MIT license and copyright notice.

## Game data and calculation references

The growth estimates also use the experience and Dream Shard tables from [nitoyon/pokesleep-tool Exp.ts](https://github.com/nitoyon/pokesleep-tool/blob/90e612cd33a7230dba2faedb2434555395bb2951/src/util/Exp.ts) under the MIT license in `licenses/nitoyon-MIT.txt`.

- [nitoyon/pokesleep-tool](https://github.com/nitoyon/pokesleep-tool), revision `90e612cd33a7230dba2faedb2434555395bb2951`, MIT. Species parameters, multilingual names, natures, berries and main skill tables are adapted into a generated catalog. The efficiency grading approach is informed by `src/util/PokemonRating.ts`; SleepIsle uses its own legal-configuration maximum and makes no claim to reproduce that tool's displayed score. Copyright and license: `licenses/nitoyon-MIT.txt`.

The two Hisuian forms have their debut and skill behavior confirmed in the [official announcement](https://www.pokemonsleep.net/zh/news/343537393738363838363133333834313937/). Ingredient and skill trigger rates use community estimates from the pinned species data.

Main skill display descriptions and level bounds use the same pinned source, with resolved translation references and calculator-specific or uncertain notes omitted. `docs/skill-details-source.json` records the input hashes. These display additions do not change the calculation catalog.

GO Plus+ Night Cap Pikachu level parameters and fixed-frequency/no-sneaky-snacking rules reference `src/util/Team/MemberProfile.ts` and `src/util/Team/Help/Help.ts` at the same pinned nitoyon revision. SleepIsle independently estimates average collection losses; see `docs/go-plus.md`.
- [nerolis-lab/nerolis-lab](https://github.com/nerolis-lab/nerolis-lab), revision `fe88bbbe96a35c8b97d200704e0a68f3f88ed76a`, Apache-2.0. Ingredient and recipe tables, recipe levels, capacity rules and image path references are adapted. Generated files are modified representations, not original source files. License and original NOTICE: `licenses/nerolis-lab-Apache-2.0.txt`, `licenses/nerolis-lab-NOTICE.txt`.

## Artwork

The Night Cap Pikachu food-planner sprite is the Pokémon Sleep game image shown on [Serebii’s GO Plus+ reference](https://www.serebii.net/pokemonsleep/nightcappikachu.shtml). The local file `web/img/pokemon/pikachu_nightcap.png` is a byte-for-byte copy of the [source PNG](https://www.serebii.net/pokemonsleep/pokemon/25-nightcap.png), SHA-256 `9649c4ab45b589abf2ab4bee3973d9329c0ec95e5c0966b5aea7217303f6f137`. Game artwork remains the property of its respective rights holders.

Hisuian Growlithe and Hisuian Arcanine sprites come from the [Serebii Sleep Dex](https://www.serebii.net/pokemonsleep/pokemon.shtml). The other Pokémon Sleep sprites and game resource images under `web/img/{pokemon,ingredient,berries,recipe,mainskill,type}` are mirrored from the pinned Neroli repository. Its [credits source](https://github.com/nerolis-lab/nerolis-lab/blob/fe88bbbe96a35c8b97d200704e0a68f3f88ed76a/frontend/src/pages/credits/credits-page.vue) also credits RaenonX for game graphics resources. Their upstream code license does **not** establish permission to relicense the game artwork. Pokémon and Pokémon Sleep names and game images belong to their respective rights holders, including Nintendo, Creatures, GAME FREAK and The Pokémon Company. They are used here as identification/reference material in an unofficial learning tool; no affiliation or endorsement is claimed. `web/data/assets.json` records individual URLs, checksums and byte counts.

The SleepIsle moon, palm and island mark is project artwork supplied as an approved vector. Its lower shoreline and presentation palette have been adapted for the interface; the remaining geometry is preserved. The module box and team pictograms are original SVG artwork; raster companions are generated from those SVG files. Earlier logo experiments used supplied references and a Lucide Lab palm-tree reference; the latter's license is retained in licenses/lucide-lab-ISC.txt. The shared design token adapter derives from the LemonSlice theme; its license is retained under design/LICENSE.

The calendar badges under `design/icons/calendar-*.svg` are original SleepIsle artwork. The image generator in `scripts/build-calendar-icons.mjs` renders their PNG companions.

Interface controls reuse unmodified `refresh-line`, `arrow-right-s-line`, `external-link-line`, `folder-3-line` and `download-cloud-2-line` paths from Remix Icon 4.8.0 by Remix Design, under Apache-2.0. Refresh and chevron paths come through the LemonSlice kitchen frontend and `@iconify-json/ri` 1.2.10; external-link, folder and cloud-download paths come from the upstream v4.8.0 SVGs. License and attribution: `licenses/remixicon-Apache-2.0.txt`, `licenses/remixicon-NOTICE.txt`.

Evolution material artwork under `web/img/evolution/` is Pokémon Sleep game imagery referenced by [Serebii’s item guide](https://www.serebii.net/pokemonsleep/items.shtml) and [Bulbapedia’s Pokémon candy appearance table](https://bulbapedia.bulbagarden.net/wiki/Candy_(Sleep)#Appearance). Source URLs and checksums are recorded in `docs/evolution-material-images.json`. The existing ownership and artwork terms above apply.

## Display names and field presets

Traditional Chinese recipe names and recipe numbers are transcribed from the game data tables at [52Poké Wiki](https://wiki.52poke.com/zh-hant/料理（Pokémon_Sleep）). Names are converted with the locally maintained GlyphLens dictionary 1.0.0; original Traditional and English aliases remain available. This is a transcription source, not an official game API. Field berries and EX modifiers are adapted from the pinned nitoyon / Neroli sources above. data/game-details.json and data/extra-assets.json record the separate display-data provenance; the four deferred species parameter discrepancies are unchanged.

## Event calendar

Event titles, official time metadata and notice references are synchronized from [the official Pokémon Sleep Traditional Chinese news pages](https://www.pokemonsleep.net/zh/news/). The HTML adapter is an independent reader, not an official API or an affiliation claim. Entries link to their original notices; unsupported rewards are retained for display and are not applied as calculation modifiers.

Calendar text uses a fixed one-candidate character snapshot from GlyphLens. Its source hash is recorded in `docs/calendar-character-source.json`; original data notices and the applicable OpenCC / Unicode licenses are retained in `licenses/glyphlens-NOTICE.md`, `licenses/glyphlens-OpenCC-LICENSE.txt` and `licenses/glyphlens-Unicode-LICENSE.txt`.

## 进化条件事实

0.2.0 的进化等级、糖果、道具、共同睡眠、性别和时段事实参考 Serebii Pokémon Sleep 图鉴（https://www.serebii.net/pokemonsleep/pokemon.shtml）。逐页来源与内容哈希见 `docs/evolution-conditions-source.json`；这些游戏事实及游戏相关权利不因本项目代码许可变为 MIT 许可。没有复制其页面排版或图片。
