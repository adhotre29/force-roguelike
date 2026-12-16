import type { Topic } from './balance'

export type Choice = 'A' | 'B' | 'C' | 'D' | 'E'
export const CHOICES: Choice[] = ['A', 'B', 'C', 'D', 'E']
export type Stance = 'strike' | 'allIn'

export interface Question {
  id: string // stable, e.g. "2024-single-07" or "sample-kinematics-1"
  examId: string
  number: number
  topics: Topic[]
  difficulty: 1 | 2 | 3
  accepted: Choice[] // empty = never drawn (no verified key yet)
  imageId: string // URL or data URL of the question crop
  contextImageId?: string
  solutionImageId?: string
  solutionText?: string // original sample explanations only, never "official"
  sample?: boolean
  flagged?: string // reason it is unplayable / needs fixing
  reported?: boolean
}

export interface Exam {
  id: string
  year: number
  version: string // 'A' | 'B' | 'single'
  mode: 'training' | 'sealed'
  questionIds: string[]
  sourceFile?: string
  freshAttempts: number
}

export interface Library {
  exams: Exam[]
  questions: Question[]
}

export type NodeType = 'fight' | 'elite' | 'treasure' | 'rest' | 'nemesis' | 'boss'
export interface MapNode {
  id: string
  type: NodeType
  row: number // 0..rowsPerFloor-1, boss row = rowsPerFloor
  col: number
  next: string[] // node ids in the next row this connects to
  done?: boolean
}

export interface Nemesis {
  questionId: string
  name: string
  bornAt: number
  wrongLetter: Choice
  stage: number // 0,1,2 -> due after intervals[stage] days; 3 = destroyed
  dueAt: number
  scars: number // times it has beaten you
  destroyed?: boolean
}

export interface Attempt {
  id?: number
  questionId: string
  at: number
  choice: Choice | null
  correct: boolean
  firstAttempt: boolean
  stance?: Stance
  mode: 'run' | 'hunt' | 'exam'
  ms: number
}
