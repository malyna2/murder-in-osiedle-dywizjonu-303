"""Generate pixel-art concept prerenders for Murder in Osiedle Dywizjonu 303.

Everything is drawn procedurally at native (low) resolution and upscaled with
nearest-neighbour, so the output stays crisp pixel art.

Usage:  python tools/gen_prerenders.py [out_dir]
"""
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(__file__), "..", "art", "prerenders")
os.makedirs(OUT, exist_ok=True)

FONT_PATHS = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def font(size):
    for p in FONT_PATHS:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


# ---------------------------------------------------------------- palette ---
C = {
    "out": (24, 20, 28, 255),
    "skin": (240, 196, 150, 255),
    "skin_sh": (214, 160, 118, 255),
    "eye": (24, 20, 28, 255),
    "mouth": (150, 60, 60, 255),
    "hair": (96, 58, 34, 255),
    "shirt": (128, 136, 152, 255),
    "jeans": (58, 88, 140, 255),
    "shoe": (44, 40, 44, 255),
    "red": (200, 48, 43, 255),
    "red_d": (150, 30, 32, 255),
    "white": (238, 243, 247, 255),
    "snow_sh": (196, 210, 224, 255),
    "black": (30, 30, 36, 255),
    "gold": (236, 190, 60, 255),
    "orange": (238, 128, 40, 255),
    "ginger": (168, 98, 44, 255),
    "ginger_d": (126, 70, 30, 255),
    "green": (46, 112, 60, 255),
    "green_d": (30, 78, 42, 255),
    "antler": (120, 82, 50, 255),
    "deer": (150, 100, 60, 255),
    "deer_l": (206, 164, 120, 255),
    "metal": (140, 146, 156, 255),
    "metal_l": (184, 190, 198, 255),
    "metal_d": (92, 96, 106, 255),
    "rust": (150, 84, 52, 255),
    "wood": (124, 80, 48, 255),
    "wood_d": (90, 56, 34, 255),
    "pink": (236, 120, 160, 255),
}
T = (0, 0, 0, 0)


def rect(img, x, y, w, h, col):
    ImageDraw.Draw(img).rectangle([x, y, x + w - 1, y + h - 1], fill=col)


def px(img, x, y, col):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), col)


def outlined(img, col=C["out"]):
    """Return a copy with a 1px margin and a dark outline around opaque pixels."""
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


def up(img, s):
    return img.resize((img.width * s, img.height * s), Image.NEAREST)


# -------------------------------------------------------------- characters ---
# 16x22 grid. Big head (10x9) on a tiny body, The-Escapists-like proportions.
CW, CH = 16, 22


def base_body(shirt, pants, shoes, sleeve=None, hair=True):
    im = Image.new("RGBA", (CW, CH), T)
    sleeve = sleeve or shirt
    # head
    rect(im, 3, 3, 10, 9, C["skin"])
    rect(im, 3, 10, 10, 1, C["skin_sh"])
    if hair:
        rect(im, 3, 3, 10, 2, C["hair"])
        rect(im, 3, 5, 2, 2, C["hair"])
    # eyes + mouth (facing right)
    rect(im, 8, 7, 1, 2, C["eye"])
    rect(im, 11, 7, 1, 2, C["eye"])
    rect(im, 9, 10, 2, 1, C["mouth"])
    # torso + arms + hands
    rect(im, 5, 12, 6, 5, shirt)
    rect(im, 4, 12, 1, 4, sleeve)
    rect(im, 11, 12, 1, 4, sleeve)
    px(im, 4, 16, C["skin"])
    px(im, 11, 16, C["skin"])
    # pants + legs + shoes
    rect(im, 5, 17, 6, 1, pants)
    rect(im, 5, 18, 2, 3, pants)
    rect(im, 9, 18, 2, 3, pants)
    rect(im, 4, 21, 3, 1, shoes)
    rect(im, 9, 21, 3, 1, shoes)
    return im


def char_default(shirt=None):
    return base_body(shirt or C["shirt"], C["jeans"], C["shoe"])


