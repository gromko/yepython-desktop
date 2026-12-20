// ЄPython desktop — Tauri backend.
//
// The HTML/JS frontend runs programs through a real CPython interpreter:
// each run (and the REPL, and each exam check) is a subprocess of
// runner.py (embedded below and written to a temp file at startup),
// communicating over JSON lines on stdin/stdout. GUI programs (tkinter,
// turtle, pygame, matplotlib plt.show()) open native OS windows because
// the subprocess inherits the desktop session environment.

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::Emitter;
use tauri::Manager;

const RUNNER_PY: &str = include_str!("../runner.py");
const GUI_PRELUDE: &str = include_str!("../gui_prelude.py");

const PROBE_SCRIPT: &str = r#"
import importlib, importlib.metadata, importlib.util, json, sys
MODULES = {
    "tkinter": None, "turtle": None, "sqlite3": None,
    "os": None, "csv": None, "json": None,
    "numpy": "numpy", "pandas": "pandas", "matplotlib": "matplotlib",
    "PIL": "Pillow", "pygame": "pygame", "requests": "requests",
    "bs4": "beautifulsoup4", "scipy": "scipy", "easygui": "easygui",
    "pgzrun": "xpgzero", "p5": "p5-python",
    "SimpleGraphics": "simplegraphics-python",
    "robot": "robot-python",
}
out = {}
for name, dist in MODULES.items():
    installed = importlib.util.find_spec(name) is not None
    if installed and name == "tkinter":
        try:
            import _tkinter  # noqa
            installed = True
        except Exception:
            installed = False
    version = None
    if installed:
        if dist:
            try:
                version = importlib.metadata.version(dist)
            except Exception:
                version = None
        if version is None:
            try:
                version = getattr(importlib.import_module(name), "__version__", None)
            except Exception:
                version = None
        if version is None and dist is None:
            version = "stdlib"
    out[name] = {"installed": bool(installed), "version": version}
print(json.dumps({
    "version": sys.version.split()[0],
    "executable": sys.executable,
    "modules": out,
}))
"#;

// --------------------------------------------------------------------- state

#[allow(dead_code)]
struct RunHandle {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    workdir: Arc<Mutex<Option<PathBuf>>>,
    done: Arc<Mutex<Option<Value>>>,
    finished: Arc<AtomicBool>,
}

struct ReplHandle {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    token: Arc<Mutex<Option<String>>>,
    done_id: Arc<Mutex<Option<u64>>>,
    finished: Arc<AtomicBool>,
}

struct RobotHandle {
    child: Child,
}

struct Inner {
    system_python: Option<PathBuf>,
    runner: PathBuf,
    resolved: Mutex<Option<PathBuf>>,
    ld_lib: Mutex<Option<PathBuf>>,
    env_lock: Mutex<()>,
    run: Mutex<Option<RunHandle>>,
    repl: Mutex<Option<ReplHandle>>,
    robot: Mutex<Option<RobotHandle>>,
    app_mode: String,
    counter: AtomicU64,
}

/// Читає режим застосунку з аргументів командного рядка (--mode=robot|exam).
fn parse_app_mode() -> String {
    for arg in std::env::args() {
        if let Some(mode) = arg.strip_prefix("--mode=") {
            return mode.to_string();
        }
    }
    String::new()
}

fn write_line(stdin: &Arc<Mutex<ChildStdin>>, value: &Value) -> Result<(), String> {
    let mut guard = stdin.lock().map_err(|e| e.to_string())?;
    let line = serde_json::to_string(value).map_err(|e| e.to_string())?;
    guard
        .write_all(line.as_bytes())
        .and_then(|_| guard.write_all(b"\n"))
        .and_then(|_| guard.flush())
        .map_err(|e| e.to_string())
}

fn ld_env_value(ld: &PathBuf) -> String {
    match std::env::var("LD_LIBRARY_PATH") {
        Ok(old) if !old.is_empty() => format!("{}:{}", ld.display(), old),
        _ => ld.display().to_string(),
    }
}

fn python_command(py: &PathBuf, ld_lib: Option<&PathBuf>) -> Command {
    let mut cmd = Command::new(py);
    // On Windows, prevent console window from appearing for Python subprocesses
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    // AppImageKit's AppRun exports PYTHONHOME=$APPDIR/usr/ and
    // PYTHONPATH=$APPDIR/usr/share/pyshared/:%PATH%. Those variables break
    // both our bundled interpreter and any venv/system Python launched from
    // inside the AppImage ("No module named 'encodings'"). Drop them for all
    // Python children; create_venv_offline() sets PYTHONHOME explicitly when
    // it actually needs it. Set YEPYTHON_KEEP_PYTHON_ENV=1 to opt out.
    if std::env::var_os("YEPYTHON_KEEP_PYTHON_ENV").is_none() {
        cmd.env_remove("PYTHONHOME")
            .env_remove("PYTHONPATH")
            .env_remove("PYTHONEXECUTABLE")
            .env_remove("PYTHONSTARTUP");
    }
    if let Some(ld) = ld_lib {
        cmd.env("LD_LIBRARY_PATH", ld_env_value(ld));
        // Bundled Tcl/Tk 9 data lives next to libtcl9.0.so. Setting these keeps
        // tkinter working without relying on system Tcl/Tk (or libBLT).
        let tcl = ld.join("tcl9.0");
        let tk = ld.join("tk9.0");
        if tcl.is_dir() {
            cmd.env("TCL_LIBRARY", tcl);
        }
        if tk.is_dir() {
            cmd.env("TK_LIBRARY", tk);
        }
    }
    cmd
}

