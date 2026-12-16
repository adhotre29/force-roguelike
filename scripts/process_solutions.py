#!/usr/bin/env python3
"""Extract official answer keys + solution crops from solution PDFs into
exams-private/library.json. Private use only; output is git-ignored.

Key formats found in the official PDFs:
- Older (2016-2021): red arrow + "Answer" pointing at the correct choice line.
- Newer (2022+): the correct choice letter itself is printed red.
- 2017 (Fma-Answers.pdf): arrows only, no worked solutions.
Multi-accepted: two arrows, or two red letters on the same choice row.
A question with no marker stays flagged unplayable — keys are never guessed.
Requires: pip install pymupdf pillow
"""
import json, os, re, sys
try:
    import pymupdf
except ImportError:
    sys.exit("Install PyMuPDF first: pip install pymupdf")

ROOT = os.path.join(os.path.dirname(__file__), "..")
PRIVATE = os.path.join(ROOT, "exams-private")
ORIGINALS = os.path.join(PRIVATE, "originals")
SOL_CROPS = os.path.join(PRIVATE, "solutions")
CTX_CROPS = os.path.join(PRIVATE, "context")
RED = 16711680

SOLUTIONS = {  # exam_id -> solution file
    "2016-single": "exam1-2016-3-1-solutions.pdf",
    "2017-single": "Fma-Answers.pdf",
    "2018-A": "Fma-2018-A-Solutions.pdf", "2018-B": "Fma-2018-B-Solutions.pdf",
    "2019-A": "2019_Fma_A_solution.pdf", "2019-B": "2019_Fma_B_solution_rev.pdf",
    "2020-A": "2020_Fma_A_Solutions_v2.pdf", "2020-B": "2020-Fma-Exam-B_solutions.pdf",
    "2021-single": "F-ma-2021-Solutions.pdf",
    "2022-A": "2022_Fma_Exam_A_Solutions.pdf", "2022-B": "2022_Fma_Exam_B_Solutions.pdf",
    "2023-single": "F-ma-2023-Solutions.pdf", "2024-single": "F-ma-2024-Solutions_v2.pdf",
    "2025-single": "2025_FMA_solutions.pdf", "2026-single": "2026_FMA_solutions_v2.pdf",
}
EXAM_FILES = {
    "2016-single": "exam1-2016-3-1-2.pdf", "2017-single": "2017-Fma-exam.pdf",
    "2018-A": "Fma-2018-A.pdf", "2018-B": "Fma-2018-B.pdf",
    "2019-A": "2019_Fma_A.pdf", "2019-B": "2019_Fma_B.pdf",
    "2020-A": "2020_Fma_A_v2.pdf", "2020-B": "2020_Fma_B.pdf",
    "2021-single": "F-ma-2021.pdf",
    "2022-A": "2022_Fma_Exam_A-2.pdf", "2022-B": "2022_Fma_Exam_B.pdf",
    "2023-single": "2023_F-ma_Exam.pdf", "2024-single": "2024_F-ma_Exam.pdf",
    "2025-single": "2025_FMA-exam.pdf", "2026-single": "2026_FMA_exam.pdf",
}

def lines_of(doc):
    """All text lines in reading order: (page, y, x, text, spans)."""
    out = []
    for pno, page in enumerate(doc):
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                txt = "".join(s["text"] for s in line["spans"]).strip()
                out.append((pno, line["bbox"][1], line["bbox"][0], txt, line["spans"]))
    return sorted(out, key=lambda t: (t[0], t[1], t[2]))

def question_starts(lines):
    starts = {}
    for pno, y, x, txt, _ in lines:
        m = re.match(r"^(\d{1,2})\.\s+\S", txt)
        if m and x < 110 and 1 <= int(m.group(1)) <= 25 and int(m.group(1)) not in starts:
            starts[int(m.group(1))] = (pno, y)
    return starts

def segment(lines, starts, n):
    """Lines belonging to question n (start inclusive, next start exclusive)."""
    order = sorted(starts.items(), key=lambda kv: kv[1])
    idx = [k for k, _ in order].index(n)
    lo = starts[n]
    hi = order[idx + 1][1] if idx + 1 < len(order) else (10**9, 10**9)
    return [l for l in lines if lo <= (l[0], l[1]) < hi]

