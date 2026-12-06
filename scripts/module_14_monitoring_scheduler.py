from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data/market-intelligence"

OUTPUT_DIR = DATA / "monitoring-scheduler"

ARCHIVE = DATA / "monthly/agmarknet_monthly_prices.jsonl"
SNAPSHOTS = DATA / "forecast-performance/forecast_snapshots.jsonl"

MODULES = [
    {
        "number": 7,
        "name": "Forecast Monthly Orchestrator",
        "script": "scripts/forecast_monthly_orchestrator.py",
    },
    {
        "number": 8,
        "name": "Forecast Data Quality Reconciliation",
        "script": "scripts/forecast_data_quality_reconciliation.py",
    },
    {
        "number": 9,
        "name": "Forecast Evidence Lifecycle",
        "script": "scripts/forecast_evidence_lifecycle.py",
    },
    {
        "number": 10,
        "name": "Forecast Release Readiness Gate",
        "script": "scripts/forecast_release_readiness_gate.py",
    },
    {
        "number": 11,
        "name": "Prospective Validation Monitor",
        "script": "scripts/module_11_prospective_validation_monitor.py",
    },
    {
        "number": 12,
        "name": "Forecast Audit Monitor",
        "script": "scripts/module_12_forecast_audit_monitor.py",
    },
    {
        "number": 13,
        "name": "System Health Monitor",
        "script": "scripts/module_13_system_health_monitor.py",
    },
]

MODULE = "module_14_monitoring_scheduler"
TIMEOUT_SECONDS = 1800


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def timestamp() -> str:
    return utc_now().strftime("%Y%m%dT%H%M%SZ")


