import Dexie, { type Table } from 'dexie'
import type { Attempt, Nemesis } from '../game/types'

export interface KvRow {
  key: string
  value: unknown
}

class ForceDb extends Dexie {
  kv!: Table<KvRow, string>
  attempts!: Table<Attempt, number>
  nemeses!: Table<Nemesis, string>

  constructor() {
    super('force-physics-roguelike')
    this.version(1).stores({
      kv: 'key',
      attempts: '++id, questionId, at',
      nemeses: 'questionId',
    })
  }
}

export const db = new ForceDb()

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const row = await db.kv.get(key)
  return row?.value as T | undefined
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value })
}

// Answer + updated run + meta land in ONE transaction: a refresh mid-answer
// can never reroll the question, restore a heart, or award XP twice.
export async function commitAnswer(attempt: Attempt, run: unknown, meta: unknown, nemesis?: Nemesis) {
  await db.transaction('rw', db.attempts, db.kv, db.nemeses, async () => {
    await db.attempts.add(attempt)
    await db.kv.put({ key: 'run', value: run })
    await db.kv.put({ key: 'meta', value: meta })
    if (nemesis) await db.nemeses.put(nemesis)
  })
}

export interface Backup {
  kind: 'force-backup'
  version: 1
  exportedAt: number
  kv: KvRow[]
  attempts: Attempt[]
  nemeses: Nemesis[]
}

export async function exportBackup(): Promise<Backup> {
  return {
    kind: 'force-backup',
    version: 1,
    exportedAt: Date.now(),
    kv: await db.kv.toArray(),
    attempts: await db.attempts.toArray(),
    nemeses: await db.nemeses.toArray(),
  }
}

export function validateBackup(x: unknown): x is Backup {
  if (!x || typeof x !== 'object') return false
  const b = x as Partial<Backup>
  return b.kind === 'force-backup' && b.version === 1 && Array.isArray(b.kv) && Array.isArray(b.attempts)
}

export async function importBackup(b: Backup): Promise<void> {
  await db.transaction('rw', db.kv, db.attempts, db.nemeses, async () => {
    await db.kv.clear()
    await db.attempts.clear()
    await db.nemeses.clear()
    await db.kv.bulkPut(b.kv)
    await db.attempts.bulkAdd(b.attempts.map(({ id: _id, ...rest }) => rest))
    await db.nemeses.bulkPut(b.nemeses ?? [])
  })
}
