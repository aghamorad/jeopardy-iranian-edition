import importlib.util, tempfile,sys, unittest,subprocess
from pathlib import Path
spec=importlib.util.spec_from_file_location('ship',Path(__file__).resolve().parents[1]/'Tools'/'ship_guard.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Checks(unittest.TestCase):
 def setUp(self):
    tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);self.old=m.ROOT;self.addCleanup(setattr,m,'ROOT',self.old);self.r=m.ROOT=Path(tmp.name)
    subprocess.run(['git','init','-q',self.r],check=True);self.web=self.r/'Web';self.web.mkdir();(self.web/'index').write_bytes(b'old');subprocess.run(['git','-C',self.r,'add','Web/index'],check=True);self.dest=self.r/'game'
 def test_exact(self):m.stage(self.dest);m.compare(self.dest)
 def test_private_extra_fails(self):
    (self.web/'personal-note.txt').touch()
    with self.assertRaises(ValueError): m.stage(self.dest)
    self.assertFalse(self.dest.exists())
 def test_same_size_not_enough(self):
    m.stage(self.dest);(self.dest/'index').write_bytes(b'new')
    with self.assertRaises(ValueError):m.compare(self.dest)
 def test_links_refused(self):
    (self.web/'index').unlink();(self.web/'index').symlink_to(self.r/'other')
    with self.assertRaises(ValueError):m.stage(self.dest)
 def test_existing_stage_survives(self):
    self.dest.mkdir();(self.dest/'index').write_bytes(b'keep')
    with self.assertRaises(FileExistsError):m.stage(self.dest)
    self.assertEqual((self.dest/'index').read_bytes(),b'keep')
 @unittest.skipUnless(sys.platform=='darwin','macOS packaging only')
 def test_exclusive_publication(self):
    old=self.r/'reviewed';new=self.r/'candidate';old.mkdir();new.mkdir();(old/'marker').write_bytes(b'old');(new/'marker').write_bytes(b'new')
    with self.assertRaises(FileExistsError):m.publish(new,old)
    self.assertEqual((old/'marker').read_bytes(),b'old');m.publish(new,self.dest);self.assertEqual((self.dest/'marker').read_bytes(),b'new')
if __name__=='__main__':unittest.main()
