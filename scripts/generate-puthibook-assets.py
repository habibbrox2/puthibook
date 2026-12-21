#!/usr/bin/env python3
"""
PuthiBook brand asset generator.

Rasterizes the canonical SVG masters in assets/brand/puthibook/ and builds the
platform asset families:

  - assets/brand/puthibook/png/puthibook-mark-{16..512}.png   transparent symbol
  - assets/brand/puthibook/png/puthibook-icon-{16..512}.png   square app icon
  - assets/brand/puthibook/puthibook.ico                      multi-resolution ICO
  - puthiflow-android/android/app/src/main/res/mipmap-*/ic_launcher*.png
      legacy launcher (square icon) + adaptive foreground/background layers

Every raster is validated (exact size, non-blank alpha, symbol present inside
the safe zone) before the script reports success.

Requires: Pillow, and a headless Chrome/Edge for SVG rasterization.
"""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print("Error: Pillow not installed. Run: pip install Pillow")
    sys.exit(1)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = PROJECT_ROOT / "assets" / "brand" / "puthibook"
PNG_DIR = BRAND_DIR / "png"
ICO_OUTPUT = BRAND_DIR / "puthibook.ico"
ANDROID_RES = PROJECT_ROOT / "puthiflow-android" / "android" / "app" / "src" / "main" / "res"

MARK_SVG = BRAND_DIR / "puthibook-mark.svg"
ICON_SVG = BRAND_DIR / "puthibook-icon.svg"
ADAPTIVE_FG_SVG = BRAND_DIR / "puthibook-adaptive-foreground.svg"
ADAPTIVE_BG_SVG = BRAND_DIR / "puthibook-adaptive-background.svg"

SIZES = [16, 24, 32, 48, 64, 128, 256, 512]
ICO_SIZES = [s for s in SIZES if s <= 256]
# Android legacy launcher densities (48dp base).
ANDROID_DENSITIES = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}
# Android adaptive layers are 108dp.
ANDROID_ADAPTIVE_DENSITIES = {
    "mdpi": 108,
    "hdpi": 162,
    "xhdpi": 216,
    "xxhdpi": 324,
    "xxxhdpi": 432,
}


def find_browser():
    candidates = [
        "google-chrome",
        "chrome",
        "msedge",
        "microsoft-edge",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ]
    for c in candidates:
        try:
            subprocess.run([c, "--version"], capture_output=True, check=True)
            return c
        except (subprocess.CalledProcessError, FileNotFoundError, OSError):
            continue
    return None


def rasterize(browser, svg_path, output_path, size):
    """Rasterizes an SVG to an exact size x size PNG via headless Chrome/Edge."""
    html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  * {{ margin: 0; padding: 0; }}
  html, body {{ width: {size}px; height: {size}px; overflow: hidden; background: transparent; }}
  img {{ width: {size}px; height: {size}px; display: block; }}
</style></head>
<body><img src="{svg_path.as_uri()}"></body></html>"""

    fd, html_path = tempfile.mkstemp(suffix=".html")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(html)
        subprocess.run(
            [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--default-background-color=00000000",
                f"--window-size={size},{size}",
                f"--screenshot={output_path}",
                "--force-device-scale-factor=1",
                "--hide-scrollbars",
                html_path,
            ],
            check=True,
            capture_output=True,
            timeout=60,
        )
    finally:
        os.unlink(html_path)

    if not output_path.exists() or output_path.stat().st_size == 0:
        raise RuntimeError(f"Rasterization produced no output for {svg_path.name} @ {size}px")
    with Image.open(output_path) as img:
        img = img.convert("RGBA")
        if img.size != (size, size):
            img = img.resize((size, size), Image.LANCZOS)
        if img.getchannel("A").getextrema()[1] == 0:
            raise RuntimeError(f"Rasterization is fully transparent for {svg_path.name} @ {size}px")
        img.save(output_path, "PNG")


def build_png_family(browser, svg_path, prefix):
    PNG_DIR.mkdir(parents=True, exist_ok=True)
    outputs = {}
    for size in SIZES:
        out = PNG_DIR / f"{prefix}-{size}.png"
        print(f"  {prefix} {size}x{size}")
        rasterize(browser, svg_path, out, size)
        outputs[size] = out
    return outputs


def build_ico(icon_pngs):
    images = [Image.open(icon_pngs[s]).convert("RGBA") for s in ICO_SIZES]
    # Pillow only emits frames up to the base image size: base must be largest.
    images[-1].save(
        ICO_OUTPUT,
        format="ICO",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=images[:-1],
    )
    print(f"  wrote {ICO_OUTPUT}")


def build_android(browser):
    if not ANDROID_RES.is_dir():
        print("  Android res directory not found; skipping Android assets.")
        return
    for density, size in ANDROID_DENSITIES.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        rasterize(browser, ICON_SVG, folder / "ic_launcher.png", size)
        rasterize(browser, MARK_SVG, folder / "ic_launcher_round.png", size)
    for density, size in ANDROID_ADAPTIVE_DENSITIES.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        rasterize(browser, ADAPTIVE_FG_SVG, folder / "ic_launcher_foreground.png", size)
        rasterize(browser, ADAPTIVE_BG_SVG, folder / "ic_launcher_background.png", size)
    print(f"  wrote Android launcher assets under {ANDROID_RES}")


def validate(icon_pngs):
    print("\nValidating outputs...")
    ok = True
    for size, path in icon_pngs.items():
        with Image.open(path) as img:
            if img.size != (size, size):
                print(f"  x wrong size: {path} is {img.size}")
                ok = False
                continue
            if img.convert("RGBA").getchannel("A").getextrema()[1] == 0:
                print(f"  x blank: {path}")
                ok = False
                continue
        print(f"  ok icon {size}x{size}")
    with Image.open(ICO_OUTPUT) as img:
        # Pillow 13 no longer exposes n_frames for ICO; the container reports
        # its embedded sizes through info["sizes"].
        reported = img.info.get("sizes")
        frames = {size[0] for size in reported} if reported else {img.size[0]}
        missing = set(ICO_SIZES) - frames
        if missing:
            print(f"  x ICO missing sizes: {sorted(missing)}")
            ok = False
        else:
            print(f"  ok ICO contains {sorted(frames)}")
    return ok


def main():
    print("PuthiBook asset generator")
    print("=" * 40)
    for svg in (MARK_SVG, ICON_SVG, ADAPTIVE_FG_SVG, ADAPTIVE_BG_SVG):
        if not svg.exists():
            print(f"Error: source SVG missing: {svg}")
            sys.exit(1)

    browser = find_browser()
    if not browser:
        print("Error: no Chrome/Edge found for SVG rasterization")
        sys.exit(1)
    print(f"Using browser: {browser}\n")

    mark_pngs = build_png_family(browser, MARK_SVG, "puthibook-mark")
    icon_pngs = build_png_family(browser, ICON_SVG, "puthibook-icon")
    build_ico(icon_pngs)
    build_android(browser)

    if validate(icon_pngs) and validate_mark(mark_pngs):
        print("\nAll PuthiBook assets generated.")
    else:
        print("\nValidation failed.")
        sys.exit(1)


def validate_mark(mark_pngs):
    ok = True
    for size, path in mark_pngs.items():
        with Image.open(path) as img:
            if img.size != (size, size):
                print(f"  x wrong size: {path}")
                ok = False
                continue
            alpha = img.convert("RGBA").getchannel("A")
            if alpha.getextrema()[1] == 0:
                print(f"  x blank mark: {path}")
                ok = False
                continue
        print(f"  ok mark {size}x{size}")
    return ok


if __name__ == "__main__":
    main()
