#!/usr/bin/env bash
# Mix voice + sparse sfx (+ music bed only if work/music.wav exists and MUSIC=1) into work/final_mix.wav at -14 LUFS (run from ytb/).
set -e; W="$1/work"
if [ -n "$MUSIC" ] && [ -f "$W/music.wav" ]; then
  FC="[0:a]loudnorm=I=-16:TP=-2:LRA=11,aresample=48000,asplit=2[v][key];[1:a]loudnorm=I=-22:TP=-3,aresample=48000[m0];[m0][key]sidechaincompress=threshold=0.04:ratio=3:attack=30:release=500[m];[2:a]loudnorm=I=-26:TP=-4,aresample=48000[s];[v][m][s]amix=inputs=3:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[out]"
  ffmpeg -y -loglevel error -i "$W/voice_full.wav" -i "$W/music.wav" -i "$W/sfx.wav" -filter_complex "$FC" -map "[out]" -ac 2 "$W/final_audio.wav"
else
  FC="[0:a]loudnorm=I=-16:TP=-2:LRA=11,aresample=48000[v];[1:a]volume=-20dB,aresample=48000[s];[v][s]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[out]"
  ffmpeg -y -loglevel error -i "$W/voice_full.wav" -i "$W/sfx.wav" -filter_complex "$FC" -map "[out]" -ac 2 "$W/final_audio.wav"
fi
ffmpeg -y -loglevel error -i "$W/final_audio.wav" -af "volume=1.1dB,alimiter=limit=0.85:level=false" "$W/final_mix.wav"
ffmpeg -hide_banner -i "$W/final_mix.wav" -af ebur128=framelog=quiet -f null - 2>&1 | grep -E "^\s+I:" | head -1
