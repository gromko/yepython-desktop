#!/usr/bin/env python3
"""Prepare the bundled CPython + offline wheelhouse for the current platform.

Used by GitHub Actions (.github/workflows/release.yml) before building.
On Linux the committed bundle (Debian CPython copy + wheels, incl. the
locally built pycairo wheel) is already correct, so we only verify it.
On Windows/macOS we fetch a python-build-standalone CPython 3.11 and
download platform wheels; p5-python is excluded there because pycairo
has no wheels and would need native cairo headers (it stays available
via the in-app online pip install button).
"""

import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "src-tauri" / "resources"
PYDIR = RES / "python"
WHEELS = RES / "wheels"
REQ = RES / "requirements.txt"

BASE_PACKAGES = [
    "numpy", "pandas", "matplotlib", "Pillow", "pygame", "xpgzero", "pgzhelper-rw",
    "requests", "beautifulsoup4", "scipy", "easygui", "simplegraphics-python",
    "robot-python",
]


def log(msg):
    print(f"[prepare-bundle] {msg}", flush=True)


def run(cmd):
    log("$ " + " ".join(str(c) for c in cmd))
    subprocess.run(cmd, check=True)


def pip_download(packages, no_deps=False):
    cmd = [
        sys.executable, "-m", "pip", "download",
        "--only-binary=:all:", "-d", str(WHEELS),
    ]
    if no_deps:
        cmd.append("--no-deps")
    cmd += packages
    run(cmd)


def pbs_asset():
    system = platform.system()
    machine = platform.machine().lower()
    if system == "Linux":
        suffix = "-x86_64-unknown-linux-gnu-install_only.tar.gz"
    elif system == "Darwin":
        arch = "aarch64" if machine in ("arm64", "aarch64") else "x86_64"
        suffix = f"-{arch}-apple-darwin-install_only.tar.gz"
    elif system == "Windows":
        suffix = "-x86_64-pc-windows-msvc-install_only.tar.gz"
    else:
        raise RuntimeError(f"unsupported platform: {system} {machine}")
    import time
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                "https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest",
                headers={"User-Agent": "yepython-ci"},
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.load(resp)
            for asset in data.get("assets", []):
                name = asset["name"]
                if name.startswith("cpython-3.11") and name.endswith(suffix):
                    return asset["browser_download_url"], name
            last_err = f"no matching asset for suffix {suffix}"
            break
        except Exception as e:  # rate limit / network — retry, then pinned fallback
            last_err = e
            log(f"GitHub API try {attempt + 1} failed: {e}")
            time.sleep(5 * (attempt + 1))
    rel, ver = "20261215", "3.11.18"
    name = f"cpython-{ver}+{rel}{suffix}"
    url = f"https://github.com/astral-sh/python-build-standalone/releases/download/{rel}/{name}"
    log(f"falling back to pinned PBS release: {url} (api error: {last_err})")
    return url, name


def fetch_pbs():
    url, name = pbs_asset()
    log(f"downloading {name} from {url}")
    tmp = RES / name
    urllib.request.urlretrieve(url, tmp)
    if PYDIR.exists():
        shutil.rmtree(PYDIR)
    if name.endswith(".tar.gz"):
        with tarfile.open(tmp, "r:gz") as tf:
            tf.extractall(RES)
    else:
        with zipfile.ZipFile(tmp) as zf:
            zf.extractall(RES)
    tmp.unlink(missing_ok=True)
    exe = None
    for cand in ("python.exe", "bin/python.exe", "Scripts/python.exe",
                 "bin/python3.11", "bin/python3", "bin/python"):
        if (PYDIR / cand).exists():
            exe = PYDIR / cand
            break
    if exe is None:
        raise RuntimeError(f"no python executable found under {PYDIR}")
    out = subprocess.run([str(exe), "-c", "import sys; print(sys.version)"], capture_output=True, text=True)
    log(f"bundled python: {out.stdout.strip()} {out.stderr.strip()}")
    tk = subprocess.run([str(exe), "-c", "import tkinter; print('tkinter ok')"], capture_output=True, text=True)
    log(f"tkinter check: {(tk.stdout or tk.stderr).strip()[:200]}")


# soname -> apt-пакет (Ubuntu 24.04), для підказок у логах CI
APT_HINTS = {
    "libblas.so.3": "libblas3",
    "liblapack.so.3": "liblapack3",
    "libgfortran.so.5": "libgfortran5",
    "libopenblas.so.0": "libopenblas0",
    "libnsl.so.2": "libnsl2",
    "libgdbm.so.6": "libgdbm6t64",
    "libgdbm_compat.so.4": "libgdbm-compat4t64",
    "libreadline.so.8": "libreadline8t64",
    "libsqlite3.so.0": "libsqlite3-0",
    "libtirpc.so.3": "libtirpc3t64",
    "libjack.so.0": "libjack-jackd2-0",
    "libportaudio.so.2": "libportaudio2",
    "libsndfile.so.1": "libsndfile1",
    "libasound.so.2": "libasound2t64",
    "libtk8.6.so": "libtk8.6",
    "libtcl8.6.so": "libtcl8.6",
}


