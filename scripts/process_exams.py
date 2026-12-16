#!/usr/bin/env python3
"""Crop F=ma exam PDFs into exams-private/ as question images + library.json.

Private, personal use only. Output stays in exams-private/ (git-ignored),
never committed or deployed. Without official solution PDFs every question
is written with accepted=[] and flagged "no verified key" = unplayable.
When solution PDFs arrive, run with --solutions-dir to extract keys/crops.

Requires: pip install pymupdf
Usage: python3 scripts/process_exams.py [--solutions-dir DIR]
"""
import argparse, json, os, re, sys
try:
    import pymupdf
except ImportError:
    sys.exit("Install PyMuPDF first: pip install pymupdf")

ROOT = os.path.join(os.path.dirname(__file__), "..")
PRIVATE = os.path.join(ROOT, "exams-private")
ORIGINALS = os.path.join(PRIVATE, "originals")
CROPS = os.path.join(PRIVATE, "crops")

EXAMS = [  # (file, year, version)
    ("exam1-2016-3-1-2.pdf", 2016, "single"), ("2017-Fma-exam.pdf", 2017, "single"),
    ("Fma-2018-A.pdf", 2018, "A"), ("Fma-2018-B.pdf", 2018, "B"),
    ("2019_Fma_A.pdf", 2019, "A"), ("2019_Fma_B.pdf", 2019, "B"),
    ("2020_Fma_A_v2.pdf", 2020, "A"), ("2020_Fma_B.pdf", 2020, "B"),
    ("F-ma-2021.pdf", 2021, "single"),
    ("2022_Fma_Exam_A-2.pdf", 2022, "A"), ("2022_Fma_Exam_B.pdf", 2022, "B"),
    ("2023_F-ma_Exam.pdf", 2023, "single"), ("2024_F-ma_Exam.pdf", 2024, "single"),
    ("2025_FMA-exam.pdf", 2025, "single"), ("2026_FMA_exam.pdf", 2026, "single"),
]
SEALED_YEARS = {2024, 2025, 2026}

TOPIC_KEYWORDS = {
    "kinematics": ["velocity", "acceleration", "projectile", "thrown", "falls", "speed"],
    "statics": ["equilibrium", "tension", "torque balance", "ladder", "hinge", "static friction"],
    "newton": ["force", "friction", "normal force", "push"],
    "momentum": ["collision", "momentum", "impulse", "elastic"],
    "energy": ["kinetic energy", "potential", "work", "spring constant"],
    "rotation": ["angular", "moment of inertia", "rolling", "torque", "rotat"],
    "oscillations": ["pendulum", "oscillat", "harmonic", "period of"],
    "orbits": ["orbit", "satellite", "planet", "gravitational"],
    "fluids": ["fluid", "pressure", "buoyan", "density of water", "viscos"],
    "data": ["graph", "table", "measured", "plot"],
}

def guess_topics(text):
    t = text.lower()
    hits = [(sum(t.count(k) for k in kws), topic) for topic, kws in TOPIC_KEYWORDS.items()]
    hits = sorted([h for h in hits if h[0] > 0], reverse=True)
    return [h[1] for h in hits[:2]] or ["kinematics"]

def difficulty(number):  # estimate from position; editable in the Armory
    return 1 if number <= 8 else 2 if number <= 17 else 3

def find_question_starts(doc):
    """Return {number: (page_index, y0)} for lines starting 'N.' at left margin."""
    starts = {}
    for pno, page in enumerate(doc):
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                spans = line.get("spans", [])
                if not spans:
                    continue
                text = "".join(s["text"] for s in spans).strip()
                m = re.match(r"^(\d{1,2})\.\s+\S", text)
                if m and line["bbox"][0] < 110:
                    n = int(m.group(1))
                    if 1 <= n <= 25 and n not in starts:
                        starts[n] = (pno, line["bbox"][1])
    return starts

