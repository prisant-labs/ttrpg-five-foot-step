// The worker that makes towns for the New town window. Making one takes up to half a second in one piece, so it does not happen on the page itself.
// The page starts this file when the window opens and ends it when the window closes, so the town generator is never loaded for anybody who does not ask for it.
// One question comes in at a time, and each gets one answer: the town as the text of its file, or null when no land was found for it.
import { saveTown } from '../core'
import { generateTown } from '../generate'
import type { TownChoices, TownWishes } from '../generate'

export interface Ask { seed: string; wishes: TownWishes }
export interface Made { name: string; choices: TownChoices; text: string }

addEventListener('message', ({ data }: MessageEvent<Ask>) => {
  let made: Made | null = null
  try { const { town, choices } = generateTown(data.seed, data.wishes); made = { name: town.name, choices, text: saveTown(town) } } catch (e) { console.warn(e) }
  postMessage(made)
})
