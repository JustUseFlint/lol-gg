# LOL.GG

Best builds, runes, counters, synergies and power spikes for every League of Legends champion. Mobile-first and fully static, hosted on GitHub Pages.

Live site: https://justuseflint.github.io/lol-gg/

## Where the data comes from

| What | Source | How fresh |
| --- | --- | --- |
| Champions, items, runes, summoner spells, abilities, classes, all images | [Riot Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon), latest version from `api/versions.json` | Live, fetched in the browser on every visit |
| Stat shard icons | [CommunityDragon](https://raw.communitydragon.org) (Riot's own client assets) | Live |
| Lane icons | Riot client assets via CommunityDragon, vendored in `assets/img/lanes/` | Static |
| Win, pick and ban rates, lane tier, core builds, boots, starting items, 4th/5th/6th item options, runes, summoner spells, skill order, matchups (strong/weak), duo synergies, per-rank splits | [OP.GG's public MCP server](https://github.com/opgginc/opgg-mcp) (`https://mcp-api.op.gg/mcp`, keyless) | Snapshot refreshed every 6 hours by GitHub Actions; the browser loads the newest snapshot on every visit (`cache: no-store`) |

Why a snapshot: OP.GG's endpoint doesn't send CORS headers, so browsers can't call it directly. `.github/workflows/refresh.yml` runs `scripts/refresh.mjs` on a cron, which pulls every champion × lane × rank (about 3,500 requests, ~6 minutes) and commits `data/snapshot/`. Run it by hand with `node scripts/refresh.mjs` or from the Actions tab ("Run workflow").

Derived values (honest about what's computed):
- **Pick rate** = lane games ÷ total games in that rank, where total games = sum of all picks ÷ 10.
- **Win rate** = wins ÷ games from OP.GG's exact counts (falls back to OP.GG's rounded rate).
- **Deck cards** are item paths built from OP.GG's real slot data: core build + most-bought late items, + highest-win-rate late items (min. 25% of the slot leader's games), + second-choice late items. All cards share the most popular rune page.
- **Power spike timings are estimates** (labelled in the UI): item completion = Data Dragon gold cost ÷ typical gold/min for the lane; level 6/11/16 times are typical averages. Which items and the skill-max level come from real data.

Not available from the source, so not shown: win rate by game length.

## Rebranding

Every colour, font, size, radius, spacing and motion value is a CSS custom property in **`assets/css/brand.css`**. Change them there and the whole site follows.

- `--brand`, `--brand-ink`, `--brand-soft`, `--brand-line`: signal colour and its tints
- `--ink-0` … `--ink-4`, `--line`, `--text-1` … `--text-3`: surfaces and text
- `--win`, `--loss`, `--neutral`, `--estimate`, `--tier-1` … `--tier-5`: data colours
- `--font-display` (+ `--display-stretch`), `--font-body`, `--font-mono`: type. Fonts load from Google Fonts in `index.html`
- `--fs-*`, `--sp-*`, `--r-*`, `--tap`, `--gutter`, `--maxw`: scale, spacing, radius, touch size
- `--selection-bg`, `--selection-text`: text selection colour

The wordmark is HTML (`LOL<i></i><b>GG</b>` in `index.html`), styled by `.wordmark` in `app.css`.

## Structure

```
index.html                 shell, fonts, footer
assets/css/brand.css       design tokens (rebrand here)
assets/css/app.css         components
assets/js/data.js          the only data adapter (Data Dragon + snapshot)
assets/js/charts.js        hand-built SVG charts
assets/js/app.js           hash router, home leaderboard, champion page, deck
scripts/opgg.mjs           OP.GG MCP client + response parser
scripts/refresh.mjs        snapshot builder
data/snapshot/             meta.json (leaderboards) + champ/<id>.json (detail)
```

Routes: `#/` (filters in the query, e.g. `#/?lane=mid&elo=gold&class=Mage&sort=wr`), `#/champion/Ahri`, `#/champion/Ahri/mid?elo=diamond_plus`.

## Legal

LOL.GG isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Stats courtesy of OP.GG.
