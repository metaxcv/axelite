# Axelite Architecture

Axelite follows a strict modular microkernel layout designed to stay framework-independent and static-host compatible:

1. **Zero UI** — No DOM shell, desktop, taskbar, launcher, or terminal is rendered by the kernel.
2. **One Shared Core** — All device targets share the exact same kernel runtime, version (`0.1`), and public API (`1.0.0`).
3. **Isolated Device Modules** — Hardware-specific behaviors live in `src/devices/{pc,laptop,mobile,tablet,tv,vr}/` and implement the shared `DeviceAdapter` interface.
4. **Honest Capabilities** — Browser APIs cannot expose physical RAM, CPU temperature, or low-level firmware details. Detectors return `null` / `'unavailable'` or explicitly label browser estimates.
5. **Lifecycle Safety** — Services start in topological dependency order and shut down in reverse; event handler errors are isolated and routed into `ErrorReporter`; logs redact sensitive keys and Bearer tokens automatically.
