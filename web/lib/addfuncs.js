// added functions -------------------------
(function () {
    // Класичні бібліотеки CPython: стандартні (pip = null) та pip-пакети,
    // що встановлюються кнопкою у вікні «Середовище виконання».
    // Браузерні емулятори (microbit, arduino, processing, music, soundfx,
    // withcode, simplegraphics, JS-версії numpy/pandas тощо) видалено.
    // robot — не емулятор: модуль CPython керує реальною JS-моделлю світу.
    var RT_LIBS = [
        { name: 'tkinter',    pip: null,            descKey: 'rt_lib_desc_tkinter' },
        { name: 'turtle',     pip: null,            descKey: 'rt_lib_desc_turtle' },
        { name: 'sqlite3',    pip: null,            descKey: 'rt_lib_desc_sqlite3' },
        { name: 'os',         pip: null,            descKey: 'rt_lib_desc_os' },
        { name: 'numpy',      pip: 'numpy',         descKey: 'rt_lib_desc_numpy' },
        { name: 'pandas',     pip: 'pandas',        descKey: 'rt_lib_desc_pandas' },
        { name: 'matplotlib', pip: 'matplotlib',    descKey: 'rt_lib_desc_matplotlib' },
        { name: 'scipy',      pip: 'scipy',         descKey: 'rt_lib_desc_scipy' },
        { name: 'PIL',        pip: 'Pillow',        descKey: 'rt_lib_desc_pil' },
        { name: 'pygame',     pip: 'pygame',        descKey: 'rt_lib_desc_pygame' },
        { name: 'pgzrun',     pip: 'xpgzero',      descKey: 'rt_lib_desc_pgzrun' },
        { name: 'requests',   pip: 'requests',      descKey: 'rt_lib_desc_requests' },
        { name: 'bs4',        pip: 'beautifulsoup4', descKey: 'rt_lib_desc_bs4' },
        { name: 'easygui',    pip: 'easygui',       descKey: 'rt_lib_desc_easygui' },
        { name: 'SimpleGraphics', pip: 'simplegraphics-python', descKey: 'rt_lib_desc_simplegraphics' },
        { name: 'p5',         pip: 'p5-python',            descKey: 'rt_lib_desc_p5' },
        // robot/arduino/microbit постачаються з рушієм (src-tauri/*.py), pip не потрібен
        { name: 'robot',      pip: null,            descKey: 'rt_lib_desc_robot', bundled: true },
        { name: 'arduino',    pip: null,            descKey: 'rt_lib_desc_arduino', bundled: true },
        { name: 'microbit',   pip: null,            descKey: 'rt_lib_desc_microbit', bundled: true }
    ];

    var lastInfo = null;

    function currentLang() {
        if (typeof selectedLang !== 'undefined' && selectedLang) return selectedLang;
        if (window.EpyLang && window.EpyLang.current) return window.EpyLang.current;
        return 'en';
    }

    function tr(key) {
        var lang = currentLang();
        var dict = (window.translations && window.translations[lang]) || {};
        if (dict[key]) return dict[key];
        var enDict = (window.translations && window.translations.en) || {};
        if (enDict[key]) return enDict[key];
        return key;
    }

    function missingPipPackages(info) {
        var out = [];
        if (!info || !info.modules) return out;
        RT_LIBS.forEach(function (lib) {
            var mod = info.modules[lib.name];
            if (lib.pip && mod && !mod.installed) out.push(lib.pip);
        });
        return out;
    }

    function buildTable(info) {
        var tbody = document.getElementById('rt_libs_tbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        var modules = (info && info.modules) || {};
        RT_LIBS.forEach(function (lib) {
            var mod = modules[lib.name];
            var trEl = document.createElement('tr');

            var tdName = document.createElement('td');
            tdName.style.fontWeight = 'bold';
            tdName.style.fontFamily = 'monospace';
            tdName.textContent = lib.name;
            trEl.appendChild(tdName);

            var tdDesc = document.createElement('td');
            tdDesc.textContent = tr(lib.descKey);
            trEl.appendChild(tdDesc);

            var tdStatus = document.createElement('td');
            tdStatus.className = 'rt-checkbox-cell';
            tdStatus.style.textAlign = 'center';
            if (!window.PyBridge || !PyBridge.available()) {
                tdStatus.textContent = '—';
            } else if (mod && mod.installed) {
                tdStatus.textContent = '✓' + (mod.version ? ' ' + mod.version : '');
                tdStatus.style.color = '#2e9e44';
                tdStatus.title = tr('rt_lib_installed');
            } else if (lib.bundled) {
                tdStatus.textContent = '✓ bundled';
                tdStatus.style.color = '#2e9e44';
                tdStatus.title = tr('rt_lib_installed');
            } else {
                tdStatus.textContent = '✗' + (lib.pip ? ' (pip: ' + lib.pip + ')' : '');
                tdStatus.style.color = '#c0392b';
                tdStatus.title = tr('rt_lib_missing');
            }
            trEl.appendChild(tdStatus);
            tbody.appendChild(trEl);
        });

        var btn = document.getElementById('btn_rt_pip_install');
        if (btn) {
            var missing = missingPipPackages(info);
            btn.style.display = missing.length ? '' : 'none';
            btn.textContent = tr('rt_pip_install_btn') + (missing.length ? ' (' + missing.join(', ') + ')' : '');
        }
    }

    function openRuntimeDialog() {
        var verEl = document.getElementById('rt_cpython_version');
        var exeEl = document.getElementById('rt_python_exe');
        if (verEl) verEl.textContent = tr('rt_checking');
        if (exeEl) exeEl.textContent = '…';

        $('#runtime_env').dialog({
            modal: true,
            width: 640,
            maxHeight: 720,
            title: tr('runtime_env_title'),
            buttons: [
                {
                    text: tr('exam_close_btn'),
                    click: function () { $(this).dialog('close'); }
                }
            ]
        });

        if (!window.PyBridge || !PyBridge.available()) {
            if (verEl) verEl.textContent = tr('rt_desktop_only');
            buildTable(null);
            return;
        }
        PyBridge.info().then(function (info) {
            lastInfo = info;
            if (verEl) verEl.textContent = info.found ? (info.version || '—') : tr('rt_not_found');
            if (exeEl) exeEl.textContent = info.executable || '—';
            buildTable(info);
        }).catch(function (err) {
            if (verEl) verEl.textContent = String(err && err.message || err);
            buildTable(null);
        });
    }

    function installMissing() {
        var missing = missingPipPackages(lastInfo);
        if (!missing.length || !window.PyBridge) return;
        // вивід pip — у консоль IDE
        if (typeof PythonIDE !== 'undefined' && PythonIDE.python) {
            PythonIDE.python.ensureConsoleReady();
            $('#dlg').dialog('open');
            PythonIDE.python.output('<span class="py-stderr">pip install ' +
                PythonIDE.escapeHtml(missing.join(' ')) + "</span>\n");
        }
        var btn = document.getElementById('btn_rt_pip_install');
        if (btn) btn.disabled = true;
        PyBridge.pipInstall(missing, function (evt) {
            if (evt && evt.t === 'out') {
                var text = PythonIDE.escapeHtml(evt.d || '');
                PythonIDE.python.output(evt.s === 'stderr'
                    ? '<span class="py-stderr">' + text + '</span>' : text);
            }
        }).then(function (res) {
            if (btn) btn.disabled = false;
            if (res && res.ok) openRuntimeDialog();
        }).catch(function (err) {
            if (btn) btn.disabled = false;
            console.error(err);
        });
    }

    // Bind button after DOM ready
    $(document).ready(function () {
        $('#btn_open_runtime').on('click', function () {
            openRuntimeDialog();
        });
        $('#btn_rt_pip_install').on('click', installMissing);

        // Відповіді з вікна робота (окремий webview) -> бекенд CPython.
        try {
            var T = window.__TAURI__;
            if (T && T.event && T.event.listen) {
                T.event.listen('robot-reply', function (e) {
                    var p = e.payload || e || {};
                    if (window.PyBridge && PyBridge.robotReply) {
                        // Використовуємо загальний канал відповіді (python_robot_reply).
                        var invoke = T.core && T.core.invoke;
                        if (invoke) {
                            invoke('python_robot_reply', {
                                id: Number(p.id),
                                ok: !!p.ok,
                                value: p.value === undefined ? null : p.value,
                                kind: p.kind || null,
                                message: p.message || null,
                                target: p.target || 'robot'
                            }).catch(function (err) { console.error('robot reply:', err); });
                        }
                    }
                });
            }
        } catch (e) { console.error('robot-reply listener:', e); }

        $('#btn_toggle_robot').on('click', async function () {
            try {
                var T = window.__TAURI__;
                if (!T) return;
                var WW = (T.webviewWindow && T.webviewWindow.WebviewWindow)
                    || (T.window && T.window.Window)
                    || (T.webviewWindow);
                if (!WW || !WW.getByLabel) return;
                var win = await WW.getByLabel('robot');
                if (!win) return;
                var visible = await win.isVisible();
                if (visible) {
                    await win.hide();
                } else {
                    await win.show();
                    await win.setFocus();
                }
            } catch (e) { console.error('robot toggle:', e); }
        });
    });
})();

var toolsVisible = false;
$(function () {
    $('#loading').hide();
    $('#holder').show();
    PythonIDE.init('normal');
});
