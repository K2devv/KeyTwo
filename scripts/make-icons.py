"""Draws the PWA icons in public/icons/ from the same geometry as public/favicon.svg.

Run with: python scripts/make-icons.py   (needs Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw

GREEN = (47, 125, 50, 255)
INK = (232, 245, 233, 255)
OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
SS = 4  # supersampling for smooth edges


def draw(size: int, *, rounded: bool, content_scale: float) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=big * 14 / 64, fill=GREEN)
    else:
        d.rectangle([0, 0, big, big], fill=GREEN)

    # The favicon is drawn on a 64-unit grid; scale and centre it.
    unit = big * content_scale / 64
    off = (big - 64 * unit) / 2

    def p(x: float, y: float) -> tuple[float, float]:
        return off + x * unit, off + y * unit

    w = 6 * unit
    cx, cy = p(24, 32)
    r = 10 * unit
    d.ellipse([cx - r - w / 2, cy - r - w / 2, cx + r + w / 2, cy + r + w / 2], outline=INK, width=round(w))

    def line(x1: float, y1: float, x2: float, y2: float) -> None:
        # Axis-aligned stroke with round caps, drawn as one rounded rectangle so joints stay clean.
        (ax, ay), (bx, by) = p(x1, y1), p(x2, y2)
        d.rounded_rectangle([min(ax, bx) - w / 2, min(ay, by) - w / 2, max(ax, bx) + w / 2, max(ay, by) + w / 2], radius=w / 2, fill=INK)

    line(34, 32, 56, 32)
    line(48, 32, 48, 41)
    line(56, 32, 56, 38)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192, rounded=True, content_scale=1).save(OUT / "icon-192.png")
    draw(512, rounded=True, content_scale=1).save(OUT / "icon-512.png")
    # Maskable icons must keep the logo inside the central 80% "safe zone".
    draw(512, rounded=False, content_scale=0.72).save(OUT / "icon-maskable-512.png")
    # iOS rounds the corners itself.
    draw(180, rounded=False, content_scale=0.86).save(OUT / "apple-touch-icon.png")
    print(f"Wrote icons to {OUT}")


if __name__ == "__main__":
    main()
