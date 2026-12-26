"""Scouting report format, its JSON schema for structured output, grounding check and Markdown export."""
from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict
from pydantic_core import from_json


class _M(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Evidence(_M):
    label: str
    value: str
    sample: str


class Finding(_M):
    kind: Literal["observation", "hypothesis"]
    text: str
    evidence: list[Evidence]


class Section(_M):
    heading: str
    items: list[Finding]


class ReviewArea(_M):
    focus: str
    why: str


class ScoutingReport(_M):
    title: str
    summary: str
    sections: list[Section]
    review_areas: list[ReviewArea]
    data_gaps: list[str]


class Grounding(BaseModel):
    figures_checked: int
    figures_matched: int
    unmatched: list[str]
    observations: int
    hypotheses: int
    evidence_items: int
    observations_without_evidence: int
    # Added later: reports saved before this check have no values for it.
    evidence_checked: int = 0
    evidence_confirmed: int = 0
    evidence_unconfirmed: list[str] = []


def _obj(props: dict) -> dict:
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


_STR = {"type": "string"}
# Hand-written (not model_json_schema) so it stays within the structured-output subset.
REPORT_SCHEMA = _obj({
    "title": _STR,
    "summary": _STR,
    "sections": {"type": "array", "items": _obj({
        "heading": _STR,
        "items": {"type": "array", "items": _obj({
            "kind": {"type": "string", "enum": ["observation", "hypothesis"]},
            "text": _STR,
            "evidence": {"type": "array", "items": _obj({"label": _STR, "value": _STR, "sample": _STR})},
        })},
    })},
    "review_areas": {"type": "array", "items": _obj({"focus": _STR, "why": _STR})},
    "data_gaps": {"type": "array", "items": _STR},
})


# ───────────────────────── while it is being written ─────────────────────────
def draft_of(text: str) -> dict[str, Any] | None:
    """What can be read of a report whose JSON is not finished yet, or None before its first words.

    `text` is the finding, or the sentence, that is being written at the moment.
    """
    try:
        doc = from_json(text, allow_partial="trailing-strings")
    except ValueError:
        return None
    if not isinstance(doc, dict) or not doc.get("title"):
        return None
    sections, review, gaps = (doc.get(k) or [] for k in ("sections", "review_areas", "data_gaps"))
    step, kind, now = "summary", None, doc.get("summary")
    if gaps:
        step, now = "gaps", gaps[-1]
    elif review:
        step, now = "review", review[-1].get("why") or review[-1].get("focus")
    elif sections:
        items = sections[-1].get("items") or [{}]
        step, now = "sections", items[-1].get("text")
        kind = items[-1].get("kind") if items[-1].get("kind") in ("observation", "hypothesis") else None
    return {"characters": len(text), "title": doc["title"], "step": step, "kind": kind, "text": now or "",
            "sections": [{"heading": s.get("heading") or "", "findings": len(s.get("items") or [])} for s in sections]}


# ───────────────────────── grounding ─────────────────────────
_NUM = re.compile(r"(?<![\w.])\d+(?:\.\d+)?")
_THOUSANDS = re.compile(r"(?<=\d),(?=\d{3}(?!\d))")
# Integers this small appear everywhere ("top 3", "2 maps") and prove nothing either way.
MIN_CHECKED_INT = 10


def _numbers_in(text: str) -> list[str]:
    return _NUM.findall(_THOUSANDS.sub("", text))


def collect_numbers(obj: Any, out: set[float] | None = None) -> set[float]:
    """Every number in tool output, including numbers inside strings (dates, scores)."""
    out = set() if out is None else out
    if isinstance(obj, bool) or obj is None:
        return out
    if isinstance(obj, (int, float)):
        out.add(abs(float(obj)))  # report text carries no sign ("ahead by 18.9 points" for a gap of -18.9)
    elif isinstance(obj, str):
        out.update(float(n) for n in _numbers_in(obj))
    elif isinstance(obj, dict):
        for v in obj.values():
            collect_numbers(v, out)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            collect_numbers(v, out)
    return out


def _matches(token: str, known: set[float]) -> bool:
    val = float(token)
    decimals = len(token.split(".")[1]) if "." in token else 0
    tol = 0.5 * 10 ** -decimals + 1e-9
    # A figure matches when some tool value rounds to it at the precision it was written with.
    return any(abs(k - val) <= tol for k in known)


def report_texts(report: ScoutingReport) -> list[str]:
    texts = [report.title, report.summary]
    for s in report.sections:
        texts.append(s.heading)
        for f in s.items:
            texts.append(f.text)
            for e in f.evidence:
                texts += [e.label, e.value, e.sample]
    for r in report.review_areas:
        texts += [r.focus, r.why]
    return texts


def _rows(obj: Any, out: list[set[float]] | None = None) -> list[set[float]]:
    """One set of numbers per object in the tool output: its own fields, not those of nested objects."""
    out = [] if out is None else out
    if isinstance(obj, dict):
        own: set[float] = set()
        for v in obj.values():
            flat = isinstance(v, (list, tuple)) and not any(isinstance(x, (dict, list)) for x in v)
            if isinstance(v, dict) or (isinstance(v, (list, tuple)) and not flat):
                _rows(v, out)
            else:
                collect_numbers(v, own)
        out.append(own)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            _rows(v, out)
    return out


# A map with its score inside a head-to-head row, for example "Haven 13-10".
_MAP_SCORE = re.compile(r"(\w+) (\d+)-(\d+)")


def _map_scores(obj: Any, out: set[tuple[str, frozenset[float]]] | None = None) -> set[tuple[str, frozenset[float]]]:
    """Every score of one map in the tool output, with the name of the map."""
    out = set() if out is None else out
    if isinstance(obj, dict):
        if isinstance(obj.get("map"), str) and isinstance(obj.get("score"), str):
            _map_scores(f"{obj['map']} {obj['score']}", out)
        for v in obj.values():
            _map_scores(v, out)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            _map_scores(v, out)
    elif isinstance(obj, str) and (m := _MAP_SCORE.fullmatch(obj)):
        out.add((m[1].lower(), frozenset((float(m[2]), float(m[3])))))
    return out


def check_evidence(evidence: list[Evidence], tool_outputs: list[Any]) -> tuple[int, list[str]]:
    """Look for each evidence value next to its sample in one row of tool output.

    Returns (how many entries could be checked, those that were not found). This catches a real
    figure copied from the wrong row, which a search over all numbers cannot see. Entries without
    a number in both the value and the sample have nothing to pair and are skipped. The score of one
    map ("11-13", "1 map") has no sample in its row, so there the map named in the label must fit.
    """
    rows, scores = _rows(tool_outputs), _map_scores(tool_outputs)
    checked, missing = 0, []
    for e in evidence:
        value, sample = _numbers_in(e.value), _numbers_in(e.sample)
        if not value or not sample:
            continue
        checked += 1
        if len(value) == 2 and e.sample.strip().lower() == "1 map":
            found = any(name in e.label.lower() and score == {float(v) for v in value} for name, score in scores)
        else:
            found = any(all(_matches(v, r) for v in value) and any(_matches(n, r) for n in sample) for r in rows)
        if not found:
            missing.append(f"{e.label}: {e.value} ({e.sample})")
    return checked, missing


def ground(report: ScoutingReport, tool_outputs: list[Any], scope_text: str = "") -> dict:
    """Check the figures in a report against the numbers the tools returned.

    A figure counts as matched when some tool value rounds to it at the precision written
    (so 52% matches 52.3). Integers of 10 or less are skipped. Unmatched figures are not
    necessarily wrong (a model may restate a count in words), but they are not traceable.
    Dates of the scope the user picked count as known. `check_evidence` adds a stricter test.
    """
    known = collect_numbers([tool_outputs, scope_text])
    checked: list[str] = []
    unmatched: list[str] = []
    for text in report_texts(report):
        for tok in _numbers_in(text):
            if "." not in tok and int(tok) <= MIN_CHECKED_INT:
                continue
            checked.append(tok)
            if not _matches(tok, known):
                unmatched.append(tok)
    evidence = [e for s in report.sections for f in s.items for e in f.evidence]
    items = [f for s in report.sections for f in s.items]
    evidence_checked, missing = check_evidence(evidence, tool_outputs)
    return {
        "figures_checked": len(checked),
        "figures_matched": len(checked) - len(unmatched),
        "unmatched": sorted(set(unmatched), key=lambda t: float(t))[:25],
        "observations": sum(f.kind == "observation" for f in items),
        "hypotheses": sum(f.kind == "hypothesis" for f in items),
        "evidence_items": len(evidence),
        "observations_without_evidence": sum(f.kind == "observation" and not f.evidence for f in items),
        "evidence_checked": evidence_checked,
        "evidence_confirmed": evidence_checked - len(missing),
        "evidence_unconfirmed": missing[:15],
    }


# ───────────────────────── export ─────────────────────────
def to_markdown(report: ScoutingReport, meta: dict) -> str:
    lines = [f"# {report.title}", ""]
    src = "AI" if meta.get("source") == "ai" else "offline rules (no AI)"
    lines += [f"_Generated {meta.get('created_at', '')} · source: {src} · filters: {meta.get('scope_text', '')}_", ""]
    lines += [report.summary, ""]
    for s in report.sections:
        lines += [f"## {s.heading}", ""]
        for f in s.items:
            tag = "Observation" if f.kind == "observation" else "Hypothesis (to verify)"
            lines.append(f"- **{tag}:** {f.text}")
            for e in f.evidence:
                lines.append(f"  - {e.label}: {e.value} ({e.sample})")
        lines.append("")
    if report.review_areas:
        lines += ["## Suggested review areas", ""]
        lines += [f"- **{r.focus}** - {r.why}" for r in report.review_areas]
        lines.append("")
    if report.data_gaps:
        lines += ["## Data gaps and limits", ""]
        lines += [f"- {g}" for g in report.data_gaps]
        lines.append("")
    g = meta.get("grounding") or {}
    if g:
        text = (f"{g.get('figures_matched')} of {g.get('figures_checked')} figures were found in the data this "
                f"report was built from (whole numbers up to 10 are not checked)")
        if g.get("evidence_checked"):
            text += (f"; {g.get('evidence_confirmed')} of {g['evidence_checked']} evidence entries were found together "
                     f"with their sample")
        lines.append(f"_Figure check: {text}. The check covers numbers, not the wording around them._")
    return "\n".join(lines).rstrip() + "\n"