fn ld_lib_of(inner: &Inner) -> Option<PathBuf> {
    inner.ld_lib.lock().ok().and_then(|g| g.clone())
}

fn spawn_agent(
    python: &PathBuf,
    runner: &PathBuf,
    mode: &str,
    ld_lib: Option<&PathBuf>,
) -> Result<Child, String> {
    python_command(python, ld_lib)
        .arg(runner)
        .arg(mode)
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Не вдалося запустити Python ({mode}): {e}"))
}

fn candidate_bases(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    if let Ok(rd) = app.path().resource_dir() {
        v.push(rd);
    }
    v.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources"));
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            v.push(dir.join("../resources"));
            v.push(dir.join("../../resources"));
            v.push(dir.join("resources"));
            v.push(dir.to_path_buf());
        }
    }
    v
}

fn find_bundled(app: &tauri::AppHandle) -> Option<(PathBuf, PathBuf)> {
    const EXE_CANDIDATES: &[&str] = &[
        "python/bin/python3.11",
        "python/bin/python3",
        "python/bin/python",
        "python/python.exe",
        "python/bin/python.exe",
    ];
    for base in candidate_bases(app) {
        for rel in EXE_CANDIDATES {
            let exe = base.join(rel);
            if is_executable(&exe) {
                return Some((exe, base.join("python")));
            }
        }
    }
    None
}

fn find_wheels(app: &tauri::AppHandle) -> Option<PathBuf> {
    for base in candidate_bases(app) {
        let p = base.join("wheels");
        if p.is_dir() {
            return Some(p);
        }
    }
    None
}

