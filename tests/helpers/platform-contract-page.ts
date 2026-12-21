// The browser entry of the platform contract. e2e/editor-platform-contract.cjs bundles this file with rolldown, adds it to a page served over
// http in Chromium, Firefox and WebKit, and calls window.FFSPlatformContract.run(<rig name>) once per name in PAGE_RIGS.
// L0 listed the in-memory reference rig only: it proves the checks themselves run in each browser. L1 added the web adapter's storage part, over
// the page's real localStorage, L2 its files part, over the page's real document (a hidden file input, a download link and the drop zone, each
// with a spy), and L3 completes the adapter: window.open, navigator.clipboard, the address bar and navigator.onLine, with spies. The web rig runs
// every check but the three held-file checks of a desktop idea (WEB_CHECKS). The browser run is the proof of acceptance criterion 2 of stage R1.7.
// tests/platform-contract.test.ts runs the rigs that work in Node.
import { CHECKS, runContract, type CheckResult, type ContractRig } from "../platform-contract";
import { memoryRig } from "./memory-platform";
import { pageHost } from "./web-storage-rig";
import { pageFilesHost } from "./web-files-rig";
import { pageMiscHost } from "./web-misc-rig";
import { WEB_CHECKS, webRig } from "./web-rig";

export interface PageRig {
  make(): ContractRig;
  /** Which checks this rig runs; all of them when absent. */
  only?: (id: string) => boolean;
}

export const PAGE_RIGS: Record<string, PageRig> = {
  memory: { make: () => memoryRig("memory (in a browser page)") },
  web: { make: () => webRig("web (real window, localStorage and document)", pageHost(), pageFilesHost, pageMiscHost), only: WEB_CHECKS },
};

async function run(name: string): Promise<CheckResult[]> {
  const rig = PAGE_RIGS[name];
  if (!rig) return [{ id: "rig", title: "rig " + name, ok: false, detail: "no rig named " + name + "; known: " + Object.keys(PAGE_RIGS).join(", ") }];
  return runContract(rig.make(), rig.only);
}

/** How many checks each rig runs, so the browser script can tell a rig that ran everything it should from one that ran nothing. */
const expected: Record<string, number> = Object.fromEntries(Object.entries(PAGE_RIGS).map(([n, r]) => [n, CHECKS.filter((c) => !r.only || r.only(c.id)).length]));

(globalThis as { FFSPlatformContract?: unknown }).FFSPlatformContract = { rigs: Object.keys(PAGE_RIGS), expected, run };
