/*
 * arduino-bridge.js — міст між CPython-модулем `arduino` і JS-симулятором.
 * runner.py надсилає події "arduino_cmd"; цей файл виконує їх над
 * window.ArduinoSim (iframe arduino_simulator.html) і відповідає через
 * PyBridge.uiReply('arduino', ...).
 */
(function (global) {
  'use strict';

  var currentToken = null;
  var readyPromise = null;

  function ensureSimulator() {
    if (global.ArduinoSim) return Promise.resolve(global.ArduinoSim);
    if (readyPromise) return readyPromise;
    readyPromise = new Promise(function (resolve) {
      // If iframe already exists and loaded, bridge may already be set.
      var existing = document.getElementById('arduino-sim-iframe');
      if (existing && existing.contentWindow && existing.contentWindow.simSetMode) {
        installBridge(existing);
        return resolve(global.ArduinoSim);
      }

      var SIMULATOR_URL = (typeof ARDUINO_SIMULATOR_URL !== 'undefined')
        ? ARDUINO_SIMULATOR_URL
        : './lib/arduino/arduino_simulator.html';

      var html = '<div id="arduino-sim-container" style="'
        + 'width:100%;max-width:960px;margin:0 auto 16px;'
        + 'border-radius:12px;overflow:hidden;'
        + 'box-shadow:0 8px 24px rgba(0,0,0,.5)">'
        + '<iframe id="arduino-sim-iframe" src="' + SIMULATOR_URL + '"'
        + ' style="width:100%;height:760px;border:none;display:block;">'
        + '</iframe></div>';

      if (global.PythonIDE && PythonIDE.python && PythonIDE.python.output) {
        PythonIDE.python.output(html, true);
      } else {
        var host = document.getElementById('consoleOut') || document.body;
        var div = document.createElement('div');
        div.innerHTML = html;
        host.appendChild(div);
      }

      var iframe = document.getElementById('arduino-sim-iframe');
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        installBridge(iframe);
        resolve(global.ArduinoSim);
      }
      iframe.addEventListener('load', function () { finish(); });
      // Fallback: if load already fired or takes odd path
      setTimeout(function () { finish(); }, 1500);
    });
    return readyPromise;
  }

  function installBridge(iframe) {
    if (global.ArduinoSim) return global.ArduinoSim;
    var iwin = iframe.contentWindow;
    global.ArduinoSim = {
      setDevice: function (device) {
        if (iwin.simSetDevice) return iwin.simSetDevice(device);
        return false;
      },
      setMode: function (pin, modeStr) {
        if (iwin.simSetMode) iwin.simSetMode(pin, modeStr);
      },
      digitalWrite: function (pin, val) {
        if (iwin.simDigitalWrite) iwin.simDigitalWrite(pin, val);
      },
      digitalRead: function (pin) {
        return iwin.simDigitalRead ? iwin.simDigitalRead(pin) : 0;
      },
      analogWrite: function (pin, val) {
        if (iwin.simAnalogWrite) iwin.simAnalogWrite(pin, val);
      },
      analogRead: function (pin) {
        return iwin.simAnalogRead ? iwin.simAnalogRead(pin) : 0;
      }
    };
    return global.ArduinoSim;
  }

  function reply(id, value) {
    if (!global.PyBridge || !PyBridge.uiReply) return Promise.resolve();
    return PyBridge.uiReply('arduino', id, value).catch(function () {});
  }
  function replyError(id, err) {
    if (!global.PyBridge || !PyBridge.uiError) return Promise.resolve();
    var kind = (err && err.kind) || 'RuntimeError';
    var message = (err && err.message) || String(err || 'Помилка');
    return PyBridge.uiError('arduino', id, kind, message).catch(function () {});
  }

  function handle(evt) {
    var op = evt.op;
    var args = evt.args || [];
    var id = evt.id;
    var token = evt.token || null;
    if (token && token !== currentToken) {
      prepare(token);
      currentToken = token;
    } else if (token) {
      currentToken = token;
    }

    Promise.resolve().then(function () {
      return ensureSimulator();
    }).then(function (sim) {
      switch (op) {
        case 'setDevice': {
          var ok = sim && sim.setDevice ? sim.setDevice(String(args[0] || 'uno')) : false;
          // ok may be false if unknown; don't hard-fail, just return
          return ok;
        }
        case 'pinMode': {
          var modeNum = Number(args[1]) | 0;
          var modeStr = (modeNum === 1) ? 'out' : (modeNum === 2 ? 'pu' : 'in');
          if (sim && sim.setMode) sim.setMode(Number(args[0]) | 0, modeStr);
          return null;
        }
        case 'digitalWrite':
          if (sim && sim.digitalWrite) sim.digitalWrite(Number(args[0]) | 0, Number(args[1]) ? 1 : 0);
          return null;
        case 'digitalRead':
          return sim && sim.digitalRead ? (sim.digitalRead(Number(args[0]) | 0) | 0) : 0;
        case 'analogWrite':
          if (sim && sim.analogWrite) sim.analogWrite(Number(args[0]) | 0, Number(args[1]) | 0);
          return null;
        case 'analogRead':
          return sim && sim.analogRead ? (sim.analogRead(Number(args[0]) | 0) | 0) : 0;
        case 'init':
          return null;
        case 'delay':
          return null; // python side already slept
        case 'serial.begin':
          return null;
        case 'serial.print':
        case 'serial.println':
          return null; // python already printed to console
        case 'serial.available':
          return 0;
        case 'serial.read':
          return -1;
        case 'serial.flush':
          return null;
        default:
          throw { kind: 'RuntimeError', message: 'Невідома команда arduino: ' + op };
      }
    }).then(function (value) {
      return reply(id, value);
    }).catch(function (err) {
      return replyError(id, err);
    });
  }

  function stop() {
    // nothing special; simulator stays visible
  }

  function prepare(token) {
    currentToken = token || null;
    readyPromise = null;
    // remove previous simulator to get clean state per run
    var old = document.getElementById('arduino-sim-container');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    global.ArduinoSim = null;
  }

  global.ArduinoBridge = {
    handle: handle,
    stop: stop,
    prepare: prepare
  };
})(window);
