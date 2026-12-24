# Device Adaptation & Release Packaging

Each device folder in `src/devices/<type>/` contains:

- `config.ts` — Strongly typed default configuration for that form factor.
- `adapter.ts` — Distinct hardware adaptation logic implementing `DeviceAdapter`.
- `index.ts` — Exports the `DeviceModule` descriptor and adapter types.

## Switching Devices at Runtime

```ts
await kernel.switchDeviceAdapter('tv');
```

## Static Hosting Compatibility

Axelite runs strictly in the browser using standard Web APIs (IndexedDB, Web Workers, Service Workers, StorageManager, Gamepad, WebXR, VisualViewport, Battery Status API). Distributions built on Axelite can be deployed directly to:

- GitHub Pages
- Netlify
- Cloudflare Pages

Generate a cache-first service worker via `OfflineManager.generateServiceWorkerScript({ cacheName, precacheUrls })` and register it using `kernel.offline.register({ scriptUrl: '/sw.js' })`.
