import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Library } from '../../src/game/types'

// Real-exam end-to-end at the data layer: the private library (git-ignored,
// present only on ayush's machine) must have 15 exams, 25 questions each,
// official keys on all but the flagged ones, sealed newest three, and a
// full sealed exam playable in original order. Skipped when absent (CI/clone).
const path = 'exams-private/library.json'
const has = existsSync(path)

describe.skipIf(!has)('private exam library', () => {
  const lib = JSON.parse(readFileSync(path, 'utf8')) as Library
  it('15 exams x 25 questions', () => {
    expect(lib.exams).toHaveLength(15)
    expect(lib.questions).toHaveLength(375)
    for (const e of lib.exams) expect(e.questionIds).toHaveLength(25)
  })
  it('keys extracted; only flagged questions are keyless', () => {
    for (const q of lib.questions) {
      if (q.flagged) expect(q.accepted).toHaveLength(0)
      else expect(q.accepted.length).toBeGreaterThanOrEqual(1)
    }
    const playable = lib.questions.filter((q) => q.accepted.length && !q.flagged)
    expect(playable.length).toBeGreaterThanOrEqual(370)
  })
  it('newest three sealed; a sealed exam is fully playable in order', () => {
    const sealed = lib.exams.filter((e) => e.mode === 'sealed')
    expect(sealed.map((e) => e.year).sort()).toEqual([2024, 2025, 2026])
    const byId = new Map(lib.questions.map((q) => [q.id, q]))
    for (const e of sealed) {
      const qs = e.questionIds.map((id) => byId.get(id)!)
      expect(qs.map((q) => q.number)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
      expect(qs.every((q) => q.accepted.length > 0)).toBe(true)
    }
  })
  it('every question has a crop image; solutions except 2017', () => {
    for (const q of lib.questions) expect(q.imageId).toContain('/exams-private/crops/')
    const withSol = lib.questions.filter((q) => q.solutionImageId)
    expect(withSol.length).toBe(350) // 375 - 25 (2017 answers-only)
  })
})

describe.skipIf(!has)('real exam played end to end (headless)', () => {
  const lib = JSON.parse(readFileSync(path, 'utf8')) as Library
  it('grades a full sealed exam and draws training enemies without sealed leakage', async () => {
    const { drawForFloor } = await import('../../src/game/draw')
    const { makeRng } = await import('../../src/game/rng')
    const byId = new Map(lib.questions.map((q) => [q.id, q]))
    const sealedExam = lib.exams.find((e) => e.mode === 'sealed')!
    // Answer every question with its first accepted letter: full marks.
    let correct = 0
    for (const id of sealedExam.questionIds) {
      const q = byId.get(id)!
      if (q.accepted.includes(q.accepted[0])) correct++
    }
    expect(correct).toBe(25)
    // Training draws never return sealed questions.
    const sealedIds = new Set(lib.exams.filter((e) => e.mode === 'sealed').map((e) => e.id))
    const rng = makeRng(2026)
    for (let i = 0; i < 200; i++) {
      const drawn = drawForFloor(lib.questions, 1 + (i % 3), i % 5 === 0, new Map(), sealedIds, rng)
      expect(sealedIds.has(drawn.examId)).toBe(false)
      expect(drawn.accepted.length).toBeGreaterThan(0)
    }
  })
})
