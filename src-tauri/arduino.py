"""Модуль ``arduino`` — емуляція Arduino (UNO/Nano/ESP) у ЄPython.

Програма пишеться на Python (виконується справжнім CPython), а команди
передаються в JS-симулятор:

    import arduino

    arduino.setDevice("uno")  # "uno" | "nano" | "esp"
    arduino.pinMode(13, arduino.OUTPUT)
    for i in range(5):
        arduino.digitalWrite(13, arduino.HIGH)
        arduino.delay(300)
        arduino.digitalWrite(13, arduino.LOW)
        arduino.delay(300)

Також підтримуються Pin/Serial та analogRead/analogWrite.
"""

import sys as _sys
import time as _time

_bridge = _sys.modules.get("__main__")
if _bridge is None or not hasattr(_bridge, "_ui_call"):
    raise ImportError("Модуль arduino доступний лише під час запуску в ЄPython")


def _call(op, *args):
    return _bridge._ui_call("arduino", op, list(args))


HIGH = 1
LOW = 0
INPUT = 0
OUTPUT = 1
INPUT_PULLUP = 2

_start = _time.time()

# Показати симулятор при імпорті модуля (як у Skulpt-версії).
try:
    _call("init")
except Exception:
    pass


def setDevice(device="uno"):
    """Вибір пристрою: 'uno', 'nano' або 'esp'."""
    return _call("setDevice", str(device))


def pinMode(pin, mode):
    return _call("pinMode", int(pin), int(mode))


def digitalWrite(pin, value):
    return _call("digitalWrite", int(pin), 1 if int(value) else 0)


def digitalRead(pin):
    return int(_call("digitalRead", int(pin)) or 0)


def analogWrite(pin, value):
    v = max(0, min(255, int(value)))
    return _call("analogWrite", int(pin), v)


def analogRead(pin):
    return int(_call("analogRead", int(pin)) or 0)


def delay(ms):
    ms = max(0, int(ms))
    # pause in Python; JS sim state is already updated by previous commands
    _time.sleep(ms / 1000.0)
    # let JS side know (for any UI tick) - cheap no-op sync
    return _call("delay", ms)


def delayMicroseconds(us):
    us = max(0, int(us))
    _time.sleep(us / 1000000.0)
    return None


def millis():
    return int((_time.time() - _start) * 1000)


class Pin:
    IN = 0
    OUT = 1
    PULLUP = 2

    def __init__(self, pin, mode=0):
        self.pin = int(pin)
        self.mode = int(mode)
        pinMode(self.pin, self.mode)

    def high(self):
        digitalWrite(self.pin, 1)

    def low(self):
        digitalWrite(self.pin, 0)

    def value(self, v=None):
        if v is None:
            return digitalRead(self.pin)
        digitalWrite(self.pin, 1 if int(v) else 0)
        return None

    def write(self, value):
        # PWM when 0-255, else digital
        v = int(value)
        if 0 <= v <= 255 and v not in (0, 1):
            analogWrite(self.pin, v)
        else:
            digitalWrite(self.pin, 1 if v else 0)

    def read_analog(self):
        return analogRead(self.pin)

    def read(self):
        return digitalRead(self.pin)


class _Serial:
    def __init__(self):
        self._buffer = []

    def begin(self, baudrate=9600):
        return _call("serial.begin", int(baudrate))

    def print(self, *args, sep=' ', end=''):
        text = sep.join(str(a) for a in args) + end
        print(text, end='')
        return _call("serial.print", text)

    def println(self, *args, sep=' '):
        text = sep.join(str(a) for a in args)
        print(text)
        return _call("serial.println", text)

    def available(self):
        r = _call("serial.available")
        return int(r or 0)

    def read(self):
        r = _call("serial.read")
        return int(r if r is not None else -1)

    def flush(self):
        self._buffer = []
        return _call("serial.flush")


Serial = _Serial()

__all__ = [
    "HIGH", "LOW", "INPUT", "OUTPUT", "INPUT_PULLUP",
    "setDevice", "pinMode", "digitalWrite", "digitalRead",
    "analogWrite", "analogRead", "delay", "delayMicroseconds", "millis",
    "Pin", "Serial",
]
