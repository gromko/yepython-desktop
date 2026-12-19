"""Модуль music для micro:bit (симулятор ЄPython, спрощений)."""
import sys as _sys, time as _time
_bridge = _sys.modules.get("__main__")
if _bridge is None or not hasattr(_bridge, "_ui_call"):
    raise ImportError("Модуль music доступний лише під час запуску в ЄPython")

def _call(op, *args):
    return _bridge._ui_call("microbit", op, list(args))

DADADADUM=['r4:2','g','g','g','eb:8','r:2','f','f','f','d:8']
ENTERTAINER=['d4:1','d#','e','c5:2','e4:1','c5:2','e4:1','c5:3']
PRELUDE=['c4:1','e','g','c5','e','g4','c5','e']
ODE=['e4','e','f','g','g','f','e','d','c','c','d','e','e:6','d:2','d:8']
NYAN=['f#5:2','g#','c#:1','d#:2','b4:1','d5:1','c#','b4:2','b','c#5','d']
RINGTONE=['c4:1','d','e:2','g','d:1','e','f:2','a','e:1','f','g:2','b','c5:4']
FUNK=['c2:2','c','d#','c:1','f:2','c:1','f:2','f#','g','c','c','g','c:1','f#:2']
BLUES=['c2:2','e','g','a','a#','a','g','e','c2:2','e','g','a','a#','a','g','e']
BIRTHDAY=['c4:3','c:1','d:4','c:4','f:4','e:8','c:3','c:1','d:4','c:4','g:4','f:8']
WEDDING=['c4:4','f:3','f:1','f:8','c:4','g:3','e:1','f:8']
FUNERAL=['c3:4','c:3','c:1','c:4','d#:3','d:1','d:3','c:1','c:3','b2:1','c3:4']
PUNCHLINE=['c4:3','g3:1','f#','g','g#:3','g','r','b','c4']
PYTHON=['d5:1','b4','r','b','b','a#','b','g5','r','d','d','r','b4','c5','r','c','c','r','d','e:5']
BADDY=['c3:3','r','d:2','d#','r','c','r','f#:8']
CHASE=['a4:1','b','c5','b4','a:2','r','a:1','b','c5','b4','a:2']
BA_DING=['b5:1','e6:3']
WAWAWAWAA=['e3:3','r:1','d#:3','r:1','d:4','r:1','c#:8']
JUMP_UP=['c5:1','d','e','f','g']
JUMP_DOWN=['g5:1','f','e','d','c']
POWER_UP=['g4:1','c5','e','g:2','e:1','g:3']
POWER_DOWN=['g5:1','d#','c','g4:2','b:1','c5:3']

def set_tempo(ticks=4, bpm=120): pass
def get_tempo(): return (4,120)
def play(music, pin=None, wait=True, loop=False):
    # simplified: just acknowledge; real note playback not implemented
    try:
        name = music if isinstance(music, str) else '<tune>'
        _call('audio.play', str(name)[:40])
    except Exception:
        pass
    if wait: _time.sleep(0.1)
def pitch(frequency, duration=-1, pin=None, wait=True):
    try: _call('audio.play', str(frequency))
    except Exception: pass
    if wait and duration and duration>0: _time.sleep(min(duration, 2000)/1000.0)
def stop(pin=None): 
    try: _call('audio.stop')
    except Exception: pass
def reset(): pass
