import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BALANCE, ENEMY_FAMILY, TOPICS, TOPIC_LABEL, type Topic } from './game/balance'
import { applyPickup, enemyMaxHp, heal, resolveAttack } from './game/combat'
import { drawForFloor } from './game/draw'
import { reachableFrom } from './game/map'
import { freshMeta, type Meta } from './game/meta'
import { isDue, makeNemesis, resolveNemesis } from './game/nemesis'
import { RELICS, relicById, type RelicId } from './game/relics'
import { makeRng } from './game/rng'
import { newRun, nextFloor, offerRelics, runLength, type RunState } from './game/run'
import { SAMPLE_QUESTIONS } from './game/samples'
import {
  CHOICES,
  type Attempt,
  type Choice,
  type Library,
  type MapNode,
  type Nemesis,
  type NodeType,
  type Question,
  type Stance,
} from './game/types'
import { levelForXp, xpForAnswer } from './game/xp'
import { commitAnswer, db, kvGet, kvSet } from './db/db'
import { useUi } from './store/store'
import { EnemyArt } from './components/Enemy'
import { ExamMode } from './features/exam'
import { Armory } from './features/armory'
import {
  Hearts,
  QuestionImage,
  SolutionBlock,
  btnDanger,
  btnGhost,
  btnPrimary,
  card,
  fmtSecs,
  labelCls,
  libraryDelta,
  mergeLibrary,
  playable,
} from './features/shared'

const NODE_META: Record<NodeType, { label: string; icon: string }> = {
  fight: { label: 'Fight', icon: '⚔' },
  elite: { label: 'Elite', icon: '★' },
  treasure: { label: 'Treasure', icon: '◆' },
  rest: { label: 'Rest', icon: '♥' },
  nemesis: { label: 'Nemesis', icon: '☠' },
  boss: { label: 'Boss', icon: '♛' },
}

const topicOf = (q: Question | undefined): Topic => q?.topics[0] ?? 'kinematics'

function enemyName(kind: NodeType, topic: Topic, nemesis?: Nemesis): string {
  if (kind === 'nemesis' && nemesis) return nemesis.name
  const family = ENEMY_FAMILY[topic].name
  if (kind === 'elite') return `Elite ${family}`
  if (kind === 'boss') return `${family} Boss`
  if (kind === 'nemesis') return `Nemesis ${family}`
  return family
}

interface HuntResult {
  correct: boolean
  chosen: Choice
  q: Question
  destroyed: boolean
  xp: number
  nemesisName: string
}

