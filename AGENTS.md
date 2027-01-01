# Unexpanded Expanded Module: agent guide

A Foundry VTT module for the dnd5e system that automates the *Unexpanded Expanded* One Piece homebrew rules. It is plain JavaScript (ES modules) and CSS, with no build step, no dependencies and no automated tests. Foundry loads the repo's files as they are.

Every agent reads this file first. Then open only the rules file the job needs: `docs/rules/` is about 1 MB, so never load all of it.

## Where things are

| Path | What it holds |
|---|---|
| `module.json` | Manifest: id, version, scripts, styles, compendiums |
| `scripts/main.js` | Entry point. Imports the files below in the order they must run |
| `scripts/shared.js` | Module id, old-name support, settings import, shared roll-data wrapper, `addApi` |
| `scripts/willpower.js` | Willpower, Haki and Devil Fruit DCs; Devil Fruit tab, charges, Devil Recharge; Zoan Beast, Hybrid, Point and Human Forms; NPC support |
| `scripts/spirit-surges.js` | Spirit Surge picker, prerequisites, replacements, level-5 upgrades |
| `scripts/devilforged.js` | Devilforged class tab, infusions, charges, No Mi Stars and Bloodline Beasts |
| `styles/` | One stylesheet per script |
| `packs/` | Two compiled LevelDB compendiums: `spirit-surges` and `devilforged` |
| `docs/rules/` | The game rules. Start at `docs/rules/README.md` |
| `docs/rules-to-code.md` | Which rule lives where in the code, and where the two disagree |
| `.github/workflows/release.yml` | Publishes the install files when a version tag is pushed |

## Rules of the game

- `docs/rules/` is the source of truth for game rules. Don't fill gaps from memory of D&D 5e, One Piece or other homebrew.
- Before changing a game number, read its rule **and** `docs/rules-to-code.md`. Some differences are deliberate.
- If the rules are silent, contradict each other, or disagree with the code in a way that file doesn't cover, stop and ask the owner. Don't pick an answer.
- Name the rule you implemented (file and heading) in the spec and the pull request.
- Don't edit `docs/rules/` to match the code.

## Things that must not break

1. **No dice manipulation.** Never add code that sets, steers, rerolls or hides a roll's result outside a written rule that the player can see. The owner had this removed on purpose.
2. **Saved data keeps its old names.** Characters and items store data under `flags.ueop-willpower`, `flags.ueop-spirit-surges` and `flags.ueop-devilforged`. In each script `MOD` is that old name, used for flags. `ID`, from `shared.js`, is the module's real id, used for settings, libWrapper, compendiums and the API. Mixing them up loses data or throws an error.
3. **One libWrapper wrapper per method.** libWrapper rejects a second one from the same module. Extend roll data with `extendRollData()` from `shared.js`.
4. **Startup changes to characters wait for `settingsReady`.** Otherwise they run before the old modules' settings are copied in.
5. **Old links keep working.** Keep the compendium redirects in `shared.js`, and never change the `_id` of a compendium entry.
6. **Both sheets work.** Anything on a sheet must work on the default dnd5e sheet and on Tidy 5e Sheets. libWrapper and Tidy are optional: the module must load without them.
7. **Supported versions:** Foundry 12 or later and dnd5e 4.0 or later. The owner plays on Foundry 13 with dnd5e 5.3.
8. **Escape text that users typed** with the file's `esc()` before putting it in HTML.

## Compendiums

`packs/` is binary. Never edit it as text or let a tool change its line endings. To change an entry, use `@foundryvtt/foundryvtt-cli`: `extractPack` to a temporary folder, edit the JSON, then `compilePack` back. Keep every `_id`, and extract again to check the result. Don't commit the temporary folder. Foundry must be closed while a pack it has open is replaced.

## Checks before a pull request

Run both from the repo root. Each must finish without errors.

```sh
# 1. Syntax
for f in scripts/*.js; do node --input-type=module --check < "$f" || exit 1; done

# 2. Names that are used but never defined
npx --yes eslint@9 --no-config-lookup --rule '{"no-undef":"error"}' \
  $(printf -- '--global %s ' Hooks game CONFIG CONST ui foundry canvas dnd5e libWrapper fromUuid fromUuidSync \
    Actor Item Folder Roll ChatMessage Dialog FilePicker TextEditor document window navigator console \
    HTMLElement MutationObserver ResizeObserver PointerEvent requestAnimationFrame setTimeout clearTimeout \
    innerWidth innerHeight getComputedStyle) scripts
```

These can't show that a feature works in Foundry. Nothing here can, so list the in-game steps the owner should try, and never say something was tested in Foundry unless it was.

## Pull requests

- One change per pull request, on its own branch. Never push to `main`.
- Raise `version` in `module.json` when module files change: patch for a fix, minor for a feature. Changes only to docs don't need it.
- If a change affects a row in `docs/rules-to-code.md`, update that row in the same pull request.
- Say what changed for players, which rule it follows, what you checked, and what still needs trying in Foundry.

## Reviewing

Look first for: a rule implemented differently from its text, `MOD` and `ID` swapped, a changed `_id` or flag name, a second wrapper on one method, a feature that works on only one of the two sheets, and anything that touches roll results.
