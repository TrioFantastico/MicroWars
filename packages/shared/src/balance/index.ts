import rawBalance from '../../data/balance.json' with { type: 'json' };
import { BalanceSchema, type Balance } from './schema.js';

export * from './schema.js';

/** Ham veriyi doğrular; hatalıysa açıklayıcı bir hata fırlatır. */
export function parseBalance(raw: unknown): Balance {
  return BalanceSchema.parse(raw);
}

/** data/balance.json'un doğrulanmış hali. Tüm paketler değerleri buradan okur. */
export const balance: Balance = parseBalance(rawBalance);