def check_linux_libs(env):
    """Знайти ELF-файли в бандлі, чиї залежності не резолвляться (ldd).

    linuxdeploy падає з 'Could not find dependency: ...' саме на таких.
    Тут лише повідомляємо (з підказкою apt-пакета), щоб побачити ВСІ
    проблеми за один прогін, а не по одній на кожен запуск CI.
    """
    missing = {}
    for path in PYDIR.rglob("*"):
        try:
            if path.is_symlink() or not path.is_file():
                continue
            with open(path, "rb") as fh:
                if fh.read(4) != b"\x7fELF":
                    continue
        except OSError:
            continue
        res = subprocess.run(["ldd", str(path)], capture_output=True, text=True, env=env)
        for line in res.stdout.splitlines():
            if "not found" in line:
                lib = line.split("=>")[0].strip()
                missing.setdefault(lib, []).append(str(path.relative_to(ROOT)))
    if not missing:
        log("ldd check: all shared libraries of the Linux bundle resolve")
        return
    log("ldd check: UNRESOLVED shared libraries (linuxdeploy will fail on these):")
    for lib, users in sorted(missing.items()):
        hint = APT_HINTS.get(lib, "?")
        log(f"  {lib}  (apt: {hint}) <- {users[0]}" + (f" (+{len(users) - 1} more)" if len(users) > 1 else ""))
    log("add the apt packages to 'Install Linux dependencies' in release.yml, "
        "or remove the offending files from the bundle")


MAX_GLIBC = (2, 35)  # glibc ubuntu-22.04; AppImage не запуститься на системах зі старішою


def check_glibc():
    """Попередити, якщо закомічений Python-бандл вимагає новішого glibc, ніж MAX_GLIBC."""
    worst, worst_file = (0, 0), None
    for path in PYDIR.rglob("*"):
        try:
            if path.is_symlink() or not path.is_file():
                continue
            with open(path, "rb") as fh:
                if fh.read(4) != b"\x7fELF":
                    continue
        except OSError:
            continue
        res = subprocess.run(["objdump", "-T", str(path)], capture_output=True, text=True)
        for m in re.finditer(r"GLIBC_(\d+)\.(\d+)", res.stdout):
            ver = (int(m.group(1)), int(m.group(2)))
            if ver > worst:
                worst, worst_file = ver, path
    if worst_file is None:
        log("glibc check: no versioned glibc symbols found")
    elif worst > MAX_GLIBC:
        log(f"WARNING: bundle needs glibc {worst[0]}.{worst[1]} ({worst_file.relative_to(ROOT)}), "
            f"newer than {MAX_GLIBC[0]}.{MAX_GLIBC[1]}: the AppImage will not run on older distros. "
            "Rebuild the committed Python bundle on an older system (e.g. Debian 12 / Ubuntu 22.04).")
    else:
        log(f"glibc check: bundle needs at most glibc {worst[0]}.{worst[1]} (ok)")


def prepare_linux():
    exe = PYDIR / "bin" / "python3.11"
    if not exe.exists():
        raise RuntimeError("committed Linux python bundle missing")
    env = os.environ.copy()
    env["LD_LIBRARY_PATH"] = str(PYDIR / "lib")
    # Tcl/Tk 9 data is bundled; no system Tcl/Tk or libBLT needed.
    env["TCL_LIBRARY"] = str(PYDIR / "lib" / "tcl9.0")
    env["TK_LIBRARY"] = str(PYDIR / "lib" / "tk9.0")
    out = subprocess.run([str(exe), "-c", "import tkinter,sys; print(sys.version.split()[0], 'tkinter ok')"],
                         capture_output=True, text=True, env=env)
    log(f"linux bundle: {out.stdout.strip()} {out.stderr.strip()}")
    if out.returncode != 0:
        raise RuntimeError("bundled tkinter is broken")
    wheels = list(WHEELS.glob("*.whl")) if WHEELS.exists() else []
    if not any(w.name.startswith("pycairo-") and w.suffix == ".whl" for w in wheels):
        raise RuntimeError("built pycairo wheel missing in wheelhouse (see README)")
    log(f"linux wheelhouse kept as committed ({len(wheels)} wheels)")
    check_linux_libs(env)
    check_glibc()


def prepare_other():
    fetch_pbs()
    if WHEELS.exists():
        shutil.rmtree(WHEELS)
    WHEELS.mkdir(parents=True)
    pip_download(BASE_PACKAGES + ["pip", "setuptools", "wheel"])
    pip_download(["p5-python", "PyOpenGL"], no_deps=True)
    # pycairo has no wheels -> p5-python cannot install offline here; drop it
    # from the bundled requirements (still available via online pip button).
    lines = REQ.read_text(encoding="utf-8").splitlines() if REQ.exists() else []
    kept = [ln for ln in lines if ln.strip() != "p5-python"]
    REQ.write_text("\n".join(kept) + "\n", encoding="utf-8")
    log("offline requirements adjusted for this platform (p5-python excluded)")
    preinstall_packages()


def preinstall_packages():
    """Встановити пакети прямо в бандлений Python на етапі збірки.

    Тоді на машині користувача venv створюється порожнім (--system-site-packages)
    за секунди, а не ставить тисячі файлів numpy/scipy/pandas при першому запуску.
    Rust-код (create_venv_offline) шукає файл-маркер prebuilt.txt.
    """
    exe = None
    for cand in ("python.exe", "bin/python3.11", "bin/python3", "bin/python"):
        if (PYDIR / cand).exists():
            exe = PYDIR / cand
            break
    if exe is None:
        raise RuntimeError(f"no python executable found under {PYDIR}")
    run([str(exe), "-m", "pip", "install", "--no-index",
         "--find-links", str(WHEELS), "--no-warn-script-location",
         "-r", str(REQ)])
    (PYDIR / "prebuilt.txt").write_text("packages preinstalled at build time\n", encoding="utf-8")
    log("packages preinstalled into bundled python (prebuilt.txt written)")


def main():
    system = platform.system()
    log(f"platform: {system} {platform.machine()}")
    if system == "Linux":
        prepare_linux()
    else:
        prepare_other()
    log("done")


if __name__ == "__main__":
    main()
