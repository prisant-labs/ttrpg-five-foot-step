// The one parser of start-up links (stage R1.7, L0). Both adapters hand it the raw link: the web adapter location.hash, the desktop adapter
// the fragment of a deep link or a command-line argument. It decides only who should open the link; it never decodes or judges a value.
//
// A claimant is a part of the app that opens links with certain keys: the editor's generated-map links (keys v, s, seed, w, h, l, d, z) and its
// map links, which carry a whole map (key map), and later an optional part such as the share links of the accounts plan (proposed), key "share". Claimants are tried in the order given;
// the first that owns any key of the link takes it. A link whose keys nobody owns is "unclaimed": the parser accepts it and reports its keys,
// so a part that loads later can still claim it (it stays pending on startupLink until taken: types.ts), and the editor can fall back to today's behaviour (Generators.decodeLink names what is wrong).
// Keys no claimant owns are listed as unknownKeys even when the link is claimed, as decodeLink already ignores unknown keys from a newer version.
// Pure: no browser, no storage, no clock.

/** A part of the app that opens start-up links carrying any of its keys. */
export interface LinkClaimant {
  readonly name: string;
  readonly keys: readonly string[];
}

export type StartupLinkRoute =
  | { kind: "none" }
  | { kind: "claimed"; by: string; raw: string; keys: string[]; unknownKeys: string[] }
  | { kind: "unclaimed"; raw: string; keys: string[] };

/** The keys of a link, in order, once each: the text before the first "=" of each "&"-separated part. A part with no key (no "=", or "=" first) adds none. */
export function linkKeys(raw: string): string[] {
  const text = raw.startsWith("#") ? raw.slice(1) : raw;
  const out: string[] = [];
  for (const part of text.split("&")) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const key = part.slice(0, eq);
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

/** Route a raw start-up link ("#v=2&s=..." or "v=2&s=...") to the first claimant that owns one of its keys. raw comes back unchanged. */
export function routeStartupLink(raw: string, claimants: readonly LinkClaimant[]): StartupLinkRoute {
  const text = String(raw == null ? "" : raw);
  if (text === "" || text === "#") return { kind: "none" };
  const keys = linkKeys(text);
  for (const c of claimants) {
    if (keys.some((k) => c.keys.includes(k))) {
      return { kind: "claimed", by: c.name, raw: text, keys, unknownKeys: keys.filter((k) => !claimants.some((o) => o.keys.includes(k))) };
    }
  }
  return { kind: "unclaimed", raw: text, keys };
}
