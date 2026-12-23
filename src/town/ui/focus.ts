// A panel or the top bar is built again after every change, and the button that had the keyboard is then a new button. This finds it again.
const MARKS = ['data-do', 'data-kind', 'data-value', 'data-group', 'data-sample', 'data-id', 'data-other', 'data-slider', 'data-tool']
const CAN = 'button, input, select, textarea'
const signature = (el: Element): string => {
  if (el.id) return '#' + el.id
  const marks = MARKS.filter((a) => el.hasAttribute(a)).map((a) => a + '=' + el.getAttribute(a))
  // a button that says Lock and then Unlock is one button, so it is known by its mark and not by its words
  const words = marks.length ? '' : el.getAttribute('aria-label') ?? el.textContent
  return [el.tagName, ...marks, words, el.closest('[role=group]')?.getAttribute('aria-label') ?? '', el.closest('[data-trace]')?.getAttribute('data-trace') ?? ''].join('|')
}
const all = (boxes: Element[]) => boxes.flatMap((b) => [...b.querySelectorAll<HTMLElement>(CAN)])
/** Call before the boxes are built again. The function it returns puts the keyboard back, or gives it to `otherwise` when the thing is gone. */
export function keepFocus(boxes: Element[], otherwise?: () => HTMLElement | null): () => void {
  const el = document.activeElement as HTMLElement | null
  if (!el || !boxes.some((b) => b.contains(el))) return () => {}
  const sig = signature(el), n = all(boxes).filter((q) => signature(q) === sig).indexOf(el)
  return () => {
    const found = all(boxes).filter((q) => signature(q) === sig), next = found[n] ?? found.at(-1) ?? otherwise?.()
    if (next && document.activeElement !== next) next.focus({ preventScroll: true })
  }
}
