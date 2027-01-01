# Unexpanded Expanded Module

UE One Piece rules for Foundry VTT (dnd5e), combined from three modules:

- **Willpower, Haki and Devil Fruits** (was `ueop-willpower`)
- **Spirit Surges** (was `ueop-spirit-surges`)
- **Devilforged class** (was `ueop-devilforged`)

## Install

1. In Foundry, go to **Add-on Modules > Install Module**, paste this link into **Manifest URL** and select **Install**:

   ```
   https://github.com/tr33when/Unexpanded-Expanded-Module/releases/latest/download/module.json
   ```

2. In the world's **Manage Modules**, turn off the three old modules and turn this one on.

To install by hand instead of step 1, copy this folder into Foundry as `Data/modules/unexpanded-expanded-module`, then restart Foundry.

## Moving from the old modules

- Characters, items and effects keep working as they are: their data stays under the old names.
- World settings are copied the first time a GM loads the world.
- Links to the old compendiums open the ones in this module.
- Macros that call `game.modules.get("ueop-willpower")` (or another old name) need the new name, `unexpanded-expanded-module`. All the functions are on that one `api`.

## Releasing a new version

The repository must be public, or Foundry can't download the files.

1. Merge the change into `main`.
2. Push a tag that is `v` plus the `version` in `module.json` on `main`. For example, for version `1.0.4`:

   ```sh
   git checkout main
   git pull
   git tag v1.0.4
   git push origin v1.0.4
   ```

The release workflow then builds the zip and publishes the release. If the tag and the version differ, it stops with an error.

If you made a release by hand on GitHub and its tag doesn't match the version, delete that release and its tag. The install link may point at it while it has no files.
