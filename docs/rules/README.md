# Rules

The owner's game rules in plain Markdown, one file per chapter. This is the source of truth for what the module should do.

- **Handbook** (`handbook/`): *Unexpanded Expanded: Sword Garden Handbook*.
- **Encyclopedia** (`encyclopedia/`): three chapters of the *Expanded Devil Fruit Encyclopedia*. The other chapters, including the lists of individual fruits, aren't here.

Both expand the original *Dungeons & Devil Fruits* books, which aren't here either. When a rule points to them ("the original Player's Handbook"), ask the owner for the text.

## Finding a rule

Most files are long. Search the headings first, then read only that section:

```sh
grep -rn "^#.*Soul Armor" docs/rules
```

Every surge, class feature, feat and background has its own heading. Quotation marks and apostrophes are plain (`'` and `"`).

## Chapter numbers in the text

The books' cross-references don't always match these files:

| The text says | Look in |
|---|---|
| Chapter 5: Spirit Surges | `handbook/ch4-*.md` |
| Chapter 6: Devil Fruits | `encyclopedia/ch1-devil-fruit-creation.md` |
| Chapter 7: Expanded Armory | `handbook/ch5-expanded-armory.md` |
| Chapter 8 or 9: Medical Log | Not included: ask the owner |

## Files

| File | Contents | Size |
|---|---|---|
| [`encyclopedia/ch1-devil-fruit-creation.md`](encyclopedia/ch1-devil-fruit-creation.md) | How Devil Fruits work: weaknesses, DCs, charges, and the Paramecia, Zoan and Logia rules | 31 KB |
| [`encyclopedia/ch3-devil-fruit-generation.md`](encyclopedia/ch3-devil-fruit-generation.md) | Starting with a fruit, and the rarity roll | 2 KB |
| [`encyclopedia/ch4-custom-devil-fruit-spells.md`](encyclopedia/ch4-custom-devil-fruit-spells.md) | Nine custom spells, 3rd to 9th level | 10 KB |
| [`handbook/ch1-backgrounds.md`](handbook/ch1-backgrounds.md) | Backgrounds | 111 KB |
| [`handbook/ch1-feats.md`](handbook/ch1-feats.md) | Feats | 50 KB |
| [`handbook/ch2-races.md`](handbook/ch2-races.md) | Races | 57 KB |
| [`handbook/ch3-classes/00-class-overview.md`](handbook/ch3-classes/00-class-overview.md) | Subclass lists and changes to the original classes | 12 KB |
| [`handbook/ch3-classes/01-bruiser.md`](handbook/ch3-classes/01-bruiser.md) | Bruiser class | 33 KB |
| [`handbook/ch3-classes/02-chemist.md`](handbook/ch3-classes/02-chemist.md) | Chemist class | 51 KB |
| [`handbook/ch3-classes/03-conqueror.md`](handbook/ch3-classes/03-conqueror.md) | Conqueror class | 29 KB |
| [`handbook/ch3-classes/04-devilforged.md`](handbook/ch3-classes/04-devilforged.md) | Devilforged class | 72 KB |
| [`handbook/ch3-classes/05-hybrid.md`](handbook/ch3-classes/05-hybrid.md) | Hybrid class | 42 KB |
| [`handbook/ch3-classes/06-marksman.md`](handbook/ch3-classes/06-marksman.md) | Marksman class | 30 KB |
| [`handbook/ch3-classes/07-martial-artist.md`](handbook/ch3-classes/07-martial-artist.md) | Martial Artist class | 32 KB |
| [`handbook/ch3-classes/08-oracle.md`](handbook/ch3-classes/08-oracle.md) | Oracle class | 30 KB |
| [`handbook/ch3-classes/09-priest.md`](handbook/ch3-classes/09-priest.md) | Priest class | 31 KB |
| [`handbook/ch3-classes/10-renegade.md`](handbook/ch3-classes/10-renegade.md) | Renegade class | 33 KB |
| [`handbook/ch3-classes/11-rogue.md`](handbook/ch3-classes/11-rogue.md) | Rogue class | 30 KB |
| [`handbook/ch3-classes/12-tinkerer.md`](handbook/ch3-classes/12-tinkerer.md) | Tinkerer class | 50 KB |
| [`handbook/ch3-classes/13-virtuoso.md`](handbook/ch3-classes/13-virtuoso.md) | Virtuoso class | 30 KB |
| [`handbook/ch3-classes/14-warrior.md`](handbook/ch3-classes/14-warrior.md) | Warrior class | 35 KB |
| [`handbook/ch3-classes/15-multiclassing.md`](handbook/ch3-classes/15-multiclassing.md) | Multiclassing | 7 KB |
| [`handbook/ch4-devil-fruit-advancement.md`](handbook/ch4-devil-fruit-advancement.md) | Devil Fruit surges, Awakenings, and surge training | 20 KB |
| [`handbook/ch4-spirit-surges-and-haki.md`](handbook/ch4-spirit-surges-and-haki.md) | Willpower, Haki tiers, Purist paths, and the Standard, Armament, Observation and Supreme King surges | 90 KB |
| [`handbook/ch5-expanded-armory.md`](handbook/ch5-expanded-armory.md) | Expenses, weapons, armor, ammo, meitos and other gear | 144 KB |
| [`handbook/ch5-underworld-marketplace.md`](handbook/ch5-underworld-marketplace.md) | Underworld trade and Devil Fruit appraisal | 6 KB |

## Updating the rules

These files were converted from the owner's Homebrewery source: page breaks, colors, images and page footers were removed and no rules text was changed. When the owner sends a new version, replace the whole file and check `docs/rules-to-code.md` for anything it affects.
