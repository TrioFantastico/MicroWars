import { balance, type Balance } from '@microwars/shared';

/** Havanın kaldırıldığı balance: havan tanımı durur, sınırı 0'dır, yerine ikinci okçu kulesi gelir. */
export const noHavanBalance: Balance = {
  ...balance,
  village: {
    ...balance.village,
    defaultDefenses: [
      { id: 'okcu_kulesi_1', type: 'okcu_kulesi', x: 17, y: 7 },
      { id: 'okcu_kulesi_2', type: 'okcu_kulesi', x: 18, y: 10 },
      { id: 'barikat_1', type: 'barikat', x: 8, y: 10 },
    ],
    maxDefenses: { okcu_kulesi: 2, havan: 0, barikat: 1 },
  },
};

/** Havan kaldırılmadan önce kaydedilmiş, yükseltilmiş ve taşınmış savunmalar. */
export const legacyDefenses = [
  { id: 'okcu_kulesi_1', type: 'okcu_kulesi', x: 25, y: 5, level: 3 },
  { id: 'havan_1', type: 'havan', x: 18, y: 10, level: 2 },
  { id: 'barikat_1', type: 'barikat', x: 9, y: 12, level: 2 },
];

/** `legacyDefenses` sıfırlanınca beklenen savunmalar. */
export const migratedDefenses = [
  { id: 'okcu_kulesi_1', type: 'okcu_kulesi', x: 17, y: 7, level: 3 },
  { id: 'okcu_kulesi_2', type: 'okcu_kulesi', x: 18, y: 10, level: 1 },
  { id: 'barikat_1', type: 'barikat', x: 8, y: 10, level: 2 },
];
