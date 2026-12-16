import { useState } from 'react'
import type { Library, Question } from '../game/types'

// A question can be drawn / sat only with a verified key and no open flag.
export const playable = (q: Question): boolean =>
  q.accepted.length > 0 && !q.flagged && !q.reported

// Stored library entries override the private (dev-only) library by id.
export function mergeLibrary(base: Library, over: Library | null | undefined): Library {
  if (!over) return base
  const exams = new Map(base.exams.map((e) => [e.id, e]))
  for (const e of over.exams) exams.set(e.id, e)
  const questions = new Map(base.questions.map((q) => [q.id, q]))
  for (const q of over.questions) questions.set(q.id, q)
  return { exams: [...exams.values()], questions: [...questions.values()] }
}

// Only the delta vs the private library is persisted, so private exam data
// is never copied into Dexie; in a build without the private library the
// delta is simply the whole library.
export function libraryDelta(privateLib: Library, merged: Library): Library {
  const baseExams = new Map(privateLib.exams.map((e) => [e.id, JSON.stringify(e)]))
  const baseQuestions = new Map(privateLib.questions.map((q) => [q.id, JSON.stringify(q)]))
  return {
    exams: merged.exams.filter((e) => baseExams.get(e.id) !== JSON.stringify(e)),
    questions: merged.questions.filter((q) => baseQuestions.get(q.id) !== JSON.stringify(q)),
  }
}

export const btnPrimary =
  'rounded bg-amber-400 px-5 py-3 font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40'
export const btnGhost =
  'rounded border border-slate-600 bg-slate-800/60 px-4 py-2.5 text-slate-100 transition hover:border-slate-400 hover:bg-slate-800 disabled:opacity-40'
export const btnDanger =
  'rounded border border-red-700 bg-red-950/60 px-4 py-2.5 text-red-200 transition hover:bg-red-900/60 disabled:opacity-40'
export const card = 'rounded-lg border border-slate-700 bg-slate-900/80 p-4'
export const inputCls =
  'rounded border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-100 outline-none focus:border-amber-400'
export const labelCls = 'font-mono text-xs uppercase tracking-widest text-slate-400'

export function Hearts({ hearts, max }: { hearts: number; max: number }) {
  return (
    <span aria-label={`${hearts} of ${max} hearts`} className="text-lg leading-none">
      <span className="text-red-500">{'♥'.repeat(Math.max(0, hearts))}</span>
      <span className="text-slate-600">{'♡'.repeat(Math.max(0, max - hearts))}</span>
    </span>
  )
}

// Question crop on a light background, click to zoom, slider for finer zoom.
export function QuestionImage({ q }: { q: Question }) {
  const [zoom, setZoom] = useState(100)
  return (
    <div>
      {q.contextImageId && (
        <div className="mb-2 overflow-auto rounded bg-[#fdfdf8] p-2">
          <img src={q.contextImageId} alt="Shared context for this question" className="mx-auto max-w-full" />
        </div>
      )}
      <div className="max-h-[70vh] overflow-auto rounded bg-[#fdfdf8] p-2">
        <img
          src={q.imageId}
          alt={q.sample ? 'Sample question' : `Question ${q.number}`}
          onClick={() => setZoom((z) => (z > 100 ? 100 : 175))}
          style={{ width: `${zoom}%` }}
          className="mx-auto block max-w-none cursor-zoom-in"
        />
      </div>
      <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
        Zoom
        <input
          type="range"
          min={60}
          max={250}
          step={5}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-36 accent-amber-400"
          aria-label="Question zoom"
        />
        <span className="font-mono">{zoom}%</span>
      </label>
    </div>
  )
}

export function SolutionBlock({ q }: { q: Question }) {
  if (q.solutionImageId) {
    return (
      <div className="overflow-auto rounded bg-[#fdfdf8] p-2">
        <img src={q.solutionImageId} alt="Official solution" className="mx-auto max-w-full" />
      </div>
    )
  }
  if (q.solutionText) {
    return (
      <p className="rounded border border-slate-700 bg-slate-950/60 p-3 text-slate-200">
        <span className={labelCls}>{q.sample ? 'Sample solution' : 'Solution'} · </span>
        {q.solutionText}
      </p>
    )
  }
  return <p className="text-slate-400 italic">No official solution imported for this question.</p>
}

export function downloadText(filename: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export const fmtClock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const fmtSecs = (ms: number): string => `${Math.round(ms / 1000)}s`
