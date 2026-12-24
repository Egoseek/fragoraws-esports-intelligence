"""Scouting report format, its JSON schema for structured output, grounding check and Markdown export."""
from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict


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
    texts = [report.summary]
    for s in report.sections:
        for f in s.items:
            texts.append(f.text)
            for e in f.evidence:
                texts += [e.value, e.sample]
    texts += [r.why for r in report.review_areas]
    return texts


def ground(report: ScoutingReport, tool_outputs: list[Any]) -> dict:
    """Check every figure in the report against the numbers the tools returned.

    A figure counts as matched when some tool value rounds to it at the precision written
    (so 52% matches 52.3). Integers of 10 or less are skipped. Unmatched figures are not
    necessarily wrong (a model may restate a count in words), but they are not traceable.
    """
    known = collect_numbers(tool_outputs)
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
    return {
        "figures_checked": len(checked),
        "figures_matched": len(checked) - len(unmatched),
        "unmatched": sorted(set(unmatched), key=lambda t: float(t))[:25],
        "observations": sum(f.kind == "observation" for f in items),
        "hypotheses": sum(f.kind == "hypothesis" for f in items),
        "evidence_items": len(evidence),
        "observations_without_evidence": sum(f.kind == "observation" and not f.evidence for f in items),
    }


# ───────────────────────── export ─────────────────────────
def to_markdown(report: ScoutingReport, meta: dict) -> str:
    lines = [f"# {report.title}", ""]
    src = "Claude (" + str(meta.get("model")) + ")" if meta.get("source") == "ai" else "template (no AI)"
    lines += [f"_Generated {meta.get('created_at', '')} · source: {src} · scope: {meta.get('scope_text', '')}_", ""]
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
        lines.append(f"_Grounding check: {g.get('figures_matched')} of {g.get('figures_checked')} figures match the "
                     f"tool output this report was built from._")
    return "\n".join(lines).rstrip() + "\n"
