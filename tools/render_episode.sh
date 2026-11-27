#!/usr/bin/env bash
# Render a whole episode chapter by chapter, then mux with the final audio.
#   bash yt-world-3d/tools/render_episode.sh mathchallenge/01-grocery-store-1m   (run from ytb/)
set -e
EP="$1"; OUT="$EP/render"; mkdir -p "$OUT"
RANGES=$(python3 -c "
import json;t=json.load(open('$EP/work/timeline.json'));fps=t['fps'];last=int(t['total']*fps)-1
st={}
for b in t['beats']: st.setdefault(b['ch'], int(b['t0']*fps))
ks=sorted(st)
for j,k in enumerate(ks): print(k, st[k], (st[ks[j+1]]-1) if j+1<len(ks) else last)")
: > "$OUT/list.txt"
while read CH A Z; do
  SEG="$OUT/ch$CH.mp4"
  if [ ! -s "$SEG" ]; then node yt-world-3d/engine/render_video.mjs --root . --page yt-world-3d/engine/web/episode.html --tl "$EP/work/timeline.json" --from $A --to $Z --out "$SEG" 2>&1 | grep -v 404; fi
  echo "file '$(basename "$SEG")'" >> "$OUT/list.txt"
done <<< "$RANGES"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$OUT/list.txt" -c copy "$OUT/video_only.mp4"
ffmpeg -y -loglevel error -i "$OUT/video_only.mp4" -i "$EP/work/final_mix.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$OUT/episode.mp4"
cp "$EP/work/voice_full.srt" "$OUT/episode.en.srt"
echo "DONE $OUT/episode.mp4"
