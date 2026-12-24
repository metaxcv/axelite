# Axelite — Web Kernel

**Kernel:** `Axelite 0.1` · **Public API:** `1.0.0` · **License:** Apache-2.0

Axelite is a framework-independent TypeScript kernel foundation for building browser-based operating systems. It provides **zero built-in UI** — no desktop, taskbar, launcher, or terminal — so distributions can build completely different interfaces on top of one shared kernel.

## Core Subsystems

- **Kernel Runtime (`src/kernel/`)** — Boot, shutdown, state machine, lifecycle events, centralized error reporting (`AxeliteError` + `ErrorReporter`), Web Worker background tasks, and Service Worker offline manager.
- **Event System (`src/events/`)** — Type-safe `EventBus` with `on`, `once`, `off`, `onAny`, bounded history, and isolated handler error reporting.
- **Service Manager (`src/services/`)** — Registration, topological dependency resolution, cycle detection, ordered startup, and reverse shutdown.
- **Application Lifecycle (`src/applications/`)** — Register, launch, suspend, resume, stop, and unregister apps with scoped permission checks.
- **Virtual Filesystem (`src/filesystem/`)** — POSIX-like filesystem persisted in **IndexedDB** with directories, binary/text files, `stat`, `list`, `rename`, `remove`, usage totals, and storage quota estimation.
- **Permissions (`src/permissions/`)** — Capability-based access control supporting wildcard scopes (`fs:*`, `*`), expiration timestamps, explicit denies, and audit events.
- **Notifications (`src/notifications/`)** — Centralized `INFO`, `WARNING`, and `ERROR` notification hub with filtering, dismissal, and subscriptions.
- **Diagnostics (`src/diagnostics/`)** — Tracks JS heap (when exposed by browser), storage quota, uptime, active apps, running services, and background tasks with configurable warning thresholds. Never fabricates physical RAM or CPU temperature.
- **System Info & Fastfetch (`src/system-info/`)** — Structured `getSystemInfo()` API (`Kernel: Axelite 0.1`) plus customizable Fastfetch/Neofetch text formatter (ASCII logos, colors, labels, fields, order).
- **Logging (`src/logging/`)** — Ring-buffered system event log with filtering, subscription, clearing, and automatic sensitive-key / Bearer-token redaction.

## Device Compatibility

Every supported device type lives in its own folder under `src/devices/` and adapts the **same shared kernel** without duplicating kernel code:

| Folder | Device | Distinct Capabilities |
| --- | --- | --- |
| `src/devices/pc/` | PC | Global keyboard chord/shortcut engine, Pointer Lock control, multi-window workspace metrics |
| `src/devices/laptop/` | Laptop | Battery Status API power governor, trackpad scroll/pinch gesture normalizer, tab-hidden sleep callbacks |
| `src/devices/mobile/` | Mobile | Touch gesture classifier (swipe, long-press, pinch), VisualViewport soft-keyboard insets, haptics, orientation lock |
| `src/devices/tablet/` | Tablet | Stylus pressure/tilt normalizer with palm rejection, dual-pane split-view layout calculator |
| `src/devices/tv/` | Smart TV | D-pad spatial nearest-neighbor focus engine, remote key mapper, overscan safe-area geometry |
| `src/devices/vr/` | VR | WebXR capability probes, reference-space fallback selector, IPD comfort bounds, snap-turn locomotion |

## Project Structure

```text
axelite/
├── src/
│   ├── kernel/
│   ├── devices/
│   │   ├── shared/
│   │   ├── pc/
│   │   ├── laptop/
│   │   ├── mobile/
│   │   ├── tablet/
│   │   ├── tv/
│   │   └── vr/
│   ├── events/
│   ├── services/
│   ├── applications/
│   ├── filesystem/
│   ├── permissions/
│   ├── notifications/
│   ├── diagnostics/
│   ├── system-info/
│   ├── logging/
│   └── index.ts
├── tests/
├── docs/
├── examples/
├── scripts/
│   └── build-releases.ts
├── LICENSE
├── package.json
└── README.md
```

## Quick Start

```ts
import { createAxeliteKernel, pcDeviceModule } from './src/index.ts';

const kernel = createAxeliteKernel({
  distributionName: 'MyWebOS',
  distributionVersion: '0.1',
  deviceAdapter: pcDeviceModule.createAdapter(),
});

await kernel.boot();
await kernel.fs.writeFile('/etc/motd', 'Welcome to MyWebOS');

console.log(await kernel.formatSystemInfo());
// Kernel: Axelite 0.1
```

## Scripts

```bash
npm test             # Run Vitest suite
npm run lint         # Strict TypeScript check (tsc --noEmit)
npm run build        # Production Vite build (static-host compatible)
npm run build:releases  # Build Axelite-{PC,Laptop,Mobile,Tablet,TV,VR}.zip
```

## Static Hosting & Release Packages

Axelite requires no dedicated backend. Run `npm run build:releases` to generate six device-targeted packages in `dist-releases/`:

- `Axelite-PC.zip`
- `Axelite-Laptop.zip`
- `Axelite-Mobile.zip`
- `Axelite-Tablet.zip`
- `Axelite-TV.zip`
- `Axelite-VR.zip`

Each package ships the identical shared Axelite `0.1` kernel alongside its corresponding device adaptation module and manifest.
