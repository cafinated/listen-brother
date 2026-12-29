#!/bin/zsh
# Makes docs/listen-brother.mp4 from the app's real page and the app's own voices. Needs ffmpeg, and Listen Brother in Applications with Kokoro installed.
set -e
cd "${0:A:h}"; W=$(mktemp -d); LONG=57 FPS=30; mkdir $W/frames
"/Applications/Listen Brother.app/Contents/MacOS/TeachMe" --check js:$PWD/narration.js > $W/said.txt
python3 - $W <<'P'
import base64, json, re, sys
for name, wav in json.loads(re.search(r'JSON(\{.*\})', open(sys.argv[1] + '/said.txt').read())[1]).items(): open(f'{sys.argv[1]}/{name}.wav', 'wb').write(base64.b64decode(wav))
P
swiftc -O film.swift -o $W/film
N=$((LONG * FPS)); for i in 0 1 2 3; do $W/film $W/frames $((N * i / 4)) $((N * (i + 1) / 4 - 1)) $FPS & done; wait   # four cameras side by side
[[ $(ls $W/frames | wc -l) -eq $N ]] || { echo "Some frames are missing."; exit 1 }
# When each line starts. The recordings begin with 0.4 seconds of silence.
typeset -A AT=(pages 0.9 give 3.9 teach 9.9 lesson 13.5 theme 17.7 ai 22.7 voice 27.9 michael 31.2 code 39.7 help 45.0 end 51.2); IN=() MIX="" TAGS="" n=1
for name at in ${(kv)AT}; do IN+=(-i $W/$name.wav); MIX+="[$n]adelay=$(printf %.0f $(((at - 0.4) * 1000))):all=1[a$n];" TAGS+="[a$n]"; n=$((n + 1)); done
ffmpeg -v error -y -framerate $FPS -i $W/frames/%05d.jpg $IN -filter_complex "$MIX${TAGS}amix=inputs=${#AT}:normalize=0,loudnorm=I=-16:TP=-1.5,aresample=48000,apad[a]" -map 0:v -map "[a]" -t $LONG \
  -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 128k -movflags +faststart ../listen-brother.mp4
[[ -n $KEEP ]] && echo $W || rm -r $W
