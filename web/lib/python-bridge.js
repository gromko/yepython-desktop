// Міст між фронтендом (HTML/JS) і десктопним бекендом Tauri (Rust + CPython).
//
// ЄPython desktop: інтерфейс лишається на HTML/JS/CSS, але код виконує
// справжній CPython (підпроцес runner.py), а не браузерний емулятор.
// Бекенд доступний лише всередині застосунку Tauri (window.__TAURI__
// з withGlobalTauri: true); у звичайному браузері PyBridge.available() = false.
//
// Транспорт подій виконання: бекенд емітить Tauri-подію "py-event"
// з {token, evt}; кожна операція (run/repl/pip) має власний token,
// події маршрутизуються до її колбека onEvent:
//   {t: "out", s: "stdout"|"stderr", d: "текст"} — вивід програми потік за потоком
//   {t: "stdin_wait"}                            — програма чекає на input()
//   {t: "line", file, line, vars, paused}        — крок/анімація/зупинка на точці
window.PyBridge = (function () {
    'use strict';

    var EVENT_NAME = 'py-event';
    var handlers = new Map(); // token -> onEvent
    var listenerReady = null;
    var seq = 0;

    function tauri() {
        return window.__TAURI__ || null;
    }

    function available() {
        var t = tauri();
        return !!(t && t.core && typeof t.core.invoke === 'function' &&
                  t.event && typeof t.event.listen === 'function');
    }

    function invoke(cmd, args) {
        if (!available()) {
            return Promise.reject(new Error(
                'PyBridge: команди доступні лише в десктопному застосунку ЄPython (Tauri)'));
        }
        return tauri().core.invoke(cmd, args || {});
    }

    function ensureListener() {
        if (listenerReady) return listenerReady;
        if (!available()) {
            return Promise.reject(new Error(
                'PyBridge: події недоступні в цьому середовищі'));
        }
        listenerReady = tauri().event.listen(EVENT_NAME, function (e) {
            var p = e && e.payload;
            if (!p || !p.token) return;
            var h = handlers.get(p.token);
            if (h) {
                // Додаємо token у evt, щоб RobotBridge міг відрізнити новий
                // запуск від попереднього й перезавантажити карту.
                var evt = p.evt;
                if (evt && typeof evt === 'object' && !('token' in evt)) {
                    evt = Object.assign({}, evt, { token: p.token });
                }
                try { h(evt); } catch (err) { console.error(err); }
            }
        });
        return listenerReady;
    }

    // Запуск операції з потоком подій: invokeFn(token) викликається після
    // реєстрації слухача подій, щоб жодна подія не загубилась.
    function withEvents(onEvent, invokeFn) {
        var token = 'py' + (++seq) + '-' + Date.now();
        handlers.set(token, onEvent || function () {});
        function cleanup() { handlers.delete(token); }
        return ensureListener()
            .then(function () { return invokeFn(token); })
            .then(function (res) { cleanup(); return res; },
                  function (err) { cleanup(); throw err; });
    }

    return {
        available: available,

        // Інформація про знайдений CPython і встановлені класичні бібліотеки.
        // -> {found, version, executable, modules: {name: {installed, version}}}
        info: function () {
            return invoke('python_info');
        },

        // Запустити програму. opts: {files, assets, entry, mode, animDelayMs, breakpoints}
        // onEvent(evt) отримує події; Promise резолвиться результатом
        // {code, files, assets, deleted} після завершення.
        runPython: function (opts, onEvent) {
            return withEvents(onEvent, function (token) {
                return invoke('run_python', {
                    files: opts.files || {},
                    assets: opts.assets || {},
                    entry: opts.entry || 'mycode.py',
                    mode: opts.mode || 'normal',
                    animDelayMs: opts.animDelayMs || 0,
                    breakpoints: opts.breakpoints || {},
                    eventToken: token
                });
            });
        },

        // Надіслати рядок програмі, що чекає на input() (run або REPL).
        sendStdin: function (text) {
            return invoke('python_stdin', { text: String(text == null ? '' : text) });
        },

        // Відповідь на команду робота (evt "robot_cmd"): повертає результат
        // у CPython-модуль robot. Помилки передаються як kind/message.
        robotReply: function (id, value) {
            return invoke('python_robot_reply', {
                id: Number(id), ok: true, value: value === undefined ? null : value,
                kind: null, message: null, target: 'robot'
            });
        },

        robotError: function (id, kind, message) {
            return invoke('python_robot_reply', {
                id: Number(id), ok: false, value: null,
                kind: String(kind || 'RuntimeError'),
                message: String(message || ''),
                target: 'robot'
            });
        },

        // Загальна відповідь для симуляторних модулів (arduino/microbit/...).
        uiReply: function (target, id, value) {
            return invoke('python_robot_reply', {
                id: Number(id), ok: true, value: value === undefined ? null : value,
                kind: null, message: null, target: String(target || 'robot')
            });
        },

        uiError: function (target, id, kind, message) {
            return invoke('python_robot_reply', {
                id: Number(id), ok: false, value: null,
                kind: String(kind || 'RuntimeError'),
                message: String(message || ''),
                target: String(target || 'robot')
            });
        },

        // Продовжити виконання після кроку/зупинки на брейкпоінті.
        sendContinue: function () {
            return invoke('python_continue');
        },

        // Зупинити поточний запуск (вбиває процес CPython).
        stopRun: function () {
            return invoke('stop_python');
        },

        // Виконати код у тривалому REPL-процесі (persistent namespace).
        replEval: function (code, onEvent) {
            return withEvents(onEvent, function (token) {
                return invoke('repl_eval', {
                    code: String(code),
                    eventToken: token
                });
            });
        },

        // Перезапустити REPL-процес (чистий простір імен).
        replReset: function () {
            return invoke('repl_reset');
        },

        // Одноразова перевірка (режим іспиту): {kind, source, ...} -> результат.
        check: function (request) {
            return invoke('check_python', { request: request });
        },

        // pip install пакетів із потоковим виводом у onEvent.
        pipInstall: function (packages, onEvent) {
            return withEvents(onEvent, function (token) {
                return invoke('pip_install', {
                    packages: packages,
                    eventToken: token
                });
            });
        },

        // Нативні діалоги файлів (десктоп).
        saveTextFile: function (defaultName, content) {
            return invoke('save_text_file', {
                defaultName: String(defaultName || 'file.txt'),
                content: String(content == null ? '' : content)
            });
        },
        saveBinaryFile: function (defaultName, base64Data) {
            return invoke('save_binary_file', {
                defaultName: String(defaultName || 'file.bin'),
                base64Data: String(base64Data || '')
            });
        },
        // -> [{name, text|null, dataUrl|null, base64}]
        openFiles: function (multiple) {
            return invoke('open_files', { multiple: !!multiple });
        }
    };
})();
