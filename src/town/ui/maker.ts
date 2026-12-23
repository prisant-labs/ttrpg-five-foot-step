// The page's side of the worker that makes towns (town-maker.ts): a queue. One question is out at a time, so a town that nobody wants any more is never
// begun. It knows no page and is handed its worker, so the tests can run it (tests/town/new-town.test.ts).
import type { TownWishes } from '../generate'
import type { Ask, Made } from './town-maker'

/** The town. Or: none, no town came of this seed. dropped: nobody wanted it any more. broken: the worker did not load or has died. */
export type Answer = Made | 'none' | 'dropped' | 'broken'
export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'addEventListener'>
interface Waiting extends Ask { wanted(): boolean; done(a: Answer): void }

export function createMaker(start: () => WorkerLike) {
  let worker: WorkerLike | null = null, queue: Waiting[] = [], out: Waiting | null = null
  function end(answer: Answer) { const all = out ? [out, ...queue] : queue; worker?.terminate(); worker = null; out = null; queue = []; for (const q of all) q.done(answer) }
  function begin(): WorkerLike {
    const mine = start(), here = (then: (e: Event) => void) => (e: Event) => { if (worker === mine) then(e) }
    mine.addEventListener('message', here((e) => { const q = out!, { data } = e as MessageEvent<Made | null>; out = null; q.done(!q.wanted() ? 'dropped' : data ?? 'none'); next() }))
    mine.addEventListener('error', here(() => end('broken')))
    return mine
  }
  function next() {
    if (out) return
    while (queue.length && !queue[0].wanted()) queue.shift()!.done('dropped')
    const q = queue.shift(); if (!q) return
    out = q
    try { worker ??= begin(); worker.postMessage({ seed: q.seed, wishes: q.wishes } satisfies Ask) } catch { end('broken') }
  }
  return {
    /** Asks for a town. `wanted` is asked again before the town is begun and when it is there. */
    ask: (seed: string, wishes: TownWishes, wanted: () => boolean) => new Promise<Answer>((done) => { queue.push({ seed, wishes, wanted, done }); next() }),
    /** Ends the worker at once, also in the middle of a town. The next question starts another one. */
    stop() { end('dropped') },
  }
}
