import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BALANCE, TOPIC_LABEL, type Topic } from '../game/balance'
import { SAMPLE_QUESTIONS } from '../game/samples'
import { CHOICES, type Attempt, type Choice, type Exam, type Library, type Question } from '../game/types'
import type { Meta } from '../game/meta'
import { db, kvGet, kvSet } from '../db/db'
import { QuestionImage, SolutionBlock, btnGhost, btnPrimary, card, fmtClock, fmtSecs, labelCls, playable } from './shared'

// Exam Mode / Tower Boss: a sealed 25-question exam under a 75-minute clock.
// The session is persisted so a refresh resumes with the same deadline.
// No feedback of any kind until submit.

interface ExamSession {
  examId: string
  questionIds: string[]
  answers: (Choice | null)[]
  marked: boolean[]
  index: number
  deadline: number
  startedAt: number
  perQuestionMs: number[]
}

interface ExamRow {
  q: Question
  choice: Choice | null
  correct: boolean
  ms: number
}

interface ExamOutcome {
  examId: string
  sample: boolean
  correct: number
  total: number
  fresh: boolean
  totalMs: number
  rows: ExamRow[]
}

export interface ExamProps {
  library: Library
  attempts: Attempt[]
  meta: Meta
  onSubmitted: (added: Attempt[], meta: Meta) => void
  onLibraryChange: (lib: Library) => void
  onExit: () => void
}

const SAMPLE_EXAM_ID = 'sample-exam'

// Deterministic spread of 25 samples across topics/difficulties.
function sampleExamQuestions(): Question[] {
  return [...SAMPLE_QUESTIONS]
    .sort((a, b) => a.number - b.number || a.id.localeCompare(b.id))
    .slice(0, BALANCE.exam.questions)
}