export default function App() {
  const { screen, setScreen, reducedMotion, sound, setReducedMotion, setSound } = useUi()
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [meta, setMeta] = useState<Meta>(freshMeta)
  const [run, setRun] = useState<RunState | null>(null)
  const [library, setLibrary] = useState<Library>({ exams: [], questions: [] })
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [nemeses, setNemeses] = useState<Nemesis[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [restReviewing, setRestReviewing] = useState(false)
  const privateRef = useRef<Library>({ exams: [], questions: [] })
  const commitGuard = useRef(false) // synchronous double-submit guard

  // Hunt mode (local session; every answer is committed immediately)
  const [huntQueue, setHuntQueue] = useState<string[] | null>(null)
  const [huntIndex, setHuntIndex] = useState(0)
  const [huntSelected, setHuntSelected] = useState<Choice | null>(null)
  const [huntResult, setHuntResult] = useState<HuntResult | null>(null)
  const [huntShownAt, setHuntShownAt] = useState(0)
  const [huntDestroyed, setHuntDestroyed] = useState(0)

  const loadAll = useCallback(async () => {
    // Dev-only private library; 404s in a production build — handle quietly.
    let priv: Library = { exams: [], questions: [] }
    try {
      const res = await fetch('/exams-private/library.json')
      if (res.ok) {
        const j: unknown = await res.json()
        if (
          j &&
          typeof j === 'object' &&
          Array.isArray((j as Library).exams) &&
          Array.isArray((j as Library).questions)
        ) {
          priv = j as Library
        }
      }
    } catch {
      // No private library in this build; stored/imported library only.
    }
    privateRef.current = priv
    const [savedMeta, savedRun, savedLib, settings, allAttempts, allNemeses] = await Promise.all([
      kvGet<Meta>('meta'),
      kvGet<RunState | null>('run'),
      kvGet<Library | null>('library'),
      kvGet<{ reducedMotion?: boolean; sound?: boolean }>('settings'),
      db.attempts.toArray(),
      db.nemeses.toArray(),
    ])
    setMeta(savedMeta ?? freshMeta())
    setRun(savedRun ?? null)
    setLibrary(mergeLibrary(priv, savedLib))
    setAttempts(allAttempts)
    setNemeses(allNemeses)
    if (settings) {
      if (typeof settings.reducedMotion === 'boolean') setReducedMotion(settings.reducedMotion)
      if (typeof settings.sound === 'boolean') setSound(settings.sound)
    }
    setLoaded(true)
  }, [setReducedMotion, setSound])

  useEffect(() => {
    void loadAll().catch((e: unknown) => {
      setLoadError(e instanceof Error ? e.message : String(e))
      setLoaded(true)
    })
  }, [loadAll])

  // ---- derived data -------------------------------------------------------
  const allById = useMemo(() => {
    const m = new Map<string, Question>()
    for (const q of SAMPLE_QUESTIONS) m.set(q.id, q)
    for (const q of library.questions) m.set(q.id, q) // stored overrides samples/private
    return m
  }, [library])
  const realQuestions = library.questions.filter((q) => !q.sample)
  const playableReal = realQuestions.filter(playable)
  const usingSamples = playableReal.length === 0
  const sealedIds = new Set(library.exams.filter((e) => e.mode === 'sealed').map((e) => e.id))
  const trainingPlayable = playableReal.filter((q) => !sealedIds.has(q.examId))
  const pool: Question[] = usingSamples
    ? SAMPLE_QUESTIONS.map((s) => allById.get(s.id) ?? s)
    : realQuestions
  const dueNemeses = nemeses.filter((n) => isDue(n, Date.now()))
  const activeRun = run && run.phase !== 'dead' && run.phase !== 'victory' ? run : null
  const level = levelForXp(meta.xp)

  // ---- persistence helpers --------------------------------------------------
  const saveLibrary = useCallback((next: Library) => {
    setLibrary(next)
    void kvSet('library', libraryDelta(privateRef.current, next))
  }, [])
  const saveRun = useCallback((next: RunState | null) => {
    setRun(next)
    void kvSet('run', next)
  }, [])
  const saveRunMeta = useCallback((nextRun: RunState | null, nextMeta: Meta) => {
    setRun(nextRun)
    setMeta(nextMeta)
    void kvSet('run', nextRun)
    void kvSet('meta', nextMeta)
  }, [])
  const upsertNemesis = useCallback((n: Nemesis) => {
    setNemeses((prev) =>
      prev.some((x) => x.questionId === n.questionId)
        ? prev.map((x) => (x.questionId === n.questionId ? n : x))
        : [...prev, n],
    )
  }, [])

  // ---- drawing / spawning ---------------------------------------------------
  const drawNextQuestion = useCallback(
    (r: RunState, kind: NodeType): { q: Question; rngState: number } => {
      const rng = makeRng(r.rngState)
      const lastSeen = new Map<string, number>()
      for (const a of attempts) {
        lastSeen.set(a.questionId, Math.max(lastSeen.get(a.questionId) ?? 0, a.at))
      }
      const exclude = new Set([
        ...r.usedQuestionIds,
        ...nemeses.filter((n) => !n.destroyed).map((n) => n.questionId),
      ])
      const q = drawForFloor(
        pool,
        r.floor,
        kind === 'elite' || kind === 'boss',
        lastSeen,
        sealedIds,
        rng,
        exclude,
      )
      return { q, rngState: rng.state }
    },
    // pool/sealedIds are derived from library each render; attempts/nemeses matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attempts, nemeses, library],
  )

  const spawnEnemy = (r: RunState, node: MapNode): RunState => {
    const carry = r.combat.carryDamage
    const combat = { ...r.combat, leverUsedThisFight: false, carryDamage: 0 }
    if (carry > 0) setNotice(`Conservation: ${carry} carried damage slams into the next enemy.`)
    if (node.type === 'nemesis') {
      const candidate = [...dueNemeses]
        .sort((a, b) => a.dueAt - b.dueAt)
        .find((n) => {
          const q = allById.get(n.questionId)
          return q !== undefined && q.accepted.length > 0 && !sealedIds.has(q.examId)
        })
      if (candidate) {
        const q = allById.get(candidate.questionId)!
        const maxHp = enemyMaxHp('nemesis', r.floor, r.relics)
        return {
          ...r,
          currentNodeId: node.id,
          phase: 'combat',
          combat,
          enemy: {
            kind: 'nemesis',
            hp: Math.max(1, maxHp - carry),
            maxHp,
            questionId: q.id,
            topic: topicOf(q),
            nemesisId: candidate.questionId,
          },
          selected: null,
          stance: 'strike',
          leverRemoved: [],
          usedQuestionIds: r.usedQuestionIds.includes(q.id)
            ? r.usedQuestionIds
            : [...r.usedQuestionIds, q.id],
          questionShownAt: Date.now(),
          lastResult: null,
        }
      }
      // No due nemesis can be fielded (e.g. its question was sealed): fall
      // through to a normal fight on this node.
    }
    const { q, rngState } = drawNextQuestion(r, node.type)
    const maxHp = enemyMaxHp(node.type, r.floor, r.relics)
    return {
      ...r,
      currentNodeId: node.id,
      phase: 'combat',
      combat,
      rngState,
      enemy: {
        kind: node.type,
        hp: Math.max(1, maxHp - carry),
        maxHp,
        questionId: q.id,
        topic: topicOf(q),
      },
      selected: null,
      stance: 'strike',
      leverRemoved: [],
      usedQuestionIds: [...r.usedQuestionIds, q.id],
      questionShownAt: Date.now(),
      lastResult: null,
    }
  }

  const enterNode = (node: MapNode) => {
    if (!run || busy) return
    setNotice(null)
    try {
      if (node.type === 'treasure') {
        const { offers, rngState } = offerRelics(run.rngState, run.relics, level.level, 2)
        saveRun({
          ...run,
          currentNodeId: node.id,
          phase: 'treasure',
          enemy: null,
          relicOffers: offers,
          offerSource: 'Treasure — choose a relic',
          rngState,
        })
        return
      }
      if (node.type === 'rest') {
        setRestReviewing(false)
        saveRun({ ...run, currentNodeId: node.id, phase: 'rest', enemy: null })
        return
      }
      saveRun(spawnEnemy(run, node))
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e))
    }
  }

  const startRun = (shortClimb: boolean) => {
    if (busy) return
    if (activeRun && !window.confirm('Abandon your current climb and start a new run?')) return
    const seed = Math.floor(Math.random() * 2 ** 31)
    const fresh = newRun(seed, shortClimb, level.level, dueNemeses.length > 0)
    saveRunMeta(fresh, {
      ...meta,
      runsStarted: meta.runsStarted + 1,
      bestFloor: Math.max(meta.bestFloor, 1),
    })
    setNotice(null)
    setScreen('run')
  }

  // ---- combat ---------------------------------------------------------------
  const selectChoice = (c: Choice) => {
    if (run?.phase === 'combat' && !run.leverRemoved.includes(c)) saveRun({ ...run, selected: c })
  }
  const setStance = (stance: Stance) => {
    if (run?.phase === 'combat') saveRun({ ...run, stance })
  }

  const useLever = () => {
    if (!run?.enemy || run.phase !== 'combat' || run.combat.leverUsedThisFight) return
    if (!run.relics.includes('lever')) return
    const q = allById.get(run.enemy.questionId)
    if (!q) return
    const wrong = CHOICES.find((c) => !q.accepted.includes(c) && !run.leverRemoved.includes(c))
    if (!wrong) return
    saveRun({
      ...run,
      leverRemoved: [...run.leverRemoved, wrong],
      selected: run.selected === wrong ? null : run.selected,
      combat: { ...run.combat, leverUsedThisFight: true },
    })
    setNotice(`Lever: choice ${wrong} pried away.`)
  }

  const attack = async () => {
    if (!run || run.phase !== 'combat' || !run.enemy || !run.selected || busy) return
    const q = allById.get(run.enemy.questionId)
    if (!q || commitGuard.current) return
    commitGuard.current = true
    setBusy(true)
    try {
      const chosen = run.selected
      const correct = q.accepted.includes(chosen)
      const firstAttempt = !attempts.some((a) => a.questionId === q.id)
      let xp = xpForAnswer(q.difficulty, correct, firstAttempt)
      const res = resolveAttack(run.combat, run.enemy.hp, run.stance, correct, run.relics)
      const isNemesisFight = run.enemy.nemesisId !== undefined
      // A nemesis encounter is one question: correct ends it regardless of
      // damage, wrong costs hearts per stance and also ends it.
      const enemyDown = isNemesisFight ? correct : res.enemyDown
      const now = Date.now()
      const events = [...res.events]
      let nextMeta: Meta = { ...meta, bestFloor: Math.max(meta.bestFloor, run.floor) }
      let nemesisToSave: Nemesis | undefined
      if (isNemesisFight) {
        const existing = nemeses.find((n) => n.questionId === run.enemy!.nemesisId)
        if (existing) {
          nemesisToSave = resolveNemesis(existing, correct, now, chosen)
          if (nemesisToSave.destroyed && !existing.destroyed) {
            xp += BALANCE.nemesisDestroyXp
            events.push(`Nemesis destroyed: ${existing.name} (+${BALANCE.nemesisDestroyXp} XP)`)
            if (!nextMeta.trophies.includes(existing.name)) {
              nextMeta = { ...nextMeta, trophies: [...nextMeta.trophies, existing.name] }
            }
          } else if (correct) {
            events.push(`${existing.name} retreats — it will return when due.`)
          }
        }
      } else if (!correct) {
        const existing = nemeses.find((n) => n.questionId === q.id && !n.destroyed)
        nemesisToSave = existing
          ? resolveNemesis(existing, false, now, chosen)
          : makeNemesis(q, chosen, now)
        events.push(
          existing
            ? `${existing.name} grows stronger.`
            : `A nemesis is born: ${nemesisToSave.name}. It will come back for you.`,
        )
      }
      nextMeta = { ...nextMeta, xp: nextMeta.xp + xp }
      const nextRun: RunState = {
        ...run,
        phase: 'result',
        combat: res.state,
        enemy: { ...run.enemy, hp: enemyDown ? 0 : res.enemyHp },
        missedQuestionIds: correct ? run.missedQuestionIds : [...run.missedQuestionIds, q.id],
        lastResult: {
          correct,
          chosen,
          accepted: q.accepted,
          damage: res.damage,
          heartsLost: res.heartsLost,
          events,
          questionId: q.id,
          enemyDown,
          xp,
        },
      }
      const attempt: Attempt = {
        questionId: q.id,
        at: now,
        choice: chosen,
        correct,
        firstAttempt,
        stance: run.stance,
        mode: 'run',
        ms: Math.max(0, now - run.questionShownAt),
      }
      // One transaction: attempt + run + meta + nemesis. No rerolls, no
      // double XP, no restored hearts on refresh.
      await commitAnswer(attempt, nextRun, nextMeta, nemesisToSave)
      setAttempts((prev) => [...prev, attempt])
      if (nemesisToSave) upsertNemesis(nemesisToSave)
      setRun(nextRun)
      setMeta(nextMeta)
    } catch (e) {
      setNotice(`Attack failed to record: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      commitGuard.current = false
      setBusy(false)
    }
  }

  const markCurrentDone = (r: RunState): RunState => ({
    ...r,
    nodes: r.nodes.map((n) => (n.id === r.currentNodeId ? { ...n, done: true } : n)),
  })

  const continueResult = () => {
    if (!run || run.phase !== 'result' || !run.lastResult || busy) return
    const node = run.nodes.find((n) => n.id === run.currentNodeId)
    if (run.combat.hearts <= 0) {
      saveRunMeta(markCurrentDone({ ...run, phase: 'dead' }), {
        ...meta,
        bestFloor: Math.max(meta.bestFloor, run.floor),
      })
      return
    }
    if (run.lastResult.enemyDown) {
      if (node?.type === 'elite' || node?.type === 'nemesis') {
        const { offers, rngState } = offerRelics(
          run.rngState,
          run.relics,
          level.level,
          3,
          node.type === 'nemesis',
        )
        saveRun(
          markCurrentDone({
            ...run,
            phase: 'relicChoice',
            enemy: null,
            relicOffers: offers,
            offerSource:
              node.type === 'elite'
                ? 'Elite down — choose a relic'
                : 'Nemesis driven off — choose a relic',
            rngState,
          }),
        )
        return
      }
      if (node?.type === 'boss') {
        const { offers, rngState } = offerRelics(run.rngState, run.relics, level.level, 3)
        saveRun(
          markCurrentDone({
            ...run,
            phase: 'relicChoice',
            enemy: null,
            combat: heal(run.combat, BALANCE.bossHeal),
            relicOffers: offers,
            offerSource: `Boss down — you heal ${BALANCE.bossHeal} heart. Choose a relic`,
            rngState,
          }),
        )
        return
      }
      saveRun(markCurrentDone({ ...run, phase: 'map', enemy: null }))
      return
    }
    if (run.enemy?.nemesisId) {
      // Wrong against a nemesis: the encounter ends, hearts already paid.
      saveRun(markCurrentDone({ ...run, phase: 'map', enemy: null }))
      return
    }
    try {
      const { q, rngState } = drawNextQuestion(run, run.enemy?.kind ?? 'fight')
      saveRun({
        ...run,
        phase: 'combat',
        rngState,
        enemy: run.enemy ? { ...run.enemy, questionId: q.id, topic: topicOf(q) } : null,
        selected: null,
        stance: 'strike',
        leverRemoved: [],
        usedQuestionIds: [...run.usedQuestionIds, q.id],
        questionShownAt: Date.now(),
        lastResult: null,
      })
    } catch (e) {
      setNotice(
        `No more playable questions to draw — the enemy slips away. ${e instanceof Error ? e.message : ''}`,
      )
      saveRun(markCurrentDone({ ...run, phase: 'map', enemy: null }))
    }
  }

  const reportCurrent = () => {
    if (!run?.enemy || run.phase !== 'combat' || busy) return
    const q = allById.get(run.enemy.questionId)
    if (!q) return
    saveLibrary({
      ...library,
      questions: library.questions.some((x) => x.id === q.id)
        ? library.questions.map((x) => (x.id === q.id ? { ...x, reported: true } : x))
        : [...library.questions, { ...q, reported: true }],
    })
    if (run.enemy.nemesisId) {
      saveRun(markCurrentDone({ ...run, phase: 'map', enemy: null }))
      setNotice('Reported as a bad question. The nemesis slips away — fix it in the Armory.')
      return
    }
    try {
      const { q: replacement, rngState } = drawNextQuestion(run, run.enemy.kind)
      saveRun({
        ...run,
        rngState,
        enemy: { ...run.enemy, questionId: replacement.id, topic: topicOf(replacement) },
        selected: null,
        leverRemoved: [],
        usedQuestionIds: [...run.usedQuestionIds, replacement.id],
        questionShownAt: Date.now(),
      })
      setNotice('Reported as a bad question — here is a replacement.')
    } catch {
      saveRun(markCurrentDone({ ...run, phase: 'map', enemy: null }))
      setNotice('Reported as a bad question. No replacement available, so the enemy slips away.')
    }
  }

  // ---- relics / rest / floors ----------------------------------------------
  const finishRelicChoice = (base: RunState) => {
    const node = base.nodes.find((n) => n.id === base.currentNodeId)
    const marked = { ...markCurrentDone(base), relicOffers: [] as RelicId[] }
    if (node?.type === 'boss') {
      if (base.floor >= runLength(base)) {
        saveRunMeta(
          { ...marked, phase: 'victory', enemy: null },
          {
            ...meta,
            runsWon: meta.runsWon + 1,
            bestFloor: Math.max(meta.bestFloor, base.floor),
          },
        )
        return
      }
      saveRun({ ...marked, phase: 'floorClear', enemy: null })
      return
    }
    saveRun({ ...marked, phase: 'map', enemy: null })
  }

  const pickRelic = (id: RelicId | null) => {
    if (!run || busy) return
    if (id && run.relics.includes(id)) return
    finishRelicChoice(
      id
        ? { ...run, relics: [...run.relics, id], combat: applyPickup(run.combat, id) }
        : run,
    )
  }

  const descend = () => {
    if (!run || busy) return
    const next = nextFloor(run, dueNemeses.length > 0)
    saveRunMeta(next, { ...meta, bestFloor: Math.max(meta.bestFloor, next.floor) })
  }

  const restHeal = (n: number) => {
    if (!run || busy) return
    setRestReviewing(false)
    saveRun(
      markCurrentDone({
        ...run,
        phase: 'map',
        enemy: null,
        combat: n > 0 ? heal(run.combat, n) : run.combat,
      }),
    )
  }

  // ---- hunt ------------------------------------------------------------------
  const startHunt = () => {
    const due = [...dueNemeses].sort((a, b) => a.dueAt - b.dueAt)
    const queue = due
      .filter((n) => {
        const q = allById.get(n.questionId)
        return q !== undefined && q.accepted.length > 0 && !sealedIds.has(q.examId)
      })
      .map((n) => n.questionId)
    if (queue.length < due.length) {
      setNotice('Some due nemeses cannot be hunted (missing or sealed question) and were skipped.')
    }
    setHuntQueue(queue)
    setHuntIndex(0)
    setHuntSelected(null)
    setHuntResult(null)
    setHuntDestroyed(0)
    setHuntShownAt(Date.now())
    setScreen('hunt')
  }

  const huntAdvance = () => {
    if (!huntQueue) return
    if (huntIndex + 1 < huntQueue.length) {
      setHuntIndex(huntIndex + 1)
      setHuntSelected(null)
      setHuntResult(null)
      setHuntShownAt(Date.now())
    } else {
      setHuntQueue([])
      setHuntResult(null)
      setHuntSelected(null)
    }
  }

  const huntAttack = async () => {
    if (!huntQueue || huntResult || !huntSelected || busy) return
    const qid = huntQueue[huntIndex]
    const q = allById.get(qid)
    const nemesis = nemeses.find((n) => n.questionId === qid)
    if (!q || !nemesis || commitGuard.current) return
    commitGuard.current = true
    setBusy(true)
    try {
      const now = Date.now()
      const correct = q.accepted.includes(huntSelected)
      const firstAttempt = !attempts.some((a) => a.questionId === q.id)
      const resolved = resolveNemesis(nemesis, correct, now, huntSelected)
      const destroyed = resolved.destroyed === true && !nemesis.destroyed
      let xp = xpForAnswer(q.difficulty, correct, firstAttempt)
      if (destroyed) xp += BALANCE.nemesisDestroyXp
      let nextMeta: Meta = { ...meta, xp: meta.xp + xp }
      if (destroyed && !nextMeta.trophies.includes(nemesis.name)) {
        nextMeta = { ...nextMeta, trophies: [...nextMeta.trophies, nemesis.name] }
      }
      const attempt: Attempt = {
        questionId: q.id,
        at: now,
        choice: huntSelected,
        correct,
        firstAttempt,
        mode: 'hunt',
        ms: Math.max(0, now - huntShownAt),
      }
      await commitAnswer(attempt, run, nextMeta, resolved)
      setAttempts((prev) => [...prev, attempt])
      upsertNemesis(resolved)
      setMeta(nextMeta)
      if (destroyed) setHuntDestroyed((d) => d + 1)
      setHuntResult({ correct, chosen: huntSelected, q, destroyed, xp, nemesisName: nemesis.name })
    } catch (e) {
      setNotice(`Hunt strike failed to record: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      commitGuard.current = false
      setBusy(false)
    }
  }

  const huntReport = () => {
    if (!huntQueue || huntResult) return
    const q = allById.get(huntQueue[huntIndex])
    if (!q) return
    saveLibrary({
      ...library,
      questions: library.questions.some((x) => x.id === q.id)
        ? library.questions.map((x) => (x.id === q.id ? { ...x, reported: true } : x))
        : [...library.questions, { ...q, reported: true }],
    })
    setNotice('Reported as a bad question — skipped for now. Fix it in the Armory.')
    huntAdvance()
  }

  // ---- settings / reset -------------------------------------------------------
  const toggleReduced = (v: boolean) => {
    setReducedMotion(v)
    void kvSet('settings', { reducedMotion: v, sound })
  }
  const toggleSound = (v: boolean) => {
    setSound(v)
    void kvSet('settings', { reducedMotion, sound: v })
  }
  const resetProgress = async () => {
    if (
      !window.confirm(
        'Reset all progress? Run, XP, attempts, nemeses and exam history are wiped. Your imported library is kept.',
      )
    )
      return
    await db.transaction('rw', db.kv, db.attempts, db.nemeses, async () => {
      await db.attempts.clear()
      await db.nemeses.clear()
      await db.kv.delete('meta')
      await db.kv.delete('run')
      await db.kv.delete('examSession')
    })
    setMeta(freshMeta())
    setRun(null)
    setAttempts([])
    setNemeses([])
    setHuntQueue(null)
    setNotice('Progress reset. The library in the Armory is untouched.')
    setScreen('title')
  }

  // ---- keyboard ---------------------------------------------------------------
  useEffect(() => {
    if (screen !== 'run' && screen !== 'hunt') return
    const handler = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
      if (screen === 'hunt') {
        if (huntResult) {
          if (e.key === 'Enter') {
            e.preventDefault()
            huntAdvance()
          }
          return
        }
        const k = e.key.toLowerCase()
        if (k >= 'a' && k <= 'e') setHuntSelected(k.toUpperCase() as Choice)
        else if (e.key === 'Enter') {
          e.preventDefault()
          void huntAttack()
        }
        return
      }
      if (!run) return
      if (run.phase === 'combat') {
        const k = e.key.toLowerCase()
        if (k >= 'a' && k <= 'e') selectChoice(k.toUpperCase() as Choice)
        else if (k === 's') setStance('strike')
        else if (k === 'i') setStance('allIn')
        else if (e.key === 'Enter') {
          e.preventDefault()
          void attack()
        }
      } else if (run.phase === 'result' && e.key === 'Enter') {
        e.preventDefault()
        continueResult()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  // ---- render helpers ---------------------------------------------------------
  const relicChips = (ids: RelicId[]) =>
    ids.length === 0 ? (
      <span className="text-sm text-slate-500">No relics yet</span>
    ) : (
      <span className="flex flex-wrap gap-1.5">
        {ids.map((id) => (
          <span
            key={id}
            title={relicById(id).text}
            className="rounded border border-amber-700 bg-amber-950/50 px-2 py-0.5 text-xs text-amber-200"
          >
            {relicById(id).name}
          </span>
        ))}
      </span>
    )

  const samplesNote = usingSamples ? (
    <p className="rounded border border-amber-600 bg-amber-950/50 p-3 text-amber-200">
      Playing on SAMPLE questions — no answer keys imported yet. Import real exams in the Armory
      and climbs will use them instead.
    </p>
  ) : trainingPlayable.length === 0 ? (
    <p className="rounded border border-amber-600 bg-amber-950/50 p-3 text-amber-200">
      Every playable question is sealed for Exam Mode. Mark an exam Training in the Armory (with
      keys imported) to climb.
    </p>
  ) : null

  const renderTitle = () => (
    <div className="mx-auto max-w-2xl space-y-6 p-4 pt-10 pb-12 text-center">
      <div>
        <h1 className="font-mono text-6xl font-bold tracking-[0.25em] text-slate-50 sm:text-7xl">
          FORCE
        </h1>
        <p className="mt-3 text-slate-300">
          F = ma, as a roguelike. Every correct answer is a Strike; every miss costs hearts and
          breeds a nemesis that comes back for you. Climb {BALANCE.floors} floors, then face the
          Tower Boss: a sealed exam under the clock.
        </p>
      </div>
      {samplesNote}
      <div className="space-y-3">
        {activeRun ? (
          <button className={`${btnPrimary} w-full py-4 text-lg`} onClick={() => setScreen('run')}>
            Continue run — floor {activeRun.floor}, {activeRun.combat.hearts} hearts
          </button>
        ) : (
          <button className={`${btnPrimary} w-full py-4 text-lg`} onClick={() => startRun(false)}>
            New run — climb {BALANCE.floors} floors
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          {activeRun && (
            <button className={btnGhost} onClick={() => startRun(false)}>
              New run
            </button>
          )}
          <button className={btnGhost} onClick={() => startRun(true)}>
            Short Climb (1 floor)
          </button>
          <button className={btnGhost} onClick={startHunt}>
            Hunt nemeses ({dueNemeses.length} due)
          </button>
          <button className={btnGhost} onClick={() => setScreen('exam')}>
            Exam Mode
          </button>
          <button className={btnGhost} onClick={() => setScreen('armory')}>
            Armory
          </button>
          <button className={btnGhost} onClick={() => setScreen('progress')}>
            Progress
          </button>
          <button className={btnGhost} onClick={() => setScreen('settings')}>
            Settings
          </button>
        </div>
      </div>
      <p className="font-mono text-sm text-slate-400">
        Level {level.level} · {meta.xp} XP · runs {meta.runsWon}/{meta.runsStarted} won · best
        floor {meta.bestFloor} · trophies {meta.trophies.length}
      </p>
    </div>
  )

  const renderMap = (r: RunState) => {
    const reachable = reachableFrom(r.nodes, r.currentNodeId)
    const rows = BALANCE.rowsPerFloor + 1
    const pos = (node: MapNode) => {
      const inRow = r.nodes.filter((n) => n.row === node.row).length
      return {
        x: ((node.col + 0.5) / inRow) * 100,
        y: (1 - (node.row + 0.5) / rows) * 100,
      }
    }
    return (
      <div>
        <p className="text-slate-300">
          Floor {r.floor} of {runLength(r)}. Choose your next step — reachable nodes glow. The
          Boss waits at the top.
        </p>
        <div className="relative mx-auto mt-4 h-[480px] max-w-xl">
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {r.nodes.flatMap((node) =>
              node.next.map((nextId) => {
                const target = r.nodes.find((n) => n.id === nextId)
                if (!target) return null
                const a = pos(node)
                const b = pos(target)
                return (
                  <line
                    key={`${node.id}-${nextId}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={reachable.has(nextId) ? '#f59e0b' : '#334155'}
                    strokeWidth={reachable.has(nextId) ? 0.7 : 0.4}
                  />
                )
              }),
            )}
          </svg>
          {r.nodes.map((node) => {
            const p = pos(node)
            const isReachable = reachable.has(node.id) && !node.done
            const isCurrent = node.id === r.currentNodeId
            return (
              <button
                key={node.id}
                disabled={!isReachable || busy}
                onClick={() => enterNode(node)}
                aria-label={`${NODE_META[node.type].label} node${node.done ? ', cleared' : isReachable ? ', reachable' : ''}`}
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
                className={`absolute w-20 -translate-x-1/2 -translate-y-1/2 rounded-lg border px-1 py-2 text-center ${
                  isReachable
                    ? 'border-amber-400 bg-slate-800 text-slate-50 shadow-[0_0_14px_rgba(245,158,11,0.45)] hover:bg-slate-700'
                    : node.done
                      ? 'border-slate-700 bg-slate-900 text-slate-500'
                      : 'border-slate-700 bg-slate-900/70 text-slate-400'
                } ${isCurrent ? 'ring-2 ring-slate-100' : ''}`}
              >
                <span className="block text-xl leading-none">
                  {node.done ? '✓' : NODE_META[node.type].icon}
                </span>
                <span className="mt-1 block text-xs font-semibold">{NODE_META[node.type].label}</span>
              </button>
            )
          })}
        </div>
        <p className="text-center font-mono text-xs text-slate-500">
          ⚔ Fight · ★ Elite (relic) · ◆ Treasure (relic) · ♥ Rest · ☠ Nemesis · ♛ Boss
        </p>
      </div>
    )
  }

  const renderCombat = (r: RunState) => {
    const enemy = r.enemy
    if (!enemy) return <p className="text-slate-400">No enemy here.</p>
    const q = allById.get(enemy.questionId)
    const topic: Topic = (TOPICS as readonly string[]).includes(enemy.topic)
      ? (enemy.topic as Topic)
      : 'kinematics'
    const nemesis = enemy.nemesisId
      ? nemeses.find((n) => n.questionId === enemy.nemesisId)
      : undefined
    const result = r.phase === 'result' ? r.lastResult : null
    // Would a missed all-in end the run, after relic discounts/blocks?
    let allInCost: number = BALANCE.allIn.cost
    if (r.relics.includes('pulley') && !r.combat.pulleyUsedThisFloor) allInCost = 1
    if (r.relics.includes('friction') && !r.combat.frictionUsedThisFloor) allInCost = 0
    const escapeSaves = r.relics.includes('escapeVelocity') && !r.combat.escapeUsed
    const allInCouldKill = r.combat.hearts - allInCost <= 0 && !escapeSaves

    if (!q) {
      return (
        <div className={card}>
          <p className="text-red-300">
            This enemy's question is missing from the library, so the fight cannot continue.
          </p>
          <button
            className={`${btnGhost} mt-3`}
            onClick={() => saveRun(markCurrentDone({ ...r, phase: 'map', enemy: null }))}
          >
            Return to map
          </button>
        </div>
      )
    }

    return (
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className={`${card} h-fit text-center`}>
          <div className={result?.enemyDown && !reducedMotion ? 'fx-shatter' : ''}>
            <EnemyArt topic={topic} scars={nemesis?.scars ?? 0} size={140} />
          </div>
          <p className="mt-1 text-lg font-bold">{enemyName(enemy.kind, topic, nemesis)}</p>
          <p className="font-mono text-xs text-slate-400">
            {NODE_META[enemy.kind].label} · floor {r.floor} · {TOPIC_LABEL[topic]}
          </p>
          <p className={`${labelCls} mt-3 text-left`}>Enemy HP</p>
          <div className="mt-1 h-4 overflow-hidden rounded bg-slate-800">
            <div
              className="hp-bar h-full bg-red-500"
              style={{ width: `${Math.max(0, (enemy.hp / enemy.maxHp) * 100)}%` }}
            />
          </div>
          <p className="mt-1 font-mono text-sm">
            {enemy.hp} / {enemy.maxHp}
          </p>
          <div
            className={`mt-3 ${
              result && !result.correct && result.heartsLost > 0 && !reducedMotion
                ? 'fx-shake'
                : ''
            }`}
          >
            <Hearts hearts={r.combat.hearts} max={r.combat.maxHearts} />
            <p className="font-mono text-xs text-slate-400">
              {r.combat.hearts} hearts · streak {r.combat.streak}
            </p>
          </div>
          <div className="mt-3 text-left">
            <p className={labelCls}>Relics</p>
            <div className="mt-1">{relicChips(r.relics)}</div>
          </div>
        </div>

        <div className="min-w-0">
          {q.sample && (
            <p className="mb-2 inline-block rounded border border-amber-600 bg-amber-950/50 px-2 py-0.5 font-mono text-xs text-amber-200">
              SAMPLE question — not from F=ma
            </p>
          )}
          {enemy.nemesisId && (
            <p className="mb-2 text-slate-300">
              One strike decides it: land this and the nemesis is driven off, miss and you take
              the hit.
            </p>
          )}
          <QuestionImage key={q.id} q={q} />

          {result && (
            <div
              className={`mt-4 rounded-lg border p-4 ${
                result.correct
                  ? 'border-emerald-700 bg-emerald-950/40'
                  : 'border-red-700 bg-red-950/40'
              }`}
            >
              <p className="text-lg font-bold">
                {result.correct
                  ? result.enemyDown
                    ? 'Enemy down.'
                    : `Clean hit — ${result.damage} damage.`
                  : result.heartsLost > 0
                    ? `You take a hit — lose ${result.heartsLost} heart${result.heartsLost === 1 ? '' : 's'}.`
                    : 'You take a hit — but it is blocked.'}
              </p>
              <p className="mt-1 text-slate-200">
                You struck {result.chosen}. Correct: {result.accepted.join(' / ')}.
                {result.xp > 0 && <span className="text-amber-300"> +{result.xp} XP</span>}
              </p>
              {result.events.length > 0 && (
                <ul className="mt-1 list-inside list-disc text-slate-300">
                  {result.events.map((ev, i) => (
                    <li key={i}>{ev}</li>
                  ))}
                </ul>
              )}
              {r.combat.hearts <= 0 && (
                <p className="mt-2 font-semibold text-red-300">No hearts left. The climb ends.</p>
              )}
              <div className="mt-3">
                <SolutionBlock q={q} />
              </div>
            </div>
          )}

          <div className="sticky bottom-0 mt-4 space-y-3 border-t border-slate-700 bg-[#0b0f14]/95 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {CHOICES.map((letter) => {
                const removed = r.leverRemoved.includes(letter)
                const isSelected = r.selected === letter
                const resultClass = result
                  ? result.accepted.includes(letter)
                    ? 'border-emerald-400 bg-emerald-500 font-bold text-slate-950'
                    : result.chosen === letter
                      ? 'border-red-500 bg-red-600 font-bold text-white'
                      : 'border-slate-700 bg-slate-900 text-slate-500'
                  : isSelected
                    ? 'border-amber-400 bg-amber-400 font-bold text-slate-950'
                    : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-slate-400'
                return (
                  <button
                    key={letter}
                    disabled={removed || result !== null || busy}
                    onClick={() => selectChoice(letter)}
                    aria-pressed={isSelected}
                    aria-label={`Choice ${letter}${removed ? ', removed by Lever' : ''}`}
                    className={`h-12 w-12 rounded border text-lg ${resultClass} ${
                      removed ? 'line-through opacity-40' : ''
                    }`}
                  >
                    {letter}
                  </button>
                )
              })}
              {r.relics.includes('lever') && !result && (
                <button
                  className={btnGhost}
                  disabled={r.combat.leverUsedThisFight || busy}
                  onClick={useLever}
                >
                  Lever — remove a wrong choice
                  {r.combat.leverUsedThisFight ? ' (used)' : ''}
                </button>
              )}
            </div>
            {!result && (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Stance">
                  <button
                    className={r.stance === 'strike' ? btnPrimary : btnGhost}
                    aria-pressed={r.stance === 'strike'}
                    onClick={() => setStance('strike')}
                  >
                    Strike — {BALANCE.strike.damage} damage, miss costs {BALANCE.strike.cost} heart
                  </button>
                  <button
                    className={r.stance === 'allIn' ? btnDanger : btnGhost}
                    aria-pressed={r.stance === 'allIn'}
                    onClick={() => setStance('allIn')}
                  >
                    All-in — {BALANCE.allIn.damage} damage, miss costs {BALANCE.allIn.cost} hearts
                  </button>
                </div>
                {r.stance === 'allIn' && allInCouldKill && (
                  <p className="font-semibold text-red-300">
                    Warning: a missed all-in could end your run.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    className={`${btnPrimary} px-8 py-3.5 text-lg ${
                      r.stance === 'allIn' && !reducedMotion ? 'fx-charge' : ''
                    }`}
                    disabled={!r.selected || busy}
                    onClick={() => void attack()}
                  >
                    {r.stance === 'allIn' ? 'All-in Strike' : 'Strike'}
                  </button>
                  <button className="text-sm text-slate-400 underline" onClick={reportCurrent}>
                    Report bad question
                  </button>
                </div>
                <p className="font-mono text-xs text-slate-500">
                  Keys: A–E choose · S strike · I all-in · Enter attack
                </p>
              </>
            )}
            {result && (
              <button
                className={`${btnPrimary} px-8 py-3.5 text-lg`}
                disabled={busy}
                onClick={continueResult}
              >
                Continue
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const renderRelicChoice = (r: RunState) => (
    <div>
      <h2 className="text-2xl font-bold">{r.offerSource || 'Choose a relic'}</h2>
      <p className="mt-1 text-slate-400">
        Hearts <Hearts hearts={r.combat.hearts} max={r.combat.maxHearts} /> · owned:{' '}
        {relicChips(r.relics)}
      </p>
      {r.relicOffers.length === 0 ? (
        <div className={`${card} mt-4`}>
          <p className="text-slate-300">No relics left to offer — you already carry them all.</p>
          <button className={`${btnPrimary} mt-3`} onClick={() => pickRelic(null)}>
            Continue
          </button>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {r.relicOffers.map((id) => {
            const relic = relicById(id)
            return (
              <div key={id} className={`${card} flex flex-col`}>
                <p className="text-lg font-bold">
                  {relic.name}
                  {relic.rare && (
                    <span className="ml-2 rounded bg-fuchsia-900 px-1.5 py-0.5 font-mono text-xs text-fuchsia-200">
                      RARE
                    </span>
                  )}
                </p>
                <p className="mt-1 flex-1 text-slate-300">{relic.text}</p>
                <button className={`${btnPrimary} mt-3`} disabled={busy} onClick={() => pickRelic(id)}>
                  Take {relic.name}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  const renderRest = (r: RunState) => {
    const missedIds = [...r.missedQuestionIds].reverse()
    const reviewQ =
      missedIds.map((id) => allById.get(id)).find((q) => q !== undefined) ??
      [...attempts]
        .reverse()
        .filter((a) => !a.correct)
        .map((a) => allById.get(a.questionId))
        .find((q) => q !== undefined)
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h2 className="text-2xl font-bold">Rest</h2>
        <p className="text-slate-300">
          Catch your breath. <Hearts hearts={r.combat.hearts} max={r.combat.maxHearts} />{' '}
          {r.combat.hearts}/{r.combat.maxHearts} hearts.
        </p>
        {!restReviewing ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={card}>
              <p className="font-semibold">Rest</p>
              <p className="mt-1 text-slate-300">Heal {BALANCE.restHeal} heart and move on.</p>
              <button className={`${btnPrimary} mt-3`} disabled={busy} onClick={() => restHeal(BALANCE.restHeal)}>
                Heal {BALANCE.restHeal}
              </button>
            </div>
            <div className={card}>
              <p className="font-semibold">Review a miss</p>
              <p className="mt-1 text-slate-300">
                {reviewQ
                  ? `Study a solution you missed, heal ${BALANCE.restReviewHeal} hearts.`
                  : 'No missed solution to review yet.'}
              </p>
              <button
                className={`${btnGhost} mt-3`}
                disabled={!reviewQ || busy}
                onClick={() => setRestReviewing(true)}
              >
                Review and heal {BALANCE.restReviewHeal}
              </button>
            </div>
          </div>
        ) : (
          reviewQ && (
            <div className="space-y-3">
              <p className={labelCls}>The one that got you — correct: {reviewQ.accepted.join(' / ')}</p>
              <QuestionImage key={reviewQ.id} q={reviewQ} />
              <SolutionBlock q={reviewQ} />
              <button
                className={btnPrimary}
                disabled={busy}
                onClick={() => restHeal(BALANCE.restReviewHeal)}
              >
                Reviewed — heal {BALANCE.restReviewHeal}
              </button>
            </div>
          )
        )}
        <button className="text-sm text-slate-400 underline" onClick={() => restHeal(0)}>
          Move on without resting
        </button>
      </div>
    )
  }

  const renderRun = () => {
    if (!run) {
      return (
        <div className="mx-auto max-w-2xl space-y-4 p-4 text-center">
          <p className="text-slate-300">No climb in progress.</p>
          {samplesNote}
          <button className={btnPrimary} onClick={() => startRun(false)}>
            New run
          </button>
        </div>
      )
    }
    const r = run
    const newestNemesis = [...nemeses].sort((a, b) => b.bornAt - a.bornAt)[0]
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-4 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-sm text-slate-400">
            {r.shortClimb ? 'Short Climb' : 'Full climb'} · floor {r.floor}/{runLength(r)} ·{' '}
            <Hearts hearts={r.combat.hearts} max={r.combat.maxHearts} />
            {usingSamples && <span className="ml-2 text-amber-300">SAMPLES</span>}
          </p>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => setScreen('title')}>
              Title (run saved)
            </button>
            {activeRun && (
              <button
                className="px-2 text-sm text-red-300 underline"
                onClick={() => {
                  if (window.confirm('Abandon this run? It will be discarded.')) {
                    saveRun(null)
                    setScreen('title')
                  }
                }}
              >
                Abandon run
              </button>
            )}
          </div>
        </div>

        {(r.phase === 'relicChoice' || r.phase === 'treasure') && renderRelicChoice(r)}
        {r.phase === 'map' && renderMap(r)}
        {(r.phase === 'combat' || r.phase === 'result') && renderCombat(r)}
        {r.phase === 'rest' && renderRest(r)}
        {r.phase === 'floorClear' && (
          <div className="mx-auto max-w-2xl space-y-4 text-center">
            <h2 className="text-3xl font-bold">Floor {r.floor} cleared</h2>
            <p className="text-slate-300">
              The Boss is down. <Hearts hearts={r.combat.hearts} max={r.combat.maxHearts} />{' '}
              Relics: {relicChips(r.relics)}
            </p>
            <button className={`${btnPrimary} px-8 py-3.5 text-lg`} disabled={busy} onClick={descend}>
              Descend to floor {r.floor + 1}
            </button>
          </div>
        )}
        {r.phase === 'victory' && (
          <div className="mx-auto max-w-2xl space-y-4 text-center">
            <h2 className="text-4xl font-bold">The tower falls</h2>
            <p className="text-slate-300">
              {r.shortClimb
                ? 'Short Climb complete. The full climb runs 3 floors — and above it, the Tower Boss.'
                : 'Three floors cleared. Above you, the Tower Boss stirs: a sealed 25-question exam under a 75-minute clock. Exam Mode is unlocked.'}
            </p>
            <p className="font-mono text-sm text-slate-400">
              best streak {r.combat.bestStreak} · hearts left {r.combat.hearts} · relics{' '}
              {r.relics.length}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {!r.shortClimb && (
                <button className={btnPrimary} onClick={() => setScreen('exam')}>
                  Face the Tower Boss — Exam Mode
                </button>
              )}
              <button className={btnGhost} onClick={() => startRun(r.shortClimb)}>
                Climb again
              </button>
              {dueNemeses.length > 0 && (
                <button className={btnGhost} onClick={startHunt}>
                  Hunt nemeses ({dueNemeses.length} due)
                </button>
              )}
              <button className={btnGhost} onClick={() => setScreen('title')}>
                Title
              </button>
            </div>
          </div>
        )}
        {r.phase === 'dead' && (
          <div className="mx-auto max-w-2xl space-y-4 text-center">
            <h2 className="text-4xl font-bold text-red-400">The climb ends</h2>
            <div className={`${card} space-y-1 text-left`}>
              <p>
                Floor reached: <strong>{r.floor}</strong> of {runLength(r)}
              </p>
              <p>
                Best streak: <strong>{r.combat.bestStreak}</strong>
              </p>
              <p>
                Newest nemesis:{' '}
                <strong>{newestNemesis ? newestNemesis.name : 'none — clean hands'}</strong>
                {newestNemesis &&
                  ` (due ${new Date(newestNemesis.dueAt).toLocaleDateString()})`}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <button className={`${btnPrimary} px-8 py-3.5 text-lg`} onClick={() => startRun(r.shortClimb)}>
                Climb again
              </button>
              {dueNemeses.length > 0 && (
                <button className={btnGhost} onClick={startHunt}>
                  Hunt nemeses ({dueNemeses.length} due)
                </button>
              )}
              <button className={btnGhost} onClick={() => setScreen('title')}>
                Title
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderHunt = () => {
    if (huntQueue === null) {
      const nextDue = nemeses
        .filter((n) => !n.destroyed)
        .sort((a, b) => a.dueAt - b.dueAt)[0]
      return (
        <div className="mx-auto max-w-2xl space-y-4 p-4 pb-12">
          <h2 className="text-3xl font-bold">Hunt</h2>
          <p className="text-slate-300">
            Nemeses are the questions that beat you. They return on a schedule — 1 day, 3 days, 7
            days. Land the strike each time and the third return destroys it for a trophy and{' '}
            {BALANCE.nemesisDestroyXp} XP. No hearts at risk here.
          </p>
          {dueNemeses.length === 0 ? (
            <p className="text-slate-400">
              No nemeses are due.
              {nextDue &&
                ` Next: ${nextDue.name}, due ${new Date(nextDue.dueAt).toLocaleString()}.`}
            </p>
          ) : (
            <>
              <ul className="space-y-2">
                {[...dueNemeses]
                  .sort((a, b) => a.dueAt - b.dueAt)
                  .map((n) => (
                    <li key={n.questionId} className={`${card} flex items-center gap-3`}>
                      <EnemyArt topic={topicOf(allById.get(n.questionId))} scars={n.scars} size={48} />
                      <div>
                        <p className="font-semibold">{n.name}</p>
                        <p className="font-mono text-xs text-slate-400">
                          scars {n.scars} · stage {n.stage + 1}/{BALANCE.nemesisIntervalsDays.length}{' '}
                          · last wrong letter {n.wrongLetter}
                        </p>
                      </div>
                    </li>
                  ))}
              </ul>
              <button className={`${btnPrimary} px-8 py-3.5 text-lg`} onClick={startHunt}>
                Begin the hunt ({dueNemeses.length} due)
              </button>
            </>
          )}
          <div>
            <button className={btnGhost} onClick={() => setScreen('title')}>
              Back to title
            </button>
          </div>
        </div>
      )
    }
    if (huntQueue.length === 0) {
      return (
        <div className="mx-auto max-w-2xl space-y-4 p-4 text-center">
          <h2 className="text-3xl font-bold">Hunt complete</h2>
          <p className="text-slate-300">
            {huntDestroyed > 0
              ? `${huntDestroyed} nemesis${huntDestroyed === 1 ? '' : 'es'} destroyed — trophies claimed.`
              : 'No nemeses destroyed this time. They will return when due.'}
          </p>
          <button className={btnPrimary} onClick={() => setScreen('title')}>
            Back to title
          </button>
        </div>
      )
    }
    const qid = huntQueue[huntIndex]
    const q = allById.get(qid)
    const nemesis = nemeses.find((n) => n.questionId === qid)
    if (!q || !nemesis) {
      return (
        <div className="mx-auto max-w-2xl space-y-4 p-4">
          <p className="text-red-300">This nemesis's question is missing from the library.</p>
          <button className={btnGhost} onClick={huntAdvance}>
            Skip
          </button>
        </div>
      )
    }
    const topic = topicOf(q)
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 pb-12">
        <div className="flex items-center gap-4">
          <EnemyArt topic={topic} scars={nemesis.scars} size={84} />
          <div>
            <h2 className="text-2xl font-bold">{nemesis.name}</h2>
            <p className="font-mono text-sm text-slate-400">
              nemesis {huntIndex + 1} of {huntQueue.length} · scars {nemesis.scars} · stage{' '}
              {nemesis.stage + 1}/{BALANCE.nemesisIntervalsDays.length} · no hearts at risk
            </p>
          </div>
        </div>
        {q.sample && (
          <p className="inline-block rounded border border-amber-600 bg-amber-950/50 px-2 py-0.5 font-mono text-xs text-amber-200">
            SAMPLE question — not from F=ma
          </p>
        )}
        <QuestionImage key={q.id} q={q} />
        {huntResult && (
          <div
            className={`rounded-lg border p-4 ${
              huntResult.correct
                ? 'border-emerald-700 bg-emerald-950/40'
                : 'border-red-700 bg-red-950/40'
            }`}
          >
            <p className="text-lg font-bold">
              {huntResult.destroyed
                ? `Nemesis destroyed: ${huntResult.nemesisName}. Trophy claimed.`
                : huntResult.correct
                  ? 'Clean hit — it retreats to its next return.'
                  : 'It beats you again. The schedule restarts.'}
            </p>
            <p className="mt-1 text-slate-200">
              You struck {huntResult.chosen}. Correct: {q.accepted.join(' / ')}.
              {huntResult.xp > 0 && <span className="text-amber-300"> +{huntResult.xp} XP</span>}
            </p>
            <div className="mt-3">
              <SolutionBlock q={q} />
            </div>
          </div>
        )}
        <div className="sticky bottom-0 space-y-3 border-t border-slate-700 bg-[#0b0f14]/95 py-3">
          <div className="flex flex-wrap gap-2">
            {CHOICES.map((letter) => (
              <button
                key={letter}
                disabled={huntResult !== null || busy}
                onClick={() => setHuntSelected(letter)}
                aria-pressed={huntSelected === letter}
                className={`h-12 w-12 rounded border text-lg ${
                  huntResult
                    ? q.accepted.includes(letter)
                      ? 'border-emerald-400 bg-emerald-500 font-bold text-slate-950'
                      : huntResult.chosen === letter
                        ? 'border-red-500 bg-red-600 font-bold text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-500'
                    : huntSelected === letter
                      ? 'border-amber-400 bg-amber-400 font-bold text-slate-950'
                      : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-slate-400'
                }`}
              >
                {letter}
              </button>
            ))}
          </div>
          {huntResult ? (
            <button className={`${btnPrimary} px-8 py-3.5 text-lg`} onClick={huntAdvance}>
              {huntIndex + 1 < huntQueue.length ? 'Next nemesis' : 'Finish hunt'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                className={`${btnPrimary} px-8 py-3.5 text-lg`}
                disabled={!huntSelected || busy}
                onClick={() => void huntAttack()}
              >
                Strike
              </button>
              <button className="text-sm text-slate-400 underline" onClick={huntReport}>
                Report bad question
              </button>
            </div>
          )}
          <p className="font-mono text-xs text-slate-500">Keys: A–E choose · Enter strike/continue</p>
        </div>
      </div>
    )
  }

  const renderProgress = () => {
    const firstAttempts = attempts.filter((a) => a.firstAttempt)
    const byTopic = new Map<Topic, { correct: number; total: number }>()
    for (const a of firstAttempts) {
      const q = allById.get(a.questionId)
      if (!q) continue
      for (const topic of q.topics) {
        const row = byTopic.get(topic) ?? { correct: 0, total: 0 }
        row.total += 1
        if (a.correct) row.correct += 1
        byTopic.set(topic, row)
      }
    }
    const times = attempts.map((a) => a.ms).filter((ms) => ms > 0).sort((x, y) => x - y)
    const median = times.length ? times[Math.floor(times.length / 2)] : null
    const destroyed = nemeses.filter((n) => n.destroyed)
    const unlocked = RELICS.filter((r) => r.unlockLevel <= level.level)
    const locked = RELICS.filter((r) => r.unlockLevel > level.level)
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 pb-12">
        <h2 className="text-3xl font-bold">Progress</h2>
        <div className={card}>
          <p className="text-xl font-semibold">
            Level {level.level} · {meta.xp} XP
          </p>
          <div className="mt-2 h-3 overflow-hidden rounded bg-slate-800">
            <div
              className="hp-bar h-full bg-amber-400"
              style={{ width: `${(level.intoLevel / level.needed) * 100}%` }}
            />
          </div>
          <p className="mt-1 font-mono text-sm text-slate-400">
            {level.intoLevel}/{level.needed} XP to level {level.level + 1}
          </p>
          <p className="mt-2 text-sm text-slate-300">
            Relics unlocked: {unlocked.map((r) => r.name).join(', ') || 'none'}
            {locked.length > 0 &&
              ` · locked: ${locked.map((r) => `${r.name} (level ${r.unlockLevel})`).join(', ')}`}
          </p>
        </div>
        <div className={card}>
          <h3 className="font-semibold">First-strike accuracy by topic</h3>
          {byTopic.size === 0 ? (
            <p className="mt-1 text-slate-400">Not enough data — land some first strikes.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {TOPICS.filter((t) => byTopic.has(t)).map((topic) => {
                const row = byTopic.get(topic)!
                const pct = Math.round((row.correct / row.total) * 100)
                return (
                  <li key={topic} className="flex items-center gap-3">
                    <span className="w-40 shrink-0 text-slate-200">{TOPIC_LABEL[topic]}</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded bg-slate-800">
                      <span className="block h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-24 shrink-0 text-right font-mono text-sm text-slate-300">
                      {row.correct}/{row.total} · {pct}%
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-3 font-mono text-sm text-slate-400">
            strikes recorded {attempts.length} · median time per strike{' '}
            {median === null ? 'not enough data' : fmtSecs(median)} · runs {meta.runsWon}/
            {meta.runsStarted} won · best floor {meta.bestFloor}
          </p>
        </div>
        <div className={card}>
          <h3 className="font-semibold">Nemeses &amp; trophies</h3>
          <p className="mt-1 text-slate-300">
            {dueNemeses.length} due now · {nemeses.filter((n) => !n.destroyed).length} active ·{' '}
            {destroyed.length} destroyed
          </p>
          {meta.trophies.length === 0 ? (
            <p className="mt-1 text-slate-400">No trophies yet — destroy a nemesis on its 7-day return.</p>
          ) : (
            <ul className="mt-2 list-inside list-disc text-amber-200">
              {meta.trophies.map((t) => (
                <li key={t}>🏆 {t}</li>
              ))}
            </ul>
          )}
        </div>
        <div className={card}>
          <h3 className="font-semibold">Exam history</h3>
          {meta.examHistory.length === 0 ? (
            <p className="mt-1 text-slate-400">Not enough data — no exams sat yet.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {[...meta.examHistory].reverse().map((h, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 text-slate-200">
                  <span>
                    {h.examId === 'sample-exam' ? 'SAMPLE exam' : h.examId} ·{' '}
                    {new Date(h.at).toLocaleDateString()}
                    {h.fresh ? (
                      <span className="ml-2 rounded bg-emerald-900 px-1.5 py-0.5 font-mono text-xs text-emerald-200">
                        FRESH
                      </span>
                    ) : (
                      <span className="ml-2 rounded bg-slate-700 px-1.5 py-0.5 font-mono text-xs text-slate-300">
                        NOT FRESH
                      </span>
                    )}
                  </span>
                  <span className="font-mono">
                    {h.correct}/{h.total} · {fmtSecs(h.ms)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button className={btnGhost} onClick={() => setScreen('title')}>
          Back to title
        </button>
      </div>
    )
  }

  const renderSettings = () => (
    <div className="mx-auto max-w-2xl space-y-4 p-4 pb-12">
      <h2 className="text-3xl font-bold">Settings</h2>
      <div className={`${card} space-y-4`}>
        <label className="flex items-center justify-between gap-4">
          <span>
            <span className="font-semibold">Reduced motion</span>
            <span className="block text-sm text-slate-400">
              Skip shake, shatter and charge effects.
            </span>
          </span>
          <input
            type="checkbox"
            className="h-5 w-5 accent-amber-400"
            checked={reducedMotion}
            onChange={(e) => toggleReduced(e.target.checked)}
          />
        </label>
        <label className="flex items-center justify-between gap-4">
          <span>
            <span className="font-semibold">Sound</span>
            <span className="block text-sm text-slate-400">
              Off by default. (No sounds are wired up yet — the toggle is saved for when they are.)
            </span>
          </span>
          <input
            type="checkbox"
            className="h-5 w-5 accent-amber-400"
            checked={sound}
            onChange={(e) => toggleSound(e.target.checked)}
          />
        </label>
      </div>
      <div className={card}>
        <p className="font-semibold">Backup</p>
        <p className="mt-1 text-sm text-slate-400">
          Export or import a full backup (run, progress, attempts, nemeses, library) in the
          Armory.
        </p>
        <button className={`${btnGhost} mt-3`} onClick={() => setScreen('armory')}>
          Open Armory
        </button>
      </div>
      <div className={card}>
        <p className="font-semibold text-red-300">Reset progress</p>
        <p className="mt-1 text-sm text-slate-400">
          Wipes run, XP, attempts, nemeses and exam history. Your imported library is kept.
        </p>
        <button className={`${btnDanger} mt-3`} onClick={() => void resetProgress()}>
          Reset progress
        </button>
      </div>
      <button className={btnGhost} onClick={() => setScreen('title')}>
        Back to title
      </button>
    </div>
  )

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="font-mono tracking-[0.3em] text-slate-400">FORCE…</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-[#0b0f14]/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <button
            className="font-mono text-lg font-bold tracking-[0.3em] text-slate-50"
            onClick={() => setScreen('title')}
          >
            FORCE
          </button>
          <p className="font-mono text-sm text-slate-400">
            Level {level.level} · {meta.xp} XP
            {usingSamples && <span className="ml-2 text-amber-300">SAMPLES</span>}
            {dueNemeses.length > 0 && (
              <span className="ml-2 text-red-300">☠ {dueNemeses.length} due</span>
            )}
          </p>
        </div>
      </header>
      {loadError && (
        <p className="mx-auto mt-4 max-w-5xl rounded border border-red-700 bg-red-950/50 p-3 text-red-200">
          Saved data could not be loaded ({loadError}). Starting fresh in memory; your stored data
          was not touched.
        </p>
      )}
      {notice && (
        <div className="mx-auto mt-4 flex max-w-5xl items-start justify-between gap-3 rounded border border-slate-600 bg-slate-900 p-3 text-slate-200">
          <p>{notice}</p>
          <button aria-label="Dismiss" className="text-slate-400 hover:text-slate-100" onClick={() => setNotice(null)}>
            ✕
          </button>
        </div>
      )}
      <main>
        {screen === 'title' && renderTitle()}
        {screen === 'run' && renderRun()}
        {screen === 'hunt' && renderHunt()}
        {screen === 'exam' && (
          <ExamMode
            library={library}
            attempts={attempts}
            meta={meta}
            onSubmitted={(added, nextMeta) => {
              setAttempts((prev) => [...prev, ...added])
              setMeta(nextMeta)
            }}
            onLibraryChange={saveLibrary}
            onExit={() => setScreen('title')}
          />
        )}
        {screen === 'armory' && (
          <div>
            <div className="mx-auto max-w-4xl px-4 pt-4">
              <button className={btnGhost} onClick={() => setScreen('title')}>
                ← Title
              </button>
            </div>
            <Armory library={library} onLibraryChange={saveLibrary} onReload={loadAll} />
          </div>
        )}
        {screen === 'progress' && renderProgress()}
        {screen === 'settings' && renderSettings()}
      </main>
    </div>
  )
}
