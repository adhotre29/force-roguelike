// Every tunable number in FORCE lives here.
export const BALANCE = {
  startHearts: 3,
  maxHearts: 5,
  floors: 3,
  rowsPerFloor: 3,
  strike: { damage: 10, cost: 1 },
  allIn: { damage: 20, cost: 2 },
  enemyHp: {
    normal: [10, 15, 20],
    elite: [20, 30, 35],
    boss: [30, 40, 50],
    nemesis: [10, 10, 10],
  } as Record<string, number[]>,
  xpByDifficulty: { 1: 10, 2: 20, 3: 35 } as Record<number, number>,
  nemesisDestroyXp: 50,
  xpPerLevel: 200,
  bossHeal: 1,
  restHeal: 1,
  restReviewHeal: 2,
  exam: { questions: 25, minutes: 75, pointsPerCorrect: 1, penaltyPerWrong: 0, g: 10 },
  nemesisIntervalsDays: [1, 3, 7],
  relics: {
    momentumPerStreak: 2,
    momentumCap: 10,
    springBonus: 10,
    flywheelEvery: 3,
    gravityWellHp: 5,
  },
} as const

export const TOPICS = [
  'kinematics',
  'statics',
  'newton',
  'momentum',
  'energy',
  'rotation',
  'oscillations',
  'orbits',
  'fluids',
  'data',
] as const
export type Topic = (typeof TOPICS)[number]

export const TOPIC_LABEL: Record<Topic, string> = {
  kinematics: 'Kinematics',
  statics: 'Statics',
  newton: "Newton's laws",
  momentum: 'Momentum',
  energy: 'Energy',
  rotation: 'Rotation',
  oscillations: 'Oscillations',
  orbits: 'Orbital mechanics',
  fluids: 'Fluids',
  data: 'Data analysis',
}

export const ENEMY_FAMILY: Record<Topic, { name: string; color: string }> = {
  kinematics: { name: 'Drifter', color: '#38bdf8' },
  statics: { name: 'Statue', color: '#a8a29e' },
  newton: { name: 'Pusher', color: '#f97316' },
  momentum: { name: 'Collider', color: '#e879f9' },
  energy: { name: 'Core', color: '#facc15' },
  rotation: { name: 'Spinner', color: '#34d399' },
  oscillations: { name: 'Swinger', color: '#818cf8' },
  orbits: { name: 'Orbiter', color: '#f472b6' },
  fluids: { name: 'Tide', color: '#22d3ee' },
  data: { name: 'Glitch', color: '#a3e635' },
}
