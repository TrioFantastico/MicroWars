import importlib
import json
import sys
from math import ceil
from pathlib import Path

import bpy

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parents[1]
sys.path.insert(0, str(SCRIPTS))
import sheet
from render_common import materials, render_frame, setup
from structures.parts import Model


def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    balance = json.loads((ROOT / "packages/shared/data/balance.json").read_text())
    structures = balance["buildings"] | balance["defenses"]
    if len(args) != 1 or args[0] not in structures:
        raise ValueError("balance.json buildings veya defenses içinde geçerli bir yapı kimliği gerekli")
    asset = args[0]
    if not (SCRIPTS / "structures" / f"{asset}.py").is_file():
        raise ValueError(f"{asset} modeli bulunamadı")
    model = importlib.import_module("structures." + asset)
    spec = structures[asset]
    size = spec["size"]
    animations = {state: dict(frames=1, fps=1, loop=False)
                  for state in ("intact", "destroyed")}
    if "attack" in spec:
        animations["attack"] = dict(frames=4, fps=10, loop=False)

    cache = ROOT / "assets/renders" / asset
    cache.mkdir(parents=True, exist_ok=True)
    # İzometrik taban genişliği 16*(w+h) piksel. Kenarlarda boşluk bırak.
    n = max(96, 16 * ceil(size["w"] + size["h"] + 3))
    scene = setup(n)
    palette = materials()
    frames = []
    for state, animation in animations.items():
        for i in range(animation["frames"]):
            parts = Model(palette, size["w"], size["h"])
            parts.foundation(state == "destroyed")
            model.build(parts, state, i)
            frames.append(render_frame(scene, cache, f"{state}_{i:02d}"))
            for obj in parts.objects:
                mesh = obj.data
                bpy.data.objects.remove(obj, do_unlink=True)
                bpy.data.meshes.remove(mesh)
    sheet.save(asset, frames, ROOT / "apps/client/public/assets/structures" / asset,
               cache, structure_animations=animations)
    print(f"{asset}: {len(frames)} kare doğrulandı")


main()
