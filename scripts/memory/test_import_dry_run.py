import importlib.util
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent.parent / 'memory-import-dry-run.py'
spec = importlib.util.spec_from_file_location('memory_import_dry_run', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class DryRunInventoryTests(unittest.TestCase):
    def test_stable_file_provenance_and_exact_duplicate_flags(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'one.md').write_text('private transcript text', encoding='utf-8')
            (root / 'two.md').write_text('private transcript text', encoding='utf-8')
            (root / 'different.md').write_text('different', encoding='utf-8')
            report = module.inventory(root)
        self.assertEqual(report['mode'], 'dry-run-inventory-only')
        self.assertEqual(report['files_examined'], 3)
        self.assertEqual(report['exact_duplicate_groups'], 1)
        self.assertEqual(report['duplicate_candidates'], 2)
        self.assertEqual(report['claims_extracted'], 0)
        self.assertEqual(report['database_writes'], 0)
        self.assertEqual(report['files'][0]['source_key'], 'archive-file:different.md')
        self.assertNotIn('private transcript text', str(report))

    def test_empty_directory_is_safe(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = module.inventory(Path(tmp))
        self.assertEqual(report['files_examined'], 0)
        self.assertEqual(report['exact_duplicate_groups'], 0)


if __name__ == '__main__':
    unittest.main()
