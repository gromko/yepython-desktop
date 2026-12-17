
# -*- coding: utf-8 -*-
# GUI-обв'язка для перевірки учнівських робіт (класичний CPython tkinter).
#
# Це робоча частина checker/core.py (worker_main, _ser, _snap, _do_action,
# _session, _install_patches): виконується разом із кодом учня в процесі
# checker (runner.py, режим check), патчить mainloop і діалоги, знімає
# знімки дерева віджетів до/після дій учня для порівняння з еталоном.
#
# Використання (з lib/checker.js):
#   1) у просторі імен створюється scope з __name__/__file__;
#   2) у scope підкладається змінна _ACTIONS (список словників-дій);
#   3) компілюється й виконується цей файл (прелюдія);
#   4) у тому ж scope компілюється й виконується код учня/еталона;
#   5) викликається _fallback() (якщо mainloop() не спрацював);
#   6) зі scope читається _W:
#        _W = {"steps": [ {label, tree, dialogs, errors, stdout, action_error}, ... ],
#              "error": None|str, "done": bool}
#
# ВАЖЛИВО: _ACTIONS має бути визначена ДО виконання коду учня.

import sys
import tkinter as _ytk
try:
    _ytk._default_root = None
except BaseException:
    pass
from tkinter import messagebox as _ymb
from tkinter import simpledialog as _ysd
from tkinter import filedialog as _yfd

ENTRY_CLASSES = {"Entry", "TEntry", "Spinbox", "TSpinbox", "TCombobox"}
TYPE_CLASSES = {"Entry", "TEntry", "Spinbox", "TSpinbox", "Text"}

if "_ACTIONS" not in globals():
    _ACTIONS = []

if "_LBL_INITIAL" not in globals():
    _LBL_INITIAL = "Початковий стан"

if "_MSG" not in globals():
    _MSG = {
        "entry": "поле введення",
        "not_found": "не знайдено %s (№%d, всього знайдено %d)",
        "no_widget_text": "не знайдено віджет з текстом %r (№%d)",
        "no_menu_item": "немає пункту меню %r",
        "unknown_action": "невідома дія %r",
        "mainloop_no_window": "mainloop() викликано без створеного вікна",
        "no_tk_window": "Не знайдено вікно tkinter (ні mainloop, ні root, ні create_app()).",
    }

_W = {"steps": [], "error": None, "done": False}


class _Cap(object):
    """Простий накопичувач виводу (заміна io.StringIO)."""

    def __init__(self):
        self.parts = []

    def write(self, s):
        s = str(s)
        self.parts.append(s)
        return len(s)

    def writelines(self, lines):
        for ln in lines:
            self.write(ln)

    def flush(self):
        pass

    def getvalue(self):
        return "".join(self.parts)

    def truncate(self, *a):
        self.parts = []

    def seek(self, *a):
        pass


_W["stdout"] = _Cap()
sys.stdout = _W["stdout"]
sys.stderr = _W["stdout"]


# ---------------------------------------------------------------- серіалізація
def _cget(w, key):
    try:
        return w.cget(key)
    except BaseException:
        return None


def _class_of(w):
    if isinstance(w, _ytk.Tk):
        return "Tk"
    try:
        return w.winfo_class()
    except BaseException:
        return "?"


def _text_of(w, cls):
    if cls in ENTRY_CLASSES or cls == "Text":
        return None
    t = _cget(w, "text")
    if t in (None, ""):
        tv = _cget(w, "textvariable")
        if tv:
            try:
                t = w.getvar(str(tv))
            except BaseException:
                pass
    return None if t is None else str(t)


def _state_of(w):
    try:
        if hasattr(w, "instate"):
            if w.instate(["disabled"]):
                return "disabled"
            if w.instate(["readonly"]):
                return "readonly"
            return "normal"
    except BaseException:
        pass
    st = _cget(w, "state")
    return None if st is None else str(st)


def _value_of(w, cls):
    try:
        if cls in ENTRY_CLASSES:
            return w.get()
        if cls == "Text":
            return w.get("1.0", "end-1c")
        if cls == "Listbox":
            return list(w.get(0, "end"))
        if cls in ("Scale", "TScale"):
            return round(float(w.get()), 4)
        if cls == "TProgressbar":
            return round(float(w.cget("value")), 4)
    except BaseException:
        pass
    return None


def _s(v):
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if isinstance(v, (list, tuple)):
        return [_s(x) for x in v]
    return str(v)


def _norm_color(w, c):
    try:
        r, g, b = w.winfo_rgb(c)
        return "#%02x%02x%02x" % (r >> 8, g >> 8, b >> 8)
    except BaseException:
        return str(c)


def _norm_font(w, f):
    try:
        from tkinter import font as tkfont
        a = tkfont.Font(root=w, font=f).actual()
        return "%s,%s,%s,%s" % (a["family"], a["size"], a["weight"], a["slant"])
    except BaseException:
        return str(f)