fn find_requirements(app: &tauri::AppHandle) -> Option<PathBuf> {
    for base in candidate_bases(app) {
        let p = base.join("requirements.txt");
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

fn append_log(path: &PathBuf, text: &str) {
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = f.write_all(text.as_bytes());
    }
}

fn run_logged(cmd: &mut Command, log: &PathBuf, what: &str) -> Result<String, String> {
    let out = cmd.output().map_err(|e| format!("{what}: {e}"))?;
    let text = format!(
        "$ {what}\n{}{}\n",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    append_log(log, &text);
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    } else {
        Err(format!(
            "{what} завершилась з кодом {:?}; лог: {}",
            out.status.code(),
            log.display()
        ))
    }
}

const BUNDLED_PACKAGES: &[&str] = &[
    "numpy", "pandas", "matplotlib", "Pillow", "pygame", "xpgzero", "pgzhelper-rw", "requests",
    "beautifulsoup4", "scipy", "easygui", "simplegraphics-python", "p5-python", "robot-python",
];

fn create_venv_offline(
    bundled_py: &PathBuf,
    base: &PathBuf,
    venv_dir: &PathBuf,
    wheels: &PathBuf,
    requirements: Option<&PathBuf>,
    log: &PathBuf,
    app: Option<&tauri::AppHandle>,
) -> Result<(), String> {
    let emit_progress = |stage: &str, detail: &str| {
        if let Some(app) = app {
            let _ = app.emit("setup-progress", json!({
                "stage": stage,
                "detail": detail,
            }));
        }
    };
    let ld = base.join("lib");
    let _ = std::fs::remove_dir_all(venv_dir);
    // Швидка гілка: пакети вже встановлені в бандл на етапі збірки
    // (scripts/prepare-bundle.py пише prebuilt.txt). Тоді venv потрібен лише
    // для користувацьких пакетів, тому створюємо його майже порожнім і
    // з --system-site-packages: він бачить пакети та pip з бандла.
    if base.join("prebuilt.txt").exists() {
        emit_progress("venv_create", "Створення середовища...");
        let mut c = python_command(bundled_py, Some(&ld));
        c.env("PYTHONHOME", base)
            .arg("-m")
            .arg("venv")
            .arg("--system-site-packages")
            .arg("--without-pip")
            .arg(venv_dir);
        run_logged(&mut c, log, "venv create (prebuilt)")?;
        emit_progress("done", "Налаштування завершено!");
        return Ok(());
    }
    // 1) venv без pip (у bundled-інтерпретатора Debian немає ensurepip-wheel)
    emit_progress("venv_create", "Створення віртуального середовища...");
    let mut c = python_command(bundled_py, Some(&ld));
    c.env("PYTHONHOME", base)
        .arg("-m")
        .arg("venv")
        .arg("--without-pip")
        .arg(venv_dir);
    run_logged(&mut c, log, "venv create")?;
    #[cfg(unix)]
    let venv_py = venv_dir.join("bin").join("python");
    #[cfg(not(unix))]
    let venv_py = venv_dir.join("Scripts").join("python.exe");
    // 2) pip bootstrap: розпакувати pip-wheel у site-packages venv
    emit_progress("pip_bootstrap", "Налаштування pip...");
    let pip_wheel = std::fs::read_dir(wheels)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .find(|p| {
            p.file_name()
                .map(|n| n.to_string_lossy().starts_with("pip-"))
                .unwrap_or(false)
        })
        .ok_or("pip wheel не знайдено у wheelhouse")?;
    let mut c = python_command(&venv_py, Some(&ld));
    c.arg("-c").arg("import sysconfig; print(sysconfig.get_paths()['purelib'])");
    let purelib = run_logged(&mut c, log, "venv purelib")?.trim().to_string();
    let mut c = python_command(&venv_py, Some(&ld));
    c.arg("-c")
        .arg("import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])")
        .arg(&pip_wheel)
        .arg(&purelib);
    run_logged(&mut c, log, "pip bootstrap")?;
    // 3) setuptools+wheel, потім офлайн-вимоги (без мережі)
    emit_progress("bootstrap_packages", "Встановлення базових пакетів...");
    let mut c = python_command(&venv_py, Some(&ld));
    c.arg("-m")
        .arg("pip")
        .arg("install")
        .arg("--no-cache-dir")
        .arg("--no-index")
        .arg("--find-links")
        .arg(wheels)
        .arg("setuptools")
        .arg("wheel");
    run_logged(&mut c, log, "offline bootstrap packages")?;
    emit_progress("requirements_install", "Встановлення бібліотек (це може зайняти кілька хвилин)...");
    let mut c = python_command(&venv_py, Some(&ld));
    c.arg("-m")
        .arg("pip")
        .arg("install")
        .arg("--no-cache-dir")
        .arg("--no-index")
        .arg("--find-links")
        .arg(wheels)
        .arg("--no-build-isolation");
    match requirements {
        Some(req) => {
            c.arg("-r").arg(req);
        }
        None => {
            c.args(BUNDLED_PACKAGES);
        }
    }
    run_logged(&mut c, log, "offline requirements install")?;
    emit_progress("done", "Налаштування завершено!");
    Ok(())
}

impl Inner {
    fn cached_python(&self) -> Option<PathBuf> {
        self.resolved.lock().ok().and_then(|g| g.clone())
    }

    fn cache_python(&self, p: PathBuf) {
        if let Ok(mut g) = self.resolved.lock() {
            *g = Some(p);
        }
    }

    fn ensure_python(&self, app: &tauri::AppHandle) -> Result<PathBuf, String> {
        if let Some(p) = self.cached_python() {
            return Ok(p);
        }
        // явне перевизначення користувача — напряму, без venv
        if let Ok(v) = std::env::var("YEPYTHON_PYTHON") {
            let p = PathBuf::from(v.trim());
            if is_executable(&p) {
                self.cache_python(p.clone());
                return Ok(p);
            }
        }
        // try_lock замість lock: якщо фонове налаштування venv уже триває,
        // не блокуємо виклик — одразу повертаємо системний Python як фолбек,
        // щоб UI не зависав на кілька хвилин під час першого запуску.
        let _lock = match self.env_lock.try_lock() {
            Ok(guard) => guard,
            Err(_) => {
                // Налаштування вже триває в іншому потоці — фолбек на системний Python
                if let Some(p) = self.system_python.clone().or_else(find_python) {
                    return Ok(p);
                }
                return Err("Python setup is in progress, please wait...".to_string());
            }
        };
        if let Some(p) = self.cached_python() {
            return Ok(p);
        }
        let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let _ = std::fs::create_dir_all(&data_dir);
        let venv_dir = data_dir.join("venv");
        #[cfg(unix)]
        let venv_py = venv_dir.join("bin").join("python");
        #[cfg(not(unix))]
        let venv_py = venv_dir.join("Scripts").join("python.exe");
        let marker = venv_dir.join(".yepython-ready");
        if venv_py.exists() && marker.exists() {
            if let Some((_, base)) = find_bundled(app) {
                if let Ok(mut g) = self.ld_lib.lock() {
                    *g = Some(base.join("lib"));
                }
            }
            self.cache_python(venv_py.clone());
            return Ok(venv_py);
        }
        let log = data_dir.join("env-setup.log");
        if let Some((bundled_py, base)) = find_bundled(app) {
            if let Ok(mut g) = self.ld_lib.lock() {
                *g = Some(base.join("lib"));
            }
            if let Some(wheels) = find_wheels(app) {
                let req = find_requirements(app);
                match create_venv_offline(
                    &bundled_py, &base, &venv_dir, &wheels, req.as_ref(), &log, Some(app),
                ) {
                    Ok(()) => {
                        let _ = std::fs::write(&marker, "ok\n");
                        self.cache_python(venv_py.clone());
                        return Ok(venv_py);
                    }
                    Err(e) => append_log(&log, &format!("venv/offline setup failed: {e}\n")),
                }
            }
        }
        // фолбек: системний python
        if let Some(p) = self.system_python.clone().or_else(find_python) {
            self.cache_python(p.clone());
            return Ok(p);
        }
        Err("Python (CPython) не знайдено: немає бандла, venv і системного python3.".to_string())
    }
}

async fn resolve_python(app: &tauri::AppHandle, inner: &Arc<Inner>) -> Result<PathBuf, String> {
    if let Some(p) = inner.cached_python() {
        return Ok(p);
    }
    let app2 = app.clone();
    let inner2 = inner.clone();
    tauri::async_runtime::spawn_blocking(move || inner2.ensure_python(&app2))
        .await
        .map_err(|e| e.to_string())?
}

fn kill_and_wait(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

fn cleanup_workdir(slot: &Arc<Mutex<Option<PathBuf>>>) {
    if let Ok(mut guard) = slot.lock() {
        if let Some(path) = guard.take() {
            let _ = std::fs::remove_dir_all(path);
        }
    }
}

fn stop_run_inner(inner: &Inner) {
    let mut guard = match inner.run.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    if let Some(mut handle) = guard.take() {
        kill_and_wait(&mut handle.child);
        cleanup_workdir(&handle.workdir);
    }
}

/// Закрити вікно Робота, якщо воно відкрите (перед запуском програми).
fn close_robot_inner(inner: &Inner) {
    if let Ok(mut guard) = inner.robot.lock() {
        if let Some(mut handle) = guard.take() {
            let _ = handle.child.kill();
            let _ = handle.child.wait();
        }
    }
}

// ------------------------------------------------------------------ commands

#[derive(Serialize)]
pub struct RunResult {
    pub code: i64,
    pub files: HashMap<String, String>,
    pub assets: HashMap<String, String>,
    pub deleted: Vec<String>,
}

#[tauri::command]
async fn run_python(
    app: tauri::AppHandle,
    files: HashMap<String, String>,
    assets: HashMap<String, String>,
    entry: String,
    mode: String,
    anim_delay_ms: u64,
    breakpoints: HashMap<String, Vec<u64>>,
    event_token: String,
) -> Result<RunResult, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    stop_run_inner(&inner);
    close_robot_inner(&inner);

    let python = resolve_python(&app, &inner).await?;
    let mut child = spawn_agent(&python, &inner.runner, "run", ld_lib_of(&inner).as_ref())?;
    let stdin = Arc::new(Mutex::new(
        child.stdin.take().ok_or("немає stdin у агента")?,
    ));
    let stdout = child.stdout.take().ok_or("немає stdout у агента")?;
    let stderr = child.stderr.take().ok_or("немає stderr у агента")?;

    let workdir: Arc<Mutex<Option<PathBuf>>> = Arc::new(Mutex::new(None));
    let done: Arc<Mutex<Option<Value>>> = Arc::new(Mutex::new(None));
    let finished = Arc::new(AtomicBool::new(false));

    {
        let workdir2 = workdir.clone();
        let done2 = done.clone();
        let finished2 = finished.clone();
        let app_out = app.clone();
        let token_out = event_token.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines() {
                let line = match line {
                    Ok(l) => l,
                    Err(_) => break,
                };
                if line.trim().is_empty() {
                    continue;
                }
                let value: Value = match serde_json::from_str(&line) {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                match value.get("t").and_then(|v| v.as_str()) {
                    Some("workdir") => {
                        if let Some(p) = value.get("path").and_then(|v| v.as_str()) {
                            if let Ok(mut g) = workdir2.lock() {
                                *g = Some(PathBuf::from(p));
                            }
                        }
                    }
                    Some("done") => {
                        if let Ok(mut g) = done2.lock() {
                            *g = Some(value.clone());
                        }
                    }
                    _ => {}
                }
                let _ = app_out.emit("py-event", json!({"token": token_out, "evt": value}));
            }
            finished2.store(true, Ordering::SeqCst);
        });
    }
    {
        let app_err = app.clone();
        let token_err = event_token.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines() {
                if let Ok(line) = line {
                    let _ = app_err.emit("py-event", json!({"token": token_err, "evt": {"t": "out", "s": "stderr", "d": line + "\n"}}));
                }
            }
        });
    }

    write_line(
        &stdin,
        &json!({
            "t": "run",
            "files": files,
            "assets": assets,
            "entry": entry,
            "mode": mode,
            "anim_delay_ms": anim_delay_ms,
            "breakpoints": breakpoints,
        }),
    )?;

    {
        let mut guard = inner.run.lock().map_err(|e| e.to_string())?;
        *guard = Some(RunHandle {
            child,
            stdin: stdin.clone(),
            workdir: workdir.clone(),
            done: done.clone(),
            finished: finished.clone(),
        });
    }

    tauri::async_runtime::spawn_blocking(move || {
        let deadline = Instant::now() + Duration::from_secs(24 * 3600);
        while !finished.load(Ordering::SeqCst) && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(25));
        }
        let done_value = done.lock().ok().and_then(|g| g.clone());
        // Reap the child and clean the temp workdir if still registered.
        if let Ok(mut guard) = inner.run.lock() {
            if let Some(mut handle) = guard.take() {
                let _ = handle.child.wait();
                cleanup_workdir(&handle.workdir);
            }
        }
        match done_value {
            Some(v) => Ok(RunResult {
                code: v.get("code").and_then(|c| c.as_i64()).unwrap_or(-1),
                files: serde_json::from_value(v.get("files").cloned().unwrap_or(json!({})))
                    .unwrap_or_default(),
                assets: serde_json::from_value(v.get("assets").cloned().unwrap_or(json!({})))
                    .unwrap_or_default(),
                deleted: serde_json::from_value(
                    v.get("deleted").cloned().unwrap_or(json!([])),
                )
                .unwrap_or_default(),
            }),
            None => Ok(RunResult {
                code: -1,
                files: HashMap::new(),
                assets: HashMap::new(),
                deleted: Vec::new(),
            }),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn python_stdin(app: tauri::AppHandle, text: String) -> Result<bool, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    let value = json!({"t": "stdin", "d": text});
    if let Ok(guard) = inner.run.lock() {
        if let Some(handle) = guard.as_ref() {
            if !handle.finished.load(Ordering::SeqCst) {
                return write_line(&handle.stdin, &value).map(|_| true);
            }
        }
    }
    if let Ok(guard) = inner.repl.lock() {
        if let Some(handle) = guard.as_ref() {
            if !handle.finished.load(Ordering::SeqCst) {
                return write_line(&handle.stdin, &value).map(|_| true);
            }
        }
    }
    Ok(false)
}

