// Oyun seslerini ElevenLabs Sound Effects API ile üretir → apps/client/public/assets/sounds/<ad>.mp3
//
// Çalıştırma (kökte; anahtar yalnızca ortamdan okunur, istemciye/commit'e girmez):
//   node --env-file=.env scripts/generate-sounds.mjs                 # eksik dosyaları üret
//   node --env-file=.env scripts/generate-sounds.mjs --only arrow_shot
//   node --env-file=.env scripts/generate-sounds.mjs --only barbar_charge --force
//
// --only <ad>: yalnız o ses (barbar_charge çeşitleri _2, _3 dahil; tam ad da verilebilir).
// --force: var olan dosyanın üstüne yaz. --dry: istek atmadan maliyeti göster.
// API: POST https://api.elevenlabs.io/v1/sound-generation (doküman 2026-12-20'de doğrulandı).
// Maliyet: süre verildiğinde saniye başına 40 kredi; süre her zaman elle verilir.

import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STYLE = ', retro fantasy RPG game sound effect, punchy, clean, no music';

/** Ses listesi: ad (dosya adı), prompt, süre (sn), döngü, stil eki. */
const SOUNDS = [
  {
    name: 'arrow_shot',
    seconds: 0.7,
    prompt: 'Single bow shot, taut string twang then fast arrow whoosh',
  },
  { name: 'arrow_hit', seconds: 0.5, prompt: 'Arrow thud into leather and wood, short' },
  { name: 'magic_cast', seconds: 1.5, prompt: 'Fantasy spell cast, rising sparkling energy' },
  { name: 'magic_hit', seconds: 1.2, prompt: 'Magic energy burst impact, soft echo' },
  ...['barbar_charge', 'barbar_charge_2', 'barbar_charge_3'].map((name) => ({
    name,
    seconds: 2.5,
    prompt: 'Group of barbarian warriors shouting a deep battle cry while charging',
  })),
  ...['goblin_charge', 'goblin_charge_2'].map((name) => ({
    name,
    seconds: 2,
    prompt: 'Small goblins group, high-pitched cackling war cry',
  })),
  {
    name: 'goblin_run',
    seconds: 4,
    loop: true,
    prompt: 'Many small light feet running fast on dirt',
  },
  { name: 'dev_step', seconds: 1, prompt: 'One giant heavy footstep, deep ground thump' },
  { name: 'dev_roar', seconds: 2, prompt: 'Deep giant roar, powerful' },
  { name: 'war_horn', seconds: 3, prompt: 'Viking war horn, single long blow' },
  { name: 'meteor_fall', seconds: 1.5, prompt: 'Meteor falling, fiery whoosh growing louder' },
  { name: 'meteor_impact', seconds: 3, prompt: 'Massive meteor explosion, deep bass, debris' },
  { name: 'collapse', seconds: 3, prompt: 'Stone building collapsing, rubble and dust' },
  {
    name: 'battle_loop',
    seconds: 15,
    loop: true,
    style: false,
    prompt:
      'Medieval battlefield ambience, distant shouting, clashing swords and shields, no music',
  },
];

const API = 'https://api.elevenlabs.io/v1';
const MODEL = 'eleven_text_to_sound_v3';
const OUTPUT_FORMAT = 'mp3_44100_128';
const PROMPT_INFLUENCE = 0.5;
const CREDITS_PER_SECOND = 40;
/** Bu çalıştırmada harcanabilecek en fazla kredi; aşılacaksa durur. */
const CREDIT_BUDGET = 3500;
const MIN_SECONDS = 0.5;
const MAX_SECONDS = 30;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'apps/client/public/assets/sounds');

function parseArgs(argv) {
  const args = { only: null, force: false, dry: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') args.only = argv[++i] ?? null;
    else if (argv[i] === '--force') args.force = true;
    else if (argv[i] === '--dry') args.dry = true;
    else throw new Error(`bilinmeyen argüman: ${argv[i]}`);
  }
  return args;
}

function selected({ only, force }) {
  const list = only
    ? SOUNDS.filter((s) => s.name === only || s.name.replace(/_\d+$/, '') === only)
    : SOUNDS;
  if (only && list.length === 0) throw new Error(`listede yok: ${only}`);
  return list.filter((s) => force || !existsSync(join(outDir, `${s.name}.mp3`)));
}

