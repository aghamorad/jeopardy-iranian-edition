#!/usr/bin/env python3
"""Verify shipped play rows retain citations, not private editorial evidence."""
import json
from pathlib import Path
import unittest
import render_bank as r

class PlayProjection(unittest.TestCase):
    def test_synthetic_archive_only_fields_omitted(self):
        fixture = {'id':'fixture', 'supporting_passage':'PRIVATE_EVIDENCE_MARKER',
                   'distractor_rationales':['PRIVATE_RATIONALE_MARKER'],
                   'author':'Example Author', 'book_title':'Example Book', 'page':42,
                   'canonical_answer':'Answer', 'clue_text':'Question',
                   'host_reactions':{'correct_generic':'Right', 'wrong_generic':'Wrong'}}
        rendered = r.render([fixture], 'CLUES')
        self.assertNotIn('PRIVATE_EVIDENCE_MARKER', rendered)
        self.assertNotIn('PRIVATE_RATIONALE_MARKER', rendered)
        row = json.loads(rendered.split('=', 1)[1].rstrip(';\n'))[0]
        self.assertEqual((row['author'], row['book'], row['page']), ('Example Author','Example Book',42))
        self.assertEqual((row['answer'],row['clue']),('Answer','Question'))
    def test_actual_banks_keep_all_public_fields(self):
        for archive, play, name in r.JOBS:
            with self.subTest(play=play):
                rows = r.archive_rows(Path(r.ROOT)/archive)
                data = json.loads((Path(r.ROOT)/play).read_text().split('=',1)[1].rstrip(';\n'))
                self.assertEqual(len(rows), len(data))
                expected = [{k:r.pick(row,v) for k,v in r.FIELDS if k != 'passage'} for row in rows]
                self.assertTrue(all(a == b for a,b in zip(data,expected)), "public projection includes unexpected fields or altered content")
                self.assertEqual(len(set(x['id'] for x in data)), len(data))

if __name__ == '__main__':
    unittest.main()