def char_santa():
    im = base_body(C["red"], C["red"], C["black"], hair=False)
    # hat
    rect(im, 5, 0, 6, 2, C["red"])
    rect(im, 11, 1, 2, 1, C["red"])
    px(im, 13, 2, C["white"]); px(im, 14, 2, C["white"]); px(im, 13, 1, C["white"])
    rect(im, 3, 2, 10, 2, C["white"])
    # beard
    rect(im, 3, 9, 10, 3, C["white"])
    rect(im, 4, 12, 8, 1, C["white"])
    rect(im, 9, 10, 2, 1, C["mouth"])
    # coat details
    rect(im, 7, 12, 2, 5, C["white"])
    rect(im, 5, 15, 6, 1, C["black"])
    rect(im, 7, 15, 2, 1, C["gold"])
    px(im, 4, 15, C["white"]); px(im, 11, 15, C["white"])
    return im


def char_snowman():
    im = base_body(C["white"], C["white"], C["snow_sh"], hair=False)
    # top hat
    rect(im, 2, 3, 12, 1, C["black"])
    rect(im, 4, 0, 8, 3, C["black"])
    rect(im, 4, 2, 8, 1, C["red"])
    # carrot nose sticking out
    px(im, 12, 8, C["orange"]); px(im, 13, 8, C["orange"]); px(im, 14, 9, C["orange"])
    # scarf
    rect(im, 4, 12, 8, 1, C["red"])
    rect(im, 5, 13, 1, 3, C["red"])
    # coal buttons
    px(im, 8, 14, C["black"]); px(im, 8, 16, C["black"])
    rect(im, 5, 18, 2, 1, C["snow_sh"]); rect(im, 9, 18, 2, 1, C["snow_sh"])
    return im


def char_ginger():
    im = base_body(C["ginger"], C["ginger"], C["ginger_d"], hair=False)
    # gingerbread hood with icing
    rect(im, 3, 2, 10, 3, C["ginger"])
    rect(im, 3, 5, 1, 5, C["ginger"])
    for x in range(3, 13):
        px(im, x, 4 if x % 2 else 3, C["white"])
    # icing collar + cuffs + gumdrop buttons
    for x in range(5, 11):
        px(im, x, 12 if x % 2 else 13, C["white"])
    px(im, 4, 15, C["white"]); px(im, 11, 15, C["white"])
    px(im, 7, 14, C["red"]); px(im, 8, 16, C["green"])
    rect(im, 5, 20, 2, 1, C["white"]); rect(im, 9, 20, 2, 1, C["white"])
    return im


def char_reindeer():
    im = base_body(C["green"], C["red"], C["wood_d"])
    # antler headband (decorative)
    for (x, y) in [(3, 0), (3, 1), (3, 2), (2, 0), (4, 1),
                   (12, 0), (12, 1), (12, 2), (13, 0), (11, 1)]:
        px(im, x, y, C["antler"])
    rect(im, 3, 3, 10, 1, C["antler"])
    px(im, 12, 9, C["red"])  # red nose
    # christmas pyjama pattern
    for (x, y) in [(6, 13), (9, 14), (6, 16), (9, 12)]:
        px(im, x, y, C["white"])
    rect(im, 5, 12, 6, 1, C["red"])
    for (x, y) in [(5, 18), (10, 19), (6, 20), (9, 17)]:
        px(im, x, y, C["white"])
    return im


def mini_reindeer():
    im = Image.new("RGBA", (12, 10), T)
    rect(im, 2, 4, 7, 3, C["deer"])        # body
    rect(im, 3, 6, 5, 1, C["deer_l"])      # belly
    rect(im, 8, 2, 3, 3, C["deer"])        # head
    px(im, 11, 3, C["red"])                # nose
    px(im, 9, 3, C["eye"])
    for (x, y) in [(8, 1), (8, 0), (7, 0), (10, 1), (10, 0), (11, 0)]:
        px(im, x, y, C["antler"])
    for x in (2, 4, 6, 8):
        rect(im, x, 7, 1, 3, C["deer"])
    px(im, 1, 4, C["deer_l"])              # tail
    return im


SETS = [
    ("Звичайний", char_default),
    ("Санта-Клаус", char_santa),
    ("Сніговик", char_snowman),
    ("Пряник", char_ginger),
    ("Олень", char_reindeer),
]


