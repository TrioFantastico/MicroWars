import Phaser from 'phaser';
import { sound, type PlayOptions } from '../audio/SoundManager';
import { RECIPES, type SoundId } from '../audio/recipes';
import {
  fileForSound,
  LOOP_FILES,
  ONE_SHOT_FILES,
  type LoopFile,
  type OneShotFile,
} from '../audio/fileSounds';
import { balance } from '@microwars/shared';
import { COLLAPSE_FX } from '../effects/impactConfig';
import { SceneKey } from '../flow/session';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';
import { FontSize, TextColors } from '../ui/theme';

/** Izgara (px). */
const GRID = { columns: 6, left: 116, top: 130, dx: 210, dy: 54, width: 200, height: 46 } as const;
/** Etiketin sonunda kaynak: dosya mı, sentez mi. */
const SOURCE_TEXT = { file: '[dosya]', synth: '[sentez]', loading: '[…]', none: '[yok]' } as const;
const STATUS_REFRESH_MS = 500;
const HINT_Y = 88;
const PAN_STEPS = [0, -0.6, 0.6] as const;
const PAN_TEXT: Record<(typeof PAN_STEPS)[number], string> = {
  0: 'Konum: orta',
  [-0.6]: 'Konum: sol',
  0.6: 'Konum: sağ',
};

interface Entry {
  label: string;
  id?: SoundId;
  loop?: LoopFile;
  /** Dosyanın belirli çeşidi (1: <ad>, 2: <ad>_2 …). */
  variant?: { name: OneShotFile; n: number };
  options?: PlayOptions;
}

const variantFile = (name: string, n: number): string => (n === 1 ? name : `${name}_${n}`);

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
    // Çeşit listesi dosya istekleri bitince belli olur.
    void sound.whenFilesFetched().then(() => {
      if (this.scene.isActive()) this.buildGrid();
    });
  }

  private buildGrid(): void {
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
      ...LOOP_FILES.map((loop) => ({ label: `${loop} (aç/kapa)`, loop })),
      // Birden çok çeşidi olan her ses: her çeşit ayrı (dB: ham düzey, ×: eşitleme kazancı).
      ...(Object.keys(ONE_SHOT_FILES) as OneShotFile[]).flatMap((name) => {
        const variants = sound.fetchedVariants(name);
        return variants.length < 2
          ? []
          : variants.map((n) => ({ label: variantFile(name, n), variant: { name, n } }));
      }),
    ];
    const buttons = entries.map((e, i) => {
      const x = GRID.left + (i % GRID.columns) * GRID.dx;
      const y = GRID.top + Math.floor(i / GRID.columns) * GRID.dy;
      return new Button(this, x, y, this.labelOf(e), () => this.playEntry(e), {
        width: GRID.width,
        height: GRID.height,
        fontSize: FontSize.tiny,
      });
    });
    // Dosyalar arkada iner; etiketler kaynak belli olana kadar yenilenir.
    this.time.addEvent({
      delay: STATUS_REFRESH_MS,
      loop: true,
      callback: () => entries.forEach((e, i) => buttons[i]!.setText(this.labelOf(e))),
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => sound.stopLoops('test:', 0.2));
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

  private readonly playingLoops = new Set<LoopFile>();

  private playEntry(e: Entry): void {
    if (e.variant) {
      sound.playVariant(e.variant.name, e.variant.n, { pan: this.pan || undefined });
      return;
    }
    if (e.id) {
      sound.play(e.id, { ...e.options, pan: this.pan || undefined });
      return;
    }
    if (!e.loop) return;
    const on = !this.playingLoops.has(e.loop);
    if (on) this.playingLoops.add(e.loop);
    else this.playingLoops.delete(e.loop);
    sound.setLoop(`test:${e.loop}`, e.loop, on ? 1 : 0, this.pan);
  }

  /** "ad [dosya]" / "ad [sentez]"; döngünün sentezi yoksa "[yok]". */
  private labelOf(e: Entry): string {
    if (e.variant) {
      const info = sound.variants(e.variant.name).find((v) => v.variant === e.variant!.n);
      // Çözme ilk dokunuşta: o zamana kadar düzey bilinmez.
      return info
        ? `${e.label}\n${info.rmsDb.toFixed(0)} dB ×${info.gain.toFixed(1)}`
        : `${e.label}\n${SOURCE_TEXT.file}`;
    }
    const name = e.loop ?? (e.id ? fileForSound(e.id) : undefined);
    if (!name) return `${e.label} ${SOURCE_TEXT.synth}`;
    const status = sound.fileStatus(name);
    const text = status === 'synth' && e.loop ? SOURCE_TEXT.none : SOURCE_TEXT[status];
    return `${e.label} ${text}`;
  }
}
