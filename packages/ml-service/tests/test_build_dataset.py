"""Tests for ml_service.training.build_dataset."""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

from ml_service.training.build_dataset import _parse_date, build_parser, main

Row = dict[str, Any]

# ── Fixtures ──────────────────────────────────────────────────────────────────

_FA_ID = "aaaa0000-0000-0000-0000-000000000001"
_FB_ID = "bbbb0000-0000-0000-0000-000000000002"
_FIGHT_1_ID = "ffff0000-0000-0000-0000-000000000001"
_FIGHT_2_ID = "ffff0000-0000-0000-0000-000000000002"
_FIGHT_3_ID = "ffff0000-0000-0000-0000-000000000003"
_FIGHT_4_ID = "ffff0000-0000-0000-0000-000000000004"
_FIGHT_5_ID = "ffff0000-0000-0000-0000-000000000005"
_FIGHT_6_ID = "ffff0000-0000-0000-0000-000000000006"


def _round_row(
    fight_id: str,
    fighter_id: str,
    round_number: int = 1,
    ssl: int = 10,
    ssa: int = 20,
    tdl: int = 1,
    tda: int = 2,
) -> Row:
    return {
        "fight_id": fight_id,
        "fighter_id": fighter_id,
        "round_number": round_number,
        "sig_strikes_landed": ssl,
        "sig_strikes_attempted": ssa,
        "takedowns_landed": tdl,
        "takedowns_attempted": tda,
        "control_time_seconds": 60,
    }


def _fight_row(
    fight_id: str,
    fa_id: str,
    fb_id: str,
    winner_id: str,
    event_date: str,
    method: str = "Decision - Unanimous",
) -> Row:
    return {
        "id": fight_id,
        "fighter_a_id": fa_id,
        "fighter_b_id": fb_id,
        "winner_id": winner_id,
        "weight_class": "Welterweight",
        "status": "completed",
        "method": method,
        "events": {"event_date": event_date},
    }


def _fighter_row(fighter_id: str, stance: str = "Orthodox") -> Row:
    return {"id": fighter_id, "stance": stance}


def _rating_history_row(fight_id: str, fighter_id: str, rating_before: float) -> Row:
    return {
        "fight_id": fight_id,
        "fighter_id": fighter_id,
        "rating_before": rating_before,
    }


def _build_mock_db(
    fights: list[Row],
    rounds: list[Row],
    fighters: list[Row],
    rating_history: list[Row] | None = None,
) -> MagicMock:
    """Return a MagicMock for get_db() that returns fixture data."""
    mock_db = MagicMock()

    def _table(name: str) -> MagicMock:
        t = MagicMock()
        if name == "fights":
            chain = t.select.return_value.eq.return_value.range.return_value
            chain.execute.return_value.data = fights
        elif name == "rounds":
            t.select.return_value.range.return_value.execute.return_value.data = rounds
        elif name == "fighters":
            chain = t.select.return_value.range.return_value
            chain.execute.return_value.data = fighters
        elif name == "fighter_rating_history":
            chain = t.select.return_value.range.return_value
            chain.execute.return_value.data = rating_history or []
        else:
            t.select.return_value.range.return_value.execute.return_value.data = []
        return t

    mock_db.table.side_effect = _table
    return mock_db