def crop_question(doc, starts, n, out_path, zoom=2.2):
    """Crop from question n's start to question n+1's start (may span pages:
    render each page segment and stack). Shared setup text above the number
    on the same page is included by starting a bit higher."""
    pages = []
    pno, y0 = starts[n]
    nxt = starts.get(n + 1)
    end_page, end_y = (nxt if nxt else (len(doc) - 1, doc[-1].rect.height - 36))
    for p in range(pno, end_page + 1):
        page = doc[p]
        top = max(30, y0 - 6) if p == pno else 30
        bottom = end_y - 4 if p == end_page else page.rect.height - 30
        if bottom - top < 24:
            continue
        clip = pymupdf.Rect(36, top, page.rect.width - 36, bottom)
        pages.append(page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip))
    if not pages:
        return False
    if len(pages) == 1:
        pages[0].save(out_path)
        return True
    # stack vertically with PIL
    from PIL import Image
    import io
    imgs = [Image.open(io.BytesIO(p.tobytes("png"))) for p in pages]
    w = max(i.width for i in imgs)
    canvas = Image.new("RGB", (w, sum(i.height for i in imgs)), "white")
    y = 0
    for i in imgs:
        canvas.paste(i, (0, y)); y += i.height
    canvas.save(out_path)
    return True

def question_text(doc, starts, n):
    pno, y0 = starts[n]
    nxt = starts.get(n + 1)
    end_page, end_y = (nxt if nxt else (len(doc) - 1, doc[-1].rect.height))
    parts = []
    for p in range(pno, end_page + 1):
        page = doc[p]
        top = y0 if p == pno else 0
        bottom = end_y if p == end_page else page.rect.height
        parts.append(page.get_text(clip=pymupdf.Rect(0, top, page.rect.width, bottom)))
    return "\n".join(parts)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--solutions-dir", help="folder with official solution PDFs (future)")
    args = ap.parse_args()
    os.makedirs(CROPS, exist_ok=True)
    exams, questions, report = [], [], []
    for fname, year, version in EXAMS:
        path = os.path.join(ORIGINALS, fname)
        exam_id = f"{year}-{version}"
        if not os.path.exists(path):
            report.append(f"{exam_id}: MISSING {fname}")
            continue
        doc = pymupdf.open(path)
        starts = find_question_starts(doc)
        qids = []
        for n in range(1, 26):
            qid = f"{exam_id}-{n:02d}"
            qids.append(qid)
            if n not in starts:
                questions.append(dict(id=qid, examId=exam_id, number=n, topics=["kinematics"],
                    difficulty=difficulty(n), accepted=[], imageId="",
                    flagged="crop not found — needs manual fix in Armory"))
                continue
            out = os.path.join(CROPS, f"{qid}.png")
            ok = crop_question(doc, starts, n, out)
            text = question_text(doc, starts, n)
            questions.append(dict(
                id=qid, examId=exam_id, number=n,
                topics=guess_topics(text), difficulty=difficulty(n),
                accepted=[],  # no official key yet -> unplayable, never guessed
                imageId=f"/exams-private/crops/{qid}.png" if ok else "",
                flagged="no verified key — waiting for official solutions" if ok else "crop failed",
            ))
        exams.append(dict(id=exam_id, year=year, version=version,
            mode="sealed" if year in SEALED_YEARS else "training",
            questionIds=qids, sourceFile=fname, freshAttempts=0))
        report.append(f"{exam_id}: {len(starts)}/25 question starts found, {len(doc)} pages")
    library = {"exams": exams, "questions": questions}
    with open(os.path.join(PRIVATE, "library.json"), "w") as f:
        json.dump(library, f, indent=1)
    with open(os.path.join(PRIVATE, "progress.md"), "w") as f:
        f.write("# Exam processing progress\n\n" + "\n".join(f"- {r}" for r in report) +
                "\n\nAll questions flagged unplayable until official solution PDFs are processed.\n")
    print("\n".join(report))
    print(f"exams={len(exams)} questions={len(questions)} playable=0 (no keys yet)")

if __name__ == "__main__":
    main()

# --- v2 additions: official keys + solution crops (see process_solutions.py) ---
