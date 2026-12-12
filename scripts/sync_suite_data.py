#!/usr/bin/env python3
"""Sync canonical suite data from exergy-ledger into exergy-factor/data/.

Run from the exergy-factor repository root:
    python scripts/sync_suite_data.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_LEDGER_ROOT = ROOT.parent / "exergy-ledger"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def sync(ledger_root: Path) -> None:
    data_dir = ROOT / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    dict_src = ledger_root / "src" / "exergy_ledger" / "data" / "temperature_dictionary.json"
    bundle_src = ledger_root / "web" / "data" / "explorer_bundle.json"
    parquet_src = ledger_root / "web" / "data" / "exergy_ledger.parquet"

    missing = [str(p) for p in (dict_src, bundle_src, parquet_src) if not p.is_file()]
    if missing:
        raise SystemExit(f"Missing required exergy-ledger source files:\n  " + "\n  ".join(missing))

    dict_dst = data_dir / "temperature_dictionary.json"
    bundle_dst = data_dir / "ledger_bundle.json"
    parquet_dst = data_dir / "exergy_ledger.parquet"

    # Validate JSON integrity before copying
    dict_payload = json.loads(dict_src.read_text(encoding="utf-8"))
    bundle_payload = json.loads(bundle_src.read_text(encoding="utf-8"))
    if not isinstance(dict_payload.get("entries"), list) or len(dict_payload["entries"]) == 0:
        raise SystemExit("temperature_dictionary.json contains no entries")
    if not isinstance(bundle_payload.get("records"), list) or len(bundle_payload["records"]) == 0:
        raise SystemExit("explorer_bundle.json contains no records")

    shutil.copy2(dict_src, dict_dst)
    shutil.copy2(bundle_src, bundle_dst)
    shutil.copy2(parquet_src, parquet_dst)

    # Also emit a tiny JS wrapper for temperature_dictionary so file:// previews work too
    dict_js_dst = data_dir / "temperature_dictionary.js"
    dict_js_dst.write_text(
        "window.EXERGY_FACTOR_TEMPERATURE_DICTIONARY = "
        + json.dumps(dict_payload, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )

    # The companion snapshot (prices, service benchmarks, equipment maps) is
    # optional: the Energy Costs browser falls back to the checked-in starter
    # snapshot when the ledger has not published one yet.
    companion_files = {}
    for name in ("companion_snapshot.json", "companion_snapshot.js"):
        source = ledger_root / "web" / "data" / name
        if not source.is_file():
            continue
        if name.endswith(".json"):
            payload = json.loads(source.read_text(encoding="utf-8"))
            if not isinstance(payload, dict):
                raise SystemExit(f"{name} is not a JSON object")
        shutil.copy2(source, data_dir / name)
        companion_files[name] = sha256_file(data_dir / name)

    manifest = {
        "synced_from": str(ledger_root.name),
        "spec_version": bundle_payload.get("meta", {}).get("spec_version", "0.2"),
        "canonical_t0_c": bundle_payload.get("meta", {}).get("canonical_t0_c", 20.0),
        "total_records": bundle_payload.get("meta", {}).get("total_records", 0),
        "total_chains": bundle_payload.get("meta", {}).get("total_chains", 0),
        "temperature_dictionary_entries": len(dict_payload["entries"]),
        "files": {
            "temperature_dictionary.json": sha256_file(dict_dst),
            "ledger_bundle.json": sha256_file(bundle_dst),
            "exergy_ledger.parquet": sha256_file(parquet_dst),
        },
    }
    if companion_files:
        manifest["files"].update(companion_files)
    (data_dir / "suite_data_manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"Synced Exergy Factor suite data: {manifest['total_records']} ledger records, "
        f"{manifest['temperature_dictionary_entries']} dictionary entries, parquet dataset."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--ledger-root",
        type=Path,
        default=DEFAULT_LEDGER_ROOT,
        help="Path to the sibling exergy-ledger repository.",
    )
    args = parser.parse_args()
    sync(args.ledger_root.resolve())


if __name__ == "__main__":
    main()
