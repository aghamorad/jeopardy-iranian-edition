"""Release-only file checks. Treat tracked regular Web assets as an allowlist."""
import argparse, ctypes, os, shutil, stat, subprocess, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def inventory(root):
    root=Path(root)
    if root.is_symlink() or not root.is_dir(): raise ValueError(f'not a real directory: {root.name}')
    found=set()
    for current, dirs, names in os.walk(root, followlinks=False, onerror=lambda e: (_ for _ in ()).throw(e)):
        for name in dirs + names:
            f=Path(current)/name
            if f.is_symlink(): raise ValueError('linked packaging input: '+name)
            if name in names and name!='.DS_Store':
                if not stat.S_ISREG(f.stat().st_mode): raise ValueError('not a regular input: '+name)
                found.add(f.relative_to(root))
    return found
def source():
    tracked={Path(os.fsdecode(f)).relative_to('Web') for f in subprocess.check_output(['git','-C',str(ROOT),'ls-files','-z','--','Web']).split(b'\0') if f}
    actual=inventory(ROOT/'Web')
    if not tracked or actual!=tracked: raise ValueError('Web file set differs from tracked release inventory (review untracked or missing files)')
    return tracked
def compare(d):
    expected=source()
    if expected!=inventory(d): raise ValueError('packaged Web file list differs')
    for f in expected:
        # Never a name, timestamp or size-only decision.
        with (ROOT/'Web'/f).open('rb') as a, (d/f).open('rb') as b:
            while True:
                x,y=a.read(1048576),b.read(1048576)
                if x!=y: raise ValueError('packaged bytes differ: '+str(f))
                if not x:break
def stage(d):
    files=source()
    d.mkdir(parents=True,exist_ok=False)
    for f in files:
        (d/f).parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/'Web'/f,d/f)
    compare(d)
def publish(staged,out):
    if sys.platform!='darwin': raise ValueError('exclusive publication requires the macOS packaging host')
    libc=ctypes.CDLL(None,use_errno=True)
    rename=libc.renamex_np;rename.argtypes=(ctypes.c_char_p,ctypes.c_char_p,ctypes.c_uint);rename.restype=ctypes.c_int
    if rename(os.fsencode(staged),os.fsencode(out),0x4): # RENAME_EXCL in sys/stdio.h
        e=ctypes.get_errno();raise OSError(e,os.strerror(e),str(out))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('action',choices=['check','stage','compare','publish']);p.add_argument('paths',nargs='*',type=Path);args=p.parse_args()
    try: {'check':source,'stage':stage,'compare':compare,'publish':publish}[args.action](*args.paths)
    except Exception as e:sys.exit(str(e))
