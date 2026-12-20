import { matchMaker, type BeforeUpgradeHandler } from '@colyseus/core';

/**
 * Yalnızca verilen adreslerdeki istemcileri kabul eder.
 * HTTP: Colyseus'un bütün yanıtlara (Express uçları ve matchmake) yazdığı CORS başlığını kısıtlar.
 * WebSocket: CORS'a tabi olmadığı için dönen işleyici, başka adresten gelen bağlantıyı 403 ile keser.
 * `Origin` yollamayan istemciler (sağlık denetimi, curl) tarayıcı değildir, engellenmez.
 */
export function restrictOrigins(allowed: readonly [string, ...string[]]): BeforeUpgradeHandler {
  matchMaker.controller.getCorsHeaders = (headers) => {
    const origin = headers.get('origin');
    return {
      // İzinsiz adrese de izinli bir adres yazılır: eşleşmediği için tarayıcı yanıtı engeller.
      'Access-Control-Allow-Origin':
        origin !== null && allowed.includes(origin) ? origin : allowed[0],
      Vary: 'Origin',
    };
  };

  return (request) => {
    const origin = request.headers.get('origin');
    if (origin !== null && !allowed.includes(origin)) return new Response(null, { status: 403 });
  };
}
