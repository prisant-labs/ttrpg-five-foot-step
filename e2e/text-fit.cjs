// What several browser scripts share to check that the words in a window read well at every width: no line that holds one leftover word, and nothing that sticks out.

/** This stands in for Firefox on Linux: the wide DejaVu letters that CI has (Verdana and Bookman where they are missing), and no text-wrap: pretty. A heading keeps text-wrap: balance, which Firefox has. */
const WIDE = '* { letter-spacing: .02em !important; } h1, h2, strong { font-family: "DejaVu Serif", "Bookman Old Style", serif !important; } p, small, span, .btn { font-family: "DejaVu Sans", Verdana, sans-serif !important; } p, small, span, .sample-card strong { text-wrap: wrap !important; }';

/** Runs in the page. What is wrong with the open window at this width: a text whose last line is one word (a no-break space holds two words together, so they
    count as two), and anything wider than its box or outside the window. A line that its own box cuts off with "…" is on purpose.
    only: a selector, to read just those parts of the window. */
const faults = (only) => {
  const root = document.querySelector('#modalRoot .modal'), blocks = new Map(), found = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim() || n.parentElement.closest('option, textarea') || (only && !n.parentElement.closest(only))) continue;
    let b = n.parentElement; while (getComputedStyle(b).display === 'inline') b = b.parentElement;
    for (const m of n.textContent.matchAll(/[^ \t\n]+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const box = [...r.getClientRects()].filter((x) => x.width > 0).pop(); if (!box) continue;
      const words = blocks.get(b) || blocks.set(b, []).get(b), last = words[words.length - 1], many = m[0].split('\u00a0').length;
      if (last && Math.abs(last.top - box.top) < box.height * 0.6) last.n += many; else words.push({ top: box.top, n: many, w: m[0] });
    }
  }
  for (const [b, lines] of blocks) if (lines.length > 1 && lines[lines.length - 1].n === 1) found.push('one word: ' + lines[lines.length - 1].w + ' <- ' + b.textContent.trim().slice(0, 60));
  for (const el of root.querySelectorAll('.home-row, .home-body, section, .kept-grid, .home-samples, p, h1, h2, dl, .foot')) if (el.offsetParent && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') found.push('too wide: ' + (el.className || el.tagName));
  for (const el of root.querySelectorAll('button')) { const r = el.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > window.innerWidth)) found.push('off the side: ' + el.textContent.slice(0, 40)); }
  return found;
};

/** The faults of the open window at every step from 330 to 1440 px, each named once with the first width that shows it. wide: with the wider letters. */
async function sweep(page, { wide = false, only = null, step = 6, height = 800 } = {}) {
  const style = wide ? await page.addStyleTag({ content: WIDE }) : null, seen = [];
  for (let w = 330; w <= 1440; w += step) { await page.setViewportSize({ width: w, height }); for (const f of await page.evaluate(faults, only)) if (!seen.some((s) => s.endsWith(f))) seen.push(w + ' px, ' + f); }
  if (style) await style.evaluate((s) => s.remove());
  return seen;
}

module.exports = { WIDE, faults, sweep };
