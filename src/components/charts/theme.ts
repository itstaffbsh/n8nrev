/**
 * Chart colors for the dark surface (#0d0d0d). Validated with the dataviz palette checker:
 * lightness band, chroma, colorblind separation and 3:1 contrast all pass.
 * Categorical slots are assigned in this fixed order and follow the entity, never its rank.
 */
export const CHART_COLORS = {
  series: '#519ced',
  surface: '#0d0d0d',
  grid: '#262626',
  axis: '#474747',
  tick: '#9c9c9c',
  other: '#5c5c5c',
  categorical: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'],
} as const

export const AXIS_TICK = { fill: CHART_COLORS.tick, fontSize: 11 }

export type ValueFormat = 'currency' | 'number' | 'percent'
