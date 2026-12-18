#!/usr/bin/env python3
"""
PuthiFlow Windows ICO Generator

Generates multi-resolution ICO from the canonical SVG mark.
Source: assets/brand/puthiflow-mark.svg
Outputs:
  - assets/brand/icon-pngs/puthiflow-icon-{16,24,32,48,64,128,256,512}.png
  - assets/brand/puthiflow.ico (multi-resolution)

Requires: Pillow, Google Chrome/Edge headless for SVG rasterization
"""

import os
import sys
import subprocess
import tempfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print("Error: Pillow not installed. Run: pip install Pillow")
    sys.exit(1)

# Configuration
PROJECT_ROOT = Path(__file__).parent
SVG_SOURCE = PROJECT_ROOT / "assets" / "brand" / "puthiflow-mark.svg"
PNG_DIR = PROJECT_ROOT / "assets" / "brand" / "icon-pngs"
ICO_OUTPUT = PROJECT_ROOT / "assets" / "brand" / "puthiflow.ico"

SIZES = [16, 24, 32, 48, 64, 128, 256, 512]
# The ICO container cannot represent dimensions above 256.
ICO_SIZES = [size for size in SIZES if size <= 256]

def find_chrome():
    """Find Chrome/Edge executable for headless rendering."""
    candidates = [
        "google-chrome",
        "chrome",
        "chromium",
        "chromium-browser",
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
        except (subprocess.CalledProcessError, FileNotFoundError):
            continue
    return None

def rasterize_svg(chrome_path, svg_path, output_path, size):
    """Rasterize SVG to PNG using headless Chrome."""
    # Create a minimal HTML wrapper for consistent rendering
    html_content = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * {{ margin: 0; padding: 0; }}
    html, body {{ width: {size}px; height: {size}px; overflow: hidden; }}
    svg {{ width: {size}px; height: {size}px; display: block; }}
  </style>
</head>
<body>
  <img src="{svg_path.as_uri()}" width="{size}" height="{size}" />
</body>
</html>"""

    with tempfile.NamedTemporaryFile(mode='w', suffix='.html', delete=False) as f:
        f.write(html_content)
        html_path = f.name

    try:
        cmd = [
            chrome_path,
            "--headless=new",
            "--disable-gpu",
            f"--window-size={size},{size}",
            f"--screenshot={output_path}",
            "--force-device-scale-factor=1",
            "--hide-scrollbars",
            html_path,
        ]
        subprocess.run(cmd, check=True, capture_output=True, timeout=30)

        # Verify the output
        if not output_path.exists() or output_path.stat().st_size == 0:
            raise RuntimeError("Screenshot produced empty file")

        # Verify non-blank
        with Image.open(output_path) as img:
            img = img.convert("RGBA")
            if img.size != (size, size):
                img = img.resize((size, size), Image.LANCZOS)
            # Check for non-transparent pixels
            alpha = img.getchannel('A')
            if alpha.getextrema()[1] == 0:
                raise RuntimeError(f"Output is blank (all transparent) for size {size}")
            # Trim and re-save if needed
            img.save(output_path, "PNG")

    finally:
        os.unlink(html_path)

def generate_pngs(chrome_path):
    """Generate all PNG sizes."""
    PNG_DIR.mkdir(parents=True, exist_ok=True)
    png_paths = {}

    for size in SIZES:
        output_path = PNG_DIR / f"puthiflow-icon-{size}.png"
        print(f"Generating {size}x{size}...")
        rasterize_svg(chrome_path, SVG_SOURCE, output_path, size)
        png_paths[size] = output_path

    return png_paths

def create_ico(png_paths):
    """Create multi-resolution ICO from PNGs."""
    images = []
    for size in ICO_SIZES:
        img = Image.open(png_paths[size]).convert("RGBA")
        images.append(img)

    # Save as ICO. Pillow only emits sizes up to the base image's size, so the
    # base must be the largest one; using the 16x16 image silently produced a
    # single-entry ICO.
    images[-1].save(
        ICO_OUTPUT,
        format="ICO",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=images[:-1]
    )
    print(f"Created {ICO_OUTPUT}")

def validate_outputs():
    """Validate all generated files."""
    print("\nValidating outputs...")

    # Check PNGs
    for size in SIZES:
        path = PNG_DIR / f"puthiflow-icon-{size}.png"
        if not path.exists():
            print(f"  ✗ Missing: {path}")
            return False
        with Image.open(path) as img:
            if img.size != (size, size):
                print(f"  ✗ Wrong size: {path} is {img.size}")
                return False
            alpha = img.getchannel('A')
            if alpha.getextrema()[1] == 0:
                print(f"  ✗ Blank image: {path}")
                return False
        print(f"  ✓ {size}x{size}")

    # Check ICO
    if not ICO_OUTPUT.exists():
        print(f"  ✗ Missing ICO: {ICO_OUTPUT}")
        return False
    with Image.open(ICO_OUTPUT) as img:
        ico_sizes = set()
        for frame in range(img.n_frames):
            img.seek(frame)
            ico_sizes.add(img.size)
        missing = set(ICO_SIZES) - {s[0] for s in ico_sizes}
        if missing:
            print(f"  ✗ ICO missing sizes: {missing}")
            return False
        print(f"  ✓ ICO contains: {sorted(ico_sizes)}")

    return True

def main():
    print("PuthiFlow ICO Generator")
    print("=" * 40)

    if not SVG_SOURCE.exists():
        print(f"Error: Source SVG not found at {SVG_SOURCE}")
        sys.exit(1)

    chrome = find_chrome()
    if not chrome:
        print("Error: Could not find Chrome/Edge for rasterization")
        print("Install Google Chrome or Microsoft Edge and ensure it's in PATH")
        sys.exit(1)

    print(f"Using browser: {chrome}")

    try:
        png_paths = generate_pngs(chrome)
        create_ico(png_paths)

        if validate_outputs():
            print("\n✓ All outputs generated successfully!")
            print(f"  PNGs: {PNG_DIR}")
            print(f"  ICO:  {ICO_OUTPUT}")
        else:
            print("\n✗ Validation failed")
            sys.exit(1)

    except Exception as e:
        print(f"\n✗ Error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()