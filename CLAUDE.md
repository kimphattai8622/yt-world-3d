# yt-world-3d — rules for Claude

- Read README.md first. Characters are JSON configs in `characters/`; build them with `tools/build_character.py`.
- The base "You" (`characters/you.json`) is approved by the user. Never change its face, body, skin or hair without asking.
- Variants (Spender red, Saver green, Hustler blue) must `extend` you.json and differ only in clothes tint, pose and expression.
- Only CC0 assets unless the user approves CC-BY (then credit in the video description).
- After adding a character, set or asset: render a preview into `renders/`, update README tables, commit.
- Reply to the user in Vietnamese (anh/em).
