// The one door to the platform layer (stage R1.7). Callers import from here, never from an adapter (rule platform-adapters-private).
// L1 exports the web adapter's storage part. L2 and L3 complete the adapter, and L4 turns this file into the build-time choice between the
// web adapter and the desktop adapter.
export { webStorage as platform } from "./web-storage";
