"""Distribution guard for the standalone silent game (no third-party downloads)."""
import argparse,hashlib,json,re,stat,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
def main(web):
    media=re.compile(rb'data:(?:audio|video)/|;base64,[A-Za-z0-9/+]{10000}|-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|/(?:Users|Volumes)/',re.I)
    assets=json.loads((root/'Tools/visual-asset-sha256.json').read_text())
    seen=set()
    for f in web.rglob('*'):
        if f.is_symlink():raise ValueError('link: '+str(f))
        if f.is_dir():continue
        rel=f.relative_to(web).as_posix()
        if not stat.S_ISREG(f.stat().st_mode):raise ValueError('not regular: '+rel)
        if f.suffix not in {'.css','.js','.json','.html','.svg','.png','.jpg','.txt'}:raise ValueError('unexpected format: '+rel)
        if f.suffix in {'.png','.jpg'}:
            if hashlib.sha256(f.read_bytes()).hexdigest()!=assets.get(rel):raise ValueError('unreviewed or changed image: '+rel)
            seen.add(rel);continue
        data=f.read_bytes();data.decode('utf-8')
        if media.search(data):raise ValueError('embedded data or private marker in '+rel)
    if set(assets)!=seen:raise ValueError('missing known images')
    for f in (web/'data').glob('clues*.js'):
        text=f.read_text(); bank=json.loads(text[text.index('['):text.rindex(']')+1])
        if len(bank)!=6051:raise ValueError('incomplete bank '+f.name)
    s=(web/'app.js').read_text()
    if any(w in s for w in ['decodeAudioData','new AudioContext','new Audio(','createOscillator(','window.AudioContext',"createElement('audio')"]):raise ValueError('media playback backend present')
    if "media-src 'none'" not in (web/'index.html').read_text():raise ValueError('missing no-media policy')
    if '[{"src":"assets/' in (web/'data/boot_assets.js').read_text():raise ValueError('unexpected heavy boot manifest')
    print(f'PASS: known {len(assets)} visual bytesets; allowlisted, media-free Web tree; complete main banks')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('web',nargs='?',type=Path,default=root/'Web');main(p.parse_args().web)
