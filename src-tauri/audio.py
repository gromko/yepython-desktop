"""Модуль audio для micro:bit (симулятор ЄPython)."""
import sys as _sys
_bridge = _sys.modules.get("__main__")
if _bridge is None or not hasattr(_bridge, "_ui_call"):
    raise ImportError("Модуль audio доступний лише під час запуску в ЄPython")

def _call(op, *args):
    return _bridge._ui_call("microbit", op, list(args))

class AudioFrame(list):
    def __init__(self, source=None):
        if source is None: source = [128]*32
        super().__init__(source)

def play(source, wait=True, pin=None, return_pin=None): return _call("audio.play")
def is_playing(): return bool(_call("audio.is_playing"))
def stop(): return _call("audio.stop")