def _six_fight_fixture() -> tuple[list[Row], list[Row], list[Row]]:
    """
    Minimal dataset: FA and FB each have 3 historical fights before the target fight.
    fight_1..fight_3: FA beats various opponents (historical for FA context)
    fight_4..fight_6: FB beats various opponents (historical for FB context)

    We want target fights within 2022 range with enough prior history.
    Strategy: 3 warm-up fights per fighter before 2022, then 1 target fight in 2022.
    """
    opp1 = "cccc0000-0000-0000-0000-000000000001"
    opp2 = "cccc0000-0000-0000-0000-000000000002"
    opp3 = "cccc0000-0000-0000-0000-000000000003"
    opp4 = "cccc0000-0000-0000-0000-000000000004"
    opp5 = "cccc0000-0000-0000-0000-000000000005"
    opp6 = "cccc0000-0000-0000-0000-000000000006"
    target_id = "ffff0000-0000-0000-0000-000000000099"

    fights = [
        # FA's prior fights (warm-up opponents)
        _fight_row("f1w", _FA_ID, opp1, _FA_ID, "2019-01-01"),
        _fight_row("f2w", _FA_ID, opp2, _FA_ID, "2020-01-01"),
        _fight_row("f3w", _FA_ID, opp3, _FA_ID, "2021-01-01"),
        # FB's prior fights
        _fight_row("f4w", _FB_ID, opp4, _FB_ID, "2019-06-01"),
        _fight_row("f5w", _FB_ID, opp5, _FB_ID, "2020-06-01"),
        _fight_row("f6w", _FB_ID, opp6, _FB_ID, "2021-06-01"),
        # Opponents also need enough history to appear as opponents — but they're just
        # losing parties; build_features for FA/FB won't be called for the opponents.
        # Target fight
        _fight_row(target_id, _FA_ID, _FB_ID, _FA_ID, "2022-06-01"),
    ]

    # Minimal round data for each fight — 3 rounds per fighter per fight
    rounds: list[Row] = []
    for fid, fa, fb in [
        ("f1w", _FA_ID, opp1),
        ("f2w", _FA_ID, opp2),
        ("f3w", _FA_ID, opp3),
        ("f4w", _FB_ID, opp4),
        ("f5w", _FB_ID, opp5),
        ("f6w", _FB_ID, opp6),
        (target_id, _FA_ID, _FB_ID),
    ]:
        for rn in range(1, 4):
            rounds.append(_round_row(fid, fa, rn))
            rounds.append(_round_row(fid, fb, rn))

    fighters = [
        _fighter_row(_FA_ID, "Orthodox"),
        _fighter_row(_FB_ID, "Southpaw"),
        _fighter_row(opp1),
        _fighter_row(opp2),
        _fighter_row(opp3),
        _fighter_row(opp4),
        _fighter_row(opp5),
        _fighter_row(opp6),
    ]
    return fights, rounds, fighters


# ── CLI argument tests ─────────────────────────────────────────────────────────


class TestBuildParser:
    def test_valid_args_parse(self) -> None:
        parser = build_parser()
        args = parser.parse_args(["--start", "2020-01-01", "--end", "2023-12-31"])
        assert args.start == date(2020, 1, 1)
        assert args.end == date(2023, 12, 31)

    def test_invalid_start_date_raises_system_exit(self) -> None:
        parser = build_parser()
        with pytest.raises(SystemExit):
            parser.parse_args(["--start", "not-a-date", "--end", "2023-12-31"])

    def test_invalid_end_date_raises_system_exit(self) -> None:
        parser = build_parser()
        with pytest.raises(SystemExit):
            parser.parse_args(["--start", "2020-01-01", "--end", "2023/12/31"])

    def test_missing_required_args_raises_system_exit(self) -> None:
        parser = build_parser()
        with pytest.raises(SystemExit):
            parser.parse_args(["--start", "2020-01-01"])

    def test_optional_run_id(self) -> None:
        parser = build_parser()
        args = parser.parse_args(
            ["--start", "2020-01-01", "--end", "2023-12-31", "--run-id", "my_run"]
        )
        assert args.run_id == "my_run"

    def test_run_id_defaults_to_none(self) -> None:
        parser = build_parser()
        args = parser.parse_args(["--start", "2020-01-01", "--end", "2023-12-31"])
        assert args.run_id is None


class TestParseDateHelper:
    def test_valid_iso_date(self) -> None:
        assert _parse_date("2023-06-15") == date(2023, 6, 15)

    def test_invalid_date_raises_argument_type_error(self) -> None:
        with pytest.raises(argparse.ArgumentTypeError):
            _parse_date("15/06/2023")


# ── Integration tests (mocked DB) ─────────────────────────────────────────────