def _style_of(w):
    d = {}
    for key, opt in (("bg", "background"), ("fg", "foreground"), ("font", "font"),
                     ("width", "width"), ("height", "height"), ("relief", "relief"),
                     ("anchor", "anchor"), ("justify", "justify"),
                     ("padx", "padx"), ("pady", "pady"), ("bd", "borderwidth")):
        v = _cget(w, opt)
        if v in (None, ""):
            continue
        if key in ("bg", "fg"):
            v = _norm_color(w, v)
        elif key == "font":
            v = _norm_font(w, v)
        d[key] = str(v)
    if isinstance(w, (_ytk.Tk, _ytk.Toplevel)):
        try:
            d["size"] = w.geometry().split("+")[0]
            d["resizable"] = str(list(w.resizable()))
        except BaseException:
            pass
    return d


def _layout_of(w):
    try:
        m = w.winfo_manager()
        if m == "grid":
            i = w.grid_info()
            return {"m": "grid", "row": str(i.get("row")), "column": str(i.get("column")),
                    "rowspan": str(i.get("rowspan")), "columnspan": str(i.get("columnspan")),
                    "sticky": "".join(sorted(str(i.get("sticky", ""))))}
        if m == "pack":
            i = w.pack_info()
            return {"m": "pack", "side": str(i.get("side")), "fill": str(i.get("fill")),
                    "expand": str(int(bool(int(i.get("expand", 0))))), "anchor": str(i.get("anchor"))}
        if m == "place":
            i = w.place_info()
            d = {"m": "place"}
            for k in ("x", "y", "relx", "rely", "width", "height",
                      "relwidth", "relheight", "anchor"):
                d[k] = str(i.get(k))
            return d
        return {"m": m or ""}
    except BaseException:
        return {}


def _tree_rows(w, parent="", depth=0):
    out = []
    try:
        children = w.get_children(parent)
    except BaseException:
        return out
    for iid in children:
        it = w.item(iid)
        out.append([depth, str(it.get("text", "")), [str(v) for v in (it.get("values") or [])]])
        out += _tree_rows(w, iid, depth + 1)
    return out


def _ser(w, depth=0):
    cls = _class_of(w)
    info = {
        "class": cls,
        "text": _text_of(w, cls),
        "state": _state_of(w),
        "value": _s(_value_of(w, cls)),
    }
    try:
        if cls in ("Checkbutton", "Radiobutton"):
            try:
                cur = w.getvar(str(w.cget("variable")))
                target = w.cget("onvalue") if cls == "Checkbutton" else w.cget("value")
                info["selected"] = str(cur) == str(target)
            except BaseException:
                info["selected"] = False
        elif cls in ("TCheckbutton", "TRadiobutton"):
            info["selected"] = bool(w.instate(["selected"]))
        if cls in ("TCombobox", "Spinbox", "TSpinbox"):
            vals = _cget(w, "values")
            if vals:
                info["values"] = list(w._ytk.splitlist(vals))
        if cls == "Listbox":
            info["curselection"] = list(w.curselection())
        if cls == "TNotebook":
            info["tabs"] = [str(w.tab(t, "text")) for t in w.tabs()]
            try:
                info["tab_selected"] = w.index("current")
            except BaseException:
                pass
        if cls == "Treeview":
            info["rows"] = _tree_rows(w)
            try:
                cols = list(w.cget("columns"))
                info["columns"] = [str(w.heading(c, "text")) for c in cols]
            except BaseException:
                pass
        if cls == "Menu":
            ents = []
            end = w.index("end")
            if isinstance(end, int):
                for i in range(end + 1):
                    t = w.type(i)
                    if t == "tearoff":
                        continue
                    ents.append("---" if t == "separator" else "%s:%s" % (t, w.entrycget(i, "label")))
            info["entries"] = ents
        if cls == "Canvas":
            items = []
            for i in w.find_all():
                t = w.type(i)
                items.append("%s:%s" % (t, w.itemcget(i, "text")) if t == "text" else t)
            info["items"] = sorted(items)
        if isinstance(w, (_ytk.Tk, _ytk.Toplevel)):
            info["title"] = w.title()
    except BaseException:
        pass
    for key in ("show", "orient", "from", "to"):
        v = _cget(w, key)
        if v not in (None, ""):
            info[key] = str(v)
    img = _cget(w, "image")
    if img:
        info["has_image"] = True
    info["style"] = _style_of(w)
    info["layout"] = _layout_of(w)
    kids = []
    try:
        for c in w.winfo_children():
            if "popdown" in str(c):
                continue
            kids.append(_ser(c, depth + 1))
    except BaseException as e:
        _W["errors"].append("ser children fail on %s: %s" % (_class_of(w), str(e)))
    info["children"] = kids
    return info


