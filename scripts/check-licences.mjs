#!/usr/bin/env node
// Licence check for installed packages (R1.10 K1).
//
// Reads every package under node_modules (nested and scoped ones included) and fails when its licence is outside the allowed list:
// MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, and SPDX "OR" expressions where at least one side is allowed. A package with no
// licence field fails. The project is AGPL-3.0-or-later, so a dependency whose licence is not compatible must not slip in.
//
// Usage: node scripts/check-licences.mjs [--root <dir holding node_modules>] [--allow <allow-file>]
//
// The allow-file (scripts/check-licences.allow.json) lists the packages the owner approved, by exact name and licence. A later version
// stays approved while its licence stays the same (the owner's answer of 2026-12-22). The approval covers build tools only: the
// package must be marked "dev" in package-lock.json, so it fails here if it ever becomes part of the published editor. An entry whose
// "owner_yes" is empty is waiting for the owner: it keeps the check passing and the script prints a notice for it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0']);

// Tokens: "(", ")", "AND", "OR", "WITH" and licence ids.
function tokenize(expr) {
  return expr.replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').split(/\s+/).filter(Boolean);
}

// Returns true when the SPDX expression is allowed. A malformed expression is not allowed.
export function expressionAllowed(expr) {
  const tokens = tokenize(expr);
  let pos = 0;
  const peek = () => tokens[pos];
  const fail = () => {
    throw new Error('bad expression');
  };
  // or := and ("OR" and)* ; and := atom ("AND" atom)* ; atom := "(" or ")" | id ["WITH" id]
  function parseOr() {
    let result = parseAnd();
    while (peek() === 'OR') {
      pos++;
      const right = parseAnd();
      result = result || right;
    }
    return result;
  }
  function parseAnd() {
    let result = parseAtom();
    while (peek() === 'AND') {
      pos++;
      const right = parseAtom();
      result = result && right;
    }
    return result;
  }
  function parseAtom() {
    const t = peek();
    if (t === undefined) fail();
    if (t === '(') {
      pos++;
      const inner = parseOr();
      if (peek() !== ')') fail();
      pos++;
      return inner;
    }
    if (t === ')' || t === 'AND' || t === 'OR' || t === 'WITH') fail();
    pos++;
    if (peek() === 'WITH') {
      pos++;
      if (peek() === undefined || peek() === '(' || peek() === ')') fail();
      pos++;
    }
    return ALLOWED.has(t);
  }
  try {
    const result = parseOr();
    return pos === tokens.length && result;
  } catch {
    return false;
  }
}

// Turns the licence fields of a package.json into one string, or null when it has none.
export function licenceOf(pkg) {
  const one = (l) => (typeof l === 'string' ? l : l && typeof l.type === 'string' ? l.type : null);
  const main = one(pkg.license);
  if (main) return main;
  if (Array.isArray(pkg.licenses)) {
    const all = pkg.licenses.map(one).filter(Boolean);
    if (all.length) return all.length === 1 ? all[0] : `(${all.join(' OR ')})`;
  }
  if (pkg.licenses && !Array.isArray(pkg.licenses)) return one(pkg.licenses);
  return null;
}

// Every installed package: { name, version, licence, dir }. Symlinks are followed once per real path.
export function listPackages(nodeModules) {
  const found = [];
  const seen = new Set();
  function visit(dir) {
    let real;
    try {
      real = fs.realpathSync(dir);
    } catch {
      return;
    }
    if (seen.has(real)) return;
    seen.add(real);
    for (const entry of fs.readdirSync(dir)) {
      if (entry.startsWith('.')) continue;
      const p = path.join(dir, entry);
      if (entry.startsWith('@')) {
        visit(p);
        continue;
      }
      const pj = path.join(p, 'package.json');
      if (!fs.existsSync(pj)) continue;
      let pkg;
      try {
        pkg = JSON.parse(fs.readFileSync(pj, 'utf8'));
      } catch {
        found.push({ name: entry, version: '?', licence: null, dir: p, unreadable: true });
        continue;
      }
      found.push({ name: pkg.name ?? entry, version: pkg.version ?? '?', licence: licenceOf(pkg), dir: p });
      const nested = path.join(p, 'node_modules');
      if (fs.existsSync(nested)) visit(nested);
    }
  }
  visit(nodeModules);
  return found;
}

// The folders package-lock.json marks as development-only, as absolute paths. With no lockfile none is, so no allow-file entry applies.
function buildOnlyDirs(root) {
  const lock = path.join(root, 'package-lock.json');
  if (!fs.existsSync(lock)) return new Set();
  const packages = JSON.parse(fs.readFileSync(lock, 'utf8')).packages ?? {};
  return new Set(Object.keys(packages).filter((k) => packages[k].dev === true).map((k) => path.join(root, k)));
}

// Splits packages into passing, waiting-for-owner and failing. Pure, so tests can call it.
export function check(packages, allowEntries = []) {
  const failures = [];
  const waiting = [];
  for (const p of packages) {
    if (p.licence && expressionAllowed(p.licence)) continue;
    const entry = allowEntries.find((a) => a.name === p.name && a.licence === p.licence);
    if (entry && p.buildOnly) {
      if (!entry.owner_yes) waiting.push({ ...p, entry });
      continue;
    }
    failures.push({ ...p, buildToolsOnly: Boolean(entry) });
  }
  return { failures, waiting };
}

function main() {
  const args = process.argv.slice(2);
  const arg = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(arg('--root') ?? process.cwd());
  const allowPath = path.resolve(arg('--allow') ?? path.join(here, 'check-licences.allow.json'));
  const nodeModules = path.join(root, 'node_modules');
  if (!fs.existsSync(nodeModules)) {
    console.error(`No node_modules in ${root}. Run npm ci first.`);
    process.exit(2);
  }
  let allowEntries = [];
  if (fs.existsSync(allowPath)) {
    allowEntries = JSON.parse(fs.readFileSync(allowPath, 'utf8')).allowed ?? [];
  }
  const buildOnly = buildOnlyDirs(root);
  const packages = listPackages(nodeModules).map((p) => ({ ...p, buildOnly: buildOnly.has(p.dir) }));
  const { failures, waiting } = check(packages, allowEntries);
  for (const w of waiting) {
    console.log(`WAITING FOR OWNER: ${w.name}@${w.version} (${w.licence}) is allowed only provisionally; owner_yes is empty in ${path.basename(allowPath)}`);
  }
  if (failures.length) {
    console.error(`${failures.length} installed package(s) have a licence that is not allowed:`);
    for (const f of failures) {
      const why = f.buildToolsOnly ? ' (approved for build tools only, and package-lock.json does not mark it as one)' : '';
      console.error(`  ${f.name}@${f.version}: ${f.licence ?? '(no licence field)'}${why}`);
    }
    console.error(`Allowed: ${[...ALLOWED].join(', ')}, or an SPDX OR expression with at least one allowed side.`);
    process.exit(1);
  }
  console.log(`Licence check passed: ${packages.length} installed packages, ${waiting.length} waiting for the owner.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
