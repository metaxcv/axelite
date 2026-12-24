# Public API Reference (v1.0.0)

Import everything from `src/index.ts`:

## Kernel
- `createAxeliteKernel(options?)` / `new AxeliteKernel(options?)`
- `kernel.boot()`, `kernel.shutdown(options?)`, `kernel.getSnapshot()`
- `kernel.switchDeviceAdapter(deviceType | adapter)`
- `kernel.getSystemInfo()`, `kernel.formatSystemInfo(options?)`
- Constants: `KERNEL_NAME` (`"Axelite"`), `KERNEL_VERSION` (`"0.1"`), `KERNEL_IDENTITY` (`"Axelite 0.1"`), `API_VERSION` (`"1.0.0"`)

## Subsystems
- `kernel.events`: `on`, `once`, `off`, `onAny`, `emit`, `getHistory`, `clearHistory`
- `kernel.services`: `register`, `unregister`, `get`, `require`, `list`, `resolveOrder`, `startService`, `startAll`, `stopService`, `stopAll`
- `kernel.apps`: `register`, `unregister`, `launch`, `suspend`, `resume`, `stop`, `stopAll`, `get`, `list`, `getActiveCount`
- `kernel.fs`: `open`, `close`, `mkdir`, `writeFile`, `readFile`, `readText`, `exists`, `stat`, `list`, `rename`, `remove`, `clear`, `getUsageBytes`, `estimateStorage`
- `kernel.permissions`: `setDefaultPolicy`, `grant`, `deny`, `revoke`, `revokeAll`, `check`, `has`, `assert`, `listGrants`
- `kernel.workers`: `isSupported`, `runTask`, `runInlineTask`, `terminate`, `terminateAll`, `list`, `getActiveCount`
- `kernel.offline`: `isSupported`, `register`, `unregister`, `checkForUpdates`, `getStatus`, `OfflineManager.generateServiceWorkerScript`
- `kernel.notifications`: `notify`, `info`, `warn`, `error`, `dismiss`, `list`, `clear`, `subscribe`
- `kernel.diagnostics`: `getThresholds`, `setThresholds`, `measureHeap`, `snapshot`
- `kernel.logger`: `debug`, `info`, `warn`, `error`, `log`, `getLogs`, `subscribe`, `clear`
- `kernel.errors`: `report`, `getReports`, `subscribe`, `clear`
