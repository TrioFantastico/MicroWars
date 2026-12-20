"""MicroWars sunum görsellerini depo kaynaklarından üretir."""
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / "apps/client"
ART = CLIENT / "public/assets"
OUT = ROOT / "docs/sunum"
URL = "https://microwarsclient-production.up.railway.app"
THEME = (CLIENT / "src/ui/theme.ts").read_text()
TEAMS = ["#" + re.search(key + r": 0x([\da-fA-F]{6})", THEME)[1]
         for key in ("ownUnit", "enemyUnit")]
INK, ICE, GOLD = "#111327", "#e1f7ff", "#ffca55"

# Her onaltılık sayı bir satır. Son iki satır taban çizgisinin altında.
ROWS = {
    "A":"0e11111f111111", "B":"1e11111e11111e", "C":"0f10101010100f",
    "D":"1e11111111111e", "E":"1f10101e10101f", "F":"1f10101e101010",
    "G":"0f10101711110f", "H":"1111111f111111", "I":"07020202020207",
    "J":"0702020212120c", "K":"11121418141211", "L":"1010101010101f",
    "M":"111b1515111111", "N":"11191513111111", "O":"0e11111111110e",
    "P":"1e11111e101010", "Q":"0e11111115120d", "R":"1e11111e141211",
    "S":"0f10100e01011e", "T":"1f040404040404", "U":"1111111111110e",
    "V":"11111111110a04", "W":"1111111515150a", "X":"11110a040a1111",
    "Y":"11110a04040404", "Z":"1f01020408101f",
    "a":"00000e010f110f", "b":"10101e1111111e", "c":"00000f1010100f",
    "d":"01010f1111110f", "e":"00000e111f100e", "f":"0304040f040404",
    "g":"00000f1111110f010e", "h":"10101e11111111", "i":"01000101010101",
    "ı":"00000101010101", "j":"010001010101010106", "k":"10101214181412",
    "l":"02020202020201", "m":"00001a15151515", "n":"00001e11111111",
    "o":"00000e1111110e", "p":"00001e1111111e1010", "q":"00000f1111110f0101",
    "r":"00000b0c080808", "s":"00000f100e011e", "t":"04040f04040403",
    "u":"0000111111110f", "v":"00001111110a04", "w":"0000111115150a",
    "x":"0000110a040a11", "y":"0000111111110f010e", "z":"00001f0204081f",
    ".":"00000000000001", ":":"00000100000100", "/":"01010204081010",
    "-":"0000000f000000", "+":"0004041f040400", " ":"00000000000000",
}
FONT = {c: [0]*3 + list(bytes.fromhex(bits).ljust(9, b'\0')) for c, bits in ROWS.items()}
for letter, base in zip("çşÇŞ", "csCS"):
    FONT[letter] = FONT[base][:-2] + [4, 8]
for letter, base in zip("öüÖÜğĞİ", "ouOUgGI"):
    glyph = FONT[base].copy()
    start = 2 if letter.islower() else 0
    glyph[start:start+2] = [17, 14] if base in "gG" else [0, 2 if base == "I" else 10]
    FONT[letter] = glyph


def label(page, x, y, message, unit=7, color=ICE):
    """y büyük harflerin orta çizgisi."""
    widths = [max(FONT[c]).bit_length() or 3 for c in message]
    width = (sum(widths) + len(message)-1)*unit
    x -= width//2
    assert x >= 60 and x+width <= 1860, (message, width)
    draw = ImageDraw.Draw(page)
    for c, w in zip(message, widths):
        for row, bits in enumerate(FONT[c]):
            for i in range(w):
                if bits & (1 << (w-i-1)):
                    a, b = x+i*unit, y+row*unit-13*unit//2
                    draw.rectangle((a,b,a+unit-1,b+unit-1), color)
        x += (w+1)*unit


def frame(path, key, team=None):
    box = json.loads((ART / (path+".json")).read_text())["frames"][key]["frame"]
    x, y, w, h = (box[k] for k in "xywh")
    def crop(suffix):
        return Image.open(ART / (path+suffix+".png")).convert("RGBA").crop((x,y,x+w,y+h))
    sprite = crop("")
    if team is not None:
        mask = crop("_mask")
        sprite.alpha_composite(ImageChops.multiply(mask, Image.new("RGBA", mask.size, TEAMS[team])))
    return sprite.crop(sprite.getbbox())