class TestMain:
    def _run(
        self,
        tmp_path: Path,
        *,
        fights: list[Row],
        rounds: list[Row],
        fighters: list[Row],
        rating_history: list[Row] | None = None,
        start: str = "2022-01-01",
        end: str = "2022-12-31",
        run_id: str = "test_run",
    ) -> tuple[int, dict[str, Any]]:
        mock_db = _build_mock_db(fights, rounds, fighters, rating_history)
        with (
            patch("ml_service.training.build_dataset.get_db", return_value=mock_db),
            patch("ml_service.training.build_dataset.get_settings") as mock_cfg,
            patch("ml_service.training.build_dataset.init_observability"),
        ):
            settings = MagicMock()
            settings.ml_dataset_output_dir = str(tmp_path)
            mock_cfg.return_value = settings

            argv = [
                "--start",
                start,
                "--end",
                end,
                "--output-dir",
                str(tmp_path),
                "--run-id",
                run_id,
            ]
            code = main(argv)

        manifest_path = tmp_path / f"{run_id}_manifest.json"
        manifest: dict[str, Any] = {}
        if manifest_path.exists():
            with open(manifest_path) as fh:
                manifest = json.load(fh)
        return code, manifest

    def test_manifest_created_with_correct_fields(self, tmp_path: Path) -> None:
        fights, rounds, fighters = _six_fight_fixture()
        code, manifest = self._run(
            tmp_path, fights=fights, rounds=rounds, fighters=fighters
        )
        assert code == 0
        assert manifest["run_id"] == "test_run"
        assert manifest["start_date"] == "2022-01-01"
        assert manifest["end_date"] == "2022-12-31"
        assert isinstance(manifest["row_count"], int)
        assert isinstance(manifest["feature_schema"], list)
        assert isinstance(manifest["dataset_content_hash"], str)
        assert len(manifest["dataset_content_hash"]) == 64  # sha256 hex
        assert isinstance(manifest["dropped_features"], list)

    def test_parquet_file_created(self, tmp_path: Path) -> None:
        fights, rounds, fighters = _six_fight_fixture()
        code, _ = self._run(tmp_path, fights=fights, rounds=rounds, fighters=fighters)
        assert code == 0
        assert (tmp_path / "test_run.parquet").exists()

    def test_row_count_matches_manifest(self, tmp_path: Path) -> None:
        import pandas as pd_mod

        fights, rounds, fighters = _six_fight_fixture()
        code, manifest = self._run(
            tmp_path, fights=fights, rounds=rounds, fighters=fighters
        )
        assert code == 0
        df = pd_mod.read_parquet(tmp_path / "test_run.parquet")
        assert len(df) == manifest["row_count"]

    def test_dropped_features_in_manifest(self, tmp_path: Path) -> None:
        """
        height_cm, reach_cm, age_days, career_sub_per_15 are always NaN →
        they must appear in dropped_features.
        """
        fights, rounds, fighters = _six_fight_fixture()
        code, manifest = self._run(
            tmp_path, fights=fights, rounds=rounds, fighters=fighters
        )
        assert code == 0
        dropped_names = {d["name"] for d in manifest["dropped_features"]}
        # These four are always NaN in the current DB schema
        for always_nan in ("height_cm", "reach_cm", "age_days", "career_sub_per_15"):
            assert always_nan in dropped_names or any(
                always_nan in n for n in dropped_names
            ), (
                f"Expected {always_nan} (or its diff) in dropped_features; "
                f"got {dropped_names}"
            )

    def test_no_history_fight_skipped(self, tmp_path: Path) -> None:
        """A fight where both fighters have no prior history should yield 0 rows."""
        fights = [_fight_row(_FIGHT_1_ID, _FA_ID, _FB_ID, _FA_ID, "2022-01-01")]
        rounds = [
            _round_row(_FIGHT_1_ID, _FA_ID),
            _round_row(_FIGHT_1_ID, _FB_ID),
        ]
        fighters = [_fighter_row(_FA_ID), _fighter_row(_FB_ID)]
        code, manifest = self._run(
            tmp_path, fights=fights, rounds=rounds, fighters=fighters
        )
        assert code == 0
        assert manifest.get("row_count", 0) == 0

    def test_returns_nonzero_on_exception(self, tmp_path: Path) -> None:
        with (
            patch(
                "ml_service.training.build_dataset.get_db",
                side_effect=RuntimeError("DB unavailable"),
            ),
            patch("ml_service.training.build_dataset.get_settings") as mock_cfg,
            patch("ml_service.training.build_dataset.init_observability"),
        ):
            settings = MagicMock()
            settings.ml_dataset_output_dir = str(tmp_path)
            mock_cfg.return_value = settings

            code = main(
                [
                    "--start",
                    "2022-01-01",
                    "--end",
                    "2022-12-31",
                    "--output-dir",
                    str(tmp_path),
                    "--run-id",
                    "err_run",
                ]
            )
        assert code == 1


