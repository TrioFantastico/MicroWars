import importlib
import json
import sys
from math import radians
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parents[1]
sys.path.insert(0, str(SCRIPTS))
import render_config as cfg
import sheet
from render_common import materials, render_frame, setup


def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    balance = json.loads((ROOT / "packages/shared/data/balance.json").read_text())
    if len(args) != 1 or args[0] not in balance["champions"]:
        raise ValueError("balance.json champions içinde geçerli bir şampiyon kimliği gerekli")
    character = args[0]
    if not (SCRIPTS / "characters" / f"{character}.py").is_file():
        raise ValueError(f"{character} modeli bulunamadı")
    model = importlib.import_module("characters." + character)
    cache = ROOT / "assets/renders" / character
    cache.mkdir(parents=True, exist_ok=True)
    scene = setup(getattr(model, "FRAME_SIZE", 64))
    root, pose = model.build(materials())
    print("Üçgen:", sum(len(o.data.loop_triangles) for o in scene.objects if o.type == "MESH"))
    frames = []
    for direction, angle in cfg.DIRECTIONS.items():
        root.rotation_euler.z = radians(angle)
        for anim, spec in cfg.ANIMATIONS.items():
            for i in range(spec["frames"]):
                name = f"{anim}_{direction}_{i:02d}"
                pose(anim, i)
                frames.append(render_frame(scene, cache, name))
    sheet.save(character, frames, ROOT / "apps/client/public/assets/champions" / character, cache)
    print(f"{character}: {len(frames)} kare doğrulandı")


main()
