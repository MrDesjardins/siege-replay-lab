# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for the Windows onedir Siege Replay Lab bundle.

Run through ``scripts/build-release.ps1``.  The build script stamps
``version.py``, points ``SRL_R6D_PATH`` at the built parser and
``SRL_APP_ICON`` at a generated ``.ico``, and restores ``version.py`` after.
"""

import os
from pathlib import Path

ROOT = Path(SPECPATH).resolve().parent

datas = [
    (str(ROOT / "ui" / "dist"), "ui/dist"),
    (str(ROOT / "licenses"), "licenses"),
]
for map_file in sorted((ROOT / "research" / "map3d").glob("*.json")):
    datas.append((str(map_file), "research/map3d"))
for stair_file in sorted((ROOT / "research" / "map3d" / "stairs").glob("*.json")):
    datas.append((str(stair_file), "research/map3d/stairs"))
# Printed room names, read at runtime by the cross-match death patterns.
datas.append((str(ROOT / "research" / "map3d" / "rooms" / "room_labels.json"), "research/map3d/rooms"))

parser = Path(os.environ.get("SRL_R6D_PATH", str(ROOT / "r6d.exe")))
if not parser.is_file():
    raise SystemExit(f"SRL_R6D_PATH does not exist: {parser}")
datas.append((str(parser), "."))

# Ubisoft map sheets and operator icons are bundled (decision 2026-12-12) from
# the directory the release build filled with ``asset_installer.py --fetch``.
# They ship once under assets/, never as a second copy inside ui/dist.
for artwork in (ROOT / "ui" / "dist" / "blueprints", ROOT / "ui" / "dist" / "operators"):
    if artwork.exists():
        raise SystemExit(
            f"refusing a second copy of Ubisoft artwork in {artwork}; "
            "re-run the UI build and delete ui/dist/blueprints and ui/dist/operators"
        )
assets = os.environ.get("SRL_ASSETS_DIR")
if not assets:
    raise SystemExit("SRL_ASSETS_DIR is not set; run asset_installer.py --fetch <dir> first")
for kind in ("blueprints", "operators"):
    folder = Path(assets) / kind
    files = sorted(folder.glob("*.jpg" if kind == "blueprints" else "*.png"))
    if not files:
        raise SystemExit(f"no bundled {kind} in {folder}")
    for item in files:
        datas.append((str(item), f"assets/{kind}"))

icon = Path(os.environ.get("SRL_APP_ICON", str(ROOT / "build" / "siege-replay-lab.ico")))

a = Analysis(
    [str(ROOT / "server.py")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=datas,
    hiddenimports=[
        "map_autobuild",
        "research.native",
        "research.native.extract",
        "research.native.gadget_evidence",
        "research.native.scene_probe",
        "research.native.match_metadata",
        "research.native.player_health",
        "research.native.pose_probe",
        "research.native.scoreboard",
        "research.native.tick_clock",
        "clock_sync",
        "decode_diagnostics",
        "research.fetch_blueprints",
        "research.fetch_operator_icons",
        "zstandard",
        "zstandard.backend_c",
        "PIL",
        "PIL.Image",
        "PIL._imaging",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="SiegeReplayLab",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(icon) if icon.is_file() else None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="SiegeReplayLab",
)
