# 🐍 ЄPython (YePython) — десктопне середовище програмування

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![Python](https://img.shields.io/badge/Python-3.11%2B-blue.svg)](https://www.python.org/)
[![Tauri](https://img.shields.io/badge/Tauri-2-blue.svg)](https://tauri.app/)
[![Made in Ukraine](https://img.shields.io/badge/Made%20in-%F0%9F%87%BA%F0%9F%87%A6%20Ukraine-yellow)](https://yepython.github.io/)

**ЄPython** — безкоштовне десктопне середовище для написання, запуску та налагодження коду на Python для учнів, студентів і викладачів.

Інтерфейс лишається на HTML/JS/CSS, але застосунок тепер **десктопний (Tauri)**, а програми виконує **справжній CPython** —
без браузерного емулятора Skulpt і без емуляторів бібліотек: усі бібліотеки — класичні.

---

## ✨ Можливості

- 🚀 **Десктопний застосунок Tauri**: інтерфейс — HTML/JS/CSS (CodeMirror, jQuery UI), бекенд — Rust.
- 🐍 **Справжній CPython**: програми виконуються системним `python3` (або `YEPYTHON_PYTHON`), з повною стандартною бібліотекою та класичними pip-пакетами.
- 🪟 **Рідні GUI-вікна ОС**: `tkinter`, `turtle`, `pygame`, `pgzrun`, `matplotlib.pyplot.show()` відкривають звичайні вікна операційної системи.
- 💾 **Реальні файли**: файли проєкту записуються у робочу теку на диску; створені програмою файли після завершення синхронізуються назад у проєкт.
- 🎬 **Режими виконання**: уся програма, покроково (`Shift+F5`, рухомий рядок + змінні), анімація рядків із затримкою, зупинка на точках зупинки (брейкпоінтах).
- ⌨️ **REPL-консоль** у окремому тривалому процесі CPython (вирази друкують результат, як у справжньому REPL).
- 📝 **Режим іспиту**: перевірка завдань (`?mode=exam`) виконується CPython-агентом — консольні, функційні та GUI (tkinter) тести, AST-вимоги до коду; формат `task.json` не змінився.
- 🔗 **Проєкти `.yepp`** (zip-архіви), ланчери Base64/dpaste, історія відновлення коду, мови інтерфейсу (`?lang=`).

---

## 📦 Класичні бібліотеки «з коробки»

| Категорія | Бібліотеки |
| :--- | :--- |
| Стандартна бібліотека CPython | `tkinter`, `turtle`, `sqlite3`, `os`, `csv`, `json`, … |
| Наукові обчислення та Data Science | `numpy`, `pandas`, `scipy`, `matplotlib` |
| Графіка, ігри та GUI | `pygame`, `pgzero` (модуль `pgzrun`), `p5` (p5-python), `PIL` (Pillow), `easygui`, `simplegraphics` (simplegraphics-python) |
| Робототехніка | `robot` (robot-python, PyPI) |
| Мережа та веб | `requests`, `bs4` (BeautifulSoup) |

У застосунок уже вбудовано власний CPython (`src-tauri/resources/python/`) і офлайн-набір коліс (`src-tauri/resources/wheels/`): при першому запуску автоматично створюється venv у `~/.local/share/ua.pp.yepython.desktop/venv` і пакети встановлюються **без інтернету** (~1 хв). Системний python не потрібен (фолбек — якщо бандл відсутній; `YEPYTHON_PYTHON` перевизначає). Щоб перестворити середовище — видаліть теку `venv`.

Встановлення pip-пакетів вручну:

```bash
pip install -r requirements.txt
```

або кнопкою **«Встановити відсутні бібліотеки»** у вікні «Середовище виконання» (набір зубчастого колеса в налаштуваннях) — там видно статус кожного модуля та версію CPython.

> На Debian/Ubuntu для `tkinter`/`turtle` потрібен системний пакет `python3-tk`.

### Що видалено (емулятори)

Браузерні емулятори **повністю видалено** разом зі Skulpt:

| Було (емулятор) | Стало (класика) |
| :--- | :--- |
| Skulpt (JS-Python) | CPython (підпроцес) |
| JS-емуляції `numpy`/`pandas`/`matplotlib`/`scipy` | pip-пакеты `numpy`/`pandas`/`matplotlib`/`scipy` |
| JS-рушій Tcl/Tk + DOM-`tkinter` | рідний `tkinter` (окремі вікна ОС) |
| JS-`turtle`, `pygame`, `PIL`, `requests`, `bs4`, `easygui` | класичні пакети / stdlib |
| `p5`, `processing` (canvas) | класичний `p5` (p5-python, pip); `processing` видалено |
| `robot` (локальний симулятор) | pip-пакет `robot` (`robot-python`, PyPI) |
| `microbit`, `arduino`, `music`, `soundfx` (симулятори) | видалено |
| `withcode` | видалено |
| `simplegraphics` (емулятор) | pip-пакет `simplegraphics-python` (імпорт `SimpleGraphics`) |
| віртуальна ФС (jsfs/localStorage) | реальна файлова система |

---

## ⌨️ Гарячі клавіші

| Дія | Комбінація клавіш |
| :--- | :--- |
| **Запустити програму** | `F5` або `Ctrl` + `Enter` |
| **Покрокове виконання** | `Shift` + `F5` |
| **Зберегти поточний файл** | `Ctrl` + `Alt` + `S` |
| **Налаштування** | `Ctrl` + `O` |
| **Автодоповнення** | `Ctrl` + `Space` |
| **Знайти / Замінити** | `Ctrl` + `F` / `Ctrl` + `H` |
| **Відступи** | `Ctrl` + `]` / `Ctrl` + `[` |

*(повна довідка — `Ctrl` + `?`)*

---

## 🏗 Архітектура

```
web/            фронтенд: index.html, lib/*.js (HTML/JS/CSS, без збірки)
src-tauri/      бекенд Tauri (Rust)
  runner.py     CPython-агент: run / repl / check (JSON-рядковий протокол)
  gui_prelude.py GUI-прелюдія чекера іспиту (класичний tkinter)
requirements.txt класичні pip-пакети
```

- **Запуск**: Rust-бекенд пише файли проєкту у тимчасову теку та запускає `runner.py` на знайденому CPython; stdout/stderr потоково йдуть у консоль IDE, `input()` — через форму у консолі, покрокові режими — через `sys.settrace`.
- **REPL**: окремий тривалий процес `runner.py repl` із постійним простором імен.
- **Іспит**: `runner.py check` виконує консольні/функційні/GUI-тести та AST-аналіз; порівняння результатів лишається у `web/lib/checker.js`.
- **Безпека**: як і будь-який десктопний інтерпретатор, CPython виконує код з правами поточного користувача (пісочниці немає) — це класична поведінка локального Python.

## 🔧 Збірка та запуск (розробка)

Системні залежності Linux (Tauri): `webkit2gtk-4.1`, `gtk+-3.0`, `libayatana-appindicator3-dev`, `librsvg2-dev` + `python3` у PATH.

```bash
npm install            # @tauri-apps/cli (необов'язково, якщо є cargo-tauri)
npm run dev            # tauri dev — застосунок із веб-фронтенду web/
npm run build          # tauri build — .deb / AppImage
# або без npm:
cargo build --manifest-path src-tauri/Cargo.toml
```

Шлях до інтерпретатора можна перевизначити змінною середовища `YEPYTHON_PYTHON=/шлях/до/python3`.

---

## 🚀 Релізи (GitHub Actions)

Файл `.github/workflows/release.yml` збирає релізи для **Ubuntu** (.deb/AppImage), **Windows** (.msi/.exe) і **macOS** (.dmg, arm64) при пуші тегу:

```bash
git tag v0.2.0
git push origin v0.2.0
```

Перед складанням `scripts/prepare-bundle.py` готує платформний бандл інтерпретатора та офлайн-wheelhouse (на Linux використовується закомічений бандл). Збірки не підписані — на Windows/macOS можливі попередження SmartScreen/Gatekeeper.

## 👥 Автори

- **Олександр Мізюк, Григорій Громко** — ЄPython: адаптація середовища, модулі та розвиток проєкту.
- Базова архітектура — відкритий проєкт [createwithcode](https://github.com/pddring/createwithcode) (Pete Dring).

## 📜 Ліцензія

GNU GPL v3. Сторонні бібліотеки (CPython, CodeMirror, Tauri тощо) зберігають власні відкриті ліцензії (PSF, MIT, BSD).

---

# 🐍 YePython — Programming Made Simple! (Desktop)

Free desktop programming environment (Tauri) for writing and running Python: the UI stays HTML/JS/CSS, but programs are executed by the real **CPython** interpreter — the Skulpt browser emulator and all library emulators were removed in favor of classic libraries.

- **Execution**: CPython subprocess (`runner.py`), streamed stdout/stderr, `input()` prompts, step/anim/breakpoint tracing, REPL session.
- **GUI programs** (`tkinter`, `turtle`, `pygame`, `matplotlib`) open native OS windows.
- **Classic libraries**: stdlib + `numpy`, `pandas`, `scipy`, `matplotlib`, `Pillow`, `pygame`, `pgzrun`, `p5`, `easygui`, `simplegraphics` (simplegraphics-python), `robot` (robot-python), `requests`, `beautifulsoup4` — see `requirements.txt` or the “Runtime environment” dialog (install button).
- **Removed emulators**: Skulpt, JS numpy/pandas/matplotlib/tkinter/pygame/…, `processing`, `microbit`, `arduino`, `music`, `soundfx`, `withcode`, virtual FS. `robot` and `simplegraphics` are now installed as PyPI packages (`robot-python`, `simplegraphics-python`).

Build: `npm install && npm run dev` / `npm run build` (Linux deps: webkit2gtk-4.1, gtk+3; `python3` in PATH or set `YEPYTHON_PYTHON`).

License: GPL v3.
