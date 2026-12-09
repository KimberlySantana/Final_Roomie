export type ChoreState = 'done' | 'in-progress' | 'up-next'

export type ChoreCard = {
  name: string
  assignee: string
  day: string
  state: ChoreState
  tone: 'mint' | 'peach' | 'lavender' | 'sky'
}