def _snap(root):
    try:
        if not root.winfo_exists():
            return {"closed": True}
        return _ser(root)
    except BaseException:
        return {"closed": True}


def _pump(root, n=3):
    for _ in range(n):
        try:
            root.update_idletasks()
            root.update()
        except BaseException:
            break


def _walk(w):
    stack = [w]
    while stack:
        cur = stack.pop()
        yield cur
        try:
            stack.extend(cur.winfo_children())
        except BaseException:
            pass


def _pos(w):
    try:
        return (w.winfo_rooty(), w.winfo_rootx())
    except BaseException:
        return (0, 0)


def _nth(root, pred, nth, what):
    found = sorted((w for w in _walk(root) if pred(w)), key=_pos)
    if len(found) < nth:
        raise RuntimeError(_MSG["not_found"] % (what, nth, len(found)))
    return found[nth - 1]


# ---------------------------------------------------------------- дії
def _do_action(root, act):
    kind = act["type"]
    arg = act.get("arg", "")
    nth = int(act.get("nth", 1))
    try:
        root.update_idletasks()
    except BaseException:
        pass

    def cls(w):
        try:
            return _class_of(w)
        except BaseException:
            return ""

    if kind == "click":
        def match(w, loose):
            if cls(w) == "Menu":
                return False
            t = _text_of(w, cls(w))
            if t is None:
                return False
            return t.strip().lower() == arg.strip().lower() if loose else t == arg
        for loose in (False, True):
            for need_invoke in (True, False):
                found = sorted((w for w in _walk(root)
                                if match(w, loose) and hasattr(w, "invoke") == need_invoke), key=_pos)
                if len(found) >= nth:
                    w = found[nth - 1]
                    if _state_of(w) == "disabled":
                        return
                    if hasattr(w, "invoke"):
                        w.invoke()
                    else:
                        w.event_generate("<Button-1>", x=2, y=2)
                        w.event_generate("<ButtonRelease-1>", x=2, y=2)
                    return
        raise RuntimeError(_MSG["no_widget_text"] % (arg, nth))

    if kind in ("type", "append"):
        w = _nth(root, lambda x: cls(x) in TYPE_CLASSES, nth, _MSG["entry"])
        if _state_of(w) in ("disabled", "readonly"):
            return
        if cls(w) == "Text":
            if kind == "type":
                w.delete("1.0", "end")
            w.insert("end", arg)
        else:
            if kind == "type":
                w.delete(0, "end")
            w.insert("end", arg)
        try:
            w.focus_force()
            w.event_generate("<KeyRelease>")
        except BaseException:
            pass
        return

    if kind == "select":
        w = _nth(root, lambda x: cls(x) == "Listbox", nth, "Listbox")
        idx = int(arg or 0)
        w.selection_clear(0, "end")
        w.selection_set(idx)
        w.activate(idx)
        w.event_generate("<<ListboxSelect>>")
        return

    if kind == "combo":
        w = _nth(root, lambda x: cls(x) == "TCombobox", nth, "Combobox")
        if arg.lstrip("-").isdigit():
            w.current(int(arg))
        else:
            w.set(arg)
        w.event_generate("<<ComboboxSelected>>")
        return

    if kind == "scale":
        w = _nth(root, lambda x: cls(x) in ("Scale", "TScale"), nth, "Scale")
        w.set(float(arg))
        return

    if kind == "key":
        w = _nth(root, lambda x: cls(x) in TYPE_CLASSES, nth, _MSG["entry"])
        try:
            w.focus_force()
        except BaseException:
            pass
        w.event_generate("<KeyPress>", keysym=arg)
        w.event_generate("<KeyRelease>", keysym=arg)
        return

    if kind == "menu":
        menu = root.nametowidget(str(root.cget("menu")))
        parts = [p.strip() for p in arg.split("/") if p.strip()]
        for k, part in enumerate(parts):
            end = menu.index("end")
            idx = None
            for i in range(end + 1 if isinstance(end, int) else 0):
                if menu.type(i) in ("separator", "tearoff"):
                    continue
                if str(menu.entrycget(i, "label")).strip().lower() == part.lower():
                    idx = i
                    break
            if idx is None:
                raise RuntimeError(_MSG["no_menu_item"] % (part,))
            if k == len(parts) - 1:
                menu.invoke(idx)
            else:
                menu = menu.nametowidget(str(menu.entrycget(idx, "menu")))
        return

    if kind == "wait":
        # У браузері «чекати» нічого — просто оновлюємо чергу подій.
        _pump(root, 1)
        return

    raise RuntimeError(_MSG["unknown_action"] % (kind,))


