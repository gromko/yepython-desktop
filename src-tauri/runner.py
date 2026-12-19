#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ЄPython desktop — CPython agent.

Runs user programs with the real CPython interpreter and talks to the
Tauri (Rust) backend over stdin/stdout using JSON lines.

Modes (argv[1]):
  run    - execute a project once, stream stdout/stderr/line events,
           support input(), step/anim tracing, sync created files back.
  repl   - long-lived interactive session with a persistent namespace.
  check  - one-shot exam checker request (console / functions / gui /
           analyze), prints a single {"t":"result",...} JSON line.

Protocol (agent -> backend), one JSON object per line on the real stdout:
  {"t":"workdir","path":"..."}                  (run mode, first message)
  {"t":"out","s":"stdout"|"stderr","d":"..."}
  {"t":"stdin_wait"}                            waiting for an input() line
  {"t":"line","file":"mycode.py","line":3,"vars":{...}|null,"paused":bool}
  {"t":"robot_cmd","id":1,"op":"forward","args":[2]}   command to JS robot world
  {"t":"arduino_cmd","id":1,"op":"digitalWrite","args":[13,1]} command to JS arduino sim
  {"t":"microbit_cmd","id":1,"op":"display.scroll","args":["Hi"]} command to JS microbit sim
  {"t":"done","code":0,"files":{...},"assets":{...},"deleted":[...]}
  {"t":"repl_done","id":7}
  {"t":"result","result":{...}}                 (check mode)

Protocol (backend -> agent), one JSON object per line on stdin:
  {"t":"run","files":{...},"assets":{name:dataURL},"entry":"mycode.py",
   "mode":"normal"|"anim"|"step"|"debugging","anim_delay_ms":500,
   "breakpoints":{"mycode.py":[3,7]}}
  {"t":"stdin","d":"typed line"}                answer for input()
  {"t":"continue"}                              resume after a step/pause
  {"t":"eval","id":7,"code":"1+2"}              (repl mode)
  {"t":"robot_reply","id":1,"ok":true,"value":...}  answer to a robot command
  {"t":"arduino_reply"/"microbit_reply",...}        answer to a simulator command
  {"t":"reset"}                                 (repl mode: clear namespace)
  check request (check mode, single line, see _check()).
