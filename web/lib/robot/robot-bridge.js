/*
 * robot-bridge.js — Skulpt-free міст між CPython-модулем `robot` і моделлю
 * світу (world.js / robot-ui.js).
 *
 * runner.py надсилає подію "robot_cmd" через Tauri; цей файл виконує команду
 * над RMApp.getWorld(), а потім повертає результат назад у CPython через
 * PyBridge.robotReply(). У Skulpt це робив вбудований модуль _robot.js.
 */
(function (global) {
  'use strict';

  var RM = global.RMApp = global.RMApp || {};
  var currentToken = null;

  function RobotError(kind, message) {
    this.name = kind;
    this.kind = kind;
    this.message = message;
  }
  RobotError.prototype = Object.create(Error.prototype);
  RobotError.prototype.constructor = RobotError;

  function toInt(v, def) {
    if (v === undefined || v === null) return def === undefined ? 1 : def;
    var n = Math.round(Number(v));
    if (!isFinite(n)) n = 0;
    return n;
  }

  function world() {
    var w = RM.getWorld();
    if (!w) throw new RobotError('RuntimeError', 'Немає завантаженої карти');
    return w;
  }

  var DIR_NAMES = ['north', 'east', 'south', 'west'];

  function dirOf(w, which) {
    if (which === 'left') return (w.robot.dir + 3) % 4;
    if (which === 'right') return (w.robot.dir + 1) % 4;
    return w.robot.dir;
  }

  // Рух по одній клітинці; між клітинками — пауза RM.gate(), щоб рух
  // було видно на екрані (як в онлайновому ЄPython).
  function moveSteps(steps, moveOne) {
    if (steps <= 0) return Promise.resolve(0);
    var done = 0;
    function step() {
      if (RM.stopped) throw new RobotError('RuntimeError', 'Виконання зупинено');
      if (moveOne() === 0) {
        var w = world();
        if (w.robot.outOfBounds) {
          throw new RobotError('OutOfBoundsError',
            'Робот вийшов за межі карти у клітинці (' + w.robot.x + ', ' + w.robot.y + ')');
        }
        throw new RobotError('CollisionError',
          'Робот наштовхнувся на перешкоду у клітинці (' + w.robot.x + ', ' + w.robot.y + ')');
      }
      done += 1;
      return RM.gate().then(function () {
        return done >= steps ? done : step();
      });
    }
    return Promise.resolve().then(step);
  }

  function withGripper(action) {
    var w = world();
    w.robot.gripper = 'reach';
    RM.onRobotCommand('gripper');
    return RM.gripperGate().then(function () {
      if (RM.stopped) throw new RobotError('RuntimeError', 'Виконання зупинено');
      return action();
    }).then(function (result) {
      w.robot.gripper = 'rest';
      RM.onRobotCommand('gripper');
      return RM.gripperGate().then(function () { return result; });
    });
  }

  function commandImpl(op, args) {
    if (RM.stopped) throw new RobotError('RuntimeError', 'Виконання зупинено');
    var w = world();
    var value = null;
    var promise = null;

    switch (op) {
      case 'forward':
        promise = moveSteps(toInt(args[0]), function () { return w.moveForward(1); });
        break;
      case 'backward':
        promise = moveSteps(toInt(args[0]), function () { return w.moveBackward(1); });
        break;
      case 'left':
        w.turnLeft();
        break;
      case 'right':
        w.turnRight();
        break;
      case 'north':
      case 'south':
      case 'east':
      case 'west':
        w.faceTo(RM.DIRS[op.toUpperCase()]);
        promise = moveSteps(toInt(args[0], 0), function () { return w.moveForward(1); });
        break;

      case 'paintWhite':
        w.setPaintMode('w');
        break;
      case 'paintBlack':
        w.setPaintMode('b');
        break;
      case 'stopPainting':
        w.setPaintMode('off');
        break;
      case 'clearPaint':
        value = w.clearPaint();
        break;

      case 'pickUp':
        promise = withGripper(function () {
          var ok = w.pickUp();
          if (ok) {
            w.collect += 1;
            RM.onCollect(w.collect, w.totalEnergons);
          }
          return ok;
        });
        break;

      case 'frontIsObstacle':
      case 'frontIsClear':
      case 'frontIsEnergon':
      case 'frontIsWhite':
      case 'frontIsBlack':
      case 'leftIsObstacle':
      case 'leftIsClear':
      case 'leftIsEnergon':
      case 'leftIsWhite':
      case 'leftIsBlack':
      case 'rightIsObstacle':
      case 'rightIsClear':
      case 'rightIsEnergon':
      case 'rightIsWhite':
      case 'rightIsBlack': {
        var which = op.slice(0, op.indexOf('Is'));
        var seen = w.lookAt(dirOf(w, which));
        var kind = op.substring(op.indexOf('Is'));
        if (kind === 'IsObstacle') value = seen.obstacle;
        else if (kind === 'IsClear') value = !seen.obstacle;
        else if (kind === 'IsEnergon') value = seen.energon;
        else if (kind === 'IsWhite') value = seen.white;
        else if (kind === 'IsBlack') value = seen.black;
        break;
      }

      case 'position':
        value = [w.robot.x, w.robot.y];
        break;
      case 'direction':
        value = DIR_NAMES[w.robot.dir];
        break;
      case 'EnergonLeft':
        value = w.energons.length;
        break;
      case 'collected':
        value = w.collect;
        break;
      case 'EnergonTotal':
        value = w.totalEnergons;
        break;
      case 'setSpeed':
        value = RM.setSpeed(toInt(args[0], 5));
        break;
      case 'getSpeed':
        value = RM.getSpeed();
        break;
      case 'skin':
        value = RM.setSkin(args[0] === undefined ? 'default' : args[0]);
        break;
      case 'isPainted':
        value = w.isPainted(toInt(args[0], 0), toInt(args[1], 0));
        break;

      default:
        throw new RobotError('NameError', 'Невідома команда робота: ' + op);
    }

    RM.onRobotCommand(op);

    if (promise) {
      return promise.then(function (steps) {
        return RM.commandGate().then(function () { return steps; });
      });
    }
    return Promise.resolve(value);
  }

  function prepare(token) {
    if (currentToken !== token) {
      currentToken = token;
      var wasReady = RM.isReady;
      RM.createMapWindow();
      RM.openMap();
      RM.resetRunState();
      if (wasReady) RM.ready = RM.reloadMap();
    }
    // Кожна команда чекає готовності карти — перші команди можуть прийти
    // ще до завершення завантаження скінів/мапи.
    var p = RM.ready || Promise.resolve();
    return Promise.resolve(p).then(function () {
      if (!RM.getWorld()) {
        throw new RobotError('RuntimeError', 'Не вдалося завантажити карту' +
          (RM.loadError ? ': ' + RM.loadError : ''));
      }
    });
  }

  var RobotBridge = {
    //evt: {token, id, op, args}
    handle: function (evt) {
      if (!evt || !global.PyBridge) return;
      prepare(evt.token).then(function () {
        return commandImpl(evt.op, evt.args || []);
      }).then(function (result) {
        return global.PyBridge.robotReply(evt.id, result === undefined ? null : result);
      }).catch(function (err) {
        var kind = (err && err.kind) || 'RuntimeError';
        var msg = (err && err.message) || String(err);
        return global.PyBridge.robotError(evt.id, kind, msg);
      }).catch(function (err) {
        console.error('robot-bridge:', err);
      });
    },

    // Викликається з PythonIDE.stopRunning(): звільняє паузи/очікування карти.
    stop: function () {
      currentToken = null;
      if (RM.stopAll) RM.stopAll();
    }
  };

  global.RobotBridge = RobotBridge;
})(window);
