export interface ExamResult {
  examId: string
  at: number
  correct: number
  total: number
  fresh: boolean
  ms: number
}

export interface Meta {
  xp: number
  trophies: string[] // destroyed nemesis names
  examHistory: ExamResult[]
  runsStarted: number
  runsWon: number
  bestFloor: number
}

export const freshMeta = (): Meta => ({
  xp: 0,
  trophies: [],
  examHistory: [],
  runsStarted: 0,
  runsWon: 0,
  bestFloor: 0,
})
