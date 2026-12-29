// Bird's-eye tells a walker what the thing under the feet is ("E  Spiral stairs to Level 2"), so everything it can speak of needs a name in src/birdseye/data.ts.
import { expect, it } from "vitest";
import { CATALOG_BY_ID } from "../src/core";
import { CONNECTORS, HAZARDS, NAMES } from "../src/birdseye/data";

it("has a name for every connector and hazard that Bird's-eye speaks of", () => {
  for (const id of [...CONNECTORS, ...HAZARDS] as string[]) { expect(CATALOG_BY_ID[id], id).toBeDefined(); expect(NAMES[id], id).toMatch(/^[A-Z][a-z' -]+$/); }
});
