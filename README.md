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

## Episode pipeline (data-driven)

An episode folder (outside this repo, e.g. `ytb/mathchallenge/01-grocery-store-1m/`) holds `beats.json`: one entry per
beat with the English voiceover `vo`, a Vietnamese visual note, a visual spec `v` (`type` + params) and an on-screen
source `src`. Everything else is generated (run from `ytb/`):

```bash
python3 yt-world-3d/tools/tts_beats.py <ep>                    # voice/<hash>.mp3 + .srt per beat (skips existing)
python3 yt-world-3d/tools/build_timeline.py <ep>               # work/timeline.json, voice_full.wav, voice_full.srt
_setup/venv/bin/python yt-world-3d/tools/make_audio.py <ep>    # procedural music.wav + sfx.wav (numpy)
# mix (see the episode's work/ for the exact ffmpeg line): voice -16 LUFS, music -22 + ducking, master -14 LUFS
bash yt-world-3d/tools/render_episode.sh <ep>                  # chapters -> render/episode.mp4 (+ .srt)
```

`engine/web/episode.js` renders any frame of the timeline deterministically. Environments: data **studio**, **store**
(4 aisles, 2,112 instanced products that can drain, red line, scoreboard, door), **apartment** (You's home), store
**exterior**, **runway** + jet. Beat types: `title stat columns equation receipt bars split taxstack car counter quote
prob cards lessons symbol(scale|tickets|stairs|notebook|hourglass|team) store exterior map you jet`. Studio beats are
auto-framed to their content; every beat gets 1 shot per ~6 s with dolly/orbit/crane/truck moves, a short dip at cuts,
and a HUD (chapter tag, source line, progress bar). Measured on an M1: ~0.023 s/frame, a 27-min episode renders in ~20 min.

## AI-video pipeline (current, from 2026-11-30)

The 3D three.js look was dropped. Episodes are now 2D illustration: AI clips (G-Labs Studio webhook, Meta Muse) for story
moments, code-drawn charts/receipts/forms for every number, and briefly shown real images with on-screen credits.

| Piece | File |
| --- | --- |
| G-Labs client (key read from the app config, never printed; Muse refs sent as base64; retries connection drops) | `tools/glabs.py` |
| Styles (look prompt, palette, font, style example) | `styles/doodle.json` (Challenge Math), `styles/clay.json` (Would You Last?) |
| Locked character sheets per style | `assets/style_refs/<style>/`, made by `tools/style_refs.py` |
| Code scenes (marker-doodle: chapter, big, tag, receipt, formula, bars, checklist, fork, scale, people, lines, stamp, quote, tally, stairs, years, split, image, archival, pause, usmap) | `tools/doodle_scenes.py` |
| Generate all AI shots of an episode (keyframe -> clip, idempotent) | `tools/ai_shots.py <ep> <style>` |
| Render code shots, assemble video, final mix + burned subtitles | `tools/episode_shots.py <ep> code / video / final` |

An episode holds `shots.py` -> `shots.json`: per beat a list of shots (`ai` / `code` / `file`) with weights that split the
beat's voice window. Rules: Muse prompts say "no text"; numbers only appear in code scenes, once, when the voice says them;
no music bed, almost no SFX, burned subtitles, no channel name on screen. Run Python with `-I` (stray files in the working
folder can shadow stdlib modules).

```bash
python3 yt-world-3d/tools/ai_shots.py mathchallenge/01-grocery-store-1m doodle
_setup/venv/bin/python -I yt-world-3d/tools/episode_shots.py mathchallenge/01-grocery-store-1m code
_setup/venv/bin/python -I yt-world-3d/tools/episode_shots.py mathchallenge/01-grocery-store-1m video
_setup/venv/bin/python -I yt-world-3d/tools/episode_shots.py mathchallenge/01-grocery-store-1m final
```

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
