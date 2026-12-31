"""Pytest plugin: writes one JSON line per test, with an id pytest accepts back."""
import json
import os

_out = open(os.path.join(os.environ["TC_OUT"], "results.jsonl"), "a", encoding="utf-8")


def _emit(report, outcome):
    _out.write(json.dumps({
        "id": report.nodeid or "collection",
        "file": (report.nodeid or "").split("::")[0],
        "outcome": outcome,
        "message": str(report.longrepr)[-4000:] if outcome == "fail" else None,
    }) + "\n")
    _out.flush()


def pytest_runtest_logreport(report):
    if report.failed:
        _emit(report, "fail")
    elif report.skipped:
        _emit(report, "skip")
    elif report.when == "call":
        _emit(report, "pass")


def pytest_collectreport(report):
    if report.failed:
        _emit(report, "fail")
