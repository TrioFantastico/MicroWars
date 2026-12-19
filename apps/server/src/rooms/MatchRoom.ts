import { Room } from '@colyseus/core';
import { STATE_PATCH_HZ } from '@microwars/shared';
import { createInitialState, type MatchState } from './MatchState.js';

/** 1v1 oda. Oda kodu, aşama döngüsü ve motor bağlantısı Blok 1'de (parça C). */
export class MatchRoom extends Room<{ state: MatchState }> {
  override maxClients = 2;

  override onCreate(): void {
    this.state = createInitialState();
    this.patchRate = 1000 / STATE_PATCH_HZ;
  }
}
