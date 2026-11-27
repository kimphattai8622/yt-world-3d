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

## Motion

`assets/anims/you_anims.glb` holds 41 clips from the Quaternius Universal Animation Library 1 + 2
(Standard, CC0, https://quaternius.itch.io/universal-animation-library), retargeted onto the MPFB `default`
rig by `tools/retarget_ual.py`. Every You variant shares that rig, so the same clips drive all of them
(three.js `AnimationMixer`, bound by bone name). Combat, weapon, magic and zombie clips are excluded.
Missing moves (head in hands, counting money) are posed in code. Test page: `engine/web/anim.html?seq=Idle_Loop:3,Yes:2`.

| Group | Clips |
| --- | --- |
| Stand / talk | Idle_Loop, Idle_Talking_Loop, Idle_TalkingPhone_Loop, Idle_FoldArms_Loop, Yes, Idle_No_Loop, Idle_Rail_Loop, Idle_Rail_Call |
| Move | Walk_Loop, Walk_Formal_Loop, Walk_Carry_Loop, Jog_Fwd_Loop, Sprint_Loop, Crouch_Idle_Loop, Crouch_Fwd_Loop, Push_Loop, ClimbUp_1m, Jump_Start, Jump_Loop, Jump_Land |
| Sit / lie | Sitting_Enter, Sitting_Idle_Loop, Sitting_Talking_Loop, Sitting_Exit, LayToIdle, Driving_Loop |
| Actions | Consume, Interact, PickUp_Table, Chest_Open, Fixing_Kneeling, OverhandThrow, Farm_Harvest, Farm_PlantSeed, Farm_Watering, TreeChopping_Loop |
| Emotion / hits | Dance_Loop, Hit_Head, Hit_Chest, Hit_Knockback, Death01 |

Source zips are not in git (keep them in `../_setup/mocap/quaternius/`).

## Voice (TTS)

`tools/tts.py` calls the AI84.pro API (ElevenLabs voices, model `eleven_v4`, `language_code: "en"`) and saves an
mp3 plus an SRT with sentence timings. One voice per channel: `--channel wyl` (Would You Last?) or `--channel cm`
(Challenge Math). The key is read from `$AI84_API_KEY` or the nearest `.env` above the repo; it is never committed.
Cost ≈ 1.15 credits per character (a 30-min script ≈ 25k chars ≈ 29k credits).

```bash
python3 tools/tts.py --credits
python3 tools/tts.py --channel cm --in script.txt --out voice/ep01.mp3
```

## Asset packs (not in git)

MPFB needs these CC0 packs from https://static.makehumancommunity.org/assets/assetpacks/index.html,
unzipped into MPFB's user data folder (`<blender config>/extensions/.user/user_default/mpfb/data`):
makehuman_system_assets, skins02, hair01, eyebrows01, shirts01, pants01, shoes01, faceunits01, bodyparts05.

## Commands

```bash
npm install                # Playwright for engine/render.mjs
pip install bpy            # Blender as a Python module (5.3 tested), or run inside Blender
# MPFB 2: clone github.com/makehumancommunity/mpfb2 and link src/mpfb to <extensions>/user_default/mpfb
python3 tools/build_character.py characters/you_saver.json --samples 48          # Cycles stills -> renders/
python3 tools/build_character.py characters/_export_you.json --glb assets/characters/you.glb --no-render
bash tools/render_all.sh 40                                                        # all characters
node engine/render.mjs /tmp/frames 0 179            # three.js test clip (GPU=1 on a Mac uses Metal)
```

On a Mac with the Blender app (no `bpy` wheel for Python 3.14), run the same scripts through Blender and point Playwright at Chrome:

```bash
blender -b --python tools/build_character.py -- characters/_export_you.json --glb assets/characters/you.glb --blend /tmp/you_export.blend --no-render
blender -b /tmp/you_export.blend --python tools/retarget_ual.py -- --src ../_setup/mocap/quaternius/*/Unreal-Godot/UAL?_Standard.glb --out assets/anims/you_anims.glb
GPU=1 CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node engine/render.mjs /tmp/frames 0 749 engine/web/anim.html
```

Measured in the cloud (2 CPU cores, no GPU): Cycles still ≈ 60 s each; three.js frame ≈ 0.27 s.
Measured on an M1 Mac (8 GB): Cycles still ≈ 39 s; three.js frame ≈ 0.02 s (Metal); retargeting all clips ≈ 5 s.

## Known issues (v1)

- Sitting clips float until a chair/sofa is placed; phone/food clips have no props yet (attach to hand bones).
- The GLB export bakes the face expression; face units are not exported as morph targets yet.
- Eyes look slightly pale in three.js; eye material needs tuning.
- The `wdg_scruffy_beard` asset looked fake and was dropped.
