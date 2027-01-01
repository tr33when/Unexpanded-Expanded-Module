# Rules to code

Where each rule is implemented, and where the code and the rules disagree. Rule paths are inside `docs/rules/`.

## Implemented

| Rule | Rules file | Code |
|---|---|---|
| Willpower, Haki DC, Devil Fruit DC and attack | `handbook/ch4-spirit-surges-and-haki.md`, `encyclopedia/ch1-devil-fruit-creation.md` (Step 3) | `willpower.js`: `willpowerData` |
| Devil Fruit type, rarity and charges | `encyclopedia/ch1-devil-fruit-creation.md` | `willpower.js`: `RARITIES`, `ZOAN_RARITIES`, `fruitData`, `spendCharges` |
| Zoan Beast, Hybrid and Human Forms | `encyclopedia/ch1-devil-fruit-creation.md` (Zoan Rules) | `willpower.js`: `ZOAN_SCALING`, `BEAST_*`, `zoanScaling`, `zoanData`, `enterBeastForm`, `enterHybridForm`, `applyHumanForm` |
| Hybrid Point Form | `handbook/ch4-devil-fruit-advancement.md` | `willpower.js`: `pointForms`, `shiftPointForm` |
| Devil Recharge | `handbook/ch4-devil-fruit-advancement.md` | `willpower.js`: `fruitData` (checks for the feat), `askHitDieUse`, `spendHitDiceForCharges` |
| Spirit Surges: all 155 advancements in Chapter 4 | both `handbook/ch4-*.md` files | compendium `spirit-surges`; `spirit-surges.js`: `eligibility`, `takeSurge`, `surgeChoices` (Strengthen Self stops at 20, Brutal Training at 26) |
| Devilforged class and its six Devilsmith styles | `handbook/ch3-classes/04-devilforged.md` | compendium `devilforged`; `devilforged.js`: `devilforgedData`, `infusionPlan`, `buildBloodlineBeast` |

Many surges are only text plus uses or effects on the item. An entry in the compendium doesn't mean every sentence of it is automated.

## Not in this module

Backgrounds, feats, races, every class except Devilforged, the armory, the marketplace, the custom Devil Fruit spells, the Devil Fruit rarity roll and the three Purist paths. Their rules are here for reference and future work.

## Deliberate differences: keep these

| Topic | Rules | Code | Why |
|---|---|---|---|
| Maximum Devil Fruit charges | Grow with character level (Paramecia 2 to 20, Logia 2 to 18) | Set by rarity: 5, 9, 13, 17. Ancient Zoan 9, Mythical Zoan 13. Extra charges can be typed in | The owner asked for charges by rarity |
| Devil Recharge | Paramecia or Logia only | The feat works for any fruit type once it is on the sheet. The picker offers it only to Paramecia and Logia | Opened to every type in a later version, after starting as Paramecia and Logia only |
| Paramecia/Logia Evolution and Zoan Evolution | Raise the fruit's rarity | Only add the text. The player changes the rarity by hand on the Devil Fruit tab | The owner asked for it |
| "Daily at dawn" | Charges and form uses return at dawn | They return on a long rest | The closest thing the sheet has |

## Open questions: ask the owner before changing

| Topic | Rules | Code |
|---|---|---|
| Beast Form hit points | 8 × level for every Zoan | By rarity: 6 × (Uncommon, Rare), 7 × (Very Rare), 8 × (Legendary) |
| Beast Form damage die | d10, or d6 with several damage types, for every Zoan | By rarity: d8/d4 (Uncommon, Rare), d10/d6 (Very Rare), d12/d6 (Legendary) |
| Imminent Sense | Rare, Tier 1 | Very Rare, Tier 2 in the compendium |
| Strengthen Self on Willpower | +2 Willpower is always a choice (maximum 20) | Offered only when the world uses the Spirit Surge variant for Willpower |
| Infernal rarity | On the Devil Fruit rarity table, with no charges given | Not a choice on the Devil Fruit tab |

The first two look like an earlier version of the rules, when Zoan scaling depended on rarity.