def place(page, art, x, y, scale=1, flip=False):
    if isinstance(art, str):
        art = Image.open(ART / ("ui/"+art+".png")).convert("RGBA")
        art = art.crop(art.getbbox())
    if flip:
        art = ImageOps.mirror(art)
    art = art.resize((art.width*scale, art.height*scale), Image.Resampling.NEAREST)
    page.paste(art, (x-art.width//2,y-art.height//2), art)


def unit(page, name, team, x, y, scale, pose="idle_GD_00"):
    place(page, frame(f"champions/{name}/{name}",pose,team), x,y,scale,team)


def building(page, name, x, y, scale, team=0):
    place(page, frame(f"structures/{name}/{name}","intact_00",team),x,y,scale)


def world(arena=False):
    grass = Image.open(ART / "terrain/grass.png").convert("RGB")
    field = Image.new("RGB",(960,540))
    for x in (0,512):
        for y in (0,512):
            field.paste(grass,(x,y))
    draw = ImageDraw.Draw(field,"RGBA")
    for i in range(-1152,2200,128):
        for d in (-1,1):
            draw.line((i,0,i+d*1080,540),(10,35,44,48))
    rng = np.random.default_rng(49)
    for i in range(100):
        kind = ("tuft","stone","flower")[i%3]
        place(field,frame("terrain/decor",f"{kind}_0{i%3 if kind=='flower' else i%4}"),
              int(rng.integers(960)),int(rng.integers(540)))
    y,x = np.indices((540,960))
    weight = (np.clip(95-abs(x-480)//5-abs(y-390)//2,0,88) if arena
              else np.clip(43-abs(x-480)//15-abs(y-270)//10,8,54))
    if arena:
        weight = np.maximum(weight, np.clip((y-230)//2,0,65))
    tint = Image.fromarray((weight*255//100).astype("uint8"))
    return Image.composite(field,Image.new("RGB",field.size,"#0d192d"),tint).resize(
        (1920,1080),Image.Resampling.NEAREST)


def panel(page,x,y,w,h,edge="#6689a6"):
    draw = ImageDraw.Draw(page)
    for pad,dy,fill in [(0,8,INK),(0,0,INK),(5,0,edge),(10,0,"#192b42")]:
        a,b,c,d = x-w//2+pad,y-h//2+pad+dy,x+w//2-pad,y+h//2-pad+dy
        r = 18-pad
        draw.polygon([(a+r,b),(c-r,b),(c,b+r),(c,d-r),(c-r,d),(a+r,d),(a,d-r),(a,b+r)],fill)


def arrow(page, a,b):
    # Çizgiyi düşük çözünürlükte çizerek basamaklı kenarları koru.
    layer = Image.new("RGBA",(480,270))
    draw = ImageDraw.Draw(layer)
    start,end = np.array(a)/4,np.array(b)/4
    v = (end-start)/np.linalg.norm(end-start)
    normal = np.array([-v[1],v[0]])
    for width,color in [(9,INK),(5,GOLD)]:
        tip = end+v*(width-5)
        base = end-v*(10+(width-5))
        draw.line([tuple(start),tuple(end-v*7)],color,width)
        draw.polygon([tuple(tip),tuple(base+normal*(width+3)),tuple(base-normal*(width+3))],color)
    place(page,layer,960,540,4)


def opening():
    p = world(True)
    place(p,"logo",960,230)
    panel(p,960,487,1770,126)
    label(p,960,482,"Meydandan sağ kalan askerler baskının kadrosu olur.",6)
    for t in (0,1):
        for name,x,y,s,pose in [
            ("dev",254,750,6,"idle_GD_00"), ("buyucu",487,731,6,"attack_GD_03"),
            ("okcu",369,876,6,"idle_GD_00"), ("goblin",593,904,7,"attack_D_03"),
            ("barbar",800,790,8,"attack_D_03")]:
            unit(p,name,t,1920-x if t else x,y,s,pose)
    return p


def cycle():
    p = world()
    for x,y,title in [(960,217,"Meydan savaşı"),(1540,410,"Sağ kalanlar"),
                      (1340,848,"Baskın"),(580,848,"Ganimet"),(380,410,"Köyü güçlendir")]:
        panel(p,x,y+100,610,106)
        label(p,x,y+96,title,7)
    for a,b in [((1190,154),(1390,240)),((1630,601),(1530,710)),
                ((1070,811),(850,811)),((335,728),(230,610)),((530,240),(730,154))]:
        arrow(p,a,b)
    for t in (0,1):
        unit(p,"barbar",t,867+186*t,157,5,"attack_D_03")
    unit(p,"okcu",0,1450,333,5)
    unit(p,"buyucu",0,1625,330,5)
    building(p,"belediye",1405,787,1,1)
    unit(p,"goblin",0,1250,797,5,"attack_D_03")
    place(p,"gold",470,760,2)
    place(p,"wood",692,760,2)
    building(p,"okcu_kulesi",323,312,3)
    building(p,"barikat",465,381,2)
    place(p,"logo_512",960,536)
    return p


def architecture():
    p = world()
    label(p,960,126,"aynı simülasyon tarayıcıda ve sunucuda",8,GOLD)
    for x,y,title,owner,tech,edge in [
        (960,355,"Sim","A - Badu","Deterministik motor",GOLD),
        (510,732,"Client","B - Kutay","Phaser","#75caff"),
        (1410,732,"Server","C - Burak","Colyseus + Postgres","#75caff")]:
        panel(p,x,y,810,296,edge)
        label(p,x,y-80,title,11,edge)
        label(p,x,y+7,owner,7)
        label(p,x,y+84,tech,6)
    for t in (-1,1):
        arrow(p,(960+t*435,372),(960+t*593,550))
    draw = ImageDraw.Draw(p)
    for x in (510,1410):
        draw.line([(x,900),(x,966), (960+(180 if x>960 else -180),966)],ICE,8)
    label(p,960,960,"Railway",8,GOLD)
    return p


def parity(block):
    """QR 4-M için blok başına 18 Reed-Solomon simgesi."""
    def multiply(a,b):
        value = 0
        while b:
            if b & 1:
                value ^= a
            a = (a << 1) ^ (0x11d if a & 128 else 0)
            b >>= 1
        return value

    generator = [1]
    root = 1
    for _ in range(18):
        generator = [a ^ multiply(b,root) for a,b in zip(generator+[0],[0]+generator)]
        root = multiply(root,2)
    work = block+[0]*18
    for i in range(len(block)):
        lead = work[i]
        for j,g in enumerate(generator):
            work[i+j] ^= multiply(lead,g)
    return work[-18:]


def qr_code():
    # Sürüm 4, M, bayt kipi, iki eşit blok, maske 0.
    raw = URL.encode("ascii")
    assert len(raw) <= 62
    bits = f"0100{len(raw):08b}" + "".join(f"{b:08b}" for b in raw) + "0000"
    data = [int(bits[i:i+8],2) for i in range(0,len(bits),8)]
    data = (data+[236,17]*32)[:64]
    a,b = data[:32],data[32:]
    stream = iter("".join(f"{v:08b}" for pair in zip(a+parity(a),b+parity(b))
                          for v in pair)+"0000000")
    grid = np.full((33,33),-1,dtype=int)
    y,x = np.indices(grid.shape)
    grid[6,:] = grid[:,6] = 1-np.arange(33)%2
    for cx,cy in ((3,3),(29,3),(3,29),(26,26)):
        dist = np.maximum(abs(x-cx),abs(y-cy))
        radius = 2 if cx == 26 else 4
        grid[dist <= radius] = (dist[dist <= radius] % 2 == 0 if radius == 2
                                else np.isin(dist[dist <= radius],[0,1,3]))
    first = [(8,i) for i in range(6)]+[(8,7),(8,8),(7,8)]+[(i,8) for i in range(5,-1,-1)]
    second = [(32-i,8) for i in range(8)]+[(8,i) for i in range(26,33)]
    for positions in (first,second):
        for i,(col,row) in enumerate(positions):
            grid[row,col] = (0x5412 >> i) & 1
    grid[25,8] = 1
    for index,right in enumerate(range(32,0,-2)):
        if right <= 6:
            right -= 1
        for row in (range(33) if index%2 else reversed(range(33))):
            for col in (right,right-1):
                if grid[row,col] == -1:
                    grid[row,col] = int(next(stream)) ^ ((row+col)%2 == 0)
    assert next(stream,None) is None
    pixels = (1-np.pad(grid,4))*255
    return Image.fromarray(pixels.astype("uint8")).convert("RGBA")


def closing():
    p = world()
    place(p,"logo",600,335)
    place(p,qr_code(),1510,366,14)
    for x,name in zip((320,600,880),("Badu","Kutay","Burak")):
        label(p,x,585,name,8,GOLD)
    panel(p,960,790,1770,146,"#76b8db")
    label(p,960,784,URL,6)
    label(p,960,964,"Ses efektleri: elevenlabs.io",6)
    return p


if __name__ == "__main__":
    OUT.mkdir(parents=True,exist_ok=True)
    for name,render in [("acilis",opening),("dongu",cycle),("mimari",architecture),("kapanis",closing)]:
        render().save(OUT / (name+".png"))
