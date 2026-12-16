#!/usr/bin/env python3
"""Run the embedding packages' transcript and linked-provider checks."""
from pathlib import Path
from runpy import run_path

if __name__ == "__main__":
    run_path(str(Path(__file__).resolve().parents[1] / "smoke/check.py"), run_name="__main__")
