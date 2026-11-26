#!/usr/bin/env bash
# Render every character config: bash tools/render_all.sh [samples]
cd "$(dirname "$0")/.."
for c in characters/*.json; do python3 tools/build_character.py "$c" --samples "${1:-48}" 2>&1 | grep -E "WARN|DONE"; done
