"""Run Python checks on stdout, avoiding PowerShell 5 stderr error wrapping."""
from pathlib import Path
import sys
import unittest

suite = unittest.defaultTestLoader.discover(str(Path(__file__).resolve().parents[1] / 'tests'), pattern='test_*.py')
result = unittest.TextTestRunner(stream=sys.stdout, verbosity=1).run(suite)
raise SystemExit(0 if result.wasSuccessful() else 1)
