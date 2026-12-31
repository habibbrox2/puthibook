#!/usr/bin/env python3
"""Version helpers for the Rust-only PuthiBook production release.

Pure standard library; replaces the retired Node/npm version bumping in
.github/workflows/production-release.yml.
"""

import argparse
import re
import sys
from pathlib import Path


def read_text(path):
    return sys.stdin.read() if path == "-" else Path(path).read_text(encoding="utf-8")


def cargo_version(text):
    match = re.search(r"(?ms)^\[workspace\.package\]\s*$(.*?)(?=^\[)", text)
    if not match:
        raise SystemExit("::error::Cargo.toml has no [workspace.package] section")
    version_match = re.search(r'(?m)^version\s*=\s*"([^"]+)"\s*$', match.group(1))
    if not version_match:
        raise SystemExit("::error::Cargo.toml [workspace.package] has no version")
    return version_match.group(1), match, version_match


def next_version(base, bump):
    parts = base.split(".")
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        raise SystemExit("::error::Invalid base version: " + base)
    major, minor, patch = (int(part) for part in parts)
    if bump == "major":
        major, minor, patch = major + 1, 0, 0
    elif bump == "minor":
        minor, patch = minor + 1, 0
    elif bump == "patch":
        patch += 1
    else:
        raise SystemExit("::error::Unknown bump type: " + bump)
    return f"{major}.{minor}.{patch}"


def android_code(version):
    match = re.fullmatch(
        r"(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?", version
    )
    if not match:
        raise SystemExit("::error::Invalid Android version: " + version)
    major, minor, patch = (int(match.group(i)) for i in (1, 2, 3))
    suffix = match.group(4) or ""
    pre_match = re.search(r"(?:^|\.)(\d+)$", suffix) if suffix else None
    pre = int(pre_match.group(1)) if pre_match else 99
    if minor >= 100 or patch >= 100 or (suffix and not 1 <= pre <= 98):
        raise SystemExit("::error::Unsupported Android version: " + version)
    return str(((major * 100 + minor) * 100 + patch) * 100 + pre)


def bump_cargo(version):
    cargo_path = Path("Cargo.toml")
    text = cargo_path.read_text(encoding="utf-8")
    old, match, version_match = cargo_version(text)
    updated_block = (
        match.group(1)[: version_match.start()]
        + f'version = "{version}"'
        + match.group(1)[version_match.end() :]
    )
    text = text[: match.start(1)] + updated_block + text[match.end(1) :]

    # Internal path dependencies in [workspace.dependencies] pin an explicit
    # version requirement equal to the workspace version. Bump them together,
    # or cargo refuses the release version ("failed to select a version").
    lines = text.splitlines(keepends=True)
    old_requirement = f'version = "{old}"'
    new_requirement = f'version = "{version}"'
    dep_updates = 0
    for index, line in enumerate(lines):
        if 'path = "crates/' in line and old_requirement in line:
            lines[index] = line.replace(old_requirement, new_requirement, 1)
            dep_updates += 1
    leftover = [
        line.strip()
        for line in lines
        if 'path = "crates/' in line
        and re.search(r'version\s*=\s*"[^"]+"', line)
        and new_requirement not in line
    ]
    if dep_updates == 0 or leftover:
        raise SystemExit(
            "::error::Cargo.toml internal path dependency versions did not align to "
            + version
            + (": " + "; ".join(leftover) if leftover else "")
        )
    cargo_path.write_text("".join(lines), encoding="utf-8")

    lock_path = Path("Cargo.lock")
    lock = lock_path.read_text(encoding="utf-8")
    parts = re.split(r"(?=\n\[\[package\]\]\n)", lock)
    updated = 0
    out = []
    for part in parts:
        if part.startswith("\n[[package]]\n") and 'source = "' not in part:
            part, count = re.subn(
                r'(?m)^version = "' + re.escape(old) + r'"$',
                f'version = "{version}"',
                part,
                count=1,
            )
            updated += count
        out.append(part)
    lock_path.write_text("".join(out), encoding="utf-8")
    if updated == 0:
        raise SystemExit("::error::Cargo.lock has no workspace packages at the old version " + old)
    print(f"Cargo workspace version {old} -> {version} ({dep_updates} path dependencies, {updated} lockfile entries)")


def write_android(version):
    path = Path("android/android/gradle.properties")
    if not path.is_file():
        raise SystemExit("::error::Missing android/android/gradle.properties")
    code = android_code(version)
    text = path.read_text(encoding="utf-8")
    text, count_v = re.subn(
        r"(?m)^pdfcraft\.version=.*$", f"pdfcraft.version={version}", text, count=1
    )
    text, count_c = re.subn(
        r"(?m)^pdfcraft\.versionCode=.*$",
        f"pdfcraft.versionCode={code}",
        text,
        count=1,
    )
    if count_v != 1 or count_c != 1:
        raise SystemExit("::error::android/android/gradle.properties has no version/versionCode lines")
    path.write_text(text, encoding="utf-8")
    print(f"Android version {version} (versionCode {code})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    get = sub.add_parser("get")
    get.add_argument("path", help="Cargo.toml path, or '-' to read stdin")
    nxt = sub.add_parser("next")
    nxt.add_argument("base")
    nxt.add_argument("bump", choices=["major", "minor", "patch"])
    code = sub.add_parser("android-code")
    code.add_argument("version")
    bump = sub.add_parser("bump")
    bump.add_argument("version")
    android = sub.add_parser("write-android")
    android.add_argument("version")
    args = parser.parse_args()

    if args.command == "get":
        print(cargo_version(read_text(args.path))[0])
    elif args.command == "next":
        print(next_version(args.base, args.bump))
    elif args.command == "android-code":
        print(android_code(args.version))
    elif args.command == "bump":
        bump_cargo(args.version)
    elif args.command == "write-android":
        write_android(args.version)


if __name__ == "__main__":
    main()
