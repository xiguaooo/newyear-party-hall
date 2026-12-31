#!/usr/bin/env python3
"""Assemble a ready-to-run Windows USB bundle without touching source data.

Copies an existing bundle's config/ and media/ read-only, adds Windows PE binaries,
WebView2 offline installer and the latest launcher scripts. Never overwrites an
existing non-empty output directory.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path
import sys


SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent


MACHO_MAGICS = (
    b"\xfe\xed\xfa\xce", b"\xce\xfa\xed\xfe",
    b"\xfe\xed\xfa\xcf", b"\xcf\xfa\xed\xfe",
    b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca",
)


def is_pe_exe(path: Path) -> bool:
    try:
        return path.is_file() and path.stat().st_size > 1024 and path.open("rb").read(2) == b"MZ"
    except OSError:
        return False


def is_macho_exe(path: Path) -> bool:
    try:
        return path.is_file() and path.stat().st_size > 1024 and path.open("rb").read(4) in MACHO_MAGICS
    except OSError:
        return False


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def snapshot_data(bundle: Path) -> dict[str, str]:
    snap: dict[str, str] = {}
    for sub in ("config", "media"):
        root = bundle / sub
        if not root.exists():
            continue
        for p in sorted(root.rglob("*")):
            if not p.is_file() or p.is_symlink():
                continue
            if p.name in {".DS_Store", ".party-config.lock", ".revision"} or p.name.endswith(".lock"):
                continue
            snap[str(p.relative_to(bundle))] = sha256(p)
    return snap


def copy_tree_filtered(src: Path, dst: Path) -> int:
    count = 0
    for item in sorted(src.rglob("*")):
        rel = item.relative_to(src)
        if item.is_symlink():
            continue
        if item.name == ".DS_Store" or item.name == ".party-config.lock" or item.name.endswith(".lock"):
            continue
        target = dst / rel
        if item.is_dir():
            target.mkdir(parents=True, exist_ok=True)
        elif item.is_file():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, target)
            count += 1
    return count


def normalize_script_bytes(name: str, raw: bytes) -> bytes:
    # Strip BOM first for LF/CRLF normalization; PS1 gets BOM back afterwards.
    if name.endswith(".ps1"):
        text = raw.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
        return b"\xef\xbb\xbf" + text.replace("\n", "\r\n").encode("utf-8")
    text = raw.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    return text.replace("\n", "\r\n").encode("utf-8")


def unique_destination(parent: Path, name: str) -> Path:
    candidate = parent / name
    seq = 1
    while candidate.exists():
        candidate = parent / f"{name}-{seq}"
        seq += 1
    return candidate


def main() -> int:
    parser = argparse.ArgumentParser(description="组装 Windows U 盘即用包（不修改源包数据）")
    parser.add_argument("--data-bundle", type=Path, default=Path.home() / "Desktop" / "NewYearParty_2027_Bundle")
    parser.add_argument("--runtime-dir", type=Path, default=REPO_ROOT / "target" / "windows-runtime")
    parser.add_argument("--mac-bin-dir", type=Path, default=REPO_ROOT / "target" / "debug")
    parser.add_argument("--output-parent", type=Path, default=Path.home() / "Desktop")
    parser.add_argument("--name", default="NewYearParty_2027_双平台大屏即用包")
    args = parser.parse_args()

    data_bundle = args.data_bundle.expanduser().resolve()
    runtime_dir = args.runtime_dir.expanduser().resolve()
    mac_bin_dir = args.mac_bin_dir.expanduser().resolve()
    output_parent = args.output_parent.expanduser().resolve()

    if not (data_bundle / "config").is_dir() or not (data_bundle / "media").is_dir():
        raise SystemExit(f"源数据包缺少 config/ 或 media/：{data_bundle}")

    hall_exe = runtime_dir / "newyear-party-hall.exe"
    if not is_pe_exe(hall_exe):
        raise SystemExit(f"未找到有效的 Windows PE 主程序（MZ 头校验失败）：{hall_exe}")

    before = snapshot_data(data_bundle)
    output_parent.mkdir(parents=True, exist_ok=True)
    dest = unique_destination(output_parent, args.name)
    dest.mkdir(parents=True)

    cfg_count = copy_tree_filtered(data_bundle / "config", dest / "config")
    media_count = copy_tree_filtered(data_bundle / "media", dest / "media")

    shutil.copy2(hall_exe, dest / "newyear-party-hall.exe")
    admin_exe = runtime_dir / "party-config-tool.exe"
    admin_copied = False
    if is_pe_exe(admin_exe):
        shutil.copy2(admin_exe, dest / "party-config-tool.exe")
        admin_copied = True

    wv2_src = runtime_dir / "MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
    wv2_copied = False
    if wv2_src.is_file() and wv2_src.stat().st_size > 1024 * 1024:
        shutil.copy2(wv2_src, dest / wv2_src.name)
        wv2_copied = True

    mac_hall_ok = False
    mac_admin_ok = False
    for name in ("newyear-party-hall", "party-config-tool"):
        src = mac_bin_dir / name
        if not is_macho_exe(src):
            raise SystemExit(f"未找到有效的 macOS 可执行文件（Mach-O 校验失败）：{src}")
        target = dest / name
        shutil.copy2(src, target)
        target.chmod(0o755)
        if name == "newyear-party-hall":
            mac_hall_ok = True
        else:
            mac_admin_ok = True

    (dest / "config" / ".portable-config").write_text("portable usb bundle\n", encoding="utf-8")
    (dest / "logs").mkdir(parents=True, exist_ok=True)

    for script_name in ("启动晚会大屏.bat", "start-hall.ps1", "启动Windows配置端.bat", "使用说明.txt"):
        raw = (SCRIPT_DIR / script_name).read_bytes()
        (dest / script_name).write_bytes(normalize_script_bytes(script_name, raw))
    for script_name in ("start-hall.sh", "启动Mac大屏.command", "启动Mac配置端.command"):
        src_script = SCRIPT_DIR / script_name
        if src_script.is_file():
            shutil.copy2(src_script, dest / script_name)
            (dest / script_name).chmod(0o755)

    after = snapshot_data(data_bundle)
    if before != after:
        raise SystemExit("安全检查失败：复制前后源数据包哈希发生变化，已停止（目标目录保留供排查，请手动确认）")

    manifest = {
        "source_bundle": str(data_bundle),
        "hall_exe_sha256": sha256(dest / "newyear-party-hall.exe"),
        "admin_exe_included": admin_copied,
        "mac_hall_included": mac_hall_ok,
        "mac_admin_included": mac_admin_ok,
        "webview2_installer_included": wv2_copied,
        "config_files_copied": cfg_count,
        "media_files_copied": media_count,
        "source_hashes_verified_unchanged": True,
    }
    (dest / "包内容校验清单.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({"bundle_dir": str(dest), **manifest}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