# ------------------------------------------------------------------ items ---
def item_sledgehammer():
    im = Image.new("RGBA", (12, 12), T)
    for i in range(8):
        px(im, 2 + i, 10 - i, C["wood"])
    rect(im, 7, 0, 5, 4, C["metal"])
    rect(im, 7, 0, 5, 1, C["metal_l"])
    rect(im, 7, 3, 5, 1, C["metal_d"])
    return im


def item_pistol():
    im = Image.new("RGBA", (10, 7), T)
    rect(im, 0, 0, 10, 3, C["metal_d"])
    rect(im, 0, 0, 10, 1, C["metal"])
    rect(im, 1, 3, 3, 4, C["wood_d"])
    px(im, 5, 3, C["metal_d"])
    return im


def item_candy_cane():
    im = Image.new("RGBA", (8, 14), T)
    pts = [(2, 13), (2, 12), (2, 11), (2, 10), (2, 9), (2, 8), (2, 7), (2, 6),
           (2, 5), (2, 4), (2, 3), (3, 2), (4, 1), (5, 1), (6, 2), (7, 3), (7, 4)]
    for i, (x, y) in enumerate(pts):
        col = C["red"] if (i // 2) % 2 else C["white"]
        px(im, x, y, col); px(im, x + 1 if y > 2 else x, y + 1 if y <= 2 else y, col)
    return im


def item_snowball():
    im = Image.new("RGBA", (5, 5), T)
    rect(im, 1, 0, 3, 5, C["white"]); rect(im, 0, 1, 5, 3, C["white"])
    px(im, 3, 3, C["snow_sh"]); px(im, 2, 4, C["snow_sh"])
    return im


def item_gift():
    im = Image.new("RGBA", (10, 10), T)
    rect(im, 0, 3, 10, 7, C["red"])
    rect(im, 0, 3, 10, 2, C["red_d"])
    rect(im, 4, 3, 2, 7, C["gold"])
    px(im, 2, 1, C["gold"]); px(im, 3, 2, C["gold"]); px(im, 6, 2, C["gold"]); px(im, 7, 1, C["gold"])
    return im


def item_scrap():
    im = Image.new("RGBA", (12, 8), T)
    rect(im, 0, 4, 7, 4, C["metal"])
    rect(im, 4, 2, 8, 4, C["rust"])
    rect(im, 2, 0, 5, 3, C["metal_d"])
    px(im, 6, 5, C["metal_l"]); px(im, 1, 5, C["metal_l"]); px(im, 9, 3, C["metal_l"])
    return im


def item_medkit():
    im = Image.new("RGBA", (9, 7), T)
    rect(im, 0, 1, 9, 6, C["white"])
    rect(im, 3, 0, 3, 1, C["metal_d"])
    rect(im, 4, 2, 1, 4, C["red"]); rect(im, 3, 3, 3, 2, C["red"])
    return im


ITEMS = [
    ("Кувалда", item_sledgehammer), ("Пістолет", item_pistol),
    ("Цукерка-палиця", item_candy_cane), ("Сніжка", item_snowball),
    ("Подарунок", item_gift), ("Металобрухт", item_scrap), ("Аптечка", item_medkit),
]


def stamp(dst, spr, x, y, flip=False, outline=True):
    s = spr.transpose(Image.FLIP_LEFT_RIGHT) if flip else spr
    if outline:
        s = outlined(s)
    dst.alpha_composite(s, (x, y))


def hero(fn, x, y, dst, flip=False, weapon=None):
    """Draw a character with an optional held weapon. y = feet line."""
    spr = fn().copy()
    canvas = Image.new("RGBA", (CW + 12, CH), T)
    canvas.alpha_composite(spr, (0, 0))
    if weapon is not None:
        w = weapon()
        canvas.alpha_composite(w, (11, 16 - w.height + 2))
    if flip:
        canvas = canvas.transpose(Image.FLIP_LEFT_RIGHT)
        x -= 12
    stamp(dst, canvas, x, y - CH - 1)


# --------------------------------------------------------------- scenes ---
def label(img, text, xy, size, fill=(255, 255, 255), shadow=(0, 0, 0), anchor="la"):
    d = ImageDraw.Draw(img)
    f = font(size)
    x, y = xy
    d.text((x + 2, y + 2), text, font=f, fill=shadow, anchor=anchor)
    d.text((x, y), text, font=f, fill=fill, anchor=anchor)


def draw_wallpaper(img, x0, y0, w, h, base, dot):
    rect(img, x0, y0, w, h, base)
    for yy in range(y0 + 2, y0 + h, 6):
        for xx in range(x0 + (yy // 6) % 2 * 3, x0 + w, 6):
            px(img, xx, yy, dot)


def draw_door(img, x, y, num, open_=False):
    rect(img, x - 2, y - 2, 26, 44, C["wood_d"])
    if open_:
        rect(img, x, y, 22, 42, (20, 16, 22, 255))
        rect(img, x, y, 5, 42, C["wood"])
    else:
        rect(img, x, y, 22, 42, C["wood"])
        rect(img, x + 3, y + 4, 16, 14, C["wood_d"])
        rect(img, x + 3, y + 22, 16, 16, C["wood_d"])
        rect(img, x + 4, y + 5, 14, 12, C["wood"])
        rect(img, x + 4, y + 23, 14, 14, C["wood"])
        rect(img, x + 18, y + 20, 2, 2, C["gold"])
    rect(img, x + 7, y - 8, 8, 5, C["metal_l"])
    for i in range(num):  # tiny tally as "room number"
        px(img, x + 8 + i, y - 6, C["black"])


def draw_elevator(img, x, y, h, open_=True, floor_num=5):
    rect(img, x, y, 40, h, (34, 32, 40, 255))           # shaft
    for yy in range(y, y + h, 4):
        px(img, x + 3, yy, C["metal_d"]); px(img, x + 36, yy, C["metal_d"])
    car_y = y + h - 46
    rect(img, x + 6, car_y, 28, 46, C["metal_d"])
    rect(img, x + 8, car_y + 2, 24, 42, (226, 210, 160, 255) if open_ else C["metal"])
    if open_:
        rect(img, x + 8, car_y + 2, 4, 42, C["metal"])
        rect(img, x + 28, car_y + 2, 4, 42, C["metal"])
    else:
        rect(img, x + 19, car_y + 2, 2, 42, C["metal_d"])
    rect(img, x + 14, car_y - 8, 12, 6, C["black"])  # floor indicator
    rect(img, x + 17, car_y - 7, 6, 4, C["orange"])
    for i in range(floor_num):
        px(img, x + 15 + i, car_y - 4, C["gold"]) if i < 10 else None


def garland(img, x0, x1, y):
    cols = [C["red"], C["gold"], C["green"], (90, 160, 240, 255)]
    for i, x in enumerate(range(x0, x1, 2)):
        yy = y + (1 if (x // 8) % 2 else 0) + (1 if (x // 4) % 2 and (x // 8) % 2 else 0)
        px(img, x, yy, C["green_d"])
        if i % 4 == 0:
            px(img, x, yy + 1, cols[(i // 4) % 4])


def draw_base(img, x, y, color):
    """Player base: a gift-core with team flag, fortified by scrap walls."""
    # scrap walls (fortification)
    for wx in (x - 14, x + 22):
        rect(img, wx, y - 26, 8, 26, C["metal"])
        rect(img, wx, y - 26, 8, 2, C["metal_l"])
        rect(img, wx + 1, y - 18, 6, 4, C["rust"])
        px(img, wx + 1, y - 24, C["metal_d"]); px(img, wx + 6, y - 24, C["metal_d"])
        px(img, wx + 1, y - 3, C["metal_d"]); px(img, wx + 6, y - 3, C["metal_d"])
    # core
    rect(img, x, y - 14, 18, 14, color)
    rect(img, x + 7, y - 14, 4, 14, C["gold"])
    rect(img, x, y - 14, 18, 2, C["white"])
    # flag
    rect(img, x + 8, y - 30, 1, 16, C["metal_d"])
    rect(img, x + 9, y - 30, 8, 6, color)


def hearts(img, x, y, n, full):
    for i in range(n):
        col = C["red"] if i < full else (70, 50, 60, 255)
        rect(img, x + i * 7, y + 1, 5, 3, col)
        px(img, x + i * 7 + 1, y, col); px(img, x + i * 7 + 3, y, col)
        rect(img, x + i * 7 + 1, y + 4, 3, 1, col); px(img, x + i * 7 + 2, y + 5, col)


def scene_floor():
    W, H = 360, 120
    im = Image.new("RGBA", (W, H), (16, 14, 20, 255))
    rect(im, 0, 0, W, 10, (70, 70, 78, 255))                    # ceiling slab
    draw_wallpaper(im, 40, 10, W - 40, 80, (92, 122, 104, 255), (120, 150, 128, 255))
    rect(im, 40, 70, W - 40, 20, (70, 96, 82, 255))             # dado panel
    rect(im, 40, 70, W - 40, 1, (54, 74, 62, 255))
    rect(im, 0, 90, W, 8, (120, 100, 80, 255))                  # floor
    for xx in range(0, W, 12):
        rect(im, xx, 90, 1, 8, (96, 78, 62, 255))
    rect(im, 0, 98, W, 22, (70, 70, 78, 255))                   # floor slab
    garland(im, 44, W - 4, 11)
    draw_elevator(im, 0, 10, 80, open_=True, floor_num=5)
    for i, dx in enumerate((62, 118, 174, 230, 286)):
        draw_door(im, dx, 48, i + 1, open_=(i == 1))
    # lamps
    for lx in (90, 202, 314):
        rect(im, lx, 22, 6, 3, C["gold"])
        rect(im, lx + 1, 25, 4, 1, (255, 240, 180, 255))
    # corridor items
    stamp(im, item_scrap(), 104, 82)
    stamp(im, item_sledgehammer(), 150, 78)
    stamp(im, item_medkit(), 46, 82)
    # base on the far right
    draw_base(im, 322, 90, (60, 130, 220, 255))
    # fight: santa with pistol vs snowman throwing snowballs
    hero(char_santa, 186, 90, im, weapon=item_pistol)
    hero(char_snowman, 240, 90, im, flip=True)
    for bx in range(214, 228, 1):
        px(im, bx, 79, (255, 230, 120, 255))                     # bullet trail
    rect(im, 228, 78, 3, 3, C["gold"])
    stamp(im, item_snowball(), 220, 74)
    # mini reindeer runs toward snowman
    stamp(im, mini_reindeer(), 262, 79, flip=True)
    hero(char_reindeer, 290, 90, im, flip=True)
    big = up(im, 4)
    # HUD
    hud = Image.new("RGBA", (W, H), T)
    rect(hud, 46, 100, 70, 16, (0, 0, 0, 140))
    hearts(hud, 50, 104, 8, 6)
    big.alpha_composite(up(hud, 4))
    label(big, "ПОВЕРХ 5", (W * 4 - 20, 400), 30, anchor="ra")
    label(big, "БАЗА: ціла  ·  металобрухт ×3", (480, 408), 26, fill=(230, 230, 170))
    label(big, "[E] Увійти", (118 * 4 + 44, 48 * 4 - 80), 26, fill=(255, 240, 150), anchor="ma")
    return big


def scene_building():
    floors = 9
    FH, W = 34, 260
    H = 40 + floors * FH + 30
    im = Image.new("RGBA", (W + 40, H), (24, 30, 56, 255))
    rnd = random.Random(7)
    for _ in range(80):                                          # night sky + snow
        px(im, rnd.randrange(W + 40), rnd.randrange(H), (220, 230, 255, 255))
    bx = 20
    # roof with snow
    rect(im, bx - 4, 28, W + 8, 12, (90, 90, 100, 255))
    rect(im, bx - 4, 24, W + 8, 5, C["white"])
    rect(im, bx + 200, 6, 30, 18, (90, 90, 100, 255))           # machine room
    rect(im, bx + 200, 4, 30, 3, C["white"])
    room_cols = [(150, 92, 80, 255), (96, 120, 150, 255), (120, 140, 90, 255),
                 (160, 140, 90, 255), (130, 100, 140, 255)]
    base_cols = [(60, 130, 220, 255), (220, 70, 70, 255), (80, 190, 90, 255),
                 (240, 200, 60, 255), (200, 90, 220, 255), (240, 140, 50, 255),
                 (90, 210, 210, 255), (240, 240, 240, 255)]
    for f in range(floors):
        y = 40 + f * FH
        num = floors - f
        rect(im, bx, y, W, FH, (60, 60, 68, 255))
        rect(im, bx + 34, y + 3, W - 36, FH - 6, (92, 122, 104, 255))
        # rooms seen as cut-away cells
        for r in range(5):
            rx = bx + 40 + r * 44
            rect(im, rx, y + 5, 36, FH - 12, room_cols[(r + f) % 5])
            rect(im, rx, y + FH - 9, 36, 2, (60, 44, 34, 255))
        rect(im, bx + 34, y + FH - 4, W - 36, 2, (120, 100, 80, 255))
        # elevator shaft
        rect(im, bx + 4, y + 2, 26, FH - 2, (30, 28, 36, 255))
        label_px = num
        for i in range(label_px):
            px(im, bx + 2, y + 4 + i * 2, C["gold"])
        if 1 <= num <= 8:
            col = base_cols[num - 1]
            rect(im, bx + W - 16, y + FH - 14, 8, 8, col)        # base core
            rect(im, bx + W - 12, y + FH - 22, 1, 8, C["metal_d"])
            rect(im, bx + W - 11, y + FH - 22, 5, 3, col)
    # elevator car between floors 6 and 5 with two passengers
    cy = 40 + 3 * FH + 14
    rect(im, bx + 5, cy, 24, 30, C["metal_d"])
    rect(im, bx + 7, cy + 2, 20, 26, (226, 210, 160, 255))
    rect(im, bx + 16, 0 + 40, 2, cy - 40, C["metal_d"])         # cable
    ground_y = 40 + floors * FH
    rect(im, 0, ground_y, W + 40, 30, C["white"])
    rect(im, 0, ground_y + 6, W + 40, 24, (210, 220, 232, 255))
    big = up(im, 3)
    # tiny players inside car (drawn at 3x scale composite)
    for i, fn in enumerate((char_santa, char_ginger)):
        spr = outlined(fn())
        big.alpha_composite(up(spr, 1), ((bx + 8 + i * 9) * 3, (cy + 4) * 3))
    label(big, "MURDER IN OSIEDLE DYWIZJONU 303", (big.width // 2, 8), 28, fill=(255, 220, 120), anchor="ma")
    for f in range(floors):
        label(big, str(floors - f), ((bx + W + 8) * 3, (40 + f * FH + 10) * 3), 30)
    return big


def scene_elevator():
    W, H = 200, 120
    im = Image.new("RGBA", (W, H), (34, 32, 40, 255))
    rect(im, 30, 10, 140, 96, C["metal_d"])
    rect(im, 34, 14, 132, 88, (226, 210, 160, 255))
    rect(im, 34, 14, 132, 8, (200, 184, 136, 255))
    rect(im, 34, 94, 132, 8, (120, 100, 80, 255))
    # half-closing doors (timer)
    rect(im, 34, 14, 14, 80, C["metal"]); rect(im, 152, 14, 14, 80, C["metal"])
    rect(im, 47, 14, 1, 80, C["metal_d"]); rect(im, 152, 14, 1, 80, C["metal_d"])
    # keypad 1..9
    kx, ky = 176, 30
    rect(im, kx - 3, ky - 3, 21, 33, C["metal_d"])
    for n in range(9):
        cx, cy = kx + (n % 3) * 6, ky + (n // 3) * 9
        rect(im, cx, cy, 4, 6, C["orange"] if n == 6 else C["metal_l"])
    hero(char_ginger, 76, 94, im, weapon=item_candy_cane)
    hero(char_reindeer, 124, 94, im, flip=True, weapon=item_sledgehammer)
    stamp(im, mini_reindeer(), 140, 82, flip=True)
    big = up(im, 4)
    # door timer bar
    d = ImageDraw.Draw(big)
    d.rectangle([140, 20, 660, 40], fill=(0, 0, 0))
    d.rectangle([144, 24, 144 + int(512 * 0.35), 36], fill=(240, 90, 60))
    label(big, "Двері зачиняються: 1.4 с", (400, 50), 26, anchor="ma")
    label(big, "Їдемо на 7 ↑", (400, 420), 28, fill=(255, 240, 150), anchor="ma")
    for n in range(9):
        cx, cy = kx + (n % 3) * 6, ky + (n // 3) * 9
        label(big, str(n + 1), (cx * 4 + 8, cy * 4 + 2), 18, fill=(30, 30, 30), shadow=(240, 240, 240), anchor="ma")
    return big


def char_gingerman_with_cane():
    im = char_ginger()
    return im


def xmas_tree(img, x, y):
    """Decorated fir tree, (x, y) = bottom-left of the pot."""
    rect(img, x + 12, y - 8, 6, 8, C["wood_d"])                  # trunk/pot
    rect(img, x + 10, y - 6, 10, 6, C["red_d"])
    for i, (w, h) in enumerate([(30, 12), (24, 11), (18, 10), (12, 9)]):
        top = y - 8 - 10 * (i + 1) - 2
        for r in range(h):
            ww = max(2, int(w * (r + 1) / h))
            rect(img, x + 15 - ww // 2, top + r, ww, 1, C["green"] if r % 3 else C["green_d"])
    star_y = y - 8 - 42 - 6
    rect(img, x + 14, star_y, 3, 3, C["gold"]); px(img, x + 15, star_y - 1, C["gold"])
    rnd = random.Random(3)
    cols = [C["red"], C["gold"], (90, 160, 240, 255), C["white"], C["pink"]]
    for _ in range(16):
        yy = rnd.randrange(star_y + 6, y - 10)
        span = int(30 * (yy - star_y) / (y - 8 - star_y)) // 2
        px(img, x + 15 + rnd.randint(-span + 1, max(-span + 1, span - 1)), yy, rnd.choice(cols))


def xmas_window(img, x, y, w, h):
    rect(img, x - 2, y - 2, w + 4, h + 4, C["white"])
    rect(img, x, y, w, h, (30, 40, 80, 255))
    rnd = random.Random(11)
    for _ in range(w * h // 18):
        px(img, x + rnd.randrange(w), y + rnd.randrange(h), C["white"])
    rect(img, x, y + h - 3, w, 3, C["white"])                    # snow on sill
    rect(img, x + w // 2, y, 1, h, C["white"]); rect(img, x, y + h // 2, w, 1, C["white"])
    for cx, cy in ((x, y), (x + w - 1, y)):                       # frost corners
        for i in range(4):
            px(img, cx + (i if cx == x else -i), cy + 3 - i, C["snow_sh"])


def stocking(img, x, y, col):
    rect(img, x, y, 4, 2, C["white"])
    rect(img, x, y + 2, 4, 6, col)
    rect(img, x + 2, y + 6, 3, 2, col)


def scene_room():
    W, H = 220, 120
    im = Image.new("RGBA", (W, H), (16, 14, 20, 255))
    draw_wallpaper(im, 0, 0, W, 96, (170, 140, 110, 255), (190, 160, 128, 255))
    rect(im, 0, 96, W, 24, (120, 84, 60, 255))
    for xx in range(0, W, 10):
        rect(im, xx, 96, 1, 24, (100, 70, 50, 255))
    # the iconic wall carpet
    rect(im, 60, 20, 70, 44, C["red_d"])
    rect(im, 63, 23, 64, 38, C["red"])
    for yy in range(26, 60, 6):
        for xx in range(66, 126, 6):
            px(im, xx, yy, C["gold"]); px(im, xx + 1, yy + 1, C["green_d"])
    # sofa under it
    rect(im, 56, 70, 80, 18, (90, 70, 120, 255))
    rect(im, 56, 66, 80, 6, (110, 88, 140, 255))
    rect(im, 56, 88, 4, 8, C["wood_d"]); rect(im, 132, 88, 4, 8, C["wood_d"])
    # wardrobe (lootable) with search bar
    rect(im, 150, 20, 40, 76, C["wood"])
    rect(im, 152, 22, 17, 72, C["wood_d"]); rect(im, 171, 22, 17, 72, C["wood_d"])
    rect(im, 153, 23, 15, 70, C["wood"]); rect(im, 172, 23, 15, 70, C["wood"])
    px(im, 167, 56, C["gold"]); px(im, 173, 56, C["gold"])
    # fridge + TV
    rect(im, 8, 30, 30, 66, C["white"]); rect(im, 8, 52, 30, 1, C["snow_sh"])
    rect(im, 34, 38, 2, 10, C["metal_d"])
    # --- christmas decoration (applies to every room) ---
    xmas_window(im, 12, 6, 22, 16)
    garland(im, 0, W, 1)
    garland(im, 60, 131, 19)                                     # tinsel on the carpet
    for i, sx in enumerate((154, 164, 174)):
        stocking(im, sx, 60, (C["red"], C["green"], C["red"])[i])
    xmas_tree(im, 186, 96)
    for i in range(4):                                           # mandarins on the fridge
        rect(im, 12 + i * 5, 26 + (i % 2) * 0, 4, 4, C["orange"])
    stamp(im, item_gift(), 196, 86)
    # loot on the floor
    stamp(im, item_scrap(), 120, 100)
    stamp(im, item_gift(), 40, 98)
    hero(char_santa, 140, 112, im)
    big = up(im, 4)
    d = ImageDraw.Draw(big)
    d.rectangle([600, 40, 760, 60], fill=(0, 0, 0))
    d.rectangle([604, 44, 604 + 100, 56], fill=(120, 220, 120))
    label(big, "Обшукуємо шафу…", (680, 66), 24, anchor="ma")
    label(big, "КВАРТИРА 2", (170, 24), 30)
    label(big, "[E] Вийти в коридор", (20, 420), 24, fill=(255, 240, 150))
    return big


def sheet_characters():
    pad, cell = 6, 30
    n = len(SETS)
    W = n * cell + pad * 2 + 30
    H = 120
    im = Image.new("RGBA", (W, H), (40, 44, 60, 255))
    for i, (_, fn) in enumerate(SETS):
        stamp(im, fn(), pad + i * cell + 4, 18)
    stamp(im, mini_reindeer(), pad + n * cell + 4, 30)
    for i, (_, fn) in enumerate(ITEMS):
        spr = fn()
        stamp(im, spr, pad + 4 + i * 25, 80 + (14 - spr.height))
    s = 6
    big = up(im, s)
    label(big, "Персонажі та сети броні", (20, 12), 30, fill=(255, 220, 120))
    for i, (name, _) in enumerate(SETS):
        label(big, name, ((pad + i * cell + 13) * s, 46 * s), 20, anchor="ma")
    label(big, "Міні-олень", ((pad + n * cell + 10) * s, 46 * s), 20, anchor="ma")
    label(big, "Предмети", (20, 63 * s), 26, fill=(255, 220, 120))
    for i, (name, _) in enumerate(ITEMS):
        label(big, name, ((pad + 10 + i * 25) * s, 99 * s), 16, anchor="ma")
    return big


def main():
    outs = {
        "01_floor_corridor.png": scene_floor(),
        "02_building_cutaway.png": scene_building(),
        "03_elevator_encounter.png": scene_elevator(),
        "04_room_interior.png": scene_room(),
        "05_characters_and_items.png": sheet_characters(),
    }
    for name, img in outs.items():
        img.convert("RGB").save(os.path.join(OUT, name))
        print("wrote", name, img.size)
    # raw sprites at 1x for later use in the engine
    raw = os.path.join(OUT, "..", "sprites")
    os.makedirs(raw, exist_ok=True)
    for name, fn in [("player_default", char_default), ("player_santa", char_santa),
                     ("player_snowman", char_snowman), ("player_gingerbread", char_ginger),
                     ("player_reindeer", char_reindeer), ("pet_mini_reindeer", mini_reindeer),
                     ("item_sledgehammer", item_sledgehammer), ("item_pistol", item_pistol),
                     ("item_candy_cane", item_candy_cane), ("item_snowball", item_snowball),
                     ("item_gift", item_gift), ("item_scrap", item_scrap),
                     ("item_medkit", item_medkit)]:
        outlined(fn()).save(os.path.join(raw, name + ".png"))


if __name__ == "__main__":
    main()