/** Süre her zaman elle verilir; aralık dışıysa üretmeden durur. */
function cost(sound) {
  if (!(sound.seconds >= MIN_SECONDS && sound.seconds <= MAX_SECONDS))
    throw new Error(`${sound.name}: süre ${MIN_SECONDS}-${MAX_SECONDS} sn olmalı`);
  return Math.ceil(sound.seconds * CREDITS_PER_SECOND);
}

function headers(key) {
  return { 'xi-api-key': key, 'Content-Type': 'application/json' };
}

/** Hata gövdesinden yalnız durum ve mesaj (anahtar asla yazılmaz). */
async function apiError(res) {
  let detail;
  try {
    const body = await res.json();
    const d = body?.detail;
    detail = typeof d === 'string' ? d : (d?.status ?? d?.message ?? JSON.stringify(d ?? body));
  } catch {
    detail = res.statusText;
  }
  return new Error(`HTTP ${res.status}: ${detail}`);
}

async function usedCredits(key) {
  const res = await fetch(`${API}/user/subscription`, { headers: headers(key) });
  if (!res.ok) throw await apiError(res);
  const s = await res.json();
  return { used: s.character_count, limit: s.character_limit };
}

async function generate(key, sound) {
  const url = `${API}/sound-generation?output_format=${OUTPUT_FORMAT}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: headers(key),
    body: JSON.stringify({
      text: sound.prompt + (sound.style === false ? '' : STYLE),
      duration_seconds: sound.seconds,
      prompt_influence: PROMPT_INFLUENCE,
      loop: sound.loop === true,
      model_id: MODEL,
    }),
  });
  if (!res.ok) throw await apiError(res);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length === 0) throw new Error(`${sound.name}: boş yanıt`);
  const file = join(outDir, `${sound.name}.mp3`);
  writeFileSync(file, data);
  return data.length;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const todo = selected(args);
  const estimate = todo.reduce((sum, s) => sum + cost(s), 0);
  console.log(`Üretilecek: ${todo.map((s) => s.name).join(', ') || '(yok)'}`);
  console.log(`Tahmini kredi: ${estimate} (bütçe ${CREDIT_BUDGET})`);
  if (todo.length === 0 || args.dry) return;
  if (estimate > CREDIT_BUDGET) {
    console.error('Bütçe aşılıyor; durduruldu. Onay alıp CREDIT_BUDGET değiştirin.');
    process.exitCode = 2;
    return;
  }
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    console.error('ELEVENLABS_API_KEY yok (node --env-file=.env ile çalıştırın).');
    process.exitCode = 1;
    return;
  }
  mkdirSync(outDir, { recursive: true });
  // Anahtarın abonelik okuma izni yoksa kredi takibi atlanır (tahmin geçerli).
  const before = await usedCredits(key).catch((error) => {
    console.warn(`Kredi okunamadı (${error.message}); tahmin kullanılacak.`);
    return null;
  });
  if (before && before.limit - before.used < estimate) {
    console.error(`Kalan kredi yetmiyor: ${before.limit - before.used} < ${estimate}`);
    process.exitCode = 2;
    return;
  }
  let failed = false;
  for (const sound of todo) {
    try {
      const bytes = await generate(key, sound);
      console.log(`✓ ${sound.name}.mp3  ${sound.seconds} sn  ${(bytes / 1024).toFixed(0)} KB`);
    } catch (error) {
      console.error(`✗ ${sound.name}: ${error.message}`);
      failed = true;
      break; // yetki/kredi hatasında devam etme
    }
  }
  const after = before ? await usedCredits(key).catch(() => null) : null;
  if (before && after) console.log(`Harcanan kredi: ${after.used - before.used}`);
  const total = SOUNDS.map((s) => join(outDir, `${s.name}.mp3`))
    .filter(existsSync)
    .reduce((sum, f) => sum + statSync(f).size, 0);
  console.log(`Klasör toplamı: ${(total / 1024 / 1024).toFixed(2)} MB`);
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
