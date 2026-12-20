// Fixture for tests/proof-tool-imports.test.ts. A tiny core module that owns the name History.
export const History = {
  create() { return { ops: [] }; },
  push(h, op) { h.ops.push(op); return h.ops.length; },
};
