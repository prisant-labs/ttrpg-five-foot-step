// The three styles under one form. A style is { id, PAPER, TYPE, DRAFT, paint(c, scene, view) in small steps, layers(scene, view) for what the hand holds, pen(c, view) }.
import * as painted from './painted'
import * as ink from './ink'
import * as storybook from './storybook'
import type { Style } from './types'
import type { StyleId } from '../core/types'
export const STYLE: Record<StyleId, Style> = { painted: { id: 'painted', ...painted }, ink: { id: 'ink', ...ink }, storybook: { id: 'storybook', ...storybook } }
