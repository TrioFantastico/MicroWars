import Phaser from 'phaser';
import { sound } from './audio/SoundManager';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { BattleScene } from './scenes/BattleScene';
import { ErrorScene } from './scenes/ErrorScene';
import { LobbyScene } from './scenes/LobbyScene';
import { IntroScene } from './scenes/phases';
import { PlacementScene } from './scenes/PlacementScene';
import { RaidResultScene } from './scenes/RaidResultScene';
import { RaidScene } from './scenes/RaidScene';
import { ResultScene } from './scenes/ResultScene';
import { SoundTestScene } from './scenes/SoundTestScene';
import { SquadScene } from './scenes/SquadScene';
import { TransitionScene } from './scenes/TransitionScene';
import { StatusScene } from './scenes/StatusScene';
import { WaitingScene } from './scenes/WaitingScene';
import { VillageScene } from './villageScreen/VillageScene';

// Sesler kendi WebAudio yöneticimizde (ilk dokunuşta açılır); Phaser'ın ses sistemi kapalı.
sound.init();

// Yatay ekran, mantıksal çözünürlük 1280x720; FIT ile web ve Android'e ölçeklenir.
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#1b1f2a',
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  // Fare + dokunmatik birlikte; çoklu dokunma (ör. kamera + sürükleme) için 2 parmak.
  input: { activePointers: 2 },
  audio: { noAudio: true },
  scene: [
    BootScene,
    MenuScene,
    SquadScene,
    LobbyScene,
    IntroScene,
    PlacementScene,
    BattleScene,
    TransitionScene,
    RaidScene,
    RaidResultScene,
    ResultScene,
    WaitingScene,
    VillageScene,
    ErrorScene,
    SoundTestScene,
    // En sonda: diğer sahnelerin üstünde çizilir.
    StatusScene,
  ],
});
