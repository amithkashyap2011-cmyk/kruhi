#!/usr/bin/env python3
"""
KRUSHIK AI — Forecast Monitoring & Monthly Evaluation Orchestrator

Coordinates the existing forecasting modules in dependency order.

Default:
    Dry-run. Runs existing modules without their --write flags.

With --write:
    Runs modules with --write, allowing their existing persistence
    behavior. Produces a timestamped orchestration report.

This script does not:
    - Generate or replace monthly forecasts.
    - Modify the monthly market archive.
    - Modify database records or API contracts.
    - Promote or approve forecasting models.
    - Delete or overwrite historical evaluation reports.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import time

from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

ARCHIVE = (
    ROOT
    / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
)

REPORT_DIR = (
    ROOT
    / "data/market-intelligence/orchestration"
)

MODULES = [
    {
        "name": "Forecast Performance Tracker",
        "script": "scripts/forecast_performance_tracker.py",
        "purpose": "Match completed actual prices and record prospective outcomes.",
    },
    {
        "name": "Forecast Model Intelligence",
        "script": "scripts/forecast_model_intelligence.py",
        "purpose": "Compare statistical forecasting methods.",
    },
    {
        "name": "Independent Monthly Challenger Backtest",
        "script": "scripts/monthly_challenger_backtest.py",
        "purpose": "Evaluate challenger methods using chronological validation and holdout.",
    },
    {
        "name": "V2 vs Challenger Comparison",
        "script": "scripts/v2_challenger_comparison.py",
        "purpose": "Compare the existing V2 forecast method against the challenger.",
    },
    {
        "name": "Forecast Confidence Engine",
        "script": "scripts/forecast_confidence_engine.py",
        "purpose": "Reassess forecast reliability using prospective evidence.",
    },
    {
        "name": "Forecast Governance Gate",
        "script": "scripts/forecast_governance_gate.py",
        "purpose": "Audit integrity, evidence sufficiency and production readiness.",
    },
]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def timestamp() -> str:
    return utc_now().strftime("%Y%m%dT%H%M%SZ")


def sha256_file(path: Path) -> str | None:
    if not path.exists():
        return None

    digest = hashlib.sha256()

    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def validate_environment() -> list[str]:
    errors = []

    if not ROOT.exists():
        errors.append(f"Project directory not found: {ROOT}")

    if not ARCHIVE.is_file():
        errors.append(f"Monthly archive not found: {ARCHIVE}")

    for module in MODULES:
        path = ROOT / module["script"]

        if not path.is_file():
            errors.append(f"Required module missing: {module['script']}")

    return errors


def execute_module(module: dict, write: bool) -> dict:
    script_path = ROOT / module["script"]

    command = [sys.executable, str(script_path)]

    if write:
        command.append("--write")

    print()
    print("=" * 76)
    print(f"MODULE: {module['name']}")
    print("=" * 76)
    print(module["purpose"])
    print("MODE:", "WRITE" if write else "DRY RUN")
    print("COMMAND:", " ".join(command))

    started = time.monotonic()

    try:
        result = subprocess.run(
            command,
            cwd=ROOT,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            check=False,
        )

        elapsed = round(time.monotonic() - started, 2)

        if result.stdout:
            print()
            print(result.stdout.rstrip())

        status = "success" if result.returncode == 0 else "failed"

        print()
        print(f"MODULE STATUS: {status.upper()}")
        print(f"EXIT CODE: {result.returncode}")
        print(f"TIME: {elapsed} seconds")

        return {
            "name": module["name"],
            "script": module["script"],
            "purpose": module["purpose"],
            "status": status,
            "exit_code": result.returncode,
            "duration_seconds": elapsed,
            "command": command,
            "output": result.stdout,
        }

    except Exception as exc:
        elapsed = round(time.monotonic() - started, 2)

        print(f"MODULE EXECUTION ERROR: {exc}")

        return {
            "name": module["name"],
            "script": module["script"],
            "purpose": module["purpose"],
            "status": "failed",
            "exit_code": None,
            "duration_seconds": elapsed,
            "command": command,
            "error": str(exc),
        }


def save_report(report: dict) -> tuple[Path, Path]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    run_id = report["run_id"]

    json_path = REPORT_DIR / f"orchestration_{run_id}.json"
    markdown_path = REPORT_DIR / f"orchestration_{run_id}.md"

    json_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# KRUSHIK AI — Monthly Forecast Orchestration",
        "",
        f"- Run ID: `{run_id}`",
        f"- Mode: `{report['mode']}`",
        f"- Started: `{report['started_at_utc']}`",
        f"- Finished: `{report['finished_at_utc']}`",
        f"- Overall status: **{report['overall_status']}**",
        f"- Modules completed: {report['modules_completed']}",
        f"- Modules failed: {report['modules_failed']}",
        "",
        "## Module results",
        "",
        "| Module | Status | Exit code | Duration (seconds) |",
        "|---|---|---:|---:|",
    ]

    for item in report["modules"]:
        lines.append(
            f"| {item['name']} "
            f"| {item['status']} "
            f"| {item['exit_code']} "
            f"| {item['duration_seconds']} |"
        )

    lines.extend([
        "",
        "## Safety and governance",
        "",
        "- Automatic model promotion: **DISABLED**",
        "- Automatic production approval: **DISABLED**",
        "- Monthly forecast generation: **NOT RUN**",
        "- Historical report deletion: **NOT PERFORMED**",
        "- Monthly archive modification by orchestrator: **NOT PERFORMED**",
        "",
        "The governance gate remains the final authority for integrity and "
        "readiness diagnostics. Successful orchestration does not mean "
        "a forecast is approved for production.",
        "",
    ])

    markdown_path.write_text(
        "\n".join(lines),
        encoding="utf-8",
    )

    return json_path, markdown_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Coordinate KRUSHIK AI forecast monitoring and monthly evaluation."
        )
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help=(
            "Enable the existing modules' --write behavior and save "
            "the orchestration report."
        ),
    )

    args = parser.parse_args()

    started_at = utc_now()
    run_id = timestamp()

    print("=" * 76)
    print("KRUSHIK AI — FORECAST MONITORING & MONTHLY EVALUATION")
    print("=" * 76)

    print("PROJECT:", ROOT)
    print("MODE:", "WRITE" if args.write else "DRY RUN")
    print("MODULES:", len(MODULES))
    print("AUTOMATIC MODEL PROMOTION: DISABLED")
    print("AUTOMATIC PRODUCTION APPROVAL: DISABLED")
    print("MONTHLY FORECAST GENERATION: DISABLED")

    errors = validate_environment()

    if errors:
        print()
        print("PREFLIGHT FAILED")

        for error in errors:
            print("-", error)

        print()
        print("No modules were executed.")
        return 1

    archive_hash_before = sha256_file(ARCHIVE)

    print()
    print("PREFLIGHT: PASSED")
    print("MONTHLY ARCHIVE SHA256:", archive_hash_before)

    results = []

    for module in MODULES:
        result = execute_module(module, args.write)
        results.append(result)

        if result["status"] != "success":
            print()
            print("ORCHESTRATION STOPPED.")
            print("A module failed. Later dependent modules were not executed.")
            break

    archive_hash_after = sha256_file(ARCHIVE)

    archive_unchanged = archive_hash_before == archive_hash_after

    failed_count = sum(
        1 for item in results if item["status"] != "success"
    )

    completed_count = sum(
        1 for item in results if item["status"] == "success"
    )

    all_modules_completed = (
        completed_count == len(MODULES)
        and failed_count == 0
    )

    overall_status = (
        "completed"
        if all_modules_completed and archive_unchanged
        else "failed_or_incomplete"
    )

    report = {
        "report_type": "forecast_monthly_orchestration",
        "report_version": 1,
        "run_id": run_id,
        "started_at_utc": started_at.isoformat(),
        "finished_at_utc": utc_now().isoformat(),
        "mode": "write" if args.write else "dry_run",
        "overall_status": overall_status,
        "modules_planned": len(MODULES),
        "modules_completed": completed_count,
        "modules_failed": failed_count,
        "modules": results,
        "archive_integrity": {
            "archive_file": str(ARCHIVE.relative_to(ROOT)),
            "sha256_before": archive_hash_before,
            "sha256_after": archive_hash_after,
            "unchanged": archive_unchanged,
        },
        "safety": {
            "automatic_model_promotion": False,
            "automatic_production_approval": False,
            "monthly_forecast_generation": False,
            "historical_report_deletion": False,
            "orchestrator_modifies_monthly_archive": False,
        },
        "limitations": [
            "A successful orchestration does not establish production readiness.",
            "Prospective actual outcomes may remain insufficient.",
            "The governance gate must be reviewed independently.",
            "Monthly forecasts are not generated or replaced by this script.",
        ],
    }

    print()
    print("=" * 76)
    print("ORCHESTRATION SUMMARY")
    print("=" * 76)

    print("OVERALL STATUS:", overall_status.upper())
    print("MODULES COMPLETED:", completed_count)
    print("MODULES FAILED:", failed_count)
    print("MONTHLY ARCHIVE UNCHANGED:", "YES" if archive_unchanged else "NO")
    print("AUTOMATIC MODEL PROMOTION: NO")
    print("PRODUCTION APPROVAL: NO")

    if args.write:
        json_path, markdown_path = save_report(report)

        print()
        print("ORCHESTRATION REPORTS SAVED")
        print("JSON:", json_path.relative_to(ROOT))
        print("Markdown:", markdown_path.relative_to(ROOT))
    else:
        print()
        print("DRY RUN: orchestration report was not saved.")
        print("Run with --write only after reviewing the output.")

    if not archive_unchanged:
        print()
        print("WARNING: Monthly archive hash changed during orchestration.")
        print("Investigate before relying on this run.")

    return 0 if overall_status == "completed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
