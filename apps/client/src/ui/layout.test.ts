import { describe, expect, it } from 'vitest';
import { buttonRowX } from './layout';

describe('buttonRowX', () => {
  it('tek buton ortada, ikisi ve üçü simetrik', () => {
    expect(buttonRowX(1, 640, 320)).toEqual([640]);
    expect(buttonRowX(2, 640, 320)).toEqual([480, 800]);
    expect(buttonRowX(3, 640, 320)).toEqual([320, 640, 960]);
  });
});
