import Phaser from 'phaser';
import { sound, type PlayOptions } from '../audio/SoundManager';
import { RECIPES, type SoundId } from '../audio/recipes';
import { balance } from '@microwars/shared';
import { COLLAPSE_FX } from '../effects/impactConfig';
import { SceneKey } from '../flow/session';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';
import { FontSize, TextColors } from '../ui/theme';

/** Izgara (px). */
const GRID = { columns: 5, left: 140, top: 140, dx: 250, dy: 76, width: 236, height: 64 } as const;
const HINT_Y = 88;
const PAN_STEPS = [0, -0.6, 0.6] as const;
const PAN_TEXT: Record<(typeof PAN_STEPS)[number], string> = {
  0: 'Konum: orta',
  [-0.6]: 'Konum: sol',
  0.6: 'Konum: sağ',
};

interface Entry {
  label: string;
  id: SoundId;
  options?: PlayOptions;
}

/**
 * Geliştirme: ?sestest=1 ile her sesi tek tek dinleme listesi (Boot yalnız geliştirmede açar).
 * Sesler recipes.ts / characterRecipes.ts / impactConfig.ts'ten; burada yalnızca çalınır.
 */
export class SoundTestScene extends Phaser.Scene {
  private pan: (typeof PAN_STEPS)[number] = 0;

  constructor() {
    super(SceneKey.SoundTest);
  }

  create(): void {
    addTitle(this, 'Ses testi', 40);
    addLabel(
      this,
      this.scale.width / 2,
      HINT_Y,
      'Bir sese dokun. Ses kapalıysa sağ üstten aç.',
      TextColors.muted,
    );
    const entries: Entry[] = [
      ...(Object.keys(RECIPES) as SoundId[]).map((id) => ({ label: id, id })),
      {
        label: 'meteorFall (gecikme)',
        id: 'meteorFall',
        options: { durationMs: (balance.abilities.meteor?.delay ?? 1) * 1000 },
      },
      {
        label: 'bina (küçük)',
        id: 'buildingCollapse',
        options: { intensity: COLLAPSE_FX.minIntensity },
      },
      { label: 'bina (en büyük)', id: 'buildingCollapse', options: { intensity: 1 } },
    ];
    entries.forEach((e, i) => {
      const x = GRID.left + (i % GRID.columns) * GRID.dx;
      const y = GRID.top + Math.floor(i / GRID.columns) * GRID.dy;
      new Button(
        this,
        x,
        y,
        e.label,
        () => sound.play(e.id, { ...e.options, pan: this.pan || undefined }),
        { width: GRID.width, height: GRID.height, fontSize: FontSize.small },
      );
    });
    const rows = Math.ceil(entries.length / GRID.columns);
    const y = GRID.top + rows * GRID.dy + GRID.dy / 2;
    const panButton: Button = new Button(
      this,
      GRID.left,
      y,
      PAN_TEXT[this.pan],
      () => {
        this.pan = PAN_STEPS[(PAN_STEPS.indexOf(this.pan) + 1) % PAN_STEPS.length]!;
        panButton.setText(PAN_TEXT[this.pan]);
      },
      { width: GRID.width, height: GRID.height, fontSize: FontSize.small },
    );
    new Button(this, GRID.left + GRID.dx, y, 'Kısma (duck)', () => sound.duck(400, 0.3), {
      width: GRID.width,
      height: GRID.height,
      fontSize: FontSize.small,
    });
    new Button(this, GRID.left + GRID.dx * 4, y, 'Menü', () => this.scene.start(SceneKey.Menu), {
      width: GRID.width,
      height: GRID.height,
      fontSize: FontSize.small,
    });
  }
}
