import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { TOPICS, TOPIC_LABEL, type Topic } from '../game/balance'
import { CHOICES, type Choice, type Exam, type Library, type Question } from '../game/types'
import { exportBackup, importBackup, validateBackup } from '../db/db'
import {
  btnDanger,
  btnGhost,
  btnPrimary,
  card,
  downloadText,
  inputCls,
  labelCls,
  playable,
} from './shared'

GlobalWorkerOptions.workerSrc = workerUrl

// The Armory: library management, fixing flagged/reported questions, the PDF
// crop importer, and library / full-backup export-import. Every change is
// handed to App, which persists it to Dexie kv 'library'.

export interface ArmoryProps {
  library: Library
  onLibraryChange: (lib: Library) => void
  onReload: () => Promise<void>
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function PdfCropper({
  label,
  crop,
  onCrop,
}: {
  label: string
  crop: string | null
  onCrop: (dataUrl: string | null) => void
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [pageNum, setPageNum] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragStart = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    setRect(null)
    if (!doc) return
    let cancelled = false
    let task: { cancel: () => void; promise: Promise<void> } | null = null
    void (async () => {
      try {
        const page = await doc.getPage(pageNum)
        if (cancelled) return
        const canvas = canvasRef.current
        if (!canvas) return
        const viewport = page.getViewport({ scale: 2 })
        canvas.width = viewport.width
        canvas.height = viewport.height
        task = page.render({ canvas, viewport })
        await task.promise
      } catch (e) {
        if (!cancelled && !(e instanceof Error && e.name === 'RenderingCancelledException')) {
          setError(`Could not render page: ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, pageNum])

  const loadFile = async (file: File) => {
    setError(null)
    try {
      const data = new Uint8Array(await file.arrayBuffer())
      const loaded = await getDocument({ data }).promise
      setDoc(loaded)
      setPageNum(1)
      setRect(null)
    } catch (e) {
      setError(`Could not open PDF: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const pos = (e: ReactPointerEvent) => {
    const box = canvasRef.current!.getBoundingClientRect()
    return {
      x: Math.min(Math.max(e.clientX - box.left, 0), box.width),
      y: Math.min(Math.max(e.clientY - box.top, 0), box.height),
    }
  }

  const cropRect = (r: Rect) => {
    const canvas = canvasRef.current
    if (!canvas || r.w < 8 || r.h < 8) return
    const box = canvas.getBoundingClientRect()
    const sx = canvas.width / box.width
    const sy = canvas.height / box.height
    const out = document.createElement('canvas')
    out.width = Math.round(r.w * sx)
    out.height = Math.round(r.h * sy)
    out
      .getContext('2d')!
      .drawImage(canvas, r.x * sx, r.y * sy, r.w * sx, r.h * sy, 0, 0, out.width, out.height)
    onCrop(out.toDataURL('image/png'))
    setRect(null)
  }

  const cropWholePage = () => {
    const canvas = canvasRef.current
    if (canvas) onCrop(canvas.toDataURL('image/png'))
  }

  return (
    <div className={card}>
      <p className={labelCls}>{label}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept="application/pdf,.pdf"
          aria-label={`Upload ${label} PDF`}
          className="text-sm text-slate-300 file:mr-2 file:rounded file:border file:border-slate-600 file:bg-slate-800 file:px-3 file:py-1.5 file:text-slate-100"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void loadFile(f)
          }}
        />
        {doc && (
          <>
            <button className={btnGhost} disabled={pageNum <= 1} onClick={() => setPageNum(pageNum - 1)}>
              ← Page
            </button>
            <span className="font-mono text-sm">
              {pageNum} / {doc.numPages}
            </span>
            <button
              className={btnGhost}
              disabled={pageNum >= doc.numPages}
              onClick={() => setPageNum(pageNum + 1)}
            >
              Page →
            </button>
            <input
              type="number"
              min={1}
              max={doc.numPages}
              value={pageNum}
              aria-label="Go to page"
              className={`${inputCls} w-20`}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (n >= 1 && n <= doc.numPages) setPageNum(n)
              }}
            />
          </>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      {doc && (
        <>
          <p className="mt-2 text-sm text-slate-400">Drag on the page to select the crop region.</p>
          <div
            className="relative mt-2 inline-block max-w-full touch-none select-none"
            onPointerDown={(e) => {
              ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
              const p = pos(e)
              dragStart.current = p
              setRect({ x: p.x, y: p.y, w: 0, h: 0 })
            }}
            onPointerMove={(e) => {
              if (!dragStart.current) return
              const p = pos(e)
              const s = dragStart.current
              setRect({
                x: Math.min(s.x, p.x),
                y: Math.min(s.y, p.y),
                w: Math.abs(p.x - s.x),
                h: Math.abs(p.y - s.y),
              })
            }}
            onPointerUp={() => {
              dragStart.current = null
            }}
          >
            <canvas ref={canvasRef} className="block h-auto max-w-full bg-white" />
            {rect && rect.w > 0 && (
              <div
                className="pointer-events-none absolute border-2 border-red-500 bg-red-500/20"
                style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
              />
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={btnPrimary} disabled={!rect || rect.w < 8} onClick={() => rect && cropRect(rect)}>
              Use selected crop
            </button>
            <button className={btnGhost} onClick={cropWholePage}>
              Use whole page
            </button>
            {crop && (
              <button className={btnGhost} onClick={() => onCrop(null)}>
                Clear crop
              </button>
            )}
          </div>
        </>
      )}
      {crop && (
        <div className="mt-3">
          <p className={labelCls}>Crop preview</p>
          <img src={crop} alt={`${label} crop preview`} className="mt-1 max-w-full rounded bg-white p-1" />
        </div>
      )}
    </div>
  )
}

function isLibrary(x: unknown): x is Library {
  if (!x || typeof x !== 'object') return false
  const lib = x as Partial<Library>
  return (
    Array.isArray(lib.exams) &&
    Array.isArray(lib.questions) &&
    lib.exams.every(
      (e) => e && typeof e.id === 'string' && Array.isArray(e.questionIds),
    ) &&
    lib.questions.every(
      (q) => q && typeof q.id === 'string' && Array.isArray(q.accepted) && typeof q.imageId === 'string',
    )
  )
}

export function Armory({ library, onLibraryChange, onReload }: ArmoryProps) {
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fixFilter, setFixFilter] = useState('')
  const [fixShown, setFixShown] = useState(25)

  // Importer fields
  const [year, setYear] = useState(new Date().getFullYear())
  const [version, setVersion] = useState('single')
  const [number, setNumber] = useState(1)
  const [keyString, setKeyString] = useState('')
  const [topics, setTopics] = useState<Topic[]>(['kinematics'])
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(1)
  const [newExamMode, setNewExamMode] = useState<'training' | 'sealed'>('training')
  const [questionCrop, setQuestionCrop] = useState<string | null>(null)
  const [solutionCrop, setSolutionCrop] = useState<string | null>(null)

  const questionById = useMemo(
    () => new Map(library.questions.map((q) => [q.id, q])),
    [library],
  )
  const needsFixing = useMemo(
    () =>
      library.questions.filter(
        (q) => q.flagged || q.reported || q.accepted.length === 0,
      ),
    [library],
  )
  const filteredFixing = needsFixing.filter(
    (q) =>
      fixFilter === '' ||
      q.id.toLowerCase().includes(fixFilter.toLowerCase()) ||
      q.examId.toLowerCase().includes(fixFilter.toLowerCase()),
  )

  const updateQuestion = (id: string, patch: Partial<Question>) => {
    onLibraryChange({
      ...library,
      questions: library.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    })
  }

  const setExamMode = (exam: Exam, mode: 'training' | 'sealed') => {
    onLibraryChange({
      ...library,
      exams: library.exams.map((e) => (e.id === exam.id ? { ...e, mode } : e)),
    })
    setMessage(
      mode === 'sealed'
        ? `${exam.year} ${exam.version} is now Sealed — its questions leave runs and the Hunt, reserved for Exam Mode.`
        : `${exam.year} ${exam.version} is now Training — its questions can appear in runs.`,
    )
  }

  const saveImportedQuestion = () => {
    setError(null)
    setMessage(null)
    const accepted = [...new Set(keyString.toUpperCase().split(''))].filter((c): c is Choice =>
      (CHOICES as string[]).includes(c),
    )
    if (!questionCrop) return setError('Crop the question from the exam PDF first.')
    if (accepted.length === 0) return setError('Enter the answer key, e.g. C (or AC if two letters are accepted).')
    if (topics.length === 0) return setError('Pick at least one topic.')
    if (number < 1 || number > 25) return setError('Question number must be 1–25.')
    const examId = `${year}-${version.trim()}`
    const id = `${examId}-${String(number).padStart(2, '0')}`
    const existing = questionById.get(id)
    if (existing && !window.confirm(`${id} already exists in the library. Overwrite it?`)) return
    const question: Question = {
      id,
      examId,
      number,
      topics,
      difficulty,
      accepted,
      imageId: questionCrop,
      solutionImageId: solutionCrop ?? existing?.solutionImageId,
      flagged: undefined,
      reported: false,
    }
    const exams = library.exams.some((e) => e.id === examId)
      ? library.exams.map((e) =>
          e.id === examId && !e.questionIds.includes(id)
            ? { ...e, questionIds: [...e.questionIds, id].sort() }
            : e,
        )
      : [
          ...library.exams,
          {
            id: examId,
            year,
            version: version.trim(),
            mode: newExamMode,
            questionIds: [id],
            freshAttempts: 0,
          } satisfies Exam,
        ]
    onLibraryChange({
      exams,
      questions: existing
        ? library.questions.map((q) => (q.id === id ? question : q))
        : [...library.questions, question],
    })
    setMessage(`Saved ${id} (key ${accepted.join('/')}) to the library.`)
    setNumber(Math.min(25, number + 1))
    setKeyString('')
    setQuestionCrop(null)
    setSolutionCrop(null)
  }

  const importLibraryFile = async (file: File) => {
    setError(null)
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isLibrary(parsed)) {
        setError('That file is not a valid .forcelib library (needs exams[] and questions[]).')
        return
      }
      if (
        !window.confirm(
          `Replace the current library with ${parsed.exams.length} exams / ${parsed.questions.length} questions from this file?`,
        )
      )
        return
      onLibraryChange(parsed)
      setMessage('Library imported.')
    } catch {
      setError('Could not parse that file as JSON.')
    }
  }

  const importBackupFile = async (file: File) => {
    setError(null)
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!validateBackup(parsed)) {
        setError('That file is not a valid FORCE backup.')
        return
      }
      if (
        !window.confirm(
          'Restore this full backup? It overwrites your run, progress, attempts, nemeses and library.',
        )
      )
        return
      await importBackup(parsed)
      await onReload()
      setMessage('Backup restored.')
    } catch (e) {
      setError(`Backup import failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 pb-12">
      <h2 className="text-3xl font-bold tracking-tight">Armory</h2>
      {message && <p className="rounded border border-emerald-700 bg-emerald-950/50 p-3 text-emerald-200">{message}</p>}
      {error && <p className="rounded border border-red-700 bg-red-950/50 p-3 text-red-200">{error}</p>}

      <section className="space-y-2">
        <h3 className="text-xl font-semibold">Exams</h3>
        <p className="text-sm text-slate-400">
          Training exams feed runs and the Hunt. Sealed exams are reserved for Exam Mode and never
          appear in a climb.
        </p>
        {library.exams.length === 0 && (
          <p className="text-slate-400">
            No exams in the library yet — import one below. Until then, climbs use SAMPLE questions.
          </p>
        )}
        {[...library.exams]
          .sort((a, b) => a.year - b.year || a.version.localeCompare(b.version))
          .map((exam) => {
            const ready = exam.questionIds.filter((id) => {
              const q = questionById.get(id)
              return q !== undefined && playable(q)
            }).length
            return (
              <div key={exam.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
                <div>
                  <p className="font-semibold">
                    {exam.year} · version {exam.version}
                  </p>
                  <p className="text-sm text-slate-400">
                    {ready}/{exam.questionIds.length} playable (verified key, not flagged)
                    {exam.freshAttempts > 0 && ` · sat ${exam.freshAttempts}× in Exam Mode`}
                  </p>
                </div>
                <div className="flex gap-2" role="group" aria-label={`Mode for ${exam.year} ${exam.version}`}>
                  <button
                    className={exam.mode === 'training' ? btnPrimary : btnGhost}
                    aria-pressed={exam.mode === 'training'}
                    onClick={() => setExamMode(exam, 'training')}
                  >
                    Training
                  </button>
                  <button
                    className={exam.mode === 'sealed' ? btnPrimary : btnGhost}
                    aria-pressed={exam.mode === 'sealed'}
                    onClick={() => setExamMode(exam, 'sealed')}
                  >
                    Sealed
                  </button>
                </div>
              </div>
            )
          })}
      </section>

      <section className="space-y-2">
        <h3 className="text-xl font-semibold">Needs fixing ({needsFixing.length})</h3>
        <p className="text-sm text-slate-400">
          Flagged, reported, or keyless questions never enter a climb. Set the accepted key,
          topics and difficulty, then clear the flag/report to make one playable.
        </p>
        <input
          className={`${inputCls} w-full max-w-sm`}
          placeholder="Filter by id or exam, e.g. 2024"
          value={fixFilter}
          onChange={(e) => {
            setFixFilter(e.target.value)
            setFixShown(25)
          }}
          aria-label="Filter questions needing fixing"
        />
        {filteredFixing.length === 0 && <p className="text-slate-400">Nothing needs fixing. </p>}
        {filteredFixing.slice(0, fixShown).map((q) => (
          <div key={q.id} className={card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono font-semibold">{q.id}</p>
                <p className="text-sm text-slate-400">
                  {q.flagged && <span className="text-amber-300">Flagged: {q.flagged} · </span>}
                  {q.reported && <span className="text-red-300">Reported bad · </span>}
                  {q.accepted.length === 0 && <span>No verified key</span>}
                </p>
              </div>
              <img
                src={q.imageId}
                alt={`Question ${q.id}`}
                loading="lazy"
                className="max-h-28 rounded bg-white p-1"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <div>
                <p className={labelCls}>Accepted key</p>
                <div className="mt-1 flex gap-1">
                  {CHOICES.map((letter) => (
                    <button
                      key={letter}
                      aria-pressed={q.accepted.includes(letter)}
                      className={`h-9 w-9 rounded border font-bold ${
                        q.accepted.includes(letter)
                          ? 'border-amber-400 bg-amber-400 text-slate-950'
                          : 'border-slate-600 bg-slate-800 text-slate-100'
                      }`}
                      onClick={() =>
                        updateQuestion(q.id, {
                          accepted: q.accepted.includes(letter)
                            ? q.accepted.filter((c) => c !== letter)
                            : [...q.accepted, letter].sort(),
                        })
                      }
                    >
                      {letter}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className={labelCls}>Difficulty</p>
                <select
                  className={`${inputCls} mt-1`}
                  value={q.difficulty}
                  aria-label={`Difficulty for ${q.id}`}
                  onChange={(e) => updateQuestion(q.id, { difficulty: Number(e.target.value) as 1 | 2 | 3 })}
                >
                  <option value={1}>1 — early</option>
                  <option value={2}>2 — middle</option>
                  <option value={3}>3 — late</option>
                </select>
              </div>
              <div className="flex gap-2 pt-4">
                {q.flagged && (
                  <button className={btnGhost} onClick={() => updateQuestion(q.id, { flagged: undefined })}>
                    Clear flag
                  </button>
                )}
                {q.reported && (
                  <button className={btnGhost} onClick={() => updateQuestion(q.id, { reported: false })}>
                    Clear report
                  </button>
                )}
              </div>
            </div>
            <div className="mt-3">
              <p className={labelCls}>Topics</p>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {TOPICS.map((topic) => (
                  <label key={topic} className="flex items-center gap-1.5 text-sm text-slate-200">
                    <input
                      type="checkbox"
                      className="accent-amber-400"
                      checked={q.topics.includes(topic)}
                      onChange={(e) =>
                        updateQuestion(q.id, {
                          topics: e.target.checked
                            ? [...q.topics, topic]
                            : q.topics.filter((t) => t !== topic),
                        })
                      }
                    />
                    {TOPIC_LABEL[topic]}
                  </label>
                ))}
              </div>
            </div>
            {playable(q) && <p className="mt-2 text-sm text-emerald-300">Playable now.</p>}
          </div>
        ))}
        {filteredFixing.length > fixShown && (
          <button className={btnGhost} onClick={() => setFixShown(fixShown + 25)}>
            Show more ({filteredFixing.length - fixShown} remaining)
          </button>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-xl font-semibold">Import from PDF</h3>
        <p className="text-sm text-slate-400">
          Upload the exam PDF, drag a rectangle around one question, fill in its key, and save.
          Optionally crop the official solution from a second PDF and attach it.
        </p>
        <PdfCropper label="Question PDF" crop={questionCrop} onCrop={setQuestionCrop} />
        <PdfCropper label="Solution PDF (optional)" crop={solutionCrop} onCrop={setSolutionCrop} />
        <div className={card}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className={labelCls}>Year</span>
              <input
                type="number"
                className={`${inputCls} w-full`}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Version</span>
              <input
                className={`${inputCls} w-full`}
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="A, B or single"
              />
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Number (1–25)</span>
              <input
                type="number"
                min={1}
                max={25}
                className={`${inputCls} w-full`}
                value={number}
                onChange={(e) => setNumber(Number(e.target.value))}
              />
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Answer key</span>
              <input
                className={`${inputCls} w-full uppercase`}
                value={keyString}
                onChange={(e) => setKeyString(e.target.value)}
                placeholder="C"
              />
            </label>
            <label className="space-y-1">
              <span className={labelCls}>Difficulty</span>
              <select
                className={`${inputCls} w-full`}
                value={difficulty}
                onChange={(e) => setDifficulty(Number(e.target.value) as 1 | 2 | 3)}
              >
                <option value={1}>1 — early</option>
                <option value={2}>2 — middle</option>
                <option value={3}>3 — late</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className={labelCls}>New exam mode</span>
              <select
                className={`${inputCls} w-full`}
                value={newExamMode}
                onChange={(e) => setNewExamMode(e.target.value as 'training' | 'sealed')}
              >
                <option value="training">Training</option>
                <option value="sealed">Sealed</option>
              </select>
            </label>
          </div>
          <p className={`${labelCls} mt-4`}>Topics</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {TOPICS.map((topic) => (
              <label key={topic} className="flex items-center gap-1.5 text-sm text-slate-200">
                <input
                  type="checkbox"
                  className="accent-amber-400"
                  checked={topics.includes(topic)}
                  onChange={(e) =>
                    setTopics(e.target.checked ? [...topics, topic] : topics.filter((t) => t !== topic))
                  }
                />
                {TOPIC_LABEL[topic]}
              </label>
            ))}
          </div>
          <p className="mt-3 font-mono text-sm text-slate-400">
            Will save as {year}-{version.trim() || '?'}-{String(number).padStart(2, '0')}
          </p>
          <button className={`${btnPrimary} mt-3`} onClick={saveImportedQuestion}>
            Save question to library
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xl font-semibold">Library &amp; backup files</h3>
        <div className={`${card} space-y-3`}>
          <p className="text-sm text-slate-400">
            A .forcelib file carries just the exam library. A full backup carries everything:
            run, progress, attempts, nemeses and library.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className={btnGhost}
              onClick={() => downloadText('force-library.forcelib', JSON.stringify(library, null, 1))}
            >
              Export library (.forcelib)
            </button>
            <label className={`${btnGhost} inline-block`}>
              Import library (.forcelib)
              <input
                type="file"
                accept=".forcelib,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void importLibraryFile(f)
                  e.target.value = ''
                }}
              />
            </label>
            <button
              className={btnGhost}
              onClick={() =>
                void exportBackup().then((b) =>
                  downloadText('force-backup.json', JSON.stringify(b, null, 1)),
                )
              }
            >
              Export full backup
            </button>
            <label className={`${btnDanger} inline-block`}>
              Import full backup (overwrites)
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void importBackupFile(f)
                  e.target.value = ''
                }}
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  )
}
