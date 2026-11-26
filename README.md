# yt-world-3d

Shared 3D world for two YouTube channels ("Would You Last?" and "Challenge Math").
Pipeline: **Blender + MPFB 2 builds the assets → glTF (.glb) → three.js films the episodes.**

## Characters

| Config | Who | Look |
| --- | --- | --- |
| `characters/you.json` | You (base, approved concept C, white skin) | striped shirt, jeans |
| `characters/you_spender.json` | Spender | red polo, confident, smirk |
| `characters/you_saver.json` | Saver | green polo, hunched, worried |
| `characters/you_hustler.json` | Hustler | blue polo, upright, determined |
| `characters/you_saver_day365.json` | Saver at day 365 | thinner, exhausted, faded shirt |

Every variant `extends` `you.json`, so face and body stay identical. Previews are in `renders/`
(`renders/three_yous_sheet.png` compares the three Yous).

## Asset packs (not in git)

MPFB needs these CC0 packs from https://static.makehumancommunity.org/assets/assetpacks/index.html,
unzipped into MPFB's user data folder (`<blender config>/extensions/.user/user_default/mpfb/data`):
makehuman_system_assets, skins02, hair01, eyebrows01, shirts01, pants01, shoes01, faceunits01, bodyparts05.

## Commands

```bash
pip install bpy            # Blender as a Python module (5.3 tested), or run inside Blender
# MPFB 2: clone github.com/makehumancommunity/mpfb2 and link src/mpfb to <extensions>/user_default/mpfb
python3 tools/build_character.py characters/you_saver.json --samples 48          # Cycles stills -> renders/
python3 tools/build_character.py characters/_export_you.json --glb assets/characters/you.glb --no-render
bash tools/render_all.sh 40                                                        # all characters
node engine/render.mjs /tmp/frames 0 179            # three.js test clip (GPU=1 on a Mac uses Metal)
```

Measured in the cloud (2 CPU cores, no GPU): Cycles still ≈ 60 s each; three.js frame ≈ 0.27 s.

## Known issues (v1)

- Stand pose is a placeholder; real motion should come from a mocap library (Quaternius Universal Animation Library, CC0, or Mixamo).
- The GLB export bakes the face expression; face units are not exported as morph targets yet.
- Eyes look slightly pale in three.js; eye material needs tuning.
- The `wdg_scruffy_beard` asset looked fake and was dropped.
