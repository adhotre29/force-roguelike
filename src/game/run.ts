import { BALANCE } from './balance'
import { freshCombatState, type CombatState } from './combat'
import { generateFloor } from './map'
import { RELICS, type RelicId } from './relics'
import { makeRng, shuffle } from './rng'
import type { Choice, MapNode, NodeType, Stance } from './types'

export interface EnemyState {
  kind: NodeType
  hp: number
  maxHp: number
  questionId: string
  topic: string
  nemesisId?: string
}

export type RunPhase =
  | 'relicChoice' // start-of-run / reward pick
  | 'map'
  | 'combat'
  | 'result' // showing attack outcome + solution
  | 'rest'
  | 'treasure'
  | 'floorClear'
  | 'victory'
  | 'dead'

export interface RunState {
  id: string
  seed: number
  rngState: number
  shortClimb: boolean
  floor: number
  nodes: MapNode[]
  currentNodeId: string | null
  phase: RunPhase
  combat: CombatState
  relics: RelicId[]
  enemy: EnemyState | null
  selected: Choice | null
  stance: Stance
  leverRemoved: Choice[]
  usedQuestionIds: string[]
  relicOffers: RelicId[]
  offerSource: string
  lastResult: {
    correct: boolean
    chosen: Choice
    accepted: Choice[]
    damage: number
    heartsLost: number
    events: string[]
    questionId: string
    enemyDown: boolean
    xp: number
  } | null
  missedQuestionIds: string[] // for Rest review
  startedAt: number
  questionShownAt: number
}

export function unlockedRelics(level: number): RelicId[] {
  return RELICS.filter((r) => r.unlockLevel <= level).map((r) => r.id)
}

export function offerRelics(
  seedState: number,
  owned: RelicId[],
  level: number,
  count: number,
  rareBias = false,
): { offers: RelicId[]; rngState: number } {
  const rng = makeRng(seedState)
  let pool = unlockedRelics(level).filter((id) => !owned.includes(id))
  if (rareBias) {
    const rare = pool.filter((id) => RELICS.find((r) => r.id === id)?.rare)
    if (rare.length) pool = [...rare, ...pool]
  }
  const offers = shuffle(rng, pool).slice(0, count)
  return { offers, rngState: rng.state }
}

export function newRun(seed: number, shortClimb: boolean, level: number, nemesisDue: boolean): RunState {
  const rng = makeRng(seed)
  const nodes = generateFloor(rng, 1, nemesisDue)
  const { offers, rngState } = offerRelics(rng.state, [], level, 3)
  return {
    id: `run-${seed}`,
    seed,
    rngState,
    shortClimb,
    floor: 1,
    nodes,
    currentNodeId: null,
    phase: 'relicChoice',
    combat: freshCombatState(),
    relics: [],
    enemy: null,
    selected: null,
    stance: 'strike',
    leverRemoved: [],
    usedQuestionIds: [],
    relicOffers: offers,
    offerSource: 'Choose a starting relic',
    lastResult: null,
    missedQuestionIds: [],
    startedAt: Date.now(),
    questionShownAt: Date.now(),
  }
}

export function nextFloor(run: RunState, nemesisDue: boolean): RunState {
  const floor = run.floor + 1
  const rng = makeRng(run.rngState)
  const nodes = generateFloor(rng, floor, nemesisDue)
  return {
    ...run,
    floor,
    nodes,
    currentNodeId: null,
    phase: 'map',
    rngState: rng.state,
    combat: {
      ...run.combat,
      frictionUsedThisFloor: false,
      pulleyUsedThisFloor: false,
      leverUsedThisFight: false,
    },
  }
}

export const runLength = (run: RunState) => (run.shortClimb ? 1 : BALANCE.floors)
