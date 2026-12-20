// lib/checker.js — перевірка учнівського коду (режим іспиту, CPython).
// lib/checker.js — перевірка учнівського коду (режим іспиту) на CPython.
// Логіка checker/core.py + checker/checker.py перенесена на JS для порівняння
// результатів; виконання коду (консоль / функції / GUI tkinter / AST-аналіз)
// робить справжній CPython через бекенд Tauri (PyBridge.check, runner.py):
// GUI-прелюдія (раніше GUI_PRELUDE inline) тепер живе у src-tauri/gui_prelude.py.
(function () {
  "use strict";

  var Checker = window.Checker = window.Checker || {};

  // Переклад повідомлень (читає window.translations, запасний — angлійська/українська)
  function tr(key, fallback) {
    var lang = (typeof selectedLang !== "undefined") ? selectedLang : "en";
    var tr = (window.translations && (window.translations[lang] || window.translations.en)) || {};
    if (tr[key]) return tr[key];
    if (window.translations && window.translations.en && window.translations.en[key]) return window.translations.en[key];
    return fallback || key;
  }

  // ---------- CPython через Tauri (PyBridge) ----------
  function pyAvailable() {
    return !!(window.PyBridge && PyBridge.available());
  }

  function desktopRequired() {
    return tr("chk_desktop_required", "Перевірка коду потребує десктопного застосунку ЄPython (CPython).");
  }

  function normException(res) {
    if (!res || !res.error) return null;
    var msg = String(res.error);
    var type = /timeout/i.test(msg) ? "TimeoutError" : "Error";
    return { type: type, message: msg };
  }

  function seedOf(runtime) {
    if (runtime && runtime.random_seed != null && runtime.random_seed !== "") {
      return parseInt(runtime.random_seed, 10);
    }
    return 12345;
  }

  // GUI_PRELUDE перенесено до src-tauri/gui_prelude.py (runner.py, режим check/gui).

  // ---------- виконання коду ----------

  function seedPrefix(runtime) {
    var parts = [];
    if (runtime && runtime.random_seed != null && runtime.random_seed !== "") {
      parts.push("try:\n    import random\n    random.seed(" + parseInt(runtime.random_seed, 10) + ")\nexcept Exception:\n    pass");
    }
    return parts.join("\n") + (parts.length ? "\n" : "");
  }

  // Виконує програму учня/еталона з фіксованим stdin у CPython.
  // Повертає {stdout, stderr, exit_code, exception:{type,message}|null, prompts}.
  async function runConsoleProgram(source, name, stdinText, timeout, promptsInStdout, guiSafe, files, runtime) {
    if (!pyAvailable()) {
      return { stdout: "", stderr: "", exit_code: 1,
               exception: { type: "Error", message: desktopRequired() }, prompts: [] };
    }
    var raw = stdinText || "";
    var all = raw.split("\n");
    if (raw.endsWith("\n") && all.length > 0) all.pop();
    var res = await PyBridge.check({
      kind: "console",
      source: source,
      name: name || "program.py",
      files: files || {},
      timeout: timeout || 20,
      stdin_lines: raw === "" ? [] : all,
      prompts_in_stdout: !!promptsInStdout,
      gui_safe: !!guiSafe,
      random_seed: seedOf(runtime)
    });
    var exc = res.exception || normException(res);
    return {
      stdout: res.stdout || "",
      stderr: res.stderr || "",
      exit_code: (res.exit_code == null ? (exc ? 1 : 0) : res.exit_code),
      exception: exc,
      prompts: res.prompts || []
    };
  }

  function splitStatements(s) {
    var parts = [], cur = "", depth = 0, i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "#") break;
      if (c === '"' || c === "'") {
        var Q = s.substr(i, 3) === c + c + c ? c + c + c : c;
        cur += Q; i += Q.length;
        while (i < s.length) {
          if (s.charAt(i) === "\\") { cur += s.substr(i, 2); i += 2; continue; }
          if (s.substr(i, Q.length) === Q) { cur += Q; i += Q.length; break; }
          cur += s.charAt(i++);
        }
        continue;
      }
      if ("([{".indexOf(c) >= 0) depth++;
      else if (")]}".indexOf(c) >= 0) depth--;
      if (c === ";" && depth === 0) { parts.push(cur.trim()); cur = ""; i++; continue; }
      cur += c; i++;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts.filter(function (p) { return p; });
  }

  // Виконує модуль учня/еталона в CPython і викликає вирази тестів
  // (setup-оператори + останній вираз) у копії простору імен модуля.
  async function runFunctionProgram(source, name, exprs, timeout, caseTimeout, files, runtime) {
    var reqExprs = (exprs || []).map(function (expr) {
      var parts = splitStatements(String(expr));
      return {
        setup: parts.slice(0, Math.max(0, parts.length - 1)),
        expr: (parts[parts.length - 1] || "").trim(),
        raw: expr
      };
    });
    if (!pyAvailable()) {
      var msg = desktopRequired();
      return {
        load_error: { type: "Error", message: msg },
        cases: reqExprs.map(function (e) {
          return { expr: e.raw, repr: null, type: null, stdout: "",
                   exception: { type: "Error", message: msg } };
        }),
        stdout: ""
      };
    }
    var res = await PyBridge.check({
      kind: "functions",
      source: source,
      name: name || "module.py",
      files: files || {},
      timeout: timeout || 20,
      case_timeout: caseTimeout || 3,
      random_seed: seedOf(runtime),
      input_eof_message: tr("chk_input_unavailable", "input() недоступний у режимі перевірки функцій"),
      exprs: reqExprs
    });
    var loadError = res.load_error || normException(res);
    var cases = (res.cases || []).map(function (c, i) {
      return {
        expr: reqExprs[i] ? reqExprs[i].raw : c.expr,
        repr: c.repr,
        type: c.type,
        stdout: c.stdout || "",
        exception: c.exception || null
      };
    });
    return { load_error: loadError, cases: cases, stdout: res.stdout || "" };
  }

  // Виконує GUI-програму в CPython із GUI-прелюдією (src-tauri/gui_prelude.py):
  // справжній tkinter, mainloop підмінено сеансом дій, знімки дерев віджетів.
  async function runGuiProgram(source, name, actions, timeout, files, runtime) {
    if (!pyAvailable()) {
      return { steps: [], error: desktopRequired(), done: true };
    }
    var res = await PyBridge.check({
      kind: "gui",
      source: source,
      name: name || "program.py",
      files: files || {},
      timeout: timeout || 20,
      random_seed: seedOf(runtime),
      actions: (actions || []).map(function (a) {
        return { type: a.type, nth: a.nth, arg: a.arg, raw: a.raw };
      }),
      labels: {
        initial: tr("chk_initial_state", "Початковий стан"),
        messages: {
          entry: tr("chk_msg_entry", "поле введення"),
          not_found: tr("chk_msg_not_found", "не знайдено %s (№%d, всього знайдено %d)"),
          no_widget_text: tr("chk_msg_no_widget_text", "не знайдено віджет з текстом %r (№%d)"),
          no_menu_item: tr("chk_msg_no_menu_item", "немає пункту меню %r"),
          unknown_action: tr("chk_msg_unknown_action", "невідома дія %r"),
          mainloop_no_window: tr("chk_msg_mainloop_no_window", "mainloop() викликано без створеного вікна"),
          no_tk_window: tr("chk_msg_no_tk_window", "Не знайдено вікно tkinter (ні mainloop, ні root, ні create_app()).")
        }
      }
    });
    if (res.error && !res.steps) {
      return { steps: [], error: String(res.error), done: true };
    }
    return { steps: res.steps || [], error: res.error || null, done: !!res.done };
  }

  // ---------- парсери ----------
  function _weightOf(name) {
    var m = String(name).match(/\[x(\d+)\]\s*$/i);
    return m ? Math.max(1, parseInt(m[1], 10)) : 1;
  }

  function parseConsoleCases(text) {
    var cases = [];
    var cur = null;
    (text || "").split("\n").forEach(function (line) {
      if (line.indexOf("===") === 0) {
        if (cur) cases.push(cur);
        cur = { name: line.replace(/^=+/, "").trim() || (tr("chk_test_word", "Тест ") + (cases.length + 1)), lines: [] };
        return;
      }
      var stripped = line.trim();
      if (!stripped || stripped.charAt(0) === "#") return;
      if (!cur) cur = { name: tr("chk_test_word", "Тест ") + "1", lines: [] };
      // decode
      var s = line.replace(/\r$/, "");
      var low = s.trim().toLowerCase();
      if (low === "<порожньо>" || low === "<empty>") s = "";
      if (s.length > 1 && s.charAt(0) === "\\" && "#<=\\".indexOf(s.charAt(1)) >= 0) s = s.slice(1);
      cur.lines.push(s);
    });
    if (cur) cases.push(cur);
    var out = cases.map(function (c) {
      var lines = c.lines;
      return { name: c.name, lines: lines, stdin: lines.length ? (lines.join("\n") + "\n") : "" };
    });
    if (!out.length) out = [{ name: tr("chk_no_input_data", "Без вхідних даних"), lines: [], stdin: "" }];
    return out;
  }

  function parseFunctionCases(text) {
    var out = [];
    (text || "").split("\n").forEach(function (line) {
      var t = line.trim();
      if (!t || t.charAt(0) === "#") return;
      var w = 1;
      var m = t.match(/^\[x(\d+)\]\s*(.+)$/i);
      if (m) { w = Math.max(1, parseInt(m[1], 10)); t = m[2].trim(); }
      out.push({ expr: t, weight: w });
    });
    return out;
  }

  var _REQ_VERBS = { require: "require", "вимагати": "require", forbid: "forbid", "заборонити": "forbid" };
  var _REQ_NOARG = { for: 1, while: 1, if: 1, try: 1, with: 1, lambda: 1, comprehension: 1, global: 1 };
  var _REQ_OPTARG = { def: 1, class: 1, recursion: 1 };
  var _REQ_ARG = { import: 1, call: 1 };

  function parseRequirements(text) {
    var rules = [];
    var errors = [];
    (text || "").split("\n").forEach(function (line, idx) {
      var t = line.split("#", 1)[0].trim();
      if (!t) return;
      var parts = t.split(/\s+/);
      var verb = _REQ_VERBS[(parts[0] || "").toLowerCase()];
      var kind = (parts[1] || "").toLowerCase();
      kind = (kind === "comp") ? "comprehension" : kind;
      var arg = parts[2] || "";
      var ln = idx + 1;
      if (!verb) errors.push(tr("chk_line", "рядок ") + ln + tr("chk_req_expected_verb", ": очікується require/forbid (вимагати/заборонити), а не «") + parts[0] + "»");
      else if (!(_REQ_NOARG[kind] || _REQ_OPTARG[kind] || _REQ_ARG[kind])) errors.push(tr("chk_line", "рядок ") + ln + tr("chk_req_unknown_kind", ": невідомий вид «") + kind + "»");
      else if (_REQ_ARG[kind] && !arg) errors.push(tr("chk_line", "рядок ") + ln + tr("chk_req_for", ": для «") + kind + tr("chk_req_name_needed", "» потрібна назва"));
      else rules.push({ verb: verb, kind: kind, arg: arg });
    });
    return { rules: rules, errors: errors };
  }

  function parseActions(text) {
    var actions = [];
    (text || "").split("\n").forEach(function (line) {
      line = line.trim();
      if (!line || line.charAt(0) === "#") return;
      var m = line.match(/^(\w+)(?:\[(\d+)\])?(?:\s+(.*))?$/);
      if (!m) return;
      var arg = (m[3] || "").trim();
      if (arg.length >= 2 && arg.charAt(0) === arg.charAt(arg.length - 1) && "\"'".indexOf(arg.charAt(0)) >= 0) arg = arg.slice(1, -1);
      actions.push({ type: m[1].toLowerCase(), nth: parseInt(m[2] || "1", 10), arg: arg, raw: line });
    });
    return actions;
  }

  function detectMode(source) {
    return /\b[Tt]kinter\b/.test(source || "") ? "gui" : "console";
  }

  // ---------- SequenceMatcher (difflib) ----------
  function findLongestMatch(a, b, alo, ahi, blo, bhi) {
    var besti = alo, bestj = blo, bestsize = 0;
    var j2len = {};
    for (var i = alo; i < ahi; i++) {
      var newj2len = {};
      for (var j = blo; j < bhi; j++) {
        if (a[i] === b[j]) {
          var k = (j2len[j - 1] || 0) + 1;
          newj2len[j] = k;
          if (k > bestsize) { bestsize = k; besti = i - k + 1; bestj = j - k + 1; }
        }
      }
      j2len = newj2len;
    }
    return { i: besti, j: bestj, size: bestsize };
  }
  function getOpcodes(a, b) {
    var opcodes = [];
    function recurse(alo, ahi, blo, bhi) {
      var x = findLongestMatch(a, b, alo, ahi, blo, bhi);
      if (x.size === 0) {
        if (alo < ahi && blo < bhi) opcodes.push(["replace", alo, ahi, blo, bhi]);
        else if (alo < ahi) opcodes.push(["delete", alo, ahi, blo, blo]);
        else if (blo < bhi) opcodes.push(["insert", alo, alo, blo, bhi]);
        return;
      }
      var k = x.i, l = x.j, size = x.size;
      if (alo < k || blo < l) recurse(alo, k, blo, l);
      if (size > 0) opcodes.push(["equal", k, k + size, l, l + size]);
      if (k + size < ahi || l + size < bhi) recurse(k + size, ahi, l + size, bhi);
    }
    recurse(0, a.length, 0, b.length);
    // merge adjacent same-tag
    var merged = [];
    opcodes.forEach(function (op) {
      if (merged.length && merged[merged.length - 1][0] === op[0] &&
          merged[merged.length - 1][2] === op[1] && merged[merged.length - 1][4] === op[3]) {
        var last = merged[merged.length - 1];
        last[2] = op[2];
        last[4] = op[4];
      } else {
        merged.push([op[0], op[1], op[2], op[3], op[4]]);
      }
    });
    return merged;
  }

  // ---------- console comparison ----------
  function _consoleLines(text, opts) {
    opts = opts || {};
    var lines = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    if (opts.console_ignore_ws !== false) {
      var out = [];
      lines.forEach(function (l) { if (l.trim()) out.push(l.trim().replace(/\s+/g, " ")); });
      lines = out;
    } else {
      lines = lines.map(function (l) { return l.replace(/\s+$/g, ""); });
      while (lines.length && !lines[lines.length - 1]) lines.pop();
    }
    if (opts.console_ignore_case) lines = lines.map(function (l) { return l.toLowerCase(); });
    return lines;
  }

  function _canonToken(tok, nd) {
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok)) return tok;
    var x = parseFloat(tok);
    if (!isFinite(x)) return tok;
    var s = x.toFixed(nd);
    s = s.replace(/0+$/, "").replace(/\.$/, "");
    if (s === "-0" || s === "") s = "0";
    return s;
  }

  function compareOutput(a, b, opts, maxShow) {
    opts = opts || {};
    maxShow = maxShow || 8;
    var la = _consoleLines(a, opts);
    var lb = _consoleLines(b, opts);
    var tol = parseFloat(opts.console_float_tol || 0);
    var ca = la, cb = lb;
    if (tol > 0) {
      var nd = Math.max(0, Math.round(-Math.log10(tol)));
      ca = la.map(function (l) { return l.split(/\s+/).map(function (t) { return _canonToken(t, nd); }).join(" "); });
      cb = lb.map(function (l) { return l.split(/\s+/).map(function (t) { return _canonToken(t, nd); }).join(" "); });
    }
    var diffs = [];
    var ops = getOpcodes(ca, cb);
    ops.forEach(function (op) {
      if (op[0] === "equal") return;
      var i1 = op[1], i2 = op[2], j1 = op[3], j2 = op[4];
      var n = Math.max(i2 - i1, j2 - j1);
      for (var k = 0; k < n; k++) {
        var i = i1 + k, j = j1 + k;
        var sa = (i < i2) ? la[i] : null;
        var sb = (j < j2) ? lb[j] : null;
        if (sa !== null && sb !== null) diffs.push(tr("chk_line", "рядок ") + (i + 1) + ": " + tr("chk_sample", "зразок=") + JSON.stringify(sa) + ", " + tr("chk_student", "учень=") + JSON.stringify(sb));
        else if (sa !== null) diffs.push(tr("chk_line", "рядок ") + (i + 1) + ": " + tr("chk_missing_in_student", "у учня відсутній ") + JSON.stringify(sa));
        else diffs.push(tr("chk_line", "рядок ") + (j + 1) + " " + tr("chk_student_word", "учня: зайвий ") + JSON.stringify(sb));
      }
    });
    if (diffs.length > maxShow) {
      var extra = diffs.length - maxShow;
      diffs = diffs.slice(0, maxShow).concat([tr("chk_more_plain", "… ще ") + extra + tr("chk_output_diffs", " відмінностей виводу")]);
    }
    return diffs;
  }

  // ---------- tagged literal eval ----------
  function literalEval(src) {
    // returns {ok: bool, value: tagged}
    src = String(src || "").trim();
    if (!src) return { ok: false, value: null };
    try {
      // use a recursive descent parser
      var p = { s: src, i: 0 };
      function skipWs() { while (p.i < p.s.length && /\s/.test(p.s.charAt(p.i))) p.i++; }
      function parse() {
        skipWs();
        var v = parseValue();
        skipWs();
        if (p.i !== p.s.length) throw new Error("trailing");
        return v;
      }
      function parseValue() {
        skipWs();
        if (p.i >= p.s.length) throw new Error("unexpected end");
        var c = p.s.charAt(p.i);
        if (c === "[" ) return parseList();
        if (c === "(" ) return parseTuple();
        if (c === "{" ) return parseDict();
        if (c === "'" || c === '"') return parseStr();
        // bool / None
        if (p.s.substr(p.i, 4) === "True") { p.i += 4; return { t: "bool", v: true }; }
        if (p.s.substr(p.i, 5) === "False") { p.i += 5; return { t: "bool", v: false }; }
        if (p.s.substr(p.i, 4) === "None") { p.i += 4; return { t: "none" }; }
        // number
        var m = p.s.slice(p.i).match(/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/);
        if (m) {
          p.i += m[0].length;
          var num = parseFloat(m[0]);
          var isInt = m[0].indexOf(".") < 0 && m[0].indexOf("e") < 0 && m[0].indexOf("E") < 0;
          return { t: "num", v: num, int: isInt };
        }
        throw new Error("unexpected char " + c);
      }
      function parseStr() {
        var quote = p.s.charAt(p.i);
        p.i++;
        var out = "";
        while (p.i < p.s.length && p.s.charAt(p.i) !== quote) {
          if (p.s.charAt(p.i) === "\\") {
            p.i++;
            var e = p.s.charAt(p.i);
            var map = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0" };
            out += (map[e] !== undefined) ? map[e] : e;
            p.i++;
          } else {
            out += p.s.charAt(p.i);
            p.i++;
          }
        }
        if (p.i >= p.s.length) throw new Error("unterminated string");
        p.i++; // closing quote
        return { t: "str", v: out };
      }
      function parseList() {
        p.i++; // [
        skipWs();
        var items = [];
        if (p.s.charAt(p.i) === "]") { p.i++; return { t: "list", v: items }; }
        while (true) {
          items.push(parseValue());
          skipWs();
          if (p.s.charAt(p.i) === ",") { p.i++; skipWs(); if (p.s.charAt(p.i) === "]") { p.i++; break; } continue; }
          if (p.s.charAt(p.i) === "]") { p.i++; break; }
          throw new Error("expected , or ]");
        }
        return { t: "list", v: items };
      }
      function parseTuple() {
        p.i++; // (
        skipWs();
        var items = [];
        if (p.s.charAt(p.i) === ")") { p.i++; return { t: "tuple", v: items }; }
        while (true) {
          items.push(parseValue());
          skipWs();
          if (p.s.charAt(p.i) === ",") { p.i++; skipWs(); if (p.s.charAt(p.i) === ")") { p.i++; break; } continue; }
          if (p.s.charAt(p.i) === ")") { p.i++; break; }
          throw new Error("expected , or )");
        }
        return { t: "tuple", v: items };
      }
      function parseDict() {
        p.i++; // {
        skipWs();
        var pairs = [];
        if (p.s.charAt(p.i) === "}") { p.i++; return { t: "dict", v: pairs }; }
        while (true) {
          var key = parseValue();
          skipWs();
          if (p.s.charAt(p.i) !== ":") throw new Error("expected :");
          p.i++;
          var val = parseValue();
          pairs.push([key, val]);
          skipWs();
          if (p.s.charAt(p.i) === ",") { p.i++; skipWs(); if (p.s.charAt(p.i) === "}") { p.i++; break; } continue; }
          if (p.s.charAt(p.i) === "}") { p.i++; break; }
          throw new Error("expected , or }");
        }
        return { t: "dict", v: pairs };
      }
      var value = parse();
      return { ok: true, value: value };
    } catch (e) {
      return { ok: false, value: null };
    }
  }

  function valuesEqual(a, b, tol) {
    if (!a || !b) {
      // handle null/undefined (none)
      if (a === b) return true;
      if (a && a.t === "none" && b && b.t === "none") return true;
      return false;
    }
    if (a.t === "bool" || b.t === "bool") {
      return a.t === "bool" && b.t === "bool" && a.v === b.v;
    }
    if (a.t === "num" && b.t === "num") {
      if (a.v === b.v) return true;
      if (isNaN(a.v) && isNaN(b.v)) return true;
      if (tol > 0) {
        var d = Math.abs(a.v - b.v);
        return d <= tol || d <= tol * Math.max(Math.abs(a.v), Math.abs(b.v));
      }
      return false;
    }
    if (a.t === "str" && b.t === "str") return a.v === b.v;
    if (a.t === "none" && b.t === "none") return true;
    if (a.t === "list" && b.t === "list") {
      if (a.v.length !== b.v.length) return false;
      for (var i = 0; i < a.v.length; i++) if (!valuesEqual(a.v[i], b.v[i], tol)) return false;
      return true;
    }
    if (a.t === "tuple" && b.t === "tuple") {
      if (a.v.length !== b.v.length) return false;
      for (var i = 0; i < a.v.length; i++) if (!valuesEqual(a.v[i], b.v[i], tol)) return false;
      return true;
    }
    if (a.t === "dict" && b.t === "dict") {
      if (a.v.length !== b.v.length) return false;
      // keys
      var ka = a.v.map(function (p) { return JSON.stringify(p[0]); }).sort();
      var kb = b.v.map(function (p) { return JSON.stringify(p[0]); }).sort();
      if (ka.join("|") !== kb.join("|")) return false;
      for (var i = 0; i < a.v.length; i++) {
        // find matching key in b
        var found = false;
        for (var j = 0; j < b.v.length; j++) {
          if (JSON.stringify(a.v[i][0]) === JSON.stringify(b.v[j][0])) {
            if (!valuesEqual(a.v[i][1], b.v[j][1], tol)) return false;
            found = true; break;
          }
        }
        if (!found) return false;
      }
      return true;
    }
    return false;
  }

  // ---------- AST-based requirements ----------
  // AST-факти з CPython (ast): {defs, classes, imports, calls, recursive, counts}
  // або null при синтаксичній помилці / недоступності бекенду.
  async function codeFacts(source) {
    codeFacts._syntax = null;
    if (!pyAvailable()) return null;
    var res;
    try {
      res = await PyBridge.check({ kind: "analyze", source: source });
    } catch (e) {
      codeFacts._syntax = String(e && e.message || e);
      return null;
    }
    if (!res || res.syntax_error) {
      codeFacts._syntax = res ? String(res.syntax_error) : "?";
      return null;
    }
    return {
      defs: new Set(res.defs || []),
      classes: new Set(res.classes || []),
      imports: new Set(res.imports || []),
      calls: new Set(res.calls || []),
      recursive: new Set(res.recursive || []),
      counts: res.counts || {}
    };
  }

  async function checkRequirements(source, rules) {
    if (!rules || !rules.length) return [];
    var facts = await codeFacts(source);
    if (!facts) {
      if (!pyAvailable()) return [desktopRequired()];
      return [tr("chk_syntax_error", "синтаксична помилка: ") + (codeFacts._syntax || "")];
    }
    var problems = [];
    rules.forEach(function (r) {
      var kind = r.kind, arg = r.arg;
      var present = false;
      if (kind === "def") present = arg ? facts.defs.has(arg) : facts.defs.size > 0;
      else if (kind === "class") present = arg ? facts.classes.has(arg) : facts.classes.size > 0;
      else if (kind === "recursion") present = arg ? facts.recursive.has(arg) : facts.recursive.size > 0;
      else if (kind === "import") present = facts.imports.has(arg);
      else if (kind === "call") present = facts.calls.has(arg);
      else present = (facts.counts[kind] || 0) > 0;
      var what = reqDescribe(kind, arg);
      if (r.verb === "require" && !present) problems.push(tr("chk_missing", "відсутнє: ") + what);
      else if (r.verb === "forbid" && present) problems.push(tr("chk_forbidden", "заборонено, але є: ") + what);
    });
    return problems;
  }

  function reqDescribe(kind, arg) {
    if (kind === "def") return arg ? (tr("chk_kind_function", "функція ") + arg + "()") : tr("chk_kind_function_decl", "оголошення функції");
    if (kind === "class") return arg ? (tr("chk_kind_class", "клас ") + arg) : tr("chk_kind_class_decl", "оголошення класу");
    if (kind === "recursion") return arg ? (tr("chk_kind_recursion", "рекурсія у ") + arg + "()") : tr("chk_kind_recursion_plain", "рекурсія");
    if (kind === "import") return tr("chk_kind_import", "імпорт ") + arg;
    if (kind === "call") return tr("chk_kind_call", "виклик ") + arg + "()";
    var names = { for: tr("chk_kind_for", "цикл for"), while: tr("chk_kind_while", "цикл while"), if: tr("chk_kind_if", "умовний оператор if"), try: tr("chk_kind_try", "try/except"), with: tr("chk_kind_with", "оператор with"), lambda: tr("chk_kind_lambda", "lambda-вираз"), comprehension: tr("chk_kind_comprehension", "включення (comprehension)"), global: tr("chk_kind_global", "оператор global") };
    return names[kind] || kind;
  }

  // ---------- GUI tree comparison ----------
  var CORE_KEYS = ["class", "text", "state", "value", "selected", "values", "curselection", "show", "orient", "from", "to", "title", "entries", "rows", "columns", "tabs", "tab_selected", "items", "has_image"];
  var KEY_UA = { class: tr("chk_key_class", "клас"), text: tr("chk_key_text", "текст"), state: tr("chk_key_state", "стан"), value: tr("chk_key_value", "значення"), selected: tr("chk_key_selected", "вибрано"), values: tr("chk_key_values", "список значень"), curselection: tr("chk_key_curselection", "виділення"), show: "show", orient: "orient", from: "from", to: "to", title: tr("chk_key_title", "заголовок вікна"), entries: tr("chk_key_entries", "пункти меню"), rows: tr("chk_key_rows", "рядки таблиці"), columns: tr("chk_key_columns", "стовпці"), tabs: tr("chk_key_tabs", "вкладки"), tab_selected: tr("chk_key_tab_selected", "активна вкладка"), items: tr("chk_key_items", "елементи Canvas"), has_image: tr("chk_key_has_image", "зображення") };
  var TTK_PLAIN = { Button: 1, Entry: 1, Frame: 1, Label: 1, Checkbutton: 1, Radiobutton: 1, Scale: 1, Labelframe: 1, Scrollbar: 1, Progressbar: 1, Notebook: 1, Panedwindow: 1, Spinbox: 1, Separator: 1, Sizegrip: 1, Menubutton: 1 };
  var TEXT_KEYS = { text: 1, value: 1, values: 1, selected: 1, title: 1, entries: 1, rows: 1, columns: 1, tabs: 1, tab_selected: 1 };

  function _empty(v) { return v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0); }

  function _normText(v, opts) {
    if (typeof v === "string") {
      if (opts.gui_ignore_ws !== false) v = v.split(/\s+/).filter(function (x) { return x; }).join(" ");
      if (opts.gui_ignore_punct) v = v.replace(/^[\s\t:;.,!?…\-–—]+|[\s\t:;.,!?…\-–—]+$/g, "");
      if (opts.gui_ignore_case) v = v.toLowerCase();
      return v;
    }
    if (Array.isArray(v)) return v.map(function (x) { return _normText(x, opts); });
    if (v && typeof v === "object") {
      var o = {};
      Object.keys(v).forEach(function (k) { o[k] = _normText(v[k], opts); });
      return o;
    }
    return v;
  }

  function _cls(n, opts) {
    var c = n["class"] || "";
    if (opts.loose_ttk && c.charAt(0) === "T" && TTK_PLAIN[c.slice(1)]) return c.slice(1);
    return c;
  }

  function _flat(n, opts) {
    var out = {};
    CORE_KEYS.forEach(function (k) {
      if (k === "text" && opts.gui_ignore_text) return;
      var v = n[k];
      if (TEXT_KEYS[k]) v = _normText(v, opts);
      if (!_empty(v)) out[k] = v;
    });
    out["class"] = _cls(n, opts);
    if (opts.style) {
      var st = n.style || {};
      Object.keys(st).forEach(function (k) {
        if (opts.loose_ttk && (k === "bg" || k === "fg" || k === "font" || k === "relief" || k === "bd" || k === "padx" || k === "pady")) return;
        out[tr("chk_key_style", "стиль.") + k] = st[k];
      });
    }
    if (opts.layout) {
      var ly = n.layout || {};
      Object.keys(ly).forEach(function (k) { out[tr("chk_key_layout", "розташування.") + k] = ly[k]; });
    }
    return out;
  }

  function _label(n, opts) {
    var t = n.text;
    var c = _cls(n, opts);
    return (t ? (c + " «" + String(t).slice(0, 30) + "»") : c);
  }

  function _sig(n, opts) {
    var kids = (n.children || []).map(function (c) { return _sig(c, opts); }).sort().join(",");
    var txt = opts.gui_ignore_text ? "" : (n.text || "");
    return _cls(n, opts) + "|" + _normText(txt, opts) + "|" + _normText(n.value || "", opts) + "|[" + kids + "]";
  }

  function compareTrees(s, t, opts, path) {
    path = path || _label(s, opts);
    var diffs = [];
    var sn = _flat(s, opts), tn = _flat(t, opts);
    var keys = Object.keys(sn).concat(Object.keys(tn));
    var seen = {};
    var sortedKeys = Array.from(new Set(keys)).sort(function (x, y) {
      var ax = CORE_KEYS.indexOf(x) < 0 ? 1 : 0;
      var ay = CORE_KEYS.indexOf(y) < 0 ? 1 : 0;
      if (ax !== ay) return ax - ay;
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    sortedKeys.forEach(function (k) {
      if (sn[k] !== tn[k] && !(sn[k] === undefined && tn[k] === undefined)) {
        // compare with JSON
        if (JSON.stringify(sn[k]) !== JSON.stringify(tn[k])) {
          diffs.push(path + ": " + (KEY_UA[k] || k) + " (" + tr("chk_sample", "зразок=") + JSON.stringify(sn[k]) + ", " + tr("chk_student", "учень=") + JSON.stringify(tn[k]) + ")");
        }
      }
    });
    var sCh = s.children || [], tCh = t.children || [];
    if (!opts.ignore_order) {
      var mn = Math.min(sCh.length, tCh.length);
      for (var i = 0; i < mn; i++) diffs = diffs.concat(compareTrees(sCh[i], tCh[i], opts, path + " › " + _label(sCh[i], opts)));
      for (var i = sCh.length; i < tCh.length; i++) {} // no
      for (var i = mn; i < sCh.length; i++) diffs.push(path + tr("chk_missing_widget", ": відсутній віджет ") + _label(sCh[i], opts));
      for (var j = mn; j < tCh.length; j++) diffs.push(path + tr("chk_extra_widget", ": зайвий віджет ") + _label(tCh[j], opts));
      return diffs;
    }
    // ignore_order
    var usedT = new Set();
    var pairs = [];
    var restS = [];
    var tSigs = tCh.map(function (c) { return _sig(c, opts); });
    sCh.forEach(function (sc, i) {
      var ss = _sig(sc, opts);
      var found = false;
      tSigs.forEach(function (ts, j) {
        if (!found && !usedT.has(j) && ts === ss) { usedT.add(j); pairs.push([i, j]); found = true; }
      });
      if (!found) restS.push(i);
    });
    // cand
    var cand = [];
    restS.forEach(function (i) {
      tCh.forEach(function (tc, j) {
        if (!usedT.has(j) && _cls(sCh[i], opts) === _cls(tc, opts)) {
          cand.push([compareTrees(sCh[i], tc, opts).length, i, j]);
        }
      });
    });
    cand.sort(function (a, b) { return a[0] - b[0]; });
    var doneS = new Set();
    cand.forEach(function (c) {
      var i = c[1], j = c[2];
      if (doneS.has(i) || usedT.has(j)) return;
      doneS.add(i); usedT.add(j); pairs.push([i, j]);
    });
    pairs.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    pairs.forEach(function (pr) {
      diffs = diffs.concat(compareTrees(sCh[pr[0]], tCh[pr[1]], opts, path + " › " + _label(sCh[pr[0]], opts)));
    });
    var pairedS = new Set(pairs.map(function (p) { return p[0]; }));
    sCh.forEach(function (sc, i) {
      if (!pairedS.has(i)) diffs.push(path + tr("chk_missing_widget", ": відсутній віджет ") + _label(sc, opts));
    });
    tCh.forEach(function (tc, j) {
      if (!usedT.has(j)) diffs.push(path + tr("chk_extra_widget", ": зайвий віджет ") + _label(tc, opts));
    });
    return diffs;
  }

  // ---------- compare runs ----------
  function compareRuns(sample, student, opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    var rep = { fatal: [], warnings: [], steps: [], ndiffs: 0, ok: false };
    if (sample && sample.error) rep.fatal.push(tr("chk_sample_crash", "Зразок не запускається:\n") + sample.error);
    if (student && student.error) rep.fatal.push(tr("chk_student_crash", "Код учня не запускається:\n") + student.error);
    if (rep.fatal.length) { rep.ndiffs = rep.fatal.length; return rep; }
    var seen = new Set();
    var ss = sample.steps || [], st = student.steps || [];
    var n = Math.min(ss.length, st.length);
    for (var i = 0; i < n; i++) {
      var sStep = ss[i], tStep = st[i];
      var diffs = [];
      if (sStep.action_error) rep.warnings.push(tr("chk_sample_step", "[зразок] крок «") + sStep.label + "»: " + sStep.action_error);
      else if (tStep.action_error) diffs.push(tr("chk_action_failed_student", "дію не вдалося виконати в учня: ") + tStep.action_error);
      var a = sStep.tree, b = tStep.tree;
      var ac = !!(a && a.closed), bc = !!(b && b.closed);
      if (ac !== bc) diffs.push(tr("chk_window", "вікно ") + (ac ? tr("chk_closed_sample", "закрито в зразку") : tr("chk_closed_student", "закрито в учня")));
      else if (!ac && a && b) diffs = diffs.concat(compareTrees(a, b, opts));
      if (opts.dialogs) {
        var da = (sStep.dialogs || []).map(function (d) { return d.kind + ": " + _normText((d.message || "").trim(), opts); });
        var db = (tStep.dialogs || []).map(function (d) { return d.kind + ": " + _normText((d.message || "").trim(), opts); });
        if (JSON.stringify(da) !== JSON.stringify(db)) diffs.push(tr("chk_dialogs", "діалоги: зразок=") + JSON.stringify(da) + ", " + tr("chk_student", "учень=") + JSON.stringify(db));
      }
      var ea = sStep.errors || [], eb = tStep.errors || [];
      if (JSON.stringify(ea) !== JSON.stringify(eb)) diffs.push(tr("chk_callback_exc", "винятки в callback: зразок=") + JSON.stringify(ea) + ", " + tr("chk_student", "учень=") + JSON.stringify(eb));
      if (opts.stdout) {
        var xa = _normText(String(sStep.stdout || "").trim(), opts);
        var xb = _normText(String(tStep.stdout || "").trim(), opts);
        if (xa !== xb) diffs.push(tr("chk_print", "print: зразок=") + JSON.stringify(xa) + ", " + tr("chk_student", "учень=") + JSON.stringify(xb));
      }
      var newD = diffs.filter(function (d) { return !seen.has(d); });
      var repeated = diffs.length - newD.length;
      diffs.forEach(function (d) { seen.add(d); });
      rep.steps.push({ label: sStep.label, diffs: newD, repeated: repeated, weight: 1 });
      rep.ndiffs += newD.length;
    }
    rep.ok = rep.ndiffs === 0;
    return rep;
  }

  function compareConsoleRuns(sampleCases, studentCases, opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    var rep = { fatal: [], warnings: [], steps: [], ndiffs: 0, ok: false, mode: "console" };
    // sample errors
    for (var i = 0; i < sampleCases.length; i++) {
      var s = sampleCases[i][1];
      if (s && s.error) rep.fatal.push(tr("chk_sample_fail_test", "Зразок не виконується (тест «") + sampleCases[i][0] + tr("chk_sample_fail_test2", "»):\n") + s.error);
    }
    if (rep.fatal.length) { rep.ndiffs = rep.fatal.length; return rep; }
    // incomplete check
    sampleCases.forEach(function (sc) {
      var s = sc[1];
      if (s.exception && s.exception.type === "EOFError") {
        rep.incomplete = true;
        rep.warnings.push(tr("chk_incomplete_warn", "[зразок] тест «") + sc[0] + tr("chk_incomplete_warn2", "»: input() не отримав даних (EOFError) — вхідних рядків менше, ніж читає програма. Перевірка цього тесту НЕПОВНА: додайте рядки у вхідні дані."));
      }
    });
    for (var i = 0; i < sampleCases.length; i++) {
      var name = sampleCases[i][0];
      var s = sampleCases[i][1];
      var t = studentCases[i][1];
      var diffs = [];
      if (t && t.error) {
        diffs.push(tr("chk_program_failed", "програма не завершилась коректно: ") + String(t.error).split("\n")[0]);
      } else {
        diffs = diffs.concat(compareOutput(s.stdout, t.stdout, opts));
        var se = s.exception, te = t.exception;
        if ((se && se.type) !== (te && te.type)) diffs.push(tr("chk_exception", "виняток: зразок=") + JSON.stringify(_excStr(s)) + ", " + tr("chk_student", "учень=") + JSON.stringify(_excStr(t)));
        if (s.exit_code !== t.exit_code) diffs.push(tr("chk_exit_code", "код завершення: зразок=") + s.exit_code + ", " + tr("chk_student", "учень=") + t.exit_code);
      }
      rep.steps.push({ label: tr("chk_test", "Test: ") + name, diffs: diffs, repeated: 0, weight: _weightOf(name), sample_out: String(s.stdout || "").slice(0, 20000), student_out: (t && t.error ? "" : String(t.stdout || "")).slice(0, 20000) });
      rep.ndiffs += diffs.length;
    }
    rep.ok = rep.ndiffs === 0;
    return rep;
  }

  function _excStr(run) {
    var e = run.exception;
    return e ? (e.type + ": " + e.message) : null;
  }

  function compareFunctionRuns(sample, student, cases, opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    var rep = { fatal: [], warnings: [], steps: [], ndiffs: 0, ok: false, mode: "functions" };
    if (sample && sample.error) rep.fatal.push(tr("chk_sample_crash", "Зразок не запускається:\n") + sample.error);
    if (student && student.error) rep.fatal.push(tr("chk_student_crash", "Код учня не запускається:\n") + student.error);
    if (rep.fatal.length) { rep.ndiffs = rep.fatal.length; return rep; }
    var sl = sample.load_error, tl = student.load_error;
    if (sl) rep.warnings.push(tr("chk_module_load_warn", "[зразок] модуль завантажується з помилкою ") + sl.type + ": " + sl.message);
    if (tl && (!sl || sl.type !== tl.type)) {
      rep.steps.push({ label: tr("chk_load_module", "Завантаження модуля"), weight: 1, repeated: 0, diffs: [tr("chk_module_error", "помилка під час виконання модуля: ") + tl.type + ": " + tl.message] });
      rep.ndiffs += 1;
    }
    var tol = parseFloat(opts.console_float_tol || 0);
    var sc = sample.cases || [], tc = student.cases || [];
    cases.forEach(function (case_, ci) {
      var s_ = sc[ci] || {}, t_ = tc[ci] || {};
      var diffs = [];
      var se = s_.exception, te = t_.exception;
      if (se && te) {
        if (se.type !== te.type) diffs.push(tr("chk_exception", "виняток: зразок=") + se.type + ", " + tr("chk_student", "учень=") + te.type);
      } else if (se) {
        diffs.push(tr("chk_exception", "виняток: зразок=") + se.type + ": " + se.message + tr("chk_student_returned", ", учень повернув ") + (t_.repr));
      } else if (te) {
        diffs.push(tr("chk_result", "результат: зразок=") + (s_.repr) + tr("chk_student_exception", ", учень: виняток ") + te.type + ": " + te.message);
      } else {
        var ra = s_.repr, rb = t_.repr;
        if (ra !== rb) {
          var pa = literalEval(ra), pb = literalEval(rb);
          if (!(pa.ok && pb.ok && valuesEqual(pa.value, pb.value, tol))) {
            diffs.push(tr("chk_result", "результат: зразок=") + ra + ", " + tr("chk_student", "учень=") + rb);
          }
        }
      }
      if (opts.stdout && ((s_.stdout || "") || (t_.stdout || ""))) {
        compareOutput(s_.stdout || "", t_.stdout || "", opts).forEach(function (d) { diffs.push(tr("chk_print_word", "print: ") + d); });
      }
      rep.steps.push({ label: tr("chk_call", "Виклик: ") + case_.expr, diffs: diffs, repeated: 0, weight: case_.weight || 1 });
      rep.ndiffs += diffs.length;
    });
    rep.ok = rep.ndiffs === 0;
    return rep;
  }

  var DEFAULT_OPTS = {
    ignore_order: true, style: false, layout: false, stdout: false, dialogs: true, loose_ttk: false,
    console_ignore_ws: true, console_ignore_case: false, console_prompts: false, console_float_tol: 1e-6,
    gui_ignore_ws: true, gui_ignore_case: false, gui_ignore_punct: false, gui_ignore_text: false,
    random_seed: 12345, limit_output_kb: 1024, limit_memory_mb: 1024, func_case_timeout: 3.0,
    similarity_threshold: 0.9
  };

  function mergeReports(parts) {
    var rep = { fatal: [], warnings: [], steps: [], ndiffs: 0, ok: false, mode: "both" };
    parts.forEach(function (pt) {
      var tag = pt[0], r = pt[1];
      rep.fatal = rep.fatal.concat((r.fatal || []).map(function (f) { return "[" + tag + "] " + f; }));
      rep.warnings = rep.warnings.concat((r.warnings || []).map(function (w) { return w.charAt(0) === "[" ? w : "[" + tag + "] " + w; }));
      (r.steps || []).forEach(function (st) { rep.steps.push(Object.assign({}, st, { label: "[" + tag + "] " + st.label })); });
      rep.ndiffs += r.ndiffs || 0;
      if (r.incomplete) rep.incomplete = true;
    });
    rep.ok = parts.every(function (pt) { return pt[1].ok; });
    return rep;
  }

  function _addStatic(rep, problems, rulesExist) {
    if (!rulesExist) return;
    if (rep.fatal && rep.fatal.length) {
      rep.fatal = rep.fatal.concat(problems.map(function (p) { return tr("chk_req_prefix", "Вимоги до коду: ") + p; }));
      return;
    }
    rep.steps.unshift({ label: tr("chk_req_title", "Вимоги до коду"), diffs: problems, repeated: 0, weight: 1 });
    rep.ndiffs += problems.length;
    rep.ok = rep.ok && !problems.length;
  }

  function _finalize(rep, expectedTotal) {
    var steps = rep.steps || [];
    var total = steps.reduce(function (a, s) { return a + (s.weight || 1); }, 0);
    var earned = steps.reduce(function (a, s) { return a + ((s.diffs && s.diffs.length) ? 0 : (s.weight || 1)); }, 0);
    if (rep.fatal && rep.fatal.length) {
      earned = 0; total = Math.max(expectedTotal || 0, total, 1);
    } else if (total === 0) {
      earned = rep.ok ? 1 : 0; total = 1;
    }
    rep.earned = earned;
    rep.total = total;
    rep.percent = Math.round(100 * earned / total);
  }

  function formatReport(rep, maxPerStep) {
    maxPerStep = maxPerStep || 40;
    var out = [];
    if (rep.fatal && rep.fatal.length) {
      out.push({ tag: "err", text: tr("chk_crash", "💥 Не вдалося виконати програму") });
      if (rep.total !== undefined) out.push({ tag: "head", text: tr("chk_score", "Рівень: ") + rep.earned + tr("chk_of", " з ") + rep.total + " (" + rep.percent + "%)" });
      if (rep.similar) {
        var sim = rep.similar.slice(0, 5).map(function (r) { return r[0] + " (" + Math.round(r[1] * 100) + "%)"; }).join(", ");
        out.push({ tag: "warn", text: tr("chk_similar", "⚠ Схожа за структурою коду на: ") + sim });
      }
      (rep.fatal || []).forEach(function (f) { out.push({ tag: "", text: f }); });
      return out;
    }
    if (rep.ok) out.push({ tag: "ok", text: tr("chk_all_match_full", "<img src=\"./media/correct.png\" class=\"chk-ok-icon\" alt=\"✓\"> УСЕ ВІДПОВІДАЄ ЗРАЗКУ") });
    else out.push({ tag: "err", text: tr("chk_diffs", "❌ Проблем: ") + rep.ndiffs });
    if (rep.total !== undefined) out.push({ tag: "head", text: tr("chk_score", "Рівень: ") + rep.earned + tr("chk_of", " з ") + rep.total + " (" + rep.percent + "%)" });
    if (rep.similar) {
      var sim = rep.similar.slice(0, 5).map(function (r) { return r[0] + " (" + Math.round(r[1] * 100) + "%)"; }).join(", ");
      out.push({ tag: "warn", text: tr("chk_similar", "⚠ Схожа за структурою коду на: ") + sim });
    }
    if (rep.incomplete) out.push({ tag: "warn", text: tr("chk_incomplete", "⚠ Тести неповні: еталон прочитав менше рядків, ніж вимагає input(). Результат ненадійний — доповніть вхідні дані у завданні.") });
    (rep.warnings || []).forEach(function (w) {
      if (w.indexOf("EOFError") >= 0) out.push({ tag: "dim", text: "ℹ " + w });
      else out.push({ tag: "warn", text: "⚠ " + w });
    });
    (rep.steps || []).forEach(function (st) {
      out.push({ tag: "", text: "" });
      out.push({ tag: "head", text: "—— " + st.label + " ——" });
      if (!st.diffs || !st.diffs.length) {
        if (st.repeated) out.push({ tag: "dim", text: tr("chk_no_new_diffs", "  (нових відмінностей немає; ") + st.repeated + tr("chk_prev_remain", " попередніх лишаються)") });
        else out.push({ tag: "ok", text: tr("chk_step_match", "  <img src=\"./media/correct.png\" class=\"chk-ok-icon\" alt=\"✓\"> збігається") });
        return;
      }
      st.diffs.slice(0, maxPerStep).forEach(function (d) { out.push({ tag: "err", text: "  • " + d }); });
      if (st.diffs.length > maxPerStep) out.push({ tag: "dim", text: tr("chk_more", "  … ще ") + (st.diffs.length - maxPerStep) });
      if (st.repeated) out.push({ tag: "dim", text: tr("chk_prev_not_repeated", "  (+") + st.repeated + tr("chk_prev_not_repeated2", " попередніх відмінностей не повторюються)") });
    });
    return out;
  }

  // ---------- оркестратор ----------
  async function checkTask(task, code) {
    var opts = Object.assign({}, DEFAULT_OPTS, task.options || {});
    var mode = task.mode || "auto";
    if (mode === "auto") mode = detectMode(task.reference_code || "");
    var referenceCode = decodeRefCode(task.reference_code || "");
    var actions = parseActions(task.actions_text || "");
    var cases = parseConsoleCases(task.console_cases_text || "");
    var exprs = parseFunctionCases(task.function_cases_text || "");
    var reqParsed = parseRequirements(task.requirements_text || "");
    var rules = reqParsed.rules;
    var timeout = parseFloat(task.timeout || 20);
    var files = task.files || {};
    var runtime = { random_seed: (opts.random_seed != null ? opts.random_seed : DEFAULT_OPTS.random_seed) };

    var runFunc = mode === "functions";
    var runConsole = mode === "console" || (mode === "both" && /\binput\s*\(/.test(referenceCode));
    var runGui = !runFunc && mode !== "console";

    // reference runs
    var sampleConsole = null, sampleGui = null, sampleFunc = null;
    if (runConsole) {
      sampleConsole = [];
      for (var i = 0; i < cases.length; i++) {
        var c = cases[i];
        var r = await runConsoleProgram(referenceCode, "sample.py", c.stdin, timeout, !!opts.console_prompts, mode === "both", files, runtime);
        sampleConsole.push([c.name, r]);
      }
    }
    if (runGui) {
      sampleGui = await runGuiProgram(referenceCode, "sample.py", actions, timeout, files, runtime);
    }
    if (runFunc) {
      sampleFunc = await runFunctionProgram(referenceCode, "sample.py", exprs.map(function (e) { return e.expr; }), timeout, parseFloat(opts.func_case_timeout || 3), files, runtime);
    }

    // student runs
    var studentConsole = null, studentGui = null, studentFunc = null;
    if (runConsole) {
      studentConsole = [];
      for (var i = 0; i < cases.length; i++) {
        var c = cases[i];
        var r = await runConsoleProgram(code, "student.py", c.stdin, timeout, !!opts.console_prompts, mode === "both", files, runtime);
        studentConsole.push([c.name, r]);
      }
    }
    if (runGui) {
      studentGui = await runGuiProgram(code, "student.py", actions, timeout, files, runtime);
    }
    if (runFunc) {
      studentFunc = await runFunctionProgram(code, "student.py", exprs.map(function (e) { return e.expr; }), timeout, parseFloat(opts.func_case_timeout || 3), files, runtime);
    }

    // build report
    var parts = [];
    if (runConsole) {
      var repC = compareConsoleRuns(sampleConsole, studentConsole, opts);
      parts.push([tr("chk_console", "Console"), repC]);
    }
    if (runGui) {
      var repG = compareRuns(sampleGui, studentGui, opts);
      parts.push([tr("chk_gui", "GUI"), repG]);
    }
    if (runFunc) {
      var repF = compareFunctionRuns(sampleFunc, studentFunc, exprs, opts);
      parts.push([tr("chk_functions", "Функції"), repF]);
    }
    var rep;
    if (parts.length === 1) rep = parts[0][1];
    else rep = mergeReports(parts);

    // static requirements
    var rprob = await checkRequirements(code, rules);
    _addStatic(rep, rprob, rules.length > 0);

    // expected total
    var expected = 0;
    if (runConsole) expected += cases.reduce(function (a, c) { return a + _weightOf(c.name); }, 0);
    if (runGui) expected += (sampleGui && sampleGui.steps ? sampleGui.steps.length : 0) || 1;
    if (runFunc) expected += exprs.reduce(function (a, c) { return a + (c.weight || 1); }, 0);
    if (rules.length) expected += 1;
    _finalize(rep, expected);

    return rep;
  }

  Checker.checkTask = checkTask;
  Checker.formatReport = formatReport;
  Checker.runConsoleProgram = runConsoleProgram;
  Checker.runFunctionProgram = runFunctionProgram;
  Checker.runGuiProgram = runGuiProgram;
  Checker.parseConsoleCases = parseConsoleCases;
  Checker.parseFunctionCases = parseFunctionCases;
  Checker.parseRequirements = parseRequirements;
  Checker.parseActions = parseActions;
  Checker.detectMode = detectMode;

  // ---------- Кодування/розкодування reference_code (XOR + Base64) ----------
  var TASK_KEY = "YepythonRefCode2026";
  function encodeRefCode(code) {
    if (!code) return code;
    var xored = "";
    for (var i = 0; i < code.length; i++) {
      xored += String.fromCharCode(code.charCodeAt(i) ^ TASK_KEY.charCodeAt(i % TASK_KEY.length));
    }
    return "ENC:" + btoa(unescape(encodeURIComponent(xored)));
  }
  function decodeRefCode(code) {
    if (!code || String(code).indexOf("ENC:") !== 0) return code;
    try {
      var b64 = String(code).slice(4);
      var xored = decodeURIComponent(escape(atob(b64)));
      var dec = "";
      for (var i = 0; i < xored.length; i++) {
        dec += String.fromCharCode(xored.charCodeAt(i) ^ TASK_KEY.charCodeAt(i % TASK_KEY.length));
      }
      return dec;
    } catch (e) {
      return code;
    }
  }

  // ---------- UI ----------
  var taskData = null;
  var taskUrl = null;

  // Сигнал для index.html, що checker.js завантажено
  window.__checkerLoaded = true;

  // Експорт pickTaskFile для кнопки Exam у десктопному застосунку
  // (відкриває діалог вибору файлу завдання з комп'ютера)
  window.__pickTaskFile = pickTaskFile;

  // ---------- Облік виконання завдання ----------
  var taskStarted = false;
  var taskStartTime = 0;
  var keystrokeCount = 0;
  var pasteCount = 0;
  var pastedChars = 0;
  var checkCount = 0;
  var lastCheckResult = null;
  var userIP = "";

  async function fetchUserIP() {
    if (userIP) return userIP;
    var services = ["https://api.ipify.org?format=json", "https://ipapi.co/json/"];
    for (var i = 0; i < services.length; i++) {
      try {
        var resp = await fetch(services[i], { mode: "cors" });
        if (!resp.ok) continue;
        var data = await resp.json();
        userIP = data.ip || data.IP || "";
        if (userIP) return userIP;
      } catch (e) {}
    }
    // fallback: try text endpoint
    try {
      var resp = await fetch("https://api.ipify.org", { mode: "cors" });
      userIP = (await resp.text()).trim();
    } catch (e) {}
    return userIP;
  }

  function resetTaskStats() {
    taskStarted = true;
    taskStartTime = Date.now();
    keystrokeCount = 0;
    pasteCount = 0;
    pastedChars = 0;
    checkCount = 0;
    lastCheckResult = null;
  }

  function formatDuration(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    return m + " " + tr("exam_min_short", "хв") + " " + s + " " + tr("exam_sec_short", "с");
  }

  function saveSubmitImage() {
    var container = document.getElementById("exam_qr_container");
    if (!container) return;
    var qrCanvas = container.querySelector("canvas");
    var qrImg = container.querySelector("img");
    // Build a composite canvas
    var W = 760, H = 420;
    var canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext("2d");
    // background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#000000";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(tr("exam_submit_dialog_title", "Submit"), 20, 30);
    // draw table text (re-read from dialog)
    var dialog = document.getElementById("exam_submit_dialog");
    var rows = dialog ? dialog.querySelectorAll("tr") : [];
    var y = 60;
    rows.forEach(function (tr) {
      var cells = tr.querySelectorAll("td");
      if (cells.length >= 2) {
        ctx.font = "bold 13px sans-serif";
        ctx.fillStyle = "#333";
        ctx.fillText(cells[0].textContent, 20, y);
        ctx.font = "13px sans-serif";
        ctx.fillStyle = "#000";
        ctx.fillText(cells[1].textContent, 260, y);
        y += 22;
      }
    });
    // draw QR code to the right
    var qrX = 500, qrY = 50, qrSize = 160;
    // red border
    ctx.strokeStyle = "#ff0000";
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX - 2, qrY - 2, qrSize + 4, qrSize + 4);
    if (qrCanvas) {
      ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
    } else if (qrImg && qrImg.src) {
      var img = new Image();
      img.onload = function () {
        ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
        downloadCanvas(canvas);
      };
      img.src = qrImg.src;
      return;
    }
    downloadCanvas(canvas);
  }

  function downloadCanvas(canvas) {
    var url = canvas.toDataURL("image/png");
    if (window.PyBridge && PyBridge.available()) {
      var b64 = url.split(",", 2)[1] || "";
      PyBridge.saveBinaryFile("submit_result.png", b64).catch(function () {});
      return;
    }
    var a = document.createElement("a");
    a.href = url;
    a.download = "submit_result.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function getParam(name) {
    try { return new URL(window.location.href).searchParams.get(name); } catch (e) { return null; }
  }

  async function loadTask() {
    if (window.yeppLoadedTask) {
      taskData = window.yeppLoadedTask;
      window.yeppLoadedTask = null;
      return taskData;
    }
    if (taskData) return taskData;
    var param = taskUrl || getParam("task");
    if (!param) return null;
    taskUrl = param;
    if (param.toLowerCase() === "file") {
      // Вибір локального файлу завдання (як ?world=file у robot)
      return await pickTaskFile();
    }
    if (param.toLowerCase() === "test") {
      // Пробний запуск з teacher_app: завдання передано через localStorage
      try {
        var raw = localStorage.getItem("yepython_test_task");
        if (raw) {
          taskData = JSON.parse(raw);
          return taskData;
        }
      } catch (e) {}
      alert(tr("exam_trial_not_found", "Не знайдено завдання для пробного запуску. Спочатку збережіть його в teacher_app."));
      return null;
    }
    var resp = await fetch(param);
    taskData = await resp.json();
    return taskData;
  }

  function pickTaskFile() {
    return new Promise(function (resolve) {
      var input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,.task.json,application/json";
      input.style.display = "none";
      document.body.appendChild(input);
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) { resolve(null); cleanup(); return; }
        var reader = new FileReader();
        reader.onload = function () {
          try {
            taskData = JSON.parse(reader.result);
          } catch (e) {
            alert(tr("exam_file_read_error", "Помилка читання файлу: ") + (e && e.message));
            taskData = null;
          }
          cleanup();
          resolve(taskData);
        };
        reader.onerror = function () {
          alert(tr("exam_file_read_failed", "Не вдалося прочитати файл."));
          cleanup();
          resolve(null);
        };
        reader.readAsText(file);
      });
      function cleanup() {
        if (input.parentNode) input.parentNode.removeChild(input);
      }
      // Браузер може вимагати клік користувача — показуємо підказку
      try { input.click(); } catch (e) { /* потрібен клік */ }
    });
  }

  function showDialog(id, htmlContent) {
    var $d = $("#" + id);
    if (!$d.length) return;
    $d.html(htmlContent);
    if ($d.dialog("instance")) {
      $d.dialog("open");
    } else {
      $d.dialog({ modal: true, width: 600, maxHeight: 500 });
    }
  }

  // override exam hooks
  if (!window.PythonIDE) window.PythonIDE = {};
  if (!PythonIDE.exam) PythonIDE.exam = {};
  PythonIDE.exam.onTask = async function () {
    try {
      var task = await loadTask();
      if (!task) {
        alert(tr("exam_no_task", "Task URL is missing (?task=...)"));
        return;
      }
      var html = "<h3>" + escapeHtml(task.title || "") + "</h3><div style='white-space:pre-wrap;'>" + escapeHtml(task.description || "") + "</div>" +
        "<div style='margin-top:16px;text-align:right;'><button type='button' id='btn_exam_start'>" + escapeHtml(taskStarted ? tr("exam_close_btn", "Закрити") : tr("exam_start_btn", "Розпочати")) + "</button></div>";
      showDialog("exam_task_dialog", html);
      // bind start button
      setTimeout(function () {
        var btn = document.getElementById("btn_exam_start");
        if (btn) {
          btn.onclick = function () {
            if (!taskStarted) resetTaskStats();
            $("#exam_task_dialog").dialog("close");
          };
        }
      }, 0);
    } catch (e) {
      alert("Error loading task: " + (e && e.message || e));
    }
  };
  var checking = false;
  PythonIDE.exam.onTest = async function () {
    if (checking) return;
    checking = true;
    try {
      var task = await loadTask();
      if (!task) {
        alert(tr("exam_no_task", "Task URL is missing (?task=...)"));
        return;
      }
      var code = "";
      try { code = PythonIDE.editor.getValue(); } catch (e) { code = ""; }
      if (PythonIDE.currentFile && PythonIDE.files && PythonIDE.files[PythonIDE.currentFile] !== undefined && !code) {
        code = PythonIDE.files[PythonIDE.currentFile] || "";
      }
      var $d = $("#exam_check_dialog");
      if (PythonIDE.running) {
        $d.html("<p>" + escapeHtml(tr("exam_check_busy", "Спочатку зупиніть виконання програми, потім натисніть перевірку ще раз.")) + "</p>");
        if ($d.dialog("instance")) $d.dialog("open"); else $d.dialog({ modal: true, width: 700, maxHeight: 560 });
        return;
      }
      $d.html("<p>" + escapeHtml(tr("exam_check_running", "Перевірка…")) + "</p>");
      if ($d.dialog("instance")) $d.dialog("open"); else $d.dialog({ modal: true, width: 700, maxHeight: 560 });
      var rep = await checkTask(task, code);
      checkCount += 1;
      lastCheckResult = rep;
      var lines = formatReport(rep);
      var html = lines.map(function (l) {
        var cls = l.tag || "";
        // Для тегу "ok" текст містить i18n-керовані img-теги — не екрануємо
        var text = (cls === "ok") ? l.text : escapeHtml(l.text);
        return "<div class='chk-" + cls + "'>" + text + "</div>";
      }).join("");
      $d.html(html);
    } catch (e) {
      $("#exam_check_dialog").html("<pre>" + escapeHtml(String(e && e.stack || e)) + "</pre>");
    } finally {
      checking = false;
    }
  };
  PythonIDE.exam.onSubmit = async function () {
    var elapsed = taskStarted ? (Date.now() - taskStartTime) : 0;
    var _ct = new Date();
    var completionTime = _ct.getFullYear() + "-" + String(_ct.getMonth() + 1).padStart(2, "0") + "-" + String(_ct.getDate()).padStart(2, "0") + " " + String(_ct.getHours()).padStart(2, "0") + ":" + String(_ct.getMinutes()).padStart(2, "0") + ":" + String(_ct.getSeconds()).padStart(2, "0");
    var ip = await fetchUserIP();
    var lastScore = (lastCheckResult && lastCheckResult.total) ? (lastCheckResult.earned + " / " + lastCheckResult.total + " (" + lastCheckResult.percent + "%)") : tr("exam_no_checks", "—");
    var lastStatus = lastCheckResult ? (lastCheckResult.ok ? tr("exam_status_ok", "<img src=\"./media/correct.png\" class=\"chk-ok-icon\" alt=\"✓\"> Усе відповідає") : ("❌ " + lastCheckResult.ndiffs + tr("exam_diffs_word", " відмінностей"))) : tr("exam_no_checks", "перевірок ще не було");
    var qrStatus = lastCheckResult ? (lastCheckResult.ok ? "OK" : ("FAIL:" + lastCheckResult.ndiffs)) : "NONE";
    // Кількість символів у вікні редактора коду
    var codeText = "";
    try { codeText = PythonIDE.editor.getValue(); } catch (e) { codeText = ""; }
    if (!codeText && PythonIDE.currentFile && PythonIDE.files && PythonIDE.files[PythonIDE.currentFile] !== undefined) codeText = PythonIDE.files[PythonIDE.currentFile] || "";
    var codeChars = codeText.length;
    var qrPlain = "T=" + Math.floor(elapsed / 1000) + "s;K=" + keystrokeCount + ";L=" + codeChars + ";P=" + pasteCount + "(" + pastedChars + ");C=" + checkCount + ";R=" + qrStatus + ";" + lastScore + ";FINISH=" + completionTime + ";IP=" + (ip || "unknown");
    // Шифрування XOR + Base64 (щоб учень не міг підмінити результати)
    var qrKey = "YepythonExam2026";
    var xored = "";
    for (var xi = 0; xi < qrPlain.length; xi++) {
      xored += String.fromCharCode(qrPlain.charCodeAt(xi) ^ qrKey.charCodeAt(xi % qrKey.length));
    }
    var qrText = "ENC:" + btoa(unescape(encodeURIComponent(xored)));
    var html = "<div style='display:flex;gap:16px;align-items:flex-start;'>" +
      "<div style='flex:1;'>" +
      (taskStarted ? "" : "<p style='color:#b36b00;'>" + escapeHtml(tr("exam_not_started", "Завдання ще не розпочато (натисніть «Розпочати» у вікні умови).")) + "</p>") +
      "<table style='width:100%;border-collapse:collapse;'>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_time", "Час виконання")) + "</td><td style='padding:4px;'>" + formatDuration(elapsed) + "</td></tr>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_keystrokes", "Натиснуто символів")) + "</td><td style='padding:4px;'>" + keystrokeCount + "</td></tr>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_code_chars", "Символів у коді")) + "</td><td style='padding:4px;'>" + codeChars + "</td></tr>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_pastes", "Вставок з буфера")) + "</td><td style='padding:4px;'>" + pasteCount + " (" + pastedChars + " " + escapeHtml(tr("exam_submit_chars", "симв.")) + ")</td></tr>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_checks", "Перевірок (Check)")) + "</td><td style='padding:4px;'>" + checkCount + "</td></tr>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_lastresult", "Останній результат")) + "</td><td style='padding:4px;'>" + lastStatus + " — " + escapeHtml(lastScore) + "</td></tr>" +
      "<tr><td style='padding:4px;font-weight:600;'>" + escapeHtml(tr("exam_submit_ip", "IP комп'ютера")) + "</td><td style='padding:4px;'>" + escapeHtml(ip || "—") + "</td></tr>" +
      "</table>" +
      "<div style='margin-top:12px;'><button type='button' id='btn_exam_save'>" + escapeHtml(tr("exam_save_btn", "Зберегти")) + "</button></div>" +
      "</div>" +
      "<div id='exam_qr_container' style='flex-shrink:0;width:160px;height:160px;border:2px solid #ff0000;padding:2px;'></div>" +
      "</div>";
    var $d = $("#exam_submit_dialog");
    $d.html(html);
    if ($d.dialog("instance")) $d.dialog("open"); else $d.dialog({ modal: true, width: 740, maxHeight: 520, title: tr("exam_submit_dialog_title", "Submit") });
    // render QR code
    setTimeout(function () {
      var container = document.getElementById("exam_qr_container");
      if (!container) return;
      container.innerHTML = "";
      if (typeof QRCode !== "undefined") {
        try {
          new QRCode(container, { text: qrText, width: 150, height: 150, colorDark: "#000000", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.L });
        } catch (e) {
          container.textContent = "QR: " + e.message;
        }
      } else {
        container.textContent = tr("exam_qr_offline", "QR недоступний (офлайн)");
      }
      // bind save button
      var saveBtn = document.getElementById("btn_exam_save");
      if (saveBtn) {
        saveBtn.onclick = function () { saveSubmitImage(); };
      }
    }, 50);
  };

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function injectCss() {
    if (document.getElementById("chk_css")) return;
    var st = document.createElement("style");
    st.id = "chk_css";
    st.textContent =
      "#exam_check_dialog div{white-space:pre-wrap;word-break:break-word;line-height:1.45}" +
      "#exam_check_dialog .chk-ok{color:#2e9e44}" +
      "#exam_check_dialog .chk-err{color:#c0392b}" +
      "#exam_check_dialog .chk-warn{color:#b36b00}" +
      "#exam_check_dialog .chk-head{font-weight:700;margin-top:4px}" +
      "#exam_check_dialog .chk-dim{opacity:.65}";
    document.head.appendChild(st);
  }

  // init dialogs on ready
  $(function () {
    injectCss();
    if ($("#exam_task_dialog").length && !$("#exam_task_dialog").dialog("instance")) {
      $("#exam_task_dialog").dialog({ autoOpen: false, modal: true, width: 600, maxHeight: 500, title: tr("exam_task_title_dialog", "Task") });
    }
    if ($("#exam_check_dialog").length && !$("#exam_check_dialog").dialog("instance")) {
      $("#exam_check_dialog").dialog({ autoOpen: false, modal: true, width: 720, maxHeight: 560, title: tr("exam_check_title", "Check result") });
    }
    if ($("#exam_submit_dialog").length && !$("#exam_submit_dialog").dialog("instance")) {
      $("#exam_submit_dialog").dialog({ autoOpen: false, modal: true, width: 520, maxHeight: 500, title: tr("exam_submit_dialog_title", "Submit") });
    }

    // Облік натискань клавіш та вставок у редакторі (лише після "Розпочати")
    var hooked = false;
    function hookEditor() {
      if (hooked || !(window.PythonIDE && PythonIDE.editor)) return !!hooked;
      hooked = true;
      PythonIDE.editor.on("change", function (cm, change) {
        if (!taskStarted) return;
        if (!change || !change.origin) return;
        if (change.origin === "setValue" || change.origin === "undo" || change.origin === "redo") return;
        var inserted = 0;
        if (change.text) {
          change.text.forEach(function (line) { inserted += line.length; });
          if (change.text.length > 1) inserted += change.text.length - 1; // newlines
        }
        if (change.origin === "paste") {
          pasteCount += 1;
          pastedChars += inserted;
        } else if (change.origin === "+input" || change.origin === "*compose") {
          keystrokeCount += inserted;
        }
      });
      return true;
    }
    var tries = 0;
    (function waitEditor() { if (!hookEditor() && tries++ < 100) setTimeout(waitEditor, 300); })();
  });

})();