class TestMissingnessFilter:
    def test_feature_all_nan_appears_in_dropped(self, tmp_path: Path) -> None:
        """
        The always-NaN features (height_cm, reach_cm, age_days, career_sub_per_15)
        should be in dropped_features when a dataset row is produced.
        """
        fights, rounds, fighters = _six_fight_fixture()
        mock_db = _build_mock_db(fights, rounds, fighters)
        with (
            patch("ml_service.training.build_dataset.get_db", return_value=mock_db),
            patch("ml_service.training.build_dataset.get_settings") as mock_cfg,
            patch("ml_service.training.build_dataset.init_observability"),
        ):
            settings = MagicMock()
            settings.ml_dataset_output_dir = str(tmp_path)
            mock_cfg.return_value = settings

            code = main(
                [
                    "--start",
                    "2022-01-01",
                    "--end",
                    "2022-12-31",
                    "--output-dir",
                    str(tmp_path),
                    "--run-id",
                    "miss_run",
                ]
            )

        assert code == 0
        manifest_path = tmp_path / "miss_run_manifest.json"
        manifest: dict[str, Any] = json.loads(manifest_path.read_text())
        dropped_names = {d["name"] for d in manifest["dropped_features"]}
        assert (
            len(dropped_names) > 0
        ), "Expected at least the always-NaN features to be dropped"


class TestEloRatingFeature:
    """Story 7.4 — elo_rating_before sourced from fighter_rating_history."""

    _TARGET_FIGHT_ID = "ffff0000-0000-0000-0000-000000000099"

    def test_present_and_correct_when_history_rows_exist(self, tmp_path: Path) -> None:
        fights, rounds, fighters = _six_fight_fixture()
        rating_history = [
            _rating_history_row(self._TARGET_FIGHT_ID, _FA_ID, 1550.0),
            _rating_history_row(self._TARGET_FIGHT_ID, _FB_ID, 1480.0),
        ]
        code, manifest = TestMain()._run(
            tmp_path,
            fights=fights,
            rounds=rounds,
            fighters=fighters,
            rating_history=rating_history,
            run_id="elo_present_run",
        )
        assert code == 0
        assert "elo_rating_before" in manifest["feature_schema"]

        import pandas as pd_mod

        df = pd_mod.read_parquet(tmp_path / "elo_present_run.parquet")
        assert df["elo_rating_before"].iloc[0] == pytest.approx(1550.0)
        assert df["b_elo_rating_before"].iloc[0] == pytest.approx(1480.0)
        assert df["fighter_a_minus_fighter_b_elo_rating_before"].iloc[
            0
        ] == pytest.approx(70.0)

    def test_dropped_when_no_history_rows_exist(self, tmp_path: Path) -> None:
        """No rating-history rows at all -> elo_rating_before is 100% missing."""
        fights, rounds, fighters = _six_fight_fixture()
        code, manifest = TestMain()._run(
            tmp_path,
            fights=fights,
            rounds=rounds,
            fighters=fighters,
            run_id="elo_missing_run",
        )
        assert code == 0
        dropped_names = {d["name"] for d in manifest["dropped_features"]}
        assert any("elo_rating_before" in n for n in dropped_names)
