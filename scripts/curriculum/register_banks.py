"""Regenerate the question-bank index after adding a bank.

The app no longer imports the bank files into one JavaScript bundle: the banks
are served as static files under `public/data/questions/` and described by
`src/data/questions/manifest.json` (see `scripts/build-question-index.ts`). That
is what keeps opening one lesson from downloading all 39 MB.

This script stays as the entry point the curriculum pipeline calls, and it now
runs that generator, so `python3 scripts/curriculum/register_banks.py` still
does the right thing after a bank is added.

    python3 scripts/curriculum/register_banks.py            # rebuild the index
    python3 scripts/curriculum/register_banks.py --check    # fail if it is stale
"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GENERATOR = os.path.join(ROOT, 'scripts', 'build-question-index.ts')


def main():
    command = ['npx', 'tsx', GENERATOR] + [arg for arg in sys.argv[1:] if arg in ('--check',)]
    result = subprocess.run(command, cwd=ROOT)
    sys.exit(result.returncode)


if __name__ == '__main__':
    main()
