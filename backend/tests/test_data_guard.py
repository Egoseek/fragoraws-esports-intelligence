"""The guard that keeps licensed data out of the repository must recognize every kind of extract."""
import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "check_no_data.py"


@pytest.fixture
def guard(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("check_no_data", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", tmp_path)
    return module


@pytest.mark.parametrize("name", [
    ".env", ".env.local", "feed.jsonl", "events.jsonl.zst", "backup.sql", "backup.dump", "rosters.csv", "rounds.tsv",
    "export.xlsx", "match-prep.pdf", "docs/report.PDF", "meta/readme.txt", "val-ability-supplements/notes.md",
    ".idea/workspace.xml", "backend/.idea/dataSources.xml", "backend/.idea/dataSources.local.xml",
])
def test_data_and_secrets_are_blocked(guard, name):
    assert guard.check(name)[0] == "FAIL"


def test_exported_reports_and_raw_feeds_are_found_by_their_text(guard, tmp_path):
    from app.assistant.report import Evidence, Finding, ScoutingReport, Section, to_markdown

    finding = Finding(kind="observation", text="t", evidence=[Evidence(label="a", value="52.3%", sample="961 rounds")])
    report = ScoutingReport(title="Invented", summary="s", sections=[Section(heading="h", items=[finding])],
                            review_areas=[], data_gaps=[])
    text = to_markdown(report, {"source": "template", "grounding": {"figures_matched": 3, "figures_checked": 3}})
    (tmp_path / "report.md").write_text(text, encoding="utf-8")
    (tmp_path / "feed.txt").write_text('{"id": "' + "x" * 2100 + '", "seriesState": {}}', encoding="utf-8")
    assert guard.check("report.md")[0] == guard.check("feed.txt")[0] == "FAIL"


@pytest.mark.parametrize("sample", [False, True])
def test_exported_match_plans_are_blocked(guard, tmp_path, sample):
    from app.services.prep_export import plan_markdown

    plan = {
        "us": {"name": "Alpha", "maps": 0, "maps_won": 0, "last_played": None},
        "them": {"name": "Beta", "maps": 0, "maps_won": 0, "last_played": None, "lineup": []},
        "matchups": [],
        "maps": [],
    }
    path = tmp_path / "plan.md"
    path.write_text(plan_markdown(plan, "all circuits", sample=sample), encoding="utf-8")
    result = guard.check(path.name)
    assert result == ("FAIL", "match plan exported from the app (derived from the data)")


def test_only_the_films_of_the_robot_may_be_large(guard, tmp_path):
    films = "frontend/public/robot/"
    for name, size, level in [
        (films + "observe.mp4", guard.MAX_FILM_BYTES, "WARN"),
        (films + "observe.mp4", guard.MAX_FILM_BYTES + 1, "FAIL"),
        (films + "rounds.mp4", guard.MAX_BYTES + 1, "FAIL"),
        (films + "observe.mp4.bin", guard.MAX_BYTES + 1, "FAIL"),
        ("docs/" + films + "observe.mp4", guard.MAX_BYTES + 1, "FAIL"),
    ]:
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("wb") as file:
            file.truncate(size)
        assert guard.check(name)[0] == level, (name, size)


def test_code_and_documents_pass(guard, tmp_path):
    (tmp_path / "README.md").write_text("The panel is called Figure check. See check_no_data.py.", encoding="utf-8")
    assert guard.check("README.md") is None
    assert guard.check("backend/pipeline/meta.py") is None
    assert guard.check(".env.example") is None
    assert guard.check("backend/.idea/runConfigurations/API_server.xml") is None


def test_descriptions_of_match_plan_origins_pass(guard, tmp_path):
    from app.services.prep_export import plan_markdown

    plan = {
        "us": {"name": "Alpha", "maps": 0, "maps_won": 0, "last_played": None},
        "them": {"name": "Beta", "maps": 0, "maps_won": 0, "last_played": None, "lineup": []},
        "matchups": [],
        "maps": [],
    }
    licensed = plan_markdown(plan, "all circuits").splitlines()[-1]
    sample = plan_markdown(plan, "all circuits", sample=True).splitlines()[-1]
    description = "\n".join([
        "_Match plan from Fragora WS. Rates are observations, reads are hypotheses to check on video. <origin>_",
        f"This sentence mentions {licensed} in the middle.",
        f"This sentence mentions {sample} in the middle.",
        f"- `{licensed}`",
    ])
    (tmp_path / "description.md").write_text(description, encoding="utf-8")
    assert guard.check("description.md") is None
