#!/bin/zsh
# Makes docs/listen-brother.mp4, its captions and its pictures (poster, cover, preview) from the app's real page and the app's own voices. Needs ffmpeg, and Listen Brother in Applications with Kokoro installed.
set -e
cd "${0:A:h}"; W=$(mktemp -d); LONG=65 FPS=30; mkdir $W/frames
"/Applications/Listen Brother.app/Contents/MacOS/TeachMe" --check js:$PWD/narration.js > $W/said.txt
python3 - $W <<'P'
import base64, json, re, sys
for name, wav in json.loads(re.search(r'JSON(\{.*\})', open(sys.argv[1] + '/said.txt').read())[1]).items(): open(f'{sys.argv[1]}/{name}.wav', 'wb').write(base64.b64decode(wav))
P
swiftc -O film.swift -o $W/film
N=$((LONG * FPS)); for i in 0 1 2 3; do $W/film $W/frames $((N * i / 4)) $((N * (i + 1) / 4 - 1)) $FPS & done; wait   # four cameras side by side
[[ $(ls $W/frames | wc -l) -eq $N ]] || { echo "Some frames are missing."; exit 1 }
# When each line starts. The recordings begin with 0.4 seconds of silence.
typeset -A AT=(pages 0.9 give 3.6 modes 9.0 read 11.3 sum 16.5 teach 22.6 lesson 27.3 why 31.4 ask 35.0 quiz 39.6 screen 43.4 models 48.0 michael 50.7 open 54.6 end 59.2); IN=() MIX="" TAGS="" n=1
for name at in ${(kv)AT}; do IN+=(-i $W/$name.wav); MIX+="[$n]adelay=$(printf %.0f $(((at - 0.4) * 1000))):all=1[a$n];" TAGS+="[a$n]"; n=$((n + 1)); done
ffmpeg -v error -y -framerate $FPS -i $W/frames/%05d.jpg $IN -filter_complex "$MIX${TAGS}amix=inputs=${#AT}:normalize=0,loudnorm=I=-16:TP=-1.5,aresample=48000,apad[a]" -map 0:v -map "[a]" -t $LONG \
  -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 128k -movflags +faststart ../listen-brother.mp4
python3 - <<'P'   # the captions, from the same words and times
import re
said = {n: t for n, t in re.findall(r"\['(\w+)', \w+, (?:'|\")(.+?)(?:'|\")\],\n", open('narration.js').read())}
times = sorted((float(t), n) for n, t in re.findall(r'(\w+) ([\d.]+)', re.search(r'AT=\((.*?)\)', open('make.sh').read())[1]))
clock = lambda s: f'00:{int(s // 60):02}:{s % 60:06.3f}'
ends = [t for t, _ in times[1:]] + [times[-1][0] + 4]
open('../listen-brother.vtt', 'w').write('WEBVTT\n\n' + '\n\n'.join(f'{clock(t)} --> {clock(min(e - .05, t + 7))}\n{said[n]}' for (t, n), e in zip(times, ends)) + '\n')
P
# The pictures: a lesson for the player, the end for shared links, and each mode for GitHub's page.
sips -s formatOptions 82 $W/frames/$(printf %05d $((34 * FPS))).jpg --out ../poster.jpg > /dev/null
ffmpeg -v error -y -i $W/frames/$(printf %05d $((LONG * FPS - 1))).jpg -vf "crop=1920:960:0:60,scale=1280:640" -q:v 3 ../cover.jpg
ffmpeg -v error -y -i ../listen-brother.mp4 -vf "select='between(t,12.3,15.3)+between(t,17.4,21.4)+between(t,29.8,34.4)+between(t,36.2,39.2)',setpts=N/FRAME_RATE/TB,fps=12,scale=820:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" ../preview.gif
[[ -n $KEEP ]] && echo $W || rm -r $W
