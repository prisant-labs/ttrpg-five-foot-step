// The browser entry of the platform contract. e2e/editor-platform-contract.cjs bundles this file with rolldown, adds it to a page served over
// http in Chromium, Firefox and WebKit, and calls window.FFSPlatformContract.run(<rig name>) once per name in PAGE_RIGS.
// L0 lists the in-memory reference rig only: it proves the checks themselves run in each browser. L1 adds the web adapter's rig here (built on
// the page's real localStorage, window.open, navigator.clipboard and file input, each with a spy), and from then on the browser run is the
// proof of acceptance criterion 2 of stage R1.7. tests/platform-contract.test.ts runs the rigs that work in Node.
import { runContract, type CheckResult, type ContractRig } from "../platform-contract";
import { memoryRig } from "./memory-platform";

export const PAGE_RIGS: Record<string, () => ContractRig> = {
  memory: () => memoryRig("memory (in a browser page)"),
};

async function run(name: string): Promise<CheckResult[]> {
  const make = PAGE_RIGS[name];
  if (!make) return [{ id: "rig", title: "rig " + name, ok: false, detail: "no rig named " + name + "; known: " + Object.keys(PAGE_RIGS).join(", ") }];
  return runContract(make());
}

(globalThis as { FFSPlatformContract?: unknown }).FFSPlatformContract = { rigs: Object.keys(PAGE_RIGS), run };
