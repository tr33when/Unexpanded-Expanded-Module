# Unexpanded Expanded Module

UE One Piece rules for Foundry VTT (dnd5e), combined from three modules:

- **Willpower, Haki and Devil Fruits** (was `ueop-willpower`)
- **Spirit Surges** (was `ueop-spirit-surges`)
- **Devilforged class** (was `ueop-devilforged`)

## Install

1. Put this folder in Foundry's `Data/modules` as `unexpanded-expanded-module`, then restart Foundry.
2. In the world's **Manage Modules**, turn off the three old modules and turn this one on.

## Moving from the old modules

- Characters, items and effects keep working as they are: their data stays under the old names.
- World settings are copied the first time a GM loads the world.
- Links to the old compendiums open the ones in this module.
- Macros that call `game.modules.get("ueop-willpower")` (or another old name) need the new name, `unexpanded-expanded-module`. All the functions are on that one `api`.
