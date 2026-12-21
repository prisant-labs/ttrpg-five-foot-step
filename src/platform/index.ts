// The one door to the platform layer (stage R1.7). Callers import from here, never from an adapter (rule platform-adapters-private).
// L1 exported the web adapter's storage part, L2 adds its files part. L3 completes the adapter, and L4 turns this file into the build-time
// choice between the web adapter and the desktop adapter.
import { webStorage } from "./web-storage";
import { webFiles } from "./web-files";

export const platform = { ...webStorage, files: webFiles };