def _session(root):
    steps = []

    def take(label, action_error=None):
        try:
            _pump(root)
        except BaseException as e:
            _W["errors"].append("pump: " + str(e))
        try:
            tree = _snap(root)
        except BaseException as e:
            tree = {"closed": True}
            _W["errors"].append("snap: " + str(e))
        try:
            dialogs = list(_W["dialogs"])
        except BaseException as e:
            dialogs = []
            _W["errors"].append("dialogs: " + str(e))
        try:
            errors = list(_W["errors"])
        except BaseException as e:
            errors = []
        try:
            stdout = _W["stdout"].getvalue()
        except BaseException as e:
            stdout = ""
            _W["errors"].append("stdout: " + str(e))
        steps.append({
            "label": label,
            "tree": tree,
            "dialogs": dialogs,
            "errors": errors,
            "stdout": stdout,
            "action_error": action_error,
        })
        try:
            _W["dialogs"] = []
            _W["errors"] = []
            _W["stdout"].truncate(0)
        except BaseException as e:
            pass

    take(_LBL_INITIAL)
    for i, act in enumerate(_ACTIONS, 1):
        err = None
        try:
            _do_action(root, act)
        except BaseException as e:
            err = str(e)
        take("%d. %s" % (i, act.get("raw", act["type"])), err)
    return steps


def _install_patches():
    _W["dialogs"] = []
    _W["errors"] = []

    def mk(kind, ret):
        def f(title=None, message=None, *a, **k):
            _W["dialogs"].append({"kind": kind, "title": str(title or ""),
                                  "message": str(message if message is not None else "")})
            return ret
        return f

    for name, ret in {"showinfo": "ok", "showwarning": "ok", "showerror": "ok",
                      "askquestion": "yes", "askokcancel": True, "askyesno": True,
                      "askyesnocancel": True, "askretrycancel": True}.items():
        try:
            setattr(_ymb, name, mk(name, ret))
        except BaseException:
            pass
    for name in ("askstring", "askinteger", "askfloat"):
        try:
            setattr(_ysd, name, mk(name, None))
        except BaseException:
            pass
    for name, ret in {"askopenfilename": "", "asksaveasfilename": "", "askdirectory": "",
                      "askopenfilenames": (), "askopenfile": None, "asksaveasfile": None}.items():
        try:
            setattr(_yfd, name, mk(name, ret))
        except BaseException:
            pass

    def rce(self, exc, val, tb):
        _W["errors"].append("%s: %s" % (getattr(exc, "__name__", str(exc)), str(val)))

    try:
        _ytk.Misc.report_callback_exception = rce
    except BaseException:
        pass
    try:
        _ytk.Tk.report_callback_exception = rce
    except BaseException:
        pass

    for klass in (_ytk.Tk, _ytk.Toplevel):
        try:
            orig = klass.__init__

            def make(orig):
                def init(self, *a, **k):
                    orig(self, *a, **k)
                    try:
                        self.geometry("+10000+10000")
                    except BaseException:
                        pass
                return init
            klass.__init__ = make(orig)
        except BaseException:
            pass

    def nowait(self, *a, **k):
        _pump(self._root(), 2)

    for meth in ("wait_window", "wait_variable", "wait_visibility"):
        try:
            setattr(_ytk.Misc, meth, nowait)
        except BaseException:
            pass

    try:
        _orig_grab = _ytk.Misc.grab_set

        def safe_grab(self):
            try:
                _orig_grab(self)
            except BaseException:
                pass
        _ytk.Misc.grab_set = safe_grab
    except BaseException:
        pass


def _run(root):
    try:
        _W["steps"] = _session(root)
    finally:
        _W["done"] = True


def _fake_misc_mainloop(self, n=0):
    _run(self._root())


def _fake_mainloop(n=0):
    root = getattr(_ytk, "_default_root", None)
    if root is None:
        _W["error"] = _MSG["mainloop_no_window"]
        _W["done"] = True
    else:
        _run(root)


def _fallback():
    """Запускає сеанс, якщо код учня/еталона не викликав mainloop()."""
    if _W.get("done"):
        return
    root = getattr(_ytk, "_default_root", None)
    g = globals()
    if root is None:
        for fn in ("create_app", "create_window", "build_ui", "create_gui",
                   "setup", "main", "run", "start"):
            f = g.get(fn)
            if callable(f):
                try:
                    res = f()
                    if isinstance(res, (_ytk.Tk, _ytk.Toplevel)):
                        root = res
                        break
                except BaseException:
                    pass
                root = getattr(_ytk, "_default_root", None)
                if root is not None:
                    break
    if root is None:
        for obj in list(g.values()):
            if isinstance(obj, (_ytk.Tk, _ytk.Toplevel)):
                root = obj
                break
    if root is None:
        _W["error"] = _MSG["no_tk_window"]
        _W["done"] = True
        return
    _run(root)


_install_patches()

_ytk.Misc.mainloop = _fake_misc_mainloop
_ytk.mainloop = _fake_mainloop