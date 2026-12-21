// The browser entry of the platform contract. e2e/editor-platform-contract.cjs bundles this file with rolldown, adds it to a page served over
// http in Chromium, Firefox and WebKit, and calls window.FFSPlatformContract.run(<rig name>) once per name in PAGE_RIGS.
// L0 listed the in-memory reference rig only: it proves the checks themselves run in each browser. L1 adds the web adapter's storage part, over
// the page's real localStorage, running only the storage checks (prefs.*, autosave.*, handoff.*) until L2 and L3 complete the adapter (they add
// the window.open, navigator.clipboard and file input rigs, each with a spy). From then on the browser run is the proof of acceptance
// criterion 2 of stage R1.7. tests/platform-contract.test.ts runs the rigs that work in Node.
import { CHECKS, runContract, type CheckResult, type ContractRig } from "../platform-contract";
import { memoryRig } from "./memory-platform";
import { STORAGE_CHECKS, pageHost, webStorageRig } from "./web-storage-rig";

export interface PageRig {
  make(): ContractRig;
  /** Which checks this rig runs; all of them when absent. */
  only?: (id: string) => boolean;
}

export const PAGE_RIGS: Record<string, PageRig> = {
  memory: { make: () => memoryRig("memory (in a browser page)") },
  "web storage": { make: () => webStorageRig("web storage (real localStorage)", pageHost()), only: STORAGE_CHECKS },
};

async function run(name: string): Promise<CheckResult[]> {
  const rig = PAGE_RIGS[name];
  if (!rig) return [{ id: "rig", title: "rig " + name, ok: false, detail: "no rig named " + name + "; known: " + Object.keys(PAGE_RIGS).join(", ") }];
  return runContract(rig.make(), rig.only);
}

/** How many checks each rig runs, so the browser script can tell a rig that ran everything it should from one that ran nothing. */
const expected: Record<string, number> = Object.fromEntries(Object.entries(PAGE_RIGS).map(([n, r]) => [n, CHECKS.filter((c) => !r.only || r.only(c.id)).length]));

(globalThis as { FFSPlatformContract?: unknown }).FFSPlatformContract = { rigs: Object.keys(PAGE_RIGS), expected, run };
