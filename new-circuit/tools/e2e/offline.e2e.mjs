const { suite } = await import(process.env.WEB_GAME_QA);
import { READY, play } from './_helpers.mjs';

await suite('offline', {}, async ({ page, ok, info, url, noErrors }) => {
  await page.goto(`${url}?debug`, { ready: READY });
  ok('service worker registers and takes control', await page.until(`navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)`, 15000));
  await page.goto(`${url}?debug`, { ready: READY }); // second load so everything is cached by the worker
  ok('app shell is cached', await page.until(`caches.keys().then(async ks => { for (const k of ks) { if ((await (await caches.open(k)).keys()).length >= 3) return true; } return false; })`, 15000));
  await page.send('Network.enable');
  await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  const loaded = await page.goto(`${url}?debug`, { ready: READY, timeout: 15000 });
  ok('game launches while offline (AC-18)', loaded);
  ok('game is playable while offline', loaded && await play(page));
  await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  noErrors();
});
