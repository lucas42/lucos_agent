#!/usr/bin/env python3
"""
Adds ARG VERSION and ENV VERSION=$VERSION after the last FROM instruction
in a Dockerfile. Idempotent — skips if already present in the final stage.
"""
import sys

def add_version_to_dockerfile(filepath):
    with open(filepath, 'r') as f:
        content = f.read()

    lines = content.split('\n')

    # Find index of the last FROM line
    last_from_idx = -1
    for i, line in enumerate(lines):
        stripped = line.strip().upper()
        if stripped.startswith('FROM ') or stripped == 'FROM':
            last_from_idx = i

    if last_from_idx == -1:
        print(f"WARNING: No FROM found in {filepath}", file=sys.stderr)
        return False

    # Check in lines AFTER the last FROM for already-present directives
    after = lines[last_from_idx + 1:]

    has_arg = any(
        l.strip() == 'ARG VERSION' or l.strip().startswith('ARG VERSION=')
        for l in after
    )
    has_env = any(
        l.strip().startswith('ENV VERSION') and ('$VERSION' in l or '${VERSION}' in l)
        for l in after
    )

    if has_arg and has_env:
        print(f"SKIP {filepath}: both directives already present in final stage")
        return False

    insert = []
    if not has_arg:
        insert.append('ARG VERSION')
    if not has_env:
        insert.append('ENV VERSION=$VERSION')

    new_lines = lines[:last_from_idx + 1] + insert + lines[last_from_idx + 1:]

    with open(filepath, 'w') as f:
        f.write('\n'.join(new_lines))

    print(f"UPDATED {filepath}: added {', '.join(insert)}")
    return True


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: add_version_arg.py <dockerfile> [...]", file=sys.stderr)
        sys.exit(1)
    changed = False
    for path in sys.argv[1:]:
        if add_version_to_dockerfile(path):
            changed = True
    sys.exit(0 if changed else 2)