def extract_keys(doc):
    """Return {n: [accepted letters]} from official red markers."""
    lines = lines_of(doc)
    starts = question_starts(lines)
    keys = {}
    for n in range(1, 26):
        if n not in starts:
            continue
        seg = segment(lines, starts, n)
        arrows, red_letters = [], []
        for pno, y, x, txt, spans in seg:
            for s in spans:
                if s["color"] != RED:
                    continue
                t = s["text"].strip()
                if t == "←":
                    # key = choice label on this line, or nearest (X) at same y
                    m = re.match(r"^\(([A-E])\)", txt)
                    if not m:
                        m = re.search(r"\(([A-E])\)", txt)
                    if m:
                        arrows.append(m.group(1))
                    else:
                        # arrow on its own line segment: find choice label near this y
                        cand = [l for l in seg if l[0] == pno and abs(l[1] - y) < 14
                                and re.search(r"\(([A-E])\)", l[3])]
                        if cand:
                            arrows.append(re.search(r"\(([A-E])\)", cand[0][3]).group(1))
                        else:
                            # Figure choices: arrow points at a caption under a
                            # diagram; take the nearest (X) label above it.
                            labels = [l for l in seg if l[0] == pno and l[1] < y
                                      and re.fullmatch(r"\([A-E]\)", l[3])]
                            if labels:
                                best = min(labels, key=lambda l: (y - l[1]) + abs(x - l[2]) * 0.5)
                                arrows.append(re.search(r"\(([A-E])\)", best[3]).group(1))
                elif len(t) == 1 and t in "ABCDE":
                    red_letters.append((pno, y, t))
        if arrows:
            keys[n] = sorted(set(arrows))
        elif red_letters:
            first = red_letters[0]
            same_row = [t for pno, y, t in red_letters if pno == first[0] and abs(y - first[1]) < 6]
            keys[n] = sorted(set(same_row))
    return keys, starts, lines

def crop_region(doc, lo, hi, out_path, zoom=2.2):
    """Crop pages between (page,y) lo and hi, stacked. Returns True if saved."""
    from PIL import Image
    import io
    pages = []
    for p in range(lo[0], min(hi[0], len(doc) - 1) + 1):
        page = doc[p]
        top = max(30, lo[1] - 4) if p == lo[0] else 30
        bottom = hi[1] - 4 if p == hi[0] else page.rect.height - 30
        if bottom - top < 20:
            continue
        clip = pymupdf.Rect(36, top, page.rect.width - 36, bottom)
        pages.append(page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip))
    if not pages:
        return False
    if len(pages) == 1:
        pages[0].save(out_path)
        return True
    imgs = [Image.open(io.BytesIO(p.tobytes("png"))) for p in pages]
    w = max(i.width for i in imgs)
    canvas = Image.new("RGB", (w, sum(i.height for i in imgs)), "white")
    y = 0
    for i in imgs:
        canvas.paste(i, (0, y)); y += i.height
    canvas.save(out_path)
    return True

def solution_region(lines, starts, n, doc_has_headings, doc_has_arrows):
    """(lo, hi) for the worked solution of question n, or None."""
    seg = segment(lines, starts, n)
    order = sorted(starts.items(), key=lambda kv: kv[1])
    idx = [k for k, _ in order].index(n)
    hi = order[idx + 1][1] if idx + 1 < len(order) else (10**9, 10**9)
    for pno, y, x, txt, _ in seg:
        if txt == "Solution":
            return (pno, y), hi
    if doc_has_arrows and not doc_has_headings:
        return None  # 2017: answer arrows only, no worked solutions
    if doc_has_arrows:
        # Old format but heading missing (e.g. last question): solution is
        # the prose after the answer-arrow line.
        arrow_y = None
        for pno, y, x, txt, spans in seg:
            if any(s["color"] == RED and s["text"].strip() == "←" for s in spans):
                arrow_y = (pno, y)
        if arrow_y:
            after = [l for l in seg if (l[0], l[1]) > arrow_y and len(l[3]) > 25]
            if after:
                return (after[0][0], after[0][1]), hi
        return None
    # New format: solution text after the choice row (red letter line).
    choice_end = None
    for pno, y, x, txt, spans in seg:
        if any(s["color"] == RED and len(s["text"].strip()) == 1
               and s["text"].strip() in "ABCDE" for s in spans):
            choice_end = (pno, y)
            break
    if choice_end is None:
        return None
    after = [l for l in seg if (l[0], l[1]) > choice_end and len(l[3]) > 3 and "Copyright" not in l[3]]
    if not after:
        return None
    return (after[0][0], after[0][1]), hi