"""

import ast
import base64
import builtins
import io
import json
import os
import shutil
import signal
import sys
import tempfile
import time
import traceback
import types

REAL_STDOUT = sys.__stdout__
REAL_STDIN = sys.__stdin__

TEXT_EXTS = {
    ".py", ".txt", ".json", ".csv", ".md", ".html", ".htm", ".css",
    ".js", ".xml", ".yaml", ".yml", ".ini", ".cfg", ".log",
}
MIME_BY_EXT = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".gif": "image/gif", ".bmp": "image/bmp", ".svg": "image/svg+xml",
    ".webp": "image/webp",
}

_stdin_queue = []
_continue_count = 0


def _send(obj):
    try:
        REAL_STDOUT.write(json.dumps(obj, ensure_ascii=False) + "\n")
        REAL_STDOUT.flush()
    except Exception:
        pass


def _read_cmd():
    """Read one JSON command line from the real stdin."""
    line = REAL_STDIN.readline()
    if not line:
        return None
    line = line.strip()
    if not line:
        return _read_cmd()
    try:
        return json.loads(line)
    except Exception:
        return None


class _ProtoOut(object):
    """sys.stdout / sys.stderr replacement forwarding text as events."""

    def __init__(self, stream):
        self._stream = stream
        self.encoding = "utf-8"
        self.errors = "strict"
        self.buffer = _ProtoBuffer(stream)

    def write(self, s):
        if s is None:
            return 0
        s = str(s)
        if s:
            _send({"t": "out", "s": self._stream, "d": s})
        return len(s)

    def writelines(self, lines):
        for line in lines:
            self.write(line)

    def flush(self):
        pass

    def isatty(self):
        return False

    def readable(self):
        return False

    def writable(self):
        return True

    def seekable(self):
        return False

    def fileno(self):
        raise io.UnsupportedOperation("fileno")

    def truncate(self, *a):
        raise io.UnsupportedOperation("truncate")

    def seek(self, *a):
        raise io.UnsupportedOperation("seek")

    def tell(self):
        return 0


class _ProtoBuffer(object):
    def __init__(self, stream):
        self._stream = stream

    def write(self, b):
        if b:
            _send({"t": "out", "s": self._stream,
                   "d": bytes(b).decode("utf-8", "replace")})
        return len(b)

    def flush(self):
        pass

    def writelines(self, lines):
        for line in lines:
            self.write(line)


class _StdinBuffer(object):
    def readline(self, size=-1):
        return _fake_stdin.readline(size).encode("utf-8", "replace")

    def read(self, size=-1):
        return _fake_stdin.read(size).encode("utf-8", "replace")


class _FakeStdin(object):
    """sys.stdin replacement: input() lines arrive as protocol messages."""

    encoding = "utf-8"
    errors = "strict"

    def __init__(self):
        self.buffer = _StdinBuffer()

    def isatty(self):
        return False

    def readable(self):
        return True

    def writable(self):
        return False

    def seekable(self):
        return False

    def readline(self, size=-1):
        global _continue_count
        if _stdin_queue:
            line = _stdin_queue.pop(0)
            return line if line.endswith("\n") else line + "\n"
        _send({"t": "stdin_wait"})
        while True:
            cmd = _read_cmd()
            if cmd is None:
                raise EOFError("EOF when reading a line")
            t = cmd.get("t")
            if t == "stdin":
                d = cmd.get("d", "")
                return d if d.endswith("\n") else d + "\n"
            if t == "continue":
                _continue_count += 1
                continue
            if t == "stop":
                raise KeyboardInterrupt()
            # unknown command while waiting for input: ignore

    def read(self, size=-1):
        if size == 0:
            return ""
        chunks = []
        while True:
            line = self.readline()
            if not line:
                break
            chunks.append(line)
            if size is not None and size >= 0:
                joined = "".join(chunks)
                if len(joined) >= size:
                    return joined[:size]
            if size is not None and size < 0:
                break
        return "".join(chunks)

    def __iter__(self):
        return self

    def __next__(self):
        line = self.readline()
        if not line:
            raise StopIteration
        return line


_RUNNER_ABS = os.path.abspath(__file__)


def _fmt_tb(exc):
    """Traceback without runner.py frames (only user-code frames)."""
    frames = [f for f in traceback.extract_tb(exc.__traceback__)
              if os.path.abspath(f.filename) != _RUNNER_ABS]
    parts = ["Traceback (most recent call last):\n"]
    for f in frames:
        parts.append('  File "%s", line %d, in %s\n' % (f.filename, f.lineno, f.name))
        if f.line:
            parts.append("    %s\n" % f.line.strip())
    msg = str(exc)
    parts.append("%s: %s\n" % (type(exc).__name__, msg) if msg
                 else "%s\n" % type(exc).__name__)
    return "".join(parts)


_fake_stdin = _FakeStdin()
_proto_stdout = _ProtoOut("stdout")
_proto_stderr = _ProtoOut("stderr")


def _install_proxies():
    sys.stdout = _proto_stdout
    sys.stderr = _proto_stderr
    sys.stdin = _fake_stdin


def _wait_continue():
    global _continue_count
    if _continue_count > 0:
        _continue_count -= 1
        return
    while True:
        cmd = _read_cmd()
        if cmd is None:
            raise KeyboardInterrupt()
        t = cmd.get("t")
        if t == "continue":
            return
        if t == "stdin":
            _stdin_queue.append(cmd.get("d", ""))
            continue
        if t == "stop":
            raise KeyboardInterrupt()


_robot_seq = 0


def _ui_call(target, op, args):
    """Run one UI/simulator command in the frontend and wait for its reply.

    The frontend receives a "<target>_cmd" event and answers with
    "<target>_reply" via the Tauri command. While waiting we keep handling
    stdin/continue/stop messages so the program cannot deadlock.
    """
    global _robot_seq, _continue_count
    _robot_seq += 1
    rid = _robot_seq
    _send({"t": f"{target}_cmd", "id": rid, "op": op, "args": list(args or [])})
    reply_t = f"{target}_reply"
    while True:
        cmd = _read_cmd()
        if cmd is None:
            raise RuntimeError(f"Немає відповіді від симулятора ({target})")
        t = cmd.get("t")
        if t == reply_t and cmd.get("id") == rid:
            if not cmd.get("ok"):
                kind = cmd.get("kind") or "RuntimeError"
                raise _robot_error(kind, cmd.get("message") or "Помилка")
            return cmd.get("value")
        if t == "stdin":
            _stdin_queue.append(cmd.get("d", ""))
        elif t == "continue":
            _continue_count += 1
        elif t == "stop":
            raise KeyboardInterrupt()


def _robot_call(op, args):
    """Back-compat wrapper for the robot module."""
    return _ui_call("robot", op, args)


def _robot_error(kind, message):
    """Build the exception class matching the JS-side error kind."""
    if kind == "CollisionError":
        return CollisionError(message)
    if kind == "OutOfBoundsError":
        return OutOfBoundsError(message)
    return RuntimeError(message)


class CollisionError(Exception):
    """Робот наштовхнувся на перешкоду."""


class OutOfBoundsError(Exception):
    """Робот вийшов за межі карти."""


def _safe_name(name):
    return os.path.basename(str(name)).replace("\\", "_") or "file"


def _write_project(workdir, files, assets):
    for name, content in (files or {}).items():
        path = os.path.join(workdir, _safe_name(name))
        with open(path, "w", encoding="utf-8") as f:
            f.write(content if isinstance(content, str) else str(content))
    for name, data_url in (assets or {}).items():
        path = os.path.join(workdir, _safe_name(name))
        raw = data_url or ""
        if "," in raw and raw.startswith("data:"):
            raw = raw.split(",", 1)[1]
        try:
            data = base64.b64decode(raw)
        except Exception:
            data = b""
        with open(path, "wb") as f:
            f.write(data)


def _scan_project(workdir, original_names):
    files_out = {}
    assets_out = {}
    present = set()
    for root, dirs, names in os.walk(workdir):
        dirs[:] = [d for d in dirs if d != "__pycache__" and not d.startswith(".")]
        for name in names:
            full = os.path.join(root, name)
            rel = os.path.relpath(full, workdir).replace(os.sep, "/")
            present.add(rel)
            try:
                size = os.path.getsize(full)
            except OSError:
                continue
            ext = os.path.splitext(name)[1].lower()
            if ext in TEXT_EXTS and size <= 1024 * 1024:
                try:
                    with open(full, encoding="utf-8") as f:
                        files_out[rel] = f.read()
                    continue
                except (UnicodeDecodeError, OSError):
                    pass
            if size <= 4 * 1024 * 1024 and ext in MIME_BY_EXT:
                try:
                    with open(full, "rb") as f:
                        raw = f.read()
                    mime = MIME_BY_EXT[ext]
                    assets_out[rel] = ("data:" + mime + ";base64," +
                                       base64.b64encode(raw).decode("ascii"))
                except OSError:
                    pass
    deleted = [n for n in original_names if n not in present]
    return files_out, assets_out, deleted


def _snapshot_vars(frame):
    out = {}
    try:
        items = list(frame.f_locals.items())
    except Exception:
        return out
    for key, val in items:
        if key.startswith("__"):
            continue
        if isinstance(val, (types.ModuleType, types.FunctionType,
                            types.BuiltinFunctionType, type)):
            continue
        try:
            r = repr(val)
        except Exception:
            r = "<repr failed>"
        if len(r) > 200:
            r = r[:197] + "..."
        out[str(key)] = [type(val).__name__, r]
        if len(out) >= 100:
            break
    return out


def _exit_code_from(exc):
    code = exc.code
    if code is None:
        return 0
    if isinstance(code, int):
        return code
    _proto_stderr.write(str(code) + "\n")
    return 1


# ---------------------------------------------------------------- run mode

def _run_mode():
    cmd = _read_cmd()
    if cmd is None:
        return 0
    files = cmd.get("files") or {}
    assets = cmd.get("assets") or {}
    entry = _safe_name(cmd.get("entry") or "mycode.py")
    mode = cmd.get("mode") or "normal"
    delay_ms = float(cmd.get("anim_delay_ms") or 500)
    breakpoints = {}
    for fname, lines in (cmd.get("breakpoints") or {}).items():
        try:
            breakpoints[_safe_name(fname)] = set(int(x) for x in lines)
        except Exception:
            pass

    workdir = tempfile.mkdtemp(prefix="yepython_")
    _send({"t": "workdir", "path": workdir})
    _write_project(workdir, files, assets)
    if workdir not in sys.path:
        sys.path.insert(0, workdir)
    os.chdir(workdir)

    project_files = set()
    for name in list(files.keys()) + list(assets.keys()):
        project_files.add(_safe_name(name))
    project_files.add(entry)

    def tracer(frame, event, arg):
        filename = os.path.basename(frame.f_code.co_filename or "")
        if filename not in project_files:
            return None
        if event == "line":
            line = frame.f_lineno
            if mode == "anim":
                _send({"t": "line", "file": filename, "line": line,
                       "vars": None, "paused": False})
                time.sleep(delay_ms / 1000.0)
            elif mode == "step":
                _send({"t": "line", "file": filename, "line": line,
                       "vars": _snapshot_vars(frame), "paused": True})
                _wait_continue()
            elif mode == "debugging":
                if line in breakpoints.get(filename, ()):
                    _send({"t": "line", "file": filename, "line": line,
                           "vars": _snapshot_vars(frame), "paused": True})
                    _wait_continue()
            return tracer
        return tracer

    source = files.get(entry)
    if source is None:
        entry_path = os.path.join(workdir, entry)
        try:
            with open(entry_path, encoding="utf-8") as f:
                source = f.read()
        except OSError:
            source = ""

    _install_proxies()
    ns = {"__name__": "__main__", "__file__": os.path.join(workdir, entry),
          "__package__": None}
    exit_code = 0
    tracing = mode in ("anim", "step", "debugging")
    try:
        code_obj = compile(source, entry, "exec")
        if tracing:
            sys.settrace(tracer)
        try:
            exec(code_obj, ns)
        finally:
            if tracing:
                sys.settrace(None)
    except SystemExit as exc:
        exit_code = _exit_code_from(exc)
    except BaseException as exc:
        _proto_stderr.write(_fmt_tb(exc))
        exit_code = 1

    original_names = set()
    for name in list(files.keys()) + list(assets.keys()):
        original_names.add(_safe_name(name))
    files_out, assets_out, deleted = _scan_project(workdir, original_names)
    _send({"t": "done", "code": exit_code, "files": files_out,
           "assets": assets_out, "deleted": deleted})
    try:
        shutil.rmtree(workdir, ignore_errors=True)
    except Exception:
        pass
    return 0


# ---------------------------------------------------------------- repl mode

def _repl_exec(ns, code):
    try:
        tree = ast.parse(code)
    except SyntaxError:
        raise
    if len(tree.body) == 1 and isinstance(tree.body[0], ast.Expr):
        expr_node = ast.Expression(tree.body[0].value)
        ast.fix_missing_locations(expr_node)
        expr_code = compile(expr_node, "<stdin>", "eval")
        result = eval(expr_code, ns)
        if result is not None:
            _proto_stdout.write(repr(result) + "\n")
    else:
        exec(compile(tree, "<stdin>", "exec"), ns)


def _repl_mode():
    _install_proxies()
    ns = {"__name__": "__main__", "__file__": "<stdin>", "__package__": None}
    while True:
        cmd = _read_cmd()
        if cmd is None:
            return 0
        t = cmd.get("t")
        if t == "eval":
            code = cmd.get("code") or ""
            try:
                _repl_exec(ns, code)
            except SystemExit:
                pass
            except BaseException as exc:
                _proto_stderr.write(_fmt_tb(exc))
            _send({"t": "repl_done", "id": cmd.get("id")})
        elif t == "reset":
            ns.clear()
            ns.update({"__name__": "__main__", "__file__": "<stdin>",
                       "__package__": None})
        elif t == "stop":
            return 0


# ---------------------------------------------------------------- check mode

class _CheckTimeout(Exception):
    pass


def _arm_timeout(seconds):
    if seconds and seconds > 0 and hasattr(signal, "setitimer"):
        def handler(signum, frame):
            raise _CheckTimeout("timeout")

        signal.signal(signal.SIGALRM, handler)
        signal.setitimer(signal.ITIMER_REAL, float(seconds))


def _disarm_timeout():
    if hasattr(signal, "setitimer"):
        try:
            signal.setitimer(signal.ITIMER_REAL, 0)
        except Exception:
            pass


def _exc_info(exc):
    if isinstance(exc, _CheckTimeout):
        return {"type": "TimeoutError", "message": "timeout"}
    return {"type": type(exc).__name__, "message": str(exc)}


def _analyze(source):
    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        return {"syntax_error": str(e)}
    facts = {"defs": [], "classes": [], "imports": [], "calls": [],
             "recursive": [], "counts": {}}
    defs, classes, imports, calls, recursive = set(), set(), set(), set(), set()
    counts = {}

    def bump(k):
        counts[k] = counts.get(k, 0) + 1

    def dotted(node):
        parts = []
        cur = node
        while isinstance(cur, ast.Attribute):
            parts.append(cur.attr)
            cur = cur.value
        if isinstance(cur, ast.Name):
            parts.append(cur.id)
            return ".".join(reversed(parts))
        return None

    comp_types = (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            defs.add(node.name)
            for sub in ast.walk(node):
                if (isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name)
                        and sub.func.id == node.name):
                    recursive.add(node.name)
        elif isinstance(node, ast.ClassDef):
            classes.add(node.name)
        elif isinstance(node, ast.Import):
            for al in node.names:
                imports.add(al.name)
                imports.add(al.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                imports.add(node.module)
                imports.add(node.module.split(".")[0])
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                calls.add(node.func.id)
            elif isinstance(node.func, ast.Attribute):
                calls.add(node.func.attr)
                d = dotted(node.func)
                if d:
                    calls.add(d)
        elif isinstance(node, (ast.For, ast.AsyncFor)):
            bump("for")
        elif isinstance(node, ast.While):
            bump("while")
        elif isinstance(node, ast.If):
            bump("if")
        elif isinstance(node, (ast.Try,) +
                        ((ast.TryStar,) if hasattr(ast, "TryStar") else ())):
            bump("try")
        elif isinstance(node, (ast.With, ast.AsyncWith)):
            bump("with")
        elif isinstance(node, ast.Lambda):
            bump("lambda")
        elif isinstance(node, comp_types):
            bump("comprehension")
        elif isinstance(node, ast.Global):
            bump("global")
    facts["defs"] = sorted(defs)
    facts["classes"] = sorted(classes)
    facts["imports"] = sorted(imports)
    facts["calls"] = sorted(calls)
    facts["recursive"] = sorted(recursive)
    facts["counts"] = counts
    return facts


def _check(req):
    kind = req.get("kind") or "console"
    source = req.get("source") or ""
    name = req.get("name") or "program.py"
    files = req.get("files") or {}
    timeout = float(req.get("timeout") or 20)

    if kind == "analyze":
        return _analyze(source)

    workdir = tempfile.mkdtemp(prefix="yepython_check_")
    try:
        _write_project(workdir, files, {})
        main_path = os.path.join(workdir, _safe_name(name))
        with open(main_path, "w", encoding="utf-8") as f:
            f.write(source)
        if workdir not in sys.path:
            sys.path.insert(0, workdir)
        os.chdir(workdir)

        seed = req.get("random_seed")
        if seed is not None and seed != "":
            try:
                import random
                random.seed(int(seed))
            except Exception:
                pass

        out_buf = io.StringIO()
        err_buf = io.StringIO()
        prompts = []
        queue = list(req.get("stdin_lines") or [])
        eof_message = req.get("input_eof_message") or "EOF when reading a line"
        prompts_in_stdout = bool(req.get("prompts_in_stdout"))
        old_stdout, old_stderr = sys.stdout, sys.stderr
        old_input = builtins.input
        sys.stdout = out_buf
        sys.stderr = err_buf

        if kind == "gui":
            def gui_input(prompt=""):
                return ""
            builtins.input = gui_input
        elif kind == "functions":
            def func_input(prompt=""):
                raise EOFError(eof_message)
            builtins.input = func_input
        else:
            def console_input(prompt=""):
                prompts.append(str(prompt))
                if prompts_in_stdout:
                    out_buf.write(str(prompt))
                if not queue:
                    raise EOFError(eof_message)
                return queue.pop(0)
            builtins.input = console_input

        try:
            if kind == "console":
                if req.get("gui_safe"):
                    try:
                        import tkinter as _tk
                        _tk.Misc.mainloop = lambda self, n=0: None
                        _tk.mainloop = lambda n=0: None
                    except Exception:
                        pass
                ns = {"__name__": "__main__", "__file__": main_path,
                      "__package__": None}
                exit_code = 0
                exception = None
                _arm_timeout(timeout)
                try:
                    exec(compile(source, name, "exec"), ns)
                except SystemExit as exc:
                    exit_code = _exit_code_from_check(exc, err_buf)
                except BaseException as exc:
                    exception = _exc_info(exc)
                    exit_code = 1
                finally:
                    _disarm_timeout()
                return {"stdout": out_buf.getvalue(),
                        "stderr": err_buf.getvalue(),
                        "exit_code": exit_code,
                        "exception": exception,
                        "prompts": prompts}

            if kind == "functions":
                ns = {"__name__": "student_module", "__file__": main_path,
                      "__package__": None}
                load_error = None
                _arm_timeout(timeout)
                try:
                    exec(compile(source, name, "exec"), ns)
                except SystemExit:
                    pass
                except BaseException as exc:
                    load_error = _exc_info(exc)
                finally:
                    _disarm_timeout()
                module_stdout = out_buf.getvalue()[:2000]
                cases = []
                case_timeout = float(req.get("case_timeout") or 3)
                for case_req in (req.get("exprs") or []):
                    local = dict(ns)
                    case_out = io.StringIO()
                    sys.stdout = case_out
                    res = {"expr": case_req.get("expr", ""), "repr": None,
                           "type": None, "stdout": "", "exception": None}
                    _arm_timeout(case_timeout)
                    try:
                        for stmt in (case_req.get("setup") or []):
                            exec(compile(stmt, "<call>", "exec"), local)
                        expr = (case_req.get("expr") or "").strip()
                        if expr:
                            wrapped = "__func_result__ = (" + expr + ")"
                            try:
                                code_obj = compile(wrapped, "<call>", "exec")
                            except SyntaxError:
                                exec(compile(expr, "<call>", "exec"), local)
                            else:
                                local.pop("__func_result__", None)
                                exec(code_obj, local)
                                if "__func_result__" in local:
                                    val = local["__func_result__"]
                                    res["repr"] = repr(val)
                                    res["type"] = type(val).__name__
                    except SystemExit:
                        res["exception"] = {"type": "SystemExit",
                                            "message": ""}
                    except BaseException as exc:
                        res["exception"] = _exc_info(exc)
                    finally:
                        _disarm_timeout()
                        sys.stdout = out_buf
                    res["stdout"] = case_out.getvalue()
                    cases.append(res)
                return {"load_error": load_error, "cases": cases,
                        "stdout": module_stdout}

            if kind == "gui":
                labels = req.get("labels") or {}
                ns = {"__name__": "__main__", "__file__": main_path,
                      "__package__": None,
                      "_ACTIONS": req.get("actions") or [],
                      "_LBL_INITIAL": labels.get("initial",
                                                  "Початковий стан"),
                      "_MSG": labels.get("messages") or {}}
                error = None
                _arm_timeout(timeout)
                try:
                    exec(compile(req.get("prelude") or "",
                                 "checker_prelude.py", "exec"), ns)
                    exec(compile(source, name, "exec"), ns)
                    fb = ns.get("_fallback")
                    if callable(fb):
                        fb()
                except SystemExit:
                    pass
                except BaseException as exc:
                    error = _fmt_tb(exc)
                finally:
                    _disarm_timeout()
                w = ns.get("_W") or {}
                if error is None and w.get("error"):
                    error = w.get("error")
                try:
                    import tkinter as _tk
                    root = getattr(_tk, "_default_root", None)
                    if root is not None:
                        root.destroy()
                except Exception:
                    pass
                return {"steps": w.get("steps") or [],
                        "error": error, "done": bool(w.get("done"))}

            return {"error": "unknown check kind: " + str(kind)}
        finally:
            builtins.input = old_input
            sys.stdout = old_stdout
            sys.stderr = old_stderr
    finally:
        try:
            shutil.rmtree(workdir, ignore_errors=True)
        except Exception:
            pass


def _exit_code_from_check(exc, err_buf):
    code = exc.code
    if code is None:
        return 0
    if isinstance(code, int):
        return code
    err_buf.write(str(code) + "\n")
    return 1


def _check_mode():
    req = _read_cmd()
    if req is None:
        _send({"t": "result", "result": {"error": "empty request"}})
        return 0
    try:
        result = _check(req)
    except BaseException:
        result = {"error": traceback.format_exc()}
    _send({"t": "result", "result": result})
    return 0


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "run"
    try:
        if mode == "repl":
            return _repl_mode()
        if mode == "check":
            return _check_mode()
        return _run_mode()
    except BrokenPipeError:
        return 0


if __name__ == "__main__":
    sys.exit(main())
