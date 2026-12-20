// Fixture for tests/proof-tool-types-only.test.ts: the same file after conversion. Types only.
export function area(w: number, h: number): number {
  const unit: number = 5;
  return w * unit * (h * unit);
}
export const Sizes: { small: number; large: number } = { small: 1, large: 3 };
