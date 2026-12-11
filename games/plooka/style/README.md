# Plooka! style guide

Public page, linked from the Plooka page footer: <https://www.kartooner.com/games/plooka/style/>

The game is the real source. Its code is in a private repo on GitHub. When something changes there, update it here.

Plooka only. Boop!, the free web version, isn't covered and has no guide of its own; it may drift from this.

Later, this guide will feed the game manual: How to play, plus more context where it helps (block types first: colors, patterns, what the numbers mean, and how blocks toughen with depth). So name things the way a player would ("circled outline", not "pen"; code names like `pen.js` stay), and keep the words plain.

| Path | What |
|---|---|
| `index.html` | The guide: principles, color, type, HUD, components, sketchy style, board and props, bonus stages, logo, Boop, files |
| `tokens.css` | Colors (light and dark), font, shape, as CSS custom properties |
| `tokens.json` | The same, plus the type scale |
| `svg/` | Logo, Boop, signature, the six filters, the two divider lines |
| `js/pen.js` | The circled outline, copied from the game |
| `img/props/` | How to play pictures |
| `img/boards/` | Board captures, 390×720 webp |
| `img/app-icon.png` | App icon, 512px |

To refresh board captures: run the game locally, jump to a depth or stage (`S.genBonus('hoops')` etc.), screenshot at 390×720 @3x, save as webp at 390×720.