def sha256(path: Path) -> str | None:
    if not path.exists():
        return None

    digest = hashlib.sha256()

    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def relative(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def preflight() -> dict:
    checks = []
    missing = []

    for module in MODULES:
        path = ROOT / module["script"]
        exists = path.is_file()

        checks.append({
            "name": f"module_{module['number']}",
            "script": module["script"],
            "exists": exists,
        })

        if not exists:
            missing.append(module["script"])

    for name, path in (
        ("monthly_archive", ARCHIVE),
        ("forecast_snapshots", SNAPSHOTS),
    ):
        exists = path.is_file()

        checks.append({
            "name": name,
            "path": relative(path),
            "exists": exists,
        })

        if not exists:
            missing.append(relative(path))

    return {
        "passed": not missing,
        "checks": checks,
        "missing": missing,
    }


def save_report(report: dict) -> tuple[Path, Path]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    stamp = datetime.fromisoformat(
        report["generated_at_utc"]
    ).strftime("%Y%m%dT%H%M%SZ")

    json_path = OUTPUT_DIR / f"monitoring_run_{stamp}.json"
    md_path = OUTPUT_DIR / f"monitoring_run_{stamp}.md"

    json_path.write_text(
        json.dumps(
            report,
            indent=2,
            ensure_ascii=False,
            allow_nan=False,
        ) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# KRUSHIK AI — Module 14",
        "",
        "## Automated Forecast Monitoring Scheduler",
        "",
        f"- Generated: {report['generated_at_utc']}",
        f"- Mode: {report['mode']}",
        f"- Status: {report['status']}",
        f"- Modules planned: {report['modules_planned']}",
        f"- Modules completed: {report['modules_completed']}",
        f"- Modules failed: {report['modules_failed']}",
        f"- Source integrity passed: {report['source_integrity']['passed']}",
        "",
        "## Execution Results",
        "",
        "| Module | Name | Status | Exit code |",
        "|---|---|---|---:|",
    ]

    for item in report["execution_results"]:
        exit_code = item.get("exit_code")
        lines.append(
            f"| {item['number']} | {item['name']} | "
            f"{item['status']} | "
            f"{exit_code if exit_code is not None else 'N/A'} |"
        )

    lines.extend([
        "",
        "## Source Integrity",
        "",
        f"- Archive unchanged: {report['source_integrity']['archive_unchanged']}",
        f"- Snapshots unchanged: {report['source_integrity']['snapshots_unchanged']}",
        "",
        "## Safety",
        "",
        "- Production approval: NO",
        "- Automatic model promotion: NO",
        "- Farmer-facing release: NO",
        "- Forecast generation by scheduler: NO",
        "- Background scheduling: NO",
        "",
        "## Limitations",
        "",
    ])

    for item in report["limitations"]:
        lines.append(f"- {item}")

    md_path.write_text(
        "\n".join(lines) + "\n",
        encoding="utf-8",
    )

    return json_path, md_path


def execute_modules() -> tuple[list[dict], bool]:
    results = []

    for module in MODULES:
        script = ROOT / module["script"]

        print("\n" + "=" * 72)
        print(f"RUNNING MODULE {module['number']}: {module['name']}")
        print("=" * 72)
        print("SCRIPT:", module["script"])
        print("MODE: WRITE")
        print("This module will run sequentially.")

        started = time.monotonic()

        result = {
            "number": module["number"],
            "name": module["name"],
            "script": module["script"],
            "status": "RUNNING",
            "exit_code": None,
            "duration_seconds": None,
            "error": None,
        }

        try:
            completed = subprocess.run(
                [
                    sys.executable,
                    str(script),
                    "--write",
                ],
                cwd=ROOT,
                check=False,
                timeout=TIMEOUT_SECONDS,
            )

            result["exit_code"] = completed.returncode

            if completed.returncode == 0:
                result["status"] = "SUCCESS"
            else:
                result["status"] = "FAILED"
                result["error"] = (
                    f"Module exited with code {completed.returncode}"
                )

        except subprocess.TimeoutExpired:
            result["status"] = "TIMEOUT"
            result["error"] = (
                f"Exceeded {TIMEOUT_SECONDS} seconds"
            )

        except Exception as exc:
            result["status"] = "FAILED"
            result["error"] = str(exc)

        result["duration_seconds"] = round(
            time.monotonic() - started,
            2,
        )

        results.append(result)

        print("\nMODULE RESULT:", result["status"])
        print("DURATION:", result["duration_seconds"], "seconds")

        if result["status"] != "SUCCESS":
            print("STOPPING: Later modules will not run.")
            return results, False

    return results, True


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "KRUSHIK AI Module 14: "
            "Automated Forecast Monitoring Scheduler"
        )
    )

    parser.add_argument(
        "--execute",
        action="store_true",
        help=(
            "Execute Modules 7-13 sequentially "
            "and save their reports."
        ),
    )

    args = parser.parse_args()

    mode = "EXECUTE" if args.execute else "DRY_RUN"

    print("=" * 72)
    print("KRUSHIK AI — MODULE 14")
    print("AUTOMATED FORECAST MONITORING SCHEDULER")
    print("=" * 72)

    print("MODE:", mode)
    print("PROJECT:", ROOT)

    print("\nPREFLIGHT CHECK")
    print("-" * 72)

    check = preflight()

    for item in check["checks"]:
        print(
            item["name"] + ":",
            "PASS" if item["exists"] else "MISSING",
        )

    if not check["passed"]:
        print("\nPREFLIGHT FAILED")
        for item in check["missing"]:
            print("MISSING:", item)

        print("MODULE STATUS: FAILED")
        print("EXIT CODE: 1")
        return 1

    print("\nEXECUTION PLAN")
    print("-" * 72)

    for module in MODULES:
        print(
            f"MODULE {module['number']}: "
            f"{module['name']}"
        )

    print("\nEXECUTION RULES")
    print("-" * 72)
    print("Sequential execution: YES")
    print("Stop on first failure: YES")
    print("Per-module timeout:", TIMEOUT_SECONDS, "seconds")
    print("Automatic model promotion: NO")
    print("Production approval: NO")
    print("Farmer-facing release: NO")
    print("Background scheduler: NO")

    if not args.execute:
        print("\nDRY RUN COMPLETE")
        print("No monitoring modules were executed.")
        print("No project files were modified.")
        print("\nTo execute all seven modules, run:")
        print(
            "python3 scripts/module_14_monitoring_scheduler.py --execute"
        )
        print("\nMODULE STATUS: SUCCESS")
        print("EXIT CODE: 0")
        return 0

    archive_before = sha256(ARCHIVE)
    snapshots_before = sha256(SNAPSHOTS)

    print("\nSTARTING SEQUENTIAL EXECUTION")

    results, all_success = execute_modules()

    archive_after = sha256(ARCHIVE)
    snapshots_after = sha256(SNAPSHOTS)

    archive_unchanged = archive_before == archive_after
    snapshots_unchanged = snapshots_before == snapshots_after

    integrity_passed = (
        archive_unchanged and snapshots_unchanged
    )

    if not integrity_passed:
        print("\nWARNING: SOURCE INTEGRITY CHECK FAILED")
        all_success = False

    completed = sum(
        1 for item in results
        if item["status"] == "SUCCESS"
    )

    failed = len(results) - completed

    status = (
        "COMPLETED"
        if all_success and integrity_passed
        else "FAILED_OR_INCOMPLETE"
    )

    report = {
        "schema_version": 1,
        "module": MODULE,
        "report_type": "automated_forecast_monitoring_execution",
        "generated_at_utc": utc_now().isoformat(),
        "mode": mode,
        "status": status,
        "modules_planned": len(MODULES),
        "modules_started": len(results),
        "modules_completed": completed,
        "modules_failed": failed,
        "preflight": check,
        "execution_results": results,
        "source_integrity": {
            "archive_sha256_before": archive_before,
            "archive_sha256_after": archive_after,
            "snapshots_sha256_before": snapshots_before,
            "snapshots_sha256_after": snapshots_after,
            "archive_unchanged": archive_unchanged,
            "snapshots_unchanged": snapshots_unchanged,
            "passed": integrity_passed,
        },
        "production_approved": False,
        "automatic_model_promotion": False,
        "farmer_facing_release_authorized": False,
        "forecast_generation_authorized": False,
        "limitations": [
            "This is a sequential local monitoring runner, not a persistent background scheduler.",
            "It does not install macOS launch agents or cron jobs.",
            "It invokes existing modules with their --write option.",
            "Module 7 may execute its own six internal monitoring components.",
            "Execution stops on the first failed or timed-out module.",
            "The scheduler does not generate or replace forecasts.",
            "The scheduler does not approve models or farmer-facing releases.",
            "Archive and snapshot integrity are checked before and after execution.",
        ],
    }

    json_path, md_path = save_report(report)

    print("\n" + "=" * 72)
    print("MODULE 14 FINAL SUMMARY")
    print("=" * 72)

    print("STATUS:", status)
    print("MODULES PLANNED:", len(MODULES))
    print("MODULES COMPLETED:", completed)
    print("MODULES FAILED:", failed)
    print("ARCHIVE UNCHANGED:", archive_unchanged)
    print("SNAPSHOTS UNCHANGED:", snapshots_unchanged)

    print("\nSAFETY")
    print("-" * 72)
    print("PRODUCTION APPROVED: NO")
    print("AUTOMATIC MODEL PROMOTION: NO")
    print("FARMER-FACING RELEASE: NO")
    print("FORECAST GENERATION: NO")

    print("\nREPORTS SAVED")
    print("JSON:", relative(json_path))
    print("Markdown:", relative(md_path))

    print("\nMODULE STATUS:", "SUCCESS" if all_success else "FAILED")
    print("EXIT CODE:", 0 if all_success else 1)

    return 0 if all_success else 1


if __name__ == "__main__":
    sys.exit(main())
