#!/usr/bin/env python3
"""Schreibt die Versionskennung des Spiels (vor jedem Veröffentlichen ausführen).

Erzeugt version.json (wird vom Spiel beim Start abgefragt) und src/version.js (die Kennung,
die im laufenden Spiel steckt). Beide enthalten Prüfsummen aller Spieldateien, damit bei einem
Update nur geänderte Dateien neu geladen werden.
"""
import hashlib
import json
import os
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INCLUDE_DIRS = ['src', 'vendor', 'icons']
INCLUDE_FILES = ['index.html', 'style.css', 'manifest.webmanifest']
SKIP = {'src/version.js'}


def files():
    out = []
    for f in INCLUDE_FILES:
        if os.path.exists(os.path.join(ROOT, f)):
            out.append(f)
    for d in INCLUDE_DIRS:
        for base, _, names in os.walk(os.path.join(ROOT, d)):
            for n in names:
                if n.endswith(('.js', '.png', '.css', '.html')):
                    rel = os.path.relpath(os.path.join(base, n), ROOT).replace(os.sep, '/')
                    if rel not in SKIP:
                        out.append(rel)
    return sorted(out)


def main():
    hashes = {}
    for f in files():
        with open(os.path.join(ROOT, f), 'rb') as fh:
            hashes[f] = hashlib.sha1(fh.read()).hexdigest()[:12]
    build = time.strftime('%Y%m%d-%H%M%S', time.gmtime())
    with open(os.path.join(ROOT, 'version.json'), 'w') as fh:
        json.dump({'version': build, 'files': hashes}, fh, indent=1, sort_keys=True)
        fh.write('\n')
    with open(os.path.join(ROOT, 'src', 'version.js'), 'w') as fh:
        fh.write('// Automatisch erzeugt von tools/stamp_version.py – nicht von Hand ändern.\n')
        fh.write(f"export const BUILD = '{build}';\n")
        fh.write('export const FILES = ' + json.dumps(hashes, indent=1, sort_keys=True) + ';\n')
    print('Version', build, 'mit', len(hashes), 'Dateien')


if __name__ == '__main__':
    main()
