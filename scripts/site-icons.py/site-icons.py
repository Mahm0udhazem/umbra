"""Generate the site's tab and app icons from the same mark the page uses.

Reads site/assets/logo.png and writes, next to it:
  favicon.ico            16, 32 and 48 px, for browsers that still ask for it
  icon-32.png            the tab icon most browsers pick
  icon-180.png           apple-touch-icon
  icon-512.png           manifest icon
  icon-512-maskable.png  manifest icon with the padding Android wants

The mark is drawn on a black plate, so the plate is keyed out by luminance:
the glow survives as a soft alpha edge and the tab icon sits on any colour.
Run from the repository root: python3 scripts/site-icons.py
"""
import os
from PIL import Image

SRC = os.path.join('site', 'assets', 'logo.png')
OUT = os.path.join('site', 'assets')


def keyed(path):
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    src = im.load()
    out = Image.new('RGBA', (w, h))
    dst = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            lum = max(r, g, b)
            alpha = int(max(0, min(255, (lum - 10) * 1.35)))
            dst[x, y] = (r, g, b, alpha)
    return out


def main():
    mark = keyed(SRC)
    side = max(mark.size)
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.paste(mark, ((side - mark.size[0]) // 2, (side - mark.size[1]) // 2), mark)

    square.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'icon-512.png'))
    square.resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, 'icon-180.png'))
    square.resize((32, 32), Image.LANCZOS).save(os.path.join(OUT, 'icon-32.png'))

    ico = square.resize((256, 256), Image.LANCZOS)
    ico.save(os.path.join(OUT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])

    # Maskable: Android crops to a circle, so the mark keeps a safe margin.
    plate = Image.new('RGBA', (512, 512), (11, 12, 11, 255))
    inner = square.resize((360, 360), Image.LANCZOS)
    plate.paste(inner, (76, 76), inner)
    plate.save(os.path.join(OUT, 'icon-512-maskable.png'))

    for name in ('favicon.ico', 'icon-32.png', 'icon-180.png', 'icon-512.png', 'icon-512-maskable.png'):
        p = os.path.join(OUT, name)
        print(name, os.path.getsize(p), 'bytes')


if __name__ == '__main__':
    main()
