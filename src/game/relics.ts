export type RelicId =
  | 'friction'
  | 'momentum'
  | 'lever'
  | 'spring'
  | 'flywheel'
  | 'pulley'
  | 'inertia'
  | 'gravityWell'
  | 'conservation'
  | 'escapeVelocity'

export interface Relic {
  id: RelicId
  name: string
  text: string
  rare?: boolean
  unlockLevel: number // 1 = available from the start
}

export const RELICS: Relic[] = [
  { id: 'friction', name: 'Friction', text: 'Blocks the first hit you take on each floor.', unlockLevel: 1 },
  { id: 'momentum', name: 'Momentum', text: '+2 damage per earlier consecutive correct answer, max +10.', unlockLevel: 1 },
  { id: 'lever', name: 'Lever', text: 'Once per fight, remove one wrong choice.', unlockLevel: 1 },
  { id: 'spring', name: 'Spring', text: 'After a miss, your next correct answer deals +10.', unlockLevel: 1 },
  { id: 'inertia', name: 'Inertia', text: '+1 maximum heart and heal 1.', unlockLevel: 1 },
  { id: 'gravityWell', name: 'Gravity Well', text: 'Elites and bosses start with 5 less HP.', unlockLevel: 1 },
  { id: 'flywheel', name: 'Flywheel', text: 'Every third consecutive correct answer heals 1.', unlockLevel: 2 },
  { id: 'pulley', name: 'Pulley', text: 'Once per floor, a failed all-in costs only 1 heart.', unlockLevel: 3 },
  { id: 'conservation', name: 'Conservation', text: 'Excess damage carries into the next enemy.', rare: true, unlockLevel: 4 },
  { id: 'escapeVelocity', name: 'Escape Velocity', text: 'Once per run, survive a lethal hit with 1 heart.', rare: true, unlockLevel: 5 },
]

export const relicById = (id: RelicId): Relic => RELICS.find((r) => r.id === id)!