def shared_context(exam_doc, n):
    """Detect a shared setup block immediately before question n in the exam
    PDF (after the previous question's choices). Returns (lo,hi) or None."""
    lines = lines_of(exam_doc)
    starts = question_starts(lines)
    if n not in starts or n == 1:
        return None
    prev_seg = segment(lines, starts, n - 1)
    # previous choices end
    choice_end = None
    for pno, y, x, txt, spans in prev_seg:
        if re.search(r"\(([A-E])\)", txt):
            choice_end = (pno, y)
    if choice_end is None:
        return None
    lo, hi = starts[n], starts[n]
    between = [l for l in lines if choice_end < (l[0], l[1]) < starts[n] and len(l[3]) > 30]
    text = " ".join(l[3] for l in between)
    if between and re.search(r"questions?\s+\d+|following|information|setup|scenario|refer to", text, re.I):
        return (between[0][0], between[0][1]), hi
    return None

def main():
    os.makedirs(SOL_CROPS, exist_ok=True)
    os.makedirs(CTX_CROPS, exist_ok=True)
    lib_path = os.path.join(PRIVATE, "library.json")
    library = json.load(open(lib_path))
    by_id = {q["id"]: q for q in library["questions"]}
    report = []
    for exam_id, sol_file in SOLUTIONS.items():
        path = os.path.join(ORIGINALS, sol_file)
        if not os.path.exists(path):
            report.append(f"{exam_id}: SOLUTION FILE MISSING {sol_file}")
            continue
        doc = pymupdf.open(path)
        keys, starts, lines = extract_keys(doc)
        exam_doc = pymupdf.open(os.path.join(ORIGINALS, EXAM_FILES[exam_id]))
        flagged, multi, sol_crops, ctx = [], [], 0, 0
        for n in range(1, 26):
            q = by_id[f"{exam_id}-{n:02d}"]
            accepted = keys.get(n, [])
            if accepted:
                q["accepted"] = accepted
                q.pop("flagged", None)
                if len(accepted) > 1:
                    multi.append(n)
            else:
                q["accepted"] = []
                q["flagged"] = "no official answer marker found in solutions PDF — verify in Armory"
                flagged.append(n)
            q.pop("solutionImageId", None)
            region = solution_region(lines, starts, n,
                any(l[3] == "Solution" for l in lines),
                any(s["color"] == RED and s["text"].strip() == "←"
                    for l in lines for s in l[4]))
            if region:
                out = os.path.join(SOL_CROPS, f"{exam_id}-{n:02d}.png")
                if crop_region(doc, region[0], region[1], out):
                    q["solutionImageId"] = f"/exams-private/solutions/{exam_id}-{n:02d}.png"
                    sol_crops += 1
            context = shared_context(exam_doc, n)
            if context:
                out = os.path.join(CTX_CROPS, f"{exam_id}-{n:02d}.png")
                if crop_region(exam_doc, context[0], context[1], out):
                    q["contextImageId"] = f"/exams-private/context/{exam_id}-{n:02d}.png"
                    ctx += 1
        report.append(
            f"{exam_id}: keys {len(keys)}/25, solution crops {sol_crops}, "
            f"context crops {ctx}, multi-accepted {multi or 'none'}, flagged {flagged or 'none'}")
    json.dump(library, open(lib_path, "w"), indent=1)
    playable = sum(1 for q in library["questions"] if q["accepted"] and not q.get("flagged"))
    with open(os.path.join(PRIVATE, "progress.md"), "w") as f:
        f.write("# Exam processing progress\n\n" + "\n".join(f"- {r}" for r in report) +
                f"\n\nPlayable questions: {playable}/{len(library['questions'])}. "
                "Flagged questions stay unplayable until fixed in the Armory.\n")
    print("\n".join(report))
    print(f"playable={playable}/{len(library['questions'])}")

if __name__ == "__main__":
    main()
