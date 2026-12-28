#!/usr/bin/env python3
"""Build a relative playlist for owner-added files already present under music/.
No downloading, synthesis, copying from the private build, or reencoding."""
import argparse
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import quote

EXTENSIONS = {'.mp3','.ogg','.oga','.wav','.m4a','.aac','.flac','.opus','.webm','.mp4'}
DEFAULT_GAIN = 0.4

def calculate_gain(path, ffmpeg):
    if not ffmpeg: return DEFAULT_GAIN
    try:
        p = subprocess.run([ffmpeg,'-nostdin','-hide_banner','-nostats','-i',str(path),'-vn',
                            '-af','loudnorm=I=-15:TP=-1:LRA=11:print_format=json','-f','null','-'],
                           stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,text=True,timeout=240)
        matches = re.findall(r'\{[^{}]*"input_i"[^{}]*\}',p.stderr)
        if p.returncode or not matches: return DEFAULT_GAIN
        data = json.loads(matches[-1])
        loudness = float(data['input_i']); peak = float(data['input_tp'])
        if not math.isfinite(loudness) or not math.isfinite(peak): return DEFAULT_GAIN
        return round(min(1.0,10**(min(-15-loudness, -1-peak, 0)/20)),6)
    except (OSError,ValueError,KeyError,subprocess.TimeoutExpired):
        return DEFAULT_GAIN

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site_dir', type=Path, help='Root of public static site')
    parser.add_argument('--normalize',action='store_true',help='Measure track loudness with a locally-installed ffmpeg; files stay byte-identical')
    args=parser.parse_args()
    base=args.site_dir.resolve()/'music';base.mkdir(parents=True,exist_ok=True)
    if base.is_symlink(): raise SystemExit('Refusing symlinked music directory')
    ffmpeg=shutil.which('ffmpeg') if args.normalize else None
    tracks=[]
    for p in sorted(base.rglob('*'),key=lambda p:p.as_posix().casefold()):
        if not p.is_file() or p.is_symlink() or p.suffix.lower() not in EXTENSIONS: continue
        rel=p.relative_to(base)
        if any(part.startswith('.') for part in rel.parts): continue
        if any((base.joinpath(*rel.parts[:i])).is_symlink() for i in range(1,len(rel.parts))): continue
        tracks.append({'name':p.stem,'file':quote(rel.as_posix(),safe='/'),'gain':calculate_gain(p,ffmpeg)})
    output=base/'playlist.json'
    if output.is_symlink(): raise SystemExit('Refusing symlinked playlist.json')
    output.write_text(json.dumps({'version':1,'tracks':tracks},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f'Generated {len(tracks)} track(s) in {output}')
if __name__=='__main__':main()