export function ExamMode({ library, attempts, meta, onSubmitted, onLibraryChange, onExit }: ExamProps) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<ExamSession | null>(null)
  const [outcome, setOutcome] = useState<ExamOutcome | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const sessionRef = useRef<ExamSession | null>(null)
  const submittedRef = useRef(false)
  const tickRef = useRef(0)

  const questionById = useMemo(() => {
    const m = new Map<string, Question>()
    for (const q of SAMPLE_QUESTIONS) m.set(q.id, q)
    for (const q of library.questions) m.set(q.id, q)
    return m
  }, [library])

  const sealedExams = useMemo(() => library.exams.filter((e) => e.mode === 'sealed'), [library])
  const readyExams = sealedExams.filter(
    (e) =>
      e.questionIds.length === BALANCE.exam.questions &&
      e.questionIds.every((id) => {
        const q = questionById.get(id)
        return q !== undefined && playable(q)
      }),
  )

  const persist = useCallback((s: ExamSession | null) => {
    sessionRef.current = s
    setSession(s)
    void kvSet('examSession', s)
  }, [])

  // Resume a saved session on entry.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const saved = await kvGet<ExamSession | null>('examSession')
      if (cancelled) return
      if (
        saved &&
        Array.isArray(saved.questionIds) &&
        saved.questionIds.length > 0 &&
        saved.questionIds.every((id) => questionById.has(id))
      ) {
        sessionRef.current = saved
        setSession(saved)
        setNow(Date.now())
      }
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // questionById is stable enough for the resume check; run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = useCallback(
    async (auto: boolean) => {
      const s = sessionRef.current
      if (!s || submittedRef.current) return
      const unanswered = s.answers.filter((a) => a === null).length
      if (!auto && unanswered > 0) {
        if (!window.confirm(`${unanswered} question(s) unanswered. Submit anyway?`)) return
      }
      submittedRef.current = true
      const submittedAt = Date.now()
      const exam: Exam | undefined = library.exams.find((e) => e.id === s.examId)
      const seenBefore = new Set(attempts.map((a) => a.questionId))
      const fresh =
        (exam?.freshAttempts ?? 0) === 0 && s.questionIds.every((id) => !seenBefore.has(id))
      const rows: ExamRow[] = s.questionIds.map((id, i) => {
        const q = questionById.get(id)!
        const choice = s.answers[i] ?? null
        return {
          q,
          choice,
          correct: choice !== null && q.accepted.includes(choice),
          ms: s.perQuestionMs[i] ?? 0,
        }
      })
      const correct = rows.filter((r) => r.correct).length
      const totalMs = Math.min(submittedAt - s.startedAt, BALANCE.exam.minutes * 60_000)
      const added: Attempt[] = rows.map((r) => ({
        questionId: r.q.id,
        at: submittedAt,
        choice: r.choice,
        correct: r.correct,
        firstAttempt: !seenBefore.has(r.q.id),
        mode: 'exam' as const,
        ms: r.ms,
      }))
      const nextMeta: Meta = {
        ...meta,
        examHistory: [
          ...meta.examHistory,
          { examId: s.examId, at: submittedAt, correct, total: rows.length, fresh, ms: totalMs },
        ],
      }
      try {
        await db.transaction('rw', db.attempts, db.kv, async () => {
          await db.attempts.bulkAdd(added)
          await db.kv.put({ key: 'meta', value: nextMeta })
          await db.kv.put({ key: 'examSession', value: null })
        })
      } catch (e) {
        submittedRef.current = false
        setError(`Could not record the exam: ${e instanceof Error ? e.message : String(e)}`)
        return
      }
      if (exam) {
        onLibraryChange({
          ...library,
          exams: library.exams.map((e) =>
            e.id === exam.id ? { ...e, freshAttempts: e.freshAttempts + 1 } : e,
          ),
        })
      }
      onSubmitted(added, nextMeta)
      sessionRef.current = null
      setSession(null)
      setOutcome({
        examId: s.examId,
        sample: s.examId === SAMPLE_EXAM_ID,
        correct,
        total: rows.length,
        fresh,
        totalMs,
        rows,
      })
    },
    [attempts, library, meta, onLibraryChange, onSubmitted, questionById],
  )

  // Clock: tick every second, accrue time on the current question, persist
  // periodically, auto-submit at zero.
  useEffect(() => {
    if (!session || outcome) return
    const t = window.setInterval(() => {
      const s = sessionRef.current
      if (!s) return
      const tNow = Date.now()
      setNow(tNow)
      const perQuestionMs = [...s.perQuestionMs]
      perQuestionMs[s.index] = (perQuestionMs[s.index] ?? 0) + 1000
      const next = { ...s, perQuestionMs }
      sessionRef.current = next
      setSession(next)
      tickRef.current += 1
      if (tickRef.current % 5 === 0) void kvSet('examSession', next)
      if (tNow >= s.deadline) void submit(true)
    }, 1000)
    return () => window.clearInterval(t)
  }, [session !== null, outcome, submit]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = (examId: string, questionIds: string[]) => {
    submittedRef.current = false
    setOutcome(null)
    setError(null)
    const startedAt = Date.now()
    persist({
      examId,
      questionIds,
      answers: questionIds.map(() => null),
      marked: questionIds.map(() => false),
      index: 0,
      deadline: startedAt + BALANCE.exam.minutes * 60_000,
      startedAt,
      perQuestionMs: questionIds.map(() => 0),
    })
    setNow(startedAt)
  }

  const abandon = () => {
    if (!window.confirm('Abandon this exam session? The clock and your answers will be discarded.')) return
    persist(null)
  }

  if (loading) return <p className="p-6 text-slate-400">Loading Exam Mode…</p>

  if (outcome) {
    const wrong = outcome.rows.filter((r) => r.choice !== null && !r.correct).length
    const score =
      outcome.correct * BALANCE.exam.pointsPerCorrect - wrong * BALANCE.exam.penaltyPerWrong
    const topicRows = new Map<Topic, { correct: number; total: number }>()
    for (const r of outcome.rows) {
      for (const topic of r.q.topics) {
        const row = topicRows.get(topic) ?? { correct: 0, total: 0 }
        row.total += 1
        if (r.correct) row.correct += 1
        topicRows.set(topic, row)
      }
    }
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <h2 className="text-3xl font-bold tracking-tight">
          Tower Boss {outcome.correct >= outcome.total / 2 ? 'shaken' : 'stands'}
        </h2>
        {outcome.sample && (
          <p className="rounded border border-amber-600 bg-amber-950/50 p-3 text-amber-200">
            SAMPLE exam — original practice questions, not a real F=ma exam.
          </p>
        )}
        {!outcome.fresh && (
          <p className="rounded border border-slate-600 bg-slate-900 p-3 text-slate-300">
            Not a fresh attempt — some of these questions had been seen before, so treat this
            result as practice, not a prediction.
          </p>
        )}
        <div className={card}>
          <p className="text-2xl font-semibold">
            {outcome.correct} / {outcome.total} correct · score {score}
          </p>
          <p className="mt-1 text-slate-400">
            Time used {fmtClock(outcome.totalMs)} of {BALANCE.exam.minutes}:00 · g ={' '}
            {BALANCE.exam.g} m/s² · +{BALANCE.exam.pointsPerCorrect} per correct, −
            {BALANCE.exam.penaltyPerWrong} per wrong
          </p>
          <p className={`${labelCls} mt-4`}>Tower Boss HP — one segment breaks per correct answer</p>
          <div className="mt-1.5 flex gap-1" aria-label={`${outcome.correct} of ${outcome.total} segments broken`}>
            {outcome.rows.map((r, i) => (
              <div
                key={i}
                title={`Question ${i + 1}: ${r.correct ? 'correct' : 'not correct'}`}
                className={`h-6 flex-1 rounded-sm ${
                  r.correct ? 'translate-y-1 rotate-6 bg-slate-700 opacity-50' : 'bg-red-500'
                }`}
              />
            ))}
          </div>
        </div>
        <div className={card}>
          <h3 className="mb-2 font-semibold">By topic</h3>
          {topicRows.size === 0 ? (
            <p className="text-slate-400">Not enough data.</p>
          ) : (
            <ul className="space-y-1">
              {[...topicRows.entries()].map(([topic, row]) => (
                <li key={topic} className="flex justify-between text-slate-200">
                  <span>{TOPIC_LABEL[topic]}</span>
                  <span className="font-mono">
                    {row.correct}/{row.total}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-3">
          {outcome.rows.map((r, i) => (
            <div key={r.q.id} className={card}>
              <p className="font-semibold">
                Question {i + 1} —{' '}
                {r.correct ? (
                  <span className="text-emerald-400">correct</span>
                ) : (
                  <span className="text-red-400">{r.choice === null ? 'unanswered' : 'wrong'}</span>
                )}
                <span className="ml-2 font-mono text-sm font-normal text-slate-400">
                  you: {r.choice ?? '—'} · correct: {r.q.accepted.join(' / ')} · {fmtSecs(r.ms)}
                </span>
              </p>
              <div className="mt-2">
                <SolutionBlock q={r.q} />
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-3 pb-8">
          <button className={btnPrimary} onClick={onExit}>
            Back to title
          </button>
          <button className={btnGhost} onClick={() => setOutcome(null)}>
            Sit another exam
          </button>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <h2 className="text-3xl font-bold tracking-tight">Exam Mode — the Tower Boss</h2>
        <p className="text-slate-300">
          {BALANCE.exam.questions} questions, {BALANCE.exam.minutes} minutes, g = {BALANCE.exam.g}{' '}
          m/s². No feedback until you submit. The clock keeps running if you leave or refresh.
        </p>
        {error && <p className="rounded border border-red-700 bg-red-950/50 p-3 text-red-200">{error}</p>}
        {readyExams.length > 0 ? (
          <div className="space-y-2">
            {readyExams.map((e) => (
              <div key={e.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
                <div>
                  <p className="font-semibold">
                    {e.year} · version {e.version} · sealed
                  </p>
                  <p className="text-sm text-slate-400">
                    {e.freshAttempts > 0
                      ? 'Attempted before — a new sitting is not a fresh attempt.'
                      : 'Never attempted — this can be a fresh attempt.'}
                  </p>
                </div>
                <button className={btnPrimary} onClick={() => start(e.id, [...e.questionIds])}>
                  Begin exam
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className={card}>
            <p className="text-slate-200">
              No sealed exam is ready yet. Real sealed exams unlock when an exam is marked Sealed
              in the Armory and all {BALANCE.exam.questions} questions have verified answer keys
              imported.
            </p>
            {sealedExams.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm text-slate-400">
                {sealedExams.map((e) => {
                  const ready = e.questionIds.filter((id) => {
                    const q = questionById.get(id)
                    return q !== undefined && playable(q)
                  }).length
                  return (
                    <li key={e.id}>
                      {e.year} · version {e.version}: {ready}/{e.questionIds.length} questions have
                      keys
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
        <div className={`${card} border-amber-700`}>
          <p className="font-semibold text-amber-200">SAMPLE exam</p>
          <p className="mt-1 text-sm text-slate-300">
            {BALANCE.exam.questions} original sample questions under the same clock, so Exam Mode
            is testable before real keys are imported. Clearly not a real F=ma exam.
          </p>
          <button
            className={`${btnGhost} mt-3`}
            onClick={() => start(SAMPLE_EXAM_ID, sampleExamQuestions().map((q) => q.id))}
          >
            Begin SAMPLE exam
          </button>
        </div>
        <button className={btnGhost} onClick={onExit}>
          Back to title
        </button>
      </div>
    )
  }

  const q = questionById.get(session.questionIds[session.index])
  const remaining = session.deadline - now
  const answered = session.answers.filter((a) => a !== null).length
  const update = (patch: Partial<ExamSession>) => persist({ ...session, ...patch })

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">
          {session.examId === SAMPLE_EXAM_ID ? 'SAMPLE exam' : `Exam ${session.examId}`}
        </h2>
        <p
          className={`font-mono text-2xl ${remaining < 5 * 60_000 ? 'text-red-400' : 'text-slate-100'}`}
          aria-label="Time remaining"
        >
          {fmtClock(remaining)}
        </p>
      </div>
      <p className="text-sm text-slate-400">
        Question {session.index + 1} of {session.questionIds.length} · {answered} answered · g ={' '}
        {BALANCE.exam.g} m/s² · no feedback until you submit
      </p>
      {error && <p className="rounded border border-red-700 bg-red-950/50 p-3 text-red-200">{error}</p>}

      <div className="flex flex-wrap gap-1.5" aria-label="Question navigation">
        {session.questionIds.map((id, i) => (
          <button
            key={id}
            onClick={() => update({ index: i })}
            aria-label={`Go to question ${i + 1}${session.marked[i] ? ', marked for review' : ''}`}
            className={`relative h-9 w-9 rounded border font-mono text-sm ${
              i === session.index
                ? 'border-amber-400 bg-amber-400 font-bold text-slate-950'
                : session.answers[i] !== null
                  ? 'border-slate-500 bg-slate-700 text-slate-100'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {i + 1}
            {session.marked[i] && (
              <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400" />
            )}
          </button>
        ))}
      </div>

      {q ? (
        <QuestionImage key={q.id} q={q} />
      ) : (
        <p className="text-red-300">This question is missing from the library.</p>
      )}

      <div className="sticky bottom-0 space-y-3 border-t border-slate-700 bg-[#0b0f14]/95 py-3">
        <div className="flex flex-wrap gap-2">
          {CHOICES.map((letter) => (
            <button
              key={letter}
              onClick={() => {
                const answers = [...session.answers]
                answers[session.index] = answers[session.index] === letter ? null : letter
                update({ answers })
              }}
              aria-pressed={session.answers[session.index] === letter}
              className={`h-12 w-12 rounded border text-lg font-bold ${
                session.answers[session.index] === letter
                  ? 'border-amber-400 bg-amber-400 text-slate-950'
                  : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-slate-400'
              }`}
            >
              {letter}
            </button>
          ))}
          <button
            className={btnGhost}
            aria-pressed={session.marked[session.index]}
            onClick={() => {
              const marked = [...session.marked]
              marked[session.index] = !marked[session.index]
              update({ marked })
            }}
          >
            {session.marked[session.index] ? '★ Marked' : '☆ Mark for review'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={btnGhost}
            disabled={session.index === 0}
            onClick={() => update({ index: session.index - 1 })}
          >
            ← Previous
          </button>
          <button
            className={btnGhost}
            disabled={session.index >= session.questionIds.length - 1}
            onClick={() => update({ index: session.index + 1 })}
          >
            Next →
          </button>
          <button className={btnPrimary} onClick={() => void submit(false)}>
            Submit exam
          </button>
          <button className={btnGhost} onClick={onExit}>
            Leave (timer keeps running)
          </button>
          <button className="px-2 text-sm text-red-300 underline" onClick={abandon}>
            Abandon session
          </button>
        </div>
      </div>
    </div>
  )
}
