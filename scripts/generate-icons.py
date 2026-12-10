"""Ikon launcher Kafe Nusantara Order: cangkir kopi putih + uap + lonceng pesanan di atas latar pink."""
from PIL import Image, ImageDraw
import os

os.makedirs('assets/icons', exist_ok=True)
S = 1024
PINK, DEEP, CREAM, GOLD = (255, 79, 163), (196, 24, 106), (255, 247, 240), (255, 205, 96)

def draw_icon(full_bleed=True):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if full_bleed:
        for y in range(S):  # gradien pink -> magenta
            t = y / S
            c = tuple(int(PINK[i] * (1 - t) + DEEP[i] * t) for i in range(3)) + (255,)
            d.line((0, y, S, y), fill=c)
    # piring
    d.rounded_rectangle((200, 700, 824, 760), radius=30, fill=CREAM)
    # cangkir
    d.rounded_rectangle((260, 400, 700, 710), radius=90, fill=CREAM)
    d.rectangle((260, 400, 700, 470), fill=CREAM)
    d.arc((620, 450, 820, 650), start=-90, end=90, fill=CREAM, width=48)
    d.rounded_rectangle((290, 420, 670, 470), radius=24, fill=(120, 60, 40, 255))  # permukaan kopi
    # hati di cangkir
    d.ellipse((445, 540, 495, 590), fill=PINK); d.ellipse((485, 540, 535, 590), fill=PINK)
    d.polygon([(450, 575), (530, 575), (490, 640)], fill=PINK)
    # uap
    for x in (360, 480, 600):
        d.arc((x - 40, 220, x + 40, 330), start=90, end=270, fill=GOLD, width=26)
        d.arc((x - 40, 300, x + 40, 380), start=-90, end=90, fill=GOLD, width=26)
    return im

full = draw_icon(True)
fg = draw_icon(False)
# foreground adaptif: kecilkan agar aman di safe zone
fg_small = Image.new('RGBA', (S, S), (0, 0, 0, 0))
f = fg.resize((int(S * .72), int(S * .72)), Image.LANCZOS)
fg_small.paste(f, (int(S * .14), int(S * .16)), f)

def rounded(im, r=0.22):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, *im.size), radius=int(im.size[0] * r), fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(im, (0, 0), m); return out

for size in [48, 72, 96, 144, 192, 512]:
    rounded(full.resize((size, size), Image.LANCZOS)).save(f'assets/icons/cafe-{size}.png')
    fg_small.resize((size, size), Image.LANCZOS).save(f'assets/icons/cafe-fg-{size}.png')
rounded(full.resize((512, 512), Image.LANCZOS)).save('assets/icons/icon-512.png')
print('ok')