#[tauri::command]
fn python_continue(app: tauri::AppHandle) -> Result<bool, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    if let Ok(guard) = inner.run.lock() {
        if let Some(handle) = guard.as_ref() {
            return write_line(&handle.stdin, &json!({"t": "continue"})).map(|_| true);
        }
    }
    Ok(false)
}

#[tauri::command]
fn stop_python(app: tauri::AppHandle) {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    stop_run_inner(&inner);
}

/// Повертає режим застосунку з аргументів командного рядка (--mode=robot|exam).
/// Пустий рядок означає звичайний режим.
#[tauri::command]
fn get_app_mode(app: tauri::AppHandle) -> String {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    inner.app_mode.clone()
}

/// Перемкнути вікно Робота (robot-python): якщо відкрите — закрити, інакше — відкрити.
/// Повертає true, якщо вікно відкрите після натискання, false — якщо закрите.
/// Вивід процесу Робота (stdout/stderr) пересилається у фронтенд через події "py-event".
#[tauri::command]
async fn show_robot(app: tauri::AppHandle, event_token: String) -> Result<bool, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();

    // Перевіряємо, чи процес Робота вже запущено
    {
        let mut guard = inner.robot.lock().map_err(|e| e.to_string())?;
        if let Some(handle) = guard.as_mut() {
            // Перевіряємо, чи процес ще живий
            match handle.child.try_wait() {
                Ok(Some(_status)) => {
                    // Процес завершився — очищаємо
                    *guard = None;
                }
                Ok(None) => {
                    // Процес досі працює — закриваємо його
                    let _ = handle.child.kill();
                    let _ = handle.child.wait();
                    *guard = None;
                    return Ok(false); // вікно закрито
                }
                Err(_) => {
                    *guard = None;
                }
            }
        }
    }

    // Процеса немає — відкриваємо вікно Робота
    let python = resolve_python(&app, &inner).await?;
    let ld_lib = inner.ld_lib.lock().ok().and_then(|g| g.clone());

    // Створюємо тимчасовий скрипт для запуску Robota
    let tmp_dir = std::env::temp_dir().join("yepython-robot");
    let _ = std::fs::create_dir_all(&tmp_dir);
    let script_path = tmp_dir.join("robot_launcher.py");
    let script_content = "import robot\n";
    if std::fs::write(&script_path, script_content).is_err() {
        return Err("Не вдалося створити скрипт Робота".to_string());
    }

    // Запускаємо Python з piped stdout/stderr для захоплення виводу
    let mut cmd = python_command(&python, ld_lib.as_ref());
    cmd.arg(&script_path)
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn()
        .map_err(|e| format!("Не вдалося запустити Робота: {e}"))?;

    // Захоплюємо stdout і stderr для пересилання у фронтенд
    if let Some(stdout) = child.stdout.take() {
        let app_out = app.clone();
        let token = event_token.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines() {
                if let Ok(line) = line {
                    let _ = app_out.emit("py-event", json!({
                        "token": token,
                        "evt": {"t": "out", "s": "stdout", "d": line + "\n"}
                    }));
                }
            }
        });
    }
    if let Some(stderr) = child.stderr.take() {
        let app_err = app.clone();
        let token = event_token.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines() {
                if let Ok(line) = line {
                    let _ = app_err.emit("py-event", json!({
                        "token": token,
                        "evt": {"t": "out", "s": "stderr", "d": line + "\n"}
                    }));
                }
            }
        });
    }

    // Зберігаємо процес для подальшого закриття
    {
        let mut guard = inner.robot.lock().map_err(|e| e.to_string())?;
        *guard = Some(RobotHandle { child });
    }

    Ok(true) // вікно відкрите
}

