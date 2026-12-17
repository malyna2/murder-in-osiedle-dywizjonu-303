"""Generate the in-game sprites at 2x resolution.

The 1x pixel art from gen_prerenders.py is the drawing; here every sprite is upscaled 2x and then
refined at the finer grid: a thinner outline, light/shade bands inside big colour areas, eye highlights,
plus a few extra items (bandage, mandarin, ammo, airdrop crate). The engine draws one sprite texel as half a world unit.

Usage:  python tools/gen_sprites.py [out_dir]
"""
import os
import sys

from PIL import Image

sys.argv_backup = list(sys.argv)
here = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "..", "art", "sprites")
sys.argv = [sys.argv[0], os.path.join(here, "..", "art", "prerenders")]  # keep gen_prerenders from touching other dirs
sys.path.insert(0, here)
import gen_prerenders as g  # noqa: E402

T = g.T
C = g.C


def lighten(c, k):
    return tuple(min(255, int(v + (255 - v) * k)) for v in c[:3]) + (c[3],)


def darken(c, k):
    return tuple(int(v * (1 - k)) for v in c[:3]) + (c[3],)


def up2(img):
    return img.resize((img.width * 2, img.height * 2), Image.NEAREST)


def shade(img, strength=0.16):
    """Light the top rim and shade the bottom rim of every colour region (1 texel at 2x)."""
    src = img.copy()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            c = src.getpixel((x, y))
            if not c[3]:
                continue
            above = src.getpixel((x, y - 1)) if y > 0 else T
            below = src.getpixel((x, y + 1)) if y < h - 1 else T
            if above[3] and above[:3] != c[:3] and y % 2 == 0 and abs(sum(above[:3]) - sum(c[:3])) < 90:
                continue
            if below[:3] == c[:3] and above[:3] == c[:3]:
                continue
            if below[:3] != c[:3] and below[3] and y % 2 == 1:
                img.putpixel((x, y), darken(c, strength))
            elif above[:3] != c[:3] and y % 2 == 0:
                img.putpixel((x, y), lighten(c, strength))


def outline2(img, col=C["out"]):
    w, h = img.size
    res = Image.new("RGBA", (w + 2, h + 2), T)
    res.paste(img, (1, 1))
    src = res.copy()
    for y in range(h + 2):
        for x in range(w + 2):
            if src.getpixel((x, y))[3]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w + 2 and 0 <= ny < h + 2 and src.getpixel((nx, ny))[3]:
                    res.putpixel((x, y), col)
                    break
    return res


def px(img, x, y, col):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), col)


def rect(img, x, y, w, h, col):
    for yy in range(y, y + h):
        for xx in range(x, x + w):
            px(img, xx, yy, col)


def refine_char(img):
    """Eyes with a white and a highlight, cheeks, finer mouth: coordinates are 2x of the 16x22 grid."""
    for ex in (16, 22):
        rect(img, ex - 1, 14, 3, 4, (250, 250, 250, 255))
        rect(img, ex, 14, 2, 4, C["eye"])
        px(img, ex, 14, (250, 250, 250, 255))
    rect(img, 20, 20, 3, 1, darken(C["mouth"], 0.1))
    px(img, 14, 19, (236, 140, 130, 255))
    px(img, 25, 19, (236, 140, 130, 255))
    return img


def char(fn):
    im = up2(fn())
    refine_char(im)
    shade(im)
    return outline2(im)


def thing(fn):
    im = up2(fn())
    shade(im, 0.2)
    return outline2(im)


# ----- extra items (drawn directly on the 2x grid) -----
def item_bandage():
    im = Image.new("RGBA", (14, 10), T)
    rect(im, 0, 0, 14, 10, (244, 240, 224, 255))
    rect(im, 0, 0, 14, 2, (255, 255, 250, 255))
    rect(im, 0, 8, 14, 2, (206, 198, 180, 255))
    rect(im, 5, 2, 4, 6, C["red"])
    rect(im, 3, 4, 8, 2, C["red"])
    for x in (1, 12):
        px(im, x, 3, (206, 198, 180, 255)); px(im, x, 6, (206, 198, 180, 255))
    return outline2(im)


def item_mandarin():
    im = Image.new("RGBA", (12, 12), T)
    for y in range(12):
        for x in range(12):
            if (x - 5.5) ** 2 + (y - 6.5) ** 2 <= 25:
                px(im, x, y, (240, 138, 32, 255))
    for (x, y) in [(3, 4), (4, 3), (4, 4)]:
        px(im, x, y, (255, 190, 90, 255))
    for x in range(2, 10):
        px(im, x, 10, (208, 108, 20, 255))
    rect(im, 5, 0, 2, 2, (60, 120, 50, 255))
    rect(im, 7, 1, 3, 1, (60, 120, 50, 255))
    return outline2(im)


def item_ammo():
    im = Image.new("RGBA", (14, 12), T)
    rect(im, 0, 3, 14, 9, (200, 160, 48, 255))
    rect(im, 0, 3, 14, 2, (236, 200, 90, 255))
    rect(im, 0, 10, 14, 2, (150, 112, 30, 255))
    for x in (2, 6, 10):
        rect(im, x, 0, 2, 4, (210, 150, 90, 255))
        rect(im, x, 0, 2, 1, (240, 200, 150, 255))
    rect(im, 2, 7, 10, 2, (110, 72, 20, 255))
    return outline2(im)


def item_airdrop():
    im = Image.new("RGBA", (26, 26), T)
    rect(im, 12, 0, 2, 8, (230, 230, 230, 255))
    for r in range(8):
        rect(im, 3 + r, r, 20 - 2 * r, 1, (232, 69, 60, 255) if (r // 2) % 2 == 0 else (240, 240, 240, 255))
    rect(im, 4, 10, 18, 14, (150, 104, 56, 255))
    rect(im, 4, 10, 18, 2, (190, 140, 80, 255))
    rect(im, 4, 22, 18, 2, (100, 66, 34, 255))
    rect(im, 12, 10, 2, 14, (236, 190, 60, 255))
    rect(im, 4, 16, 18, 2, (236, 190, 60, 255))
    return outline2(im)


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = {
        "player_default": lambda: char(g.char_default),
        "player_santa": lambda: char(g.char_santa),
        "player_snowman": lambda: char(g.char_snowman),
        "player_gingerbread": lambda: char(g.char_ginger),
        "player_reindeer": lambda: char(g.char_reindeer),
        "pet_mini_reindeer": lambda: thing(g.mini_reindeer),
        "item_sledgehammer": lambda: thing(g.item_sledgehammer),
        "item_pistol": lambda: thing(g.item_pistol),
        "item_candy_cane": lambda: thing(g.item_candy_cane),
        "item_snowball": lambda: thing(g.item_snowball),
        "item_gift": lambda: thing(g.item_gift),
        "item_scrap": lambda: thing(g.item_scrap),
        "item_medkit": lambda: thing(g.item_medkit),
        "item_bandage": item_bandage,
        "item_mandarin": item_mandarin,
        "item_ammo": item_ammo,
        "item_airdrop": item_airdrop,
    }
    for name, fn in jobs.items():
        im = fn()
        im.save(os.path.join(OUT, name + ".png"))
        print("wrote", name, im.size)


if __name__ == "__main__":
    main()
