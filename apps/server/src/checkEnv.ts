import './config.js'; // .env'yi yükler
import { productionEnvErrors } from './env.js';

// Hem index.ts'in ilk import'u, hem de konteynerde migration'dan önce tek başına çalışır.
const errors = productionEnvErrors(process.env);
if (errors.length > 0) {
  console.error(
    ['Sunucu başlatılamadı, ortam değişkenleri eksik veya hatalı:', ...errors].join('\n  - '),
  );
  process.exit(1);
}