#[tauri::command]
async fn repl_eval(
    app: tauri::AppHandle,
    code: String,
    event_token: String,
) -> Result<Value, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    let python = resolve_python(&app, &inner).await?;

    let need_spawn = {
        let guard = inner.repl.lock().map_err(|e| e.to_string())?;
        match guard.as_ref() {
            Some(h) => h.finished.load(Ordering::SeqCst),
            None => true,
        }
    };
    if need_spawn {
        if let Ok(mut guard) = inner.repl.lock() {
            if let Some(mut old) = guard.take() {
                kill_and_wait(&mut old.child);
            }
        }
        let mut child = spawn_agent(&python, &inner.runner, "repl", ld_lib_of(&inner).as_ref())?;
        let stdin = Arc::new(Mutex::new(
            child.stdin.take().ok_or("немає stdin у агента")?,
        ));
        let stdout = child.stdout.take().ok_or("немає stdout у агента")?;
        let stderr = child.stderr.take().ok_or("немає stderr у агента")?;
        let token_slot: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        let done_id: Arc<Mutex<Option<u64>>> = Arc::new(Mutex::new(None));
        let finished = Arc::new(AtomicBool::new(false));
        {
            let token2 = token_slot.clone();
            let app2 = app.clone();
            let done_id2 = done_id.clone();
            let finished2 = finished.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines() {
                    let line = match line {
                        Ok(l) => l,
                        Err(_) => break,
                    };
                    if line.trim().is_empty() {
                        continue;
                    }
                    let value: Value = match serde_json::from_str(&line) {
                        Ok(v) => v,
                        Err(_) => continue,
                    };
                    if value.get("t").and_then(|v| v.as_str()) == Some("repl_done") {
                        let id = value.get("id").and_then(|v| v.as_u64());
                        if let Ok(mut g) = done_id2.lock() {
                            *g = id;
                        }
                        if let Ok(mut g) = token2.lock() {
                            *g = None;
                        }
                    } else if let Ok(g) = token2.lock() {
                        if let Some(tok) = g.as_ref() {
                            let _ = app2.emit("py-event", json!({"token": tok, "evt": value}));
                        }
                    }
                }
                finished2.store(true, Ordering::SeqCst);
            });
        }
        {
            let token3 = token_slot.clone();
            let app3 = app.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines() {
                    if let Ok(line) = line {
                        if let Ok(g) = token3.lock() {
                            if let Some(tok) = g.as_ref() {
                                let _ = app3.emit("py-event", json!({"token": tok, "evt": {"t": "out", "s": "stderr", "d": line + "\n"}}));
                            }
                        }
                    }
                }
            });
        }
        let mut guard = inner.repl.lock().map_err(|e| e.to_string())?;
        *guard = Some(ReplHandle {
            child,
            stdin,
            token: token_slot,
            done_id,
            finished,
        });
    }

    let id = inner.counter.fetch_add(1, Ordering::SeqCst) + 1;
    let (stdin, done_id, finished, token_slot2) = {
        let guard = inner.repl.lock().map_err(|e| e.to_string())?;
        let handle = guard.as_ref().ok_or("REPL агент недоступний")?;
        if let Ok(mut g) = handle.done_id.lock() {
            *g = None;
        }
        if let Ok(mut g) = handle.token.lock() {
            *g = Some(event_token.clone());
        }
        (
            handle.stdin.clone(),
            handle.done_id.clone(),
            handle.finished.clone(),
            handle.token.clone(),
        )
    };
    write_line(&stdin, &json!({"t": "eval", "id": id, "code": code}))?;

    tauri::async_runtime::spawn_blocking(move || {
        let deadline = Instant::now() + Duration::from_secs(180);
        loop {
            if let Ok(g) = done_id.lock() {
                if *g == Some(id) {
                    return Ok::<Value, String>(json!({"ok": true}));
                }
            }
            if finished.load(Ordering::SeqCst) {
                return Err("REPL агент завершився".to_string());
            }
            if Instant::now() >= deadline {
                if let Ok(mut g) = token_slot2.lock() {
                    *g = None;
                }
                return Err("REPL: перевищено час очікування (180 с)".to_string());
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn repl_reset(app: tauri::AppHandle) {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    {
        let mut guard = inner.repl.lock().ok();
        if let Some(mut guard) = guard.take() {
            if let Some(mut handle) = guard.take() {
                kill_and_wait(&mut handle.child);
            }
        }
    };
}

#[tauri::command]
async fn python_info(app: tauri::AppHandle) -> Result<Value, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    let python = match resolve_python(&app, &inner).await {
        Ok(p) => p,
        Err(_) => {
            return Ok(json!({
                "found": false,
                "version": null,
                "executable": null,
                "modules": {},
            }))
        }
    };
    let ld_lib = ld_lib_of(&inner);
    tauri::async_runtime::spawn_blocking(move || {
        let mut child = python_command(&python, ld_lib.as_ref())
            .arg("-c")
            .arg(PROBE_SCRIPT)
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        let deadline = Instant::now() + Duration::from_secs(20);
        let output = loop {
            match child.try_wait() {
                Ok(Some(_status)) => {
                    let mut buf = String::new();
                    if let Some(mut out) = child.stdout.take() {
                        let _ = out.read_to_string(&mut buf);
                    }
                    break buf;
                }
                Ok(None) => {
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        return Err("Python probe timeout".to_string());
                    }
                    std::thread::sleep(Duration::from_millis(50));
                }
                Err(e) => return Err(e.to_string()),
            }
        };
        let last = output
            .lines()
            .filter(|l| !l.trim().is_empty())
            .last()
            .ok_or("порожня відповідь Python")?;
        let mut value: Value = serde_json::from_str(last).map_err(|e| e.to_string())?;
        value["found"] = json!(true);
        Ok::<Value, String>(value)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn valid_package_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-+~,=<>![] ".contains(c))
}

#[tauri::command]
async fn pip_install(
    app: tauri::AppHandle,
    packages: Vec<String>,
    event_token: String,
) -> Result<Value, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    let python = resolve_python(&app, &inner).await?;
    let ld_lib = ld_lib_of(&inner);
    for pkg in &packages {
        if !valid_package_name(pkg) {
            return Err(format!("Некоректна назва пакета: {pkg}"));
        }
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = python_command(&python, ld_lib.as_ref());
        cmd.arg("-m")
            .arg("pip")
            .arg("install")
            .arg("--disable-pip-version-check")
            .args(&packages)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| e.to_string())?;
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let send_out = |app: &tauri::AppHandle, tok: &str, stream: &str, text: String| {
            let _ = app.emit("py-event", json!({"token": tok, "evt": {"t": "out", "s": stream, "d": text}}));
        };
        let mut threads = Vec::new();
        if let Some(out) = stdout {
            let app_pipe = app.clone();
            let tok_pipe = event_token.clone();
            threads.push(std::thread::spawn(move || {
                let reader = BufReader::new(out);
                for line in reader.lines() {
                    if let Ok(line) = line {
                        send_out(&app_pipe, &tok_pipe, "stdout", line + "\n");
                    }
                }
            }));
        }
        if let Some(out) = stderr {
            let app_pipe = app.clone();
            let tok_pipe = event_token.clone();
            threads.push(std::thread::spawn(move || {
                let reader = BufReader::new(out);
                for line in reader.lines() {
                    if let Ok(line) = line {
                        send_out(&app_pipe, &tok_pipe, "stderr", line + "\n");
                    }
                }
            }));
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        for t in threads {
            let _ = t.join();
        }
        let code = status.code().unwrap_or(-1);
        Ok::<Value, String>(json!({"ok": status.success(), "code": code}))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn check_python(app: tauri::AppHandle, mut request: Value) -> Result<Value, String> {
    let inner = app.state::<Arc<Inner>>().inner().clone();
    let python = resolve_python(&app, &inner).await?;
    let ld_lib = ld_lib_of(&inner);
    let runner = inner.runner.clone();
    if request.get("kind").and_then(|v| v.as_str()) == Some("gui")
        && request.get("prelude").is_none()
    {
        request["prelude"] = json!(GUI_PRELUDE);
    }
    let timeout_sec = request
        .get("timeout")
        .and_then(|v| v.as_f64())
        .unwrap_or(20.0);
    tauri::async_runtime::spawn_blocking(move || {
        let mut child = spawn_agent(&python, &runner, "check", ld_lib.as_ref())?;
        let mut stdin = child.stdin.take().ok_or("немає stdin у агента")?;
        let stdout = child.stdout.take().ok_or("немає stdout у агента")?;
        let line = serde_json::to_string(&request).map_err(|e| e.to_string())?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.write_all(b"\n"))
            .and_then(|_| stdin.flush())
            .map_err(|e| e.to_string())?;
        drop(stdin);

        let (tx, rx) = std::sync::mpsc::channel::<String>();
        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for l in reader.lines() {
                match l {
                    Ok(l) => {
                        if tx.send(l).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        });
        let deadline =
            Instant::now() + Duration::from_secs((timeout_sec + 20.0) as u64);
        loop {
            if Instant::now() >= deadline {
                let _ = child.kill();
                let _ = child.wait();
                return Ok(json!({"error": "check timeout"}));
            }
            match rx.recv_timeout(Duration::from_millis(100)) {
                Ok(line) => {
                    if let Ok(value) = serde_json::from_str::<Value>(&line) {
                        if value.get("t").and_then(|v| v.as_str()) == Some("result") {
                            let _ = child.wait();
                            return Ok(value.get("result").cloned().unwrap_or(json!({})));
                        }
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                    let _ = child.wait();
                    return Ok(json!({"error": "checker agent finished without result"}));
                }
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

// --------------------------------------------------------------------- files

#[derive(Serialize)]
pub struct OpenFile {
    pub name: String,
    pub text: Option<String>,
    #[serde(rename = "dataUrl")]
    pub data_url: Option<String>,
    pub base64: String,
}

#[tauri::command]
async fn save_text_file(default_name: String, content: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = rfd::FileDialog::new()
            .set_title("Зберегти файл")
            .set_file_name(&default_name)
            .save_file();
        match picked {
            Some(path) => {
                std::fs::write(&path, content).map_err(|e| e.to_string())?;
                Ok(Some(path.to_string_lossy().to_string()))
            }
            None => Ok(None),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_binary_file(default_name: String, base64_data: String) -> Result<Option<String>, String> {
    let bytes = B64.decode(base64_data.as_bytes()).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let picked = rfd::FileDialog::new()
            .set_title("Зберегти файл")
            .set_file_name(&default_name)
            .save_file();
        match picked {
            Some(path) => {
                std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
                Ok(Some(path.to_string_lossy().to_string()))
            }
            None => Ok(None),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn mime_for(name: &str) -> Option<&'static str> {
    let lower = name.to_lowercase();
    if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".gif") {
        Some("image/gif")
    } else if lower.ends_with(".bmp") {
        Some("image/bmp")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else {
        None
    }
}

#[tauri::command]
async fn open_files(multiple: bool) -> Result<Vec<OpenFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = rfd::FileDialog::new().set_title("Відкрити файл(и)");
        let handles: Vec<PathBuf> = if multiple {
            dialog.pick_files().unwrap_or_default()
        } else {
            dialog.pick_file().into_iter().collect()
        };
        let mut out = Vec::new();
        for path in &handles {
            let name = path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            let bytes = match std::fs::read(path.as_path()) {
                Ok(b) => b,
                Err(_) => continue,
            };
            if bytes.len() > 32 * 1024 * 1024 {
                continue;
            }
            let text = if bytes.len() <= 8 * 1024 * 1024 {
                String::from_utf8(bytes.clone()).ok()
            } else {
                None
            };
            let data_url = mime_for(&name)
                .map(|mime| format!("data:{};base64,{}", mime, B64.encode(&bytes)));
            out.push(OpenFile {
                name,
                text,
                data_url,
                base64: B64.encode(&bytes),
            });
        }
        Ok::<Vec<OpenFile>, String>(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ------------------------------------------------------------------ python

fn is_executable(path: &PathBuf) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = std::fs::metadata(path) {
            return meta.permissions().mode() & 0o111 != 0;
        }
        false
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

fn find_python() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(env_py) = std::env::var("YEPYTHON_PYTHON") {
        if !env_py.trim().is_empty() {
            candidates.push(PathBuf::from(env_py.trim()));
        }
    }
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            candidates.push(dir.join("python3"));
            candidates.push(dir.join("python"));
        }
    }
    candidates.push(PathBuf::from("/usr/bin/python3"));
    candidates.push(PathBuf::from("/usr/local/bin/python3"));

    for candidate in candidates {
        if !is_executable(&candidate) {
            continue;
        }
        let ok = python_command(&candidate, None)
            .arg("--version")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if ok {
            return Some(candidate);
        }
    }
    None
}

fn write_if_changed(path: &PathBuf, content: &str) {
    let needs_write = match std::fs::read_to_string(path) {
        Ok(existing) => existing != content,
        Err(_) => true,
    };
    if needs_write {
        let _ = std::fs::write(path, content);
    }
}

fn prepare_runner() -> PathBuf {
    let dir = std::env::temp_dir().join("yepython-runner");
    let _ = std::fs::create_dir_all(&dir);
    // Remove stale local bridge modules from older versions. They shadow
    // real PyPI packages (robot-python provides import name "robot").
    for stale in [
        "robot.py",
        "arduino.py",
        "microbit.py",
        "radio.py",
        "speech.py",
        "audio.py",
        "music.py",
    ] {
        let _ = std::fs::remove_file(dir.join(stale));
    }
    let _ = std::fs::remove_dir_all(dir.join("__pycache__"));
    let path = dir.join("runner.py");
    write_if_changed(&path, RUNNER_PY);
    path
}

// ---------------------------------------------------------------------- run

pub fn run() {
    run_internal(None, None);
}

pub fn run_with_splash(splash_close: Arc<AtomicBool>, splash_progress: Arc<AtomicU8>) {
    run_internal(Some(splash_close), Some(splash_progress));
}

fn run_internal(splash_close: Option<Arc<AtomicBool>>, splash_progress: Option<Arc<AtomicU8>>) {
    // Оновлює прогрес на сплеші (якщо він є).
    let set_progress = |v: u8| {
        if let Some(p) = &splash_progress {
            p.store(v, Ordering::Relaxed);
        }
    };

    set_progress(20);

    // На машинах без доступу до /dev/dri/render (користувач не в групі render)
    // WebKitGTK падає з "Failed to create GBM buffer" і вікно лишається сірим.
    // Програмний композитінг надійніший; для звичайного UI цього достатньо.
    if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
        std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
    }

    let system_python = find_python();
    set_progress(40);

    let runner = prepare_runner();
    set_progress(55);

    let inner = Arc::new(Inner {
        system_python,
        resolved: Mutex::new(None),
        ld_lib: Mutex::new(None),
        env_lock: Mutex::new(()),
        runner,
        run: Mutex::new(None),
        repl: Mutex::new(None),
        robot: Mutex::new(None),
        app_mode: parse_app_mode(),
        counter: AtomicU64::new(0),
    });

    let progress_for_setup = splash_progress.clone();

    tauri::Builder::default()
        .manage(inner)
        .setup(move |app| {
            if let Some(p) = &progress_for_setup {
                p.store(70, Ordering::Relaxed);
            }

            // Показуємо головне вікно, плавно доводимо прогрес до 100%
            // і закриваємо сплеш.
            let handle = app.handle().clone();
            let splash_close_clone = splash_close.clone();
            let progress_clone = progress_for_setup.clone();
            std::thread::spawn(move || {
                for v in [80u8, 90, 100] {
                    std::thread::sleep(std::time::Duration::from_millis(130));
                    if let Some(p) = &progress_clone {
                        p.store(v, Ordering::Relaxed);
                    }
                }
                if let Some(window) = handle.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
                if let Some(ref flag) = splash_close_clone {
                    flag.store(true, Ordering::Relaxed);
                }
            });

            // Прогрів середовища у фоні: перший запуск створює venv
            // з бандлового інтерпретатора та офлайн-пакетів.
            let inner = app.state::<Arc<Inner>>().inner().clone();
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let _ = inner.ensure_python(&handle);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            run_python,
            python_stdin,
            python_continue,
            stop_python,
            get_app_mode,
            show_robot,
            repl_eval,
            repl_reset,
            python_info,
            pip_install,
            check_python,
            save_text_file,
            save_binary_file,
            open_files,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ЄPython desktop");
}
