#!/usr/bin/env python3
"""Validate the portable documentation vault and optionally produce a clean ZIP."""
from pathlib import Path
import argparse
import hashlib
import json
import re
import zipfile

HERE = Path(__file__).resolve().parent
VAULT = HERE / 'Rally Pickleball Vault'


def validate():
    notes = markdown_files()
    assert notes, 'Vault has no notes'
    stems = [p.stem for p in notes]
    assert len(stems) == len(set(stems)), 'Ambiguous duplicate note names'
    targets = {p.relative_to(VAULT).with_suffix('').as_posix() for p in notes}
    targets.update(stems)
    count = 0
    for note in notes:
        text = note.read_text()
        for target in re.findall(r'\[\[([^\]]+)\]\]', text):
            destination = target.split('|')[0].split('#')[0]
            assert destination in targets, f'{note.name}: missing link {destination}'
            count += 1
        assert '/home/will/' not in text, f'Machine-specific private path in {note.name}'
        assert '-----BEGIN ' not in text, f'Possible private key in {note.name}'
        assert not re.search(r'Bearer\s+[a-fA-F0-9]{24,}', text), f'Possible bearer token in {note.name}'
    config = json.loads((VAULT / '.obsidian' / 'app.json').read_text())
    assert isinstance(config, dict)
    for p in VAULT.rglob('*'):
        if not p.is_file():
            continue
        rel = p.relative_to(VAULT)
        assert not p.is_symlink(), f'Nonportable symlink: {rel}'
        if any(part.startswith('.') for part in rel.parts):
            # Obsidian creates workspace/config files after opening. They are private
            # runtime state, not submission content, and are excluded by files().
            continue
        assert p.suffix == '.md', f'Unexpected vault file: {rel}'
    print(f'PASS: {len(notes)} notes, {count} wiki links resolved, portable JSON config, basic secret/path checks')


def markdown_files():
    # Ignore Obsidian trash and all other private/hidden runtime directories.
    return sorted(p for p in VAULT.rglob('*.md')
                  if not any(part.startswith('.') for part in p.relative_to(VAULT).parts))


def files():
    return sorted([*markdown_files(), VAULT / '.obsidian' / 'app.json'])


def package():
    output = HERE / 'dist' / 'Rally-Pickleball-Handoff.zip'
    output.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as bundle:
        for p in files():
            bundle.write(p, (Path(VAULT.name) / p.relative_to(VAULT)).as_posix())
    with zipfile.ZipFile(output) as bundle:
        assert bundle.testzip() is None, 'Archive integrity check failed'
        assert len(bundle.namelist()) == len(files())
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    output.with_suffix('.zip.sha256').write_text(f'{digest}  {output.name}\n')
    print(f'PASS: archive integrity, {len(files())} files, no workspace/plugins/databases bundled')
    print(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--zip', action='store_true', help='Create handoff/dist ZIP and SHA-256 manifest')
    args = parser.parse_args()
    validate()
    if args.zip:
        package()
