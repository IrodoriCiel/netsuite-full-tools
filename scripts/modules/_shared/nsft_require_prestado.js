(function () {
    'use strict';

    if (window.NSFT_Require) return;

    var FRAME_URL = '/app/center/userprefs.nl';
    var IDLE_MS = 3 * 60 * 1000;
    var LOAD_MS = 30000;

    var _frame = null;
    var _req = null;
    var _waiting = null;
    var _users = 0;
    var _idle = 0;

    function pageRequire() {
        return typeof require === 'function' ? require : null;
    }

    function drop() {
        clearTimeout(_idle);
        _idle = 0;
        try { if (_frame && _frame.parentNode) _frame.parentNode.removeChild(_frame); } catch (e) { }
        _frame = null;
        _req = null;
    }

    function idle() {
        clearTimeout(_idle);
        _idle = _users > 0 ? 0 : setTimeout(drop, IDLE_MS);
    }

    function lease(cb, req) {
        if (!req) { cb(null, function () {}); return; }
        _users++;
        clearTimeout(_idle);
        var hecho = false;
        cb(req, function release() {
            if (hecho) return;
            hecho = true;
            _users = Math.max(0, _users - 1);
            idle();
        });
    }

    function load() {
        _waiting = [];
        var f = document.createElement('iframe');
        f.setAttribute('aria-hidden', 'true');
        f.setAttribute('data-nsft-require', '1');
        f.tabIndex = -1;
        f.style.cssText = 'display:none !important';
        _frame = f;
        var listo = false;
        function fin(req) {
            if (listo) return;
            listo = true;
            clearTimeout(plazo);
            var espera = _waiting || [];
            _waiting = null;
            if (req) { _req = req; } else { drop(); }
            espera.forEach(function (cb) { lease(cb, req); });
            idle();
        }
        var plazo = setTimeout(function () { fin(null); }, LOAD_MS);
        f.addEventListener('load', function () {
            var req = null;
            try { req = f.contentWindow && f.contentWindow.require; } catch (e) { req = null; }
            fin(typeof req === 'function' ? req : null);
        });
        f.addEventListener('error', function () { fin(null); });
        f.src = FRAME_URL;
        (document.body || document.documentElement).appendChild(f);
    }

    window.NSFT_Require = {
        native: function () { return !!pageRequire(); },

        get: function (cb) {
            var own = pageRequire();
            if (own) { cb(own, function () {}); return; }
            if (_req) { lease(cb, _req); return; }
            if (_waiting) { _waiting.push(cb); return; }
            load();
            _waiting.push(cb);
        }
    };
})();
