// Until R1.6 T11 deletes src/core/gridwalk-core.d.ts, the tests see the core modules through that hand-written file, not through the modules'
// own types. So a converted module could drift from what the tests are typed against without any error. Each line below assigns a converted
// module to the declarations of the names it shares with gridwalk-core.d.ts: npm run typecheck fails here if a real signature stops satisfying
// its declaration. Add a line when a core file becomes TypeScript (history T1, model T3, library T2, generators T4); T11 deletes this file.
import { expect, it } from "vitest";
import type * as Core from "../src/core/gridwalk-core";
import * as Generators from "../src/core/generators";
import * as History from "../src/core/history";
import * as Library from "../src/core/library";
import * as Model from "../src/core/model";

type Declared<M> = { [K in keyof typeof Core & keyof M]: (typeof Core)[K] };

const generators: Declared<typeof Generators> = Generators;
const history: Declared<typeof History> = History;
const library: Declared<typeof Library> = Library;
const model: Declared<typeof Model> = Model;

it("the converted core modules satisfy their declarations in gridwalk-core.d.ts", () => {
  expect(Object.keys(generators)).toContain("Generators");
  expect(Object.keys(history)).toContain("createHistory");
  expect(Object.keys(library)).toContain("Library");
  expect(Object.keys(model).length).toBeGreaterThan(50);
});
