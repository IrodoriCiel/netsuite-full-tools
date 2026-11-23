(function () {
    'use strict';

    if (window.__nsftGithubBackupFetcher) return;
    window.__nsftGithubBackupFetcher = true;

    var PAGE = 1000;
    var MAX_CAP = 20000;

    var QUERIES = {
        files: {
            key: 'f.id', col: 'fileid',
            base: 'SELECT f.id AS fileid, f.name AS filename, f.url AS fileurl, f.folder AS folderid, ' +
                  'BUILTIN.DF(s.scripttype) AS scripttype ' +
                  'FROM file f LEFT JOIN script s ON s.scriptfile = f.id ' +
                  "WHERE f.url IS NOT NULL AND LOWER(f.name) LIKE '%.js'"
        },
        folders: {
            key: 'id', col: 'id',
            base: 'SELECT id, name, parent FROM mediaitemfolder WHERE 1 = 1'
        }
    };

    function runAll(def, cap, done) {
        var T = window.NSFT_SQL;
        var rows = [];
        var last = -2147483648;
        function next() {
            var spec = {
                rest: def.base + ' AND ' + def.key + ' > ' + T.lit(last) + ' ORDER BY ' + def.key,
                sql: def.base + ' AND ' + def.key + ' > ? ORDER BY ' + def.key + ' FETCH FIRST ' + PAGE + ' ROWS ONLY',
                params: [last],
                limit: PAGE,
                borrowRequire: true
            };
            T.run(spec, function (err, page) {
                if (err) { done(err, null); return; }
                page = page || [];
                for (var i = 0; i < page.length; i++) rows.push(page[i]);
                var tail = page.length ? Number(page[page.length - 1][def.col]) : NaN;
                if (page.length < PAGE || rows.length >= cap || !(tail > last)) {
                    done(null, rows.slice(0, cap));
                    return;
                }
                last = tail;
                next();
            });
        }
        next();
    }

    window.addEventListener('message', function (event) {
        if (event.source !== window) return;
        var data = event.data;
        if (!data || data.dest !== 'fetcher_ghb' || data.type !== 'query') return;
        var payload = data.payload || {};
        var reqId = payload.reqId;
        var def = QUERIES[payload.which];
        if (!def) { reply('error', { reqId: reqId, message: 'Unknown query' }); return; }
        if (!window.NSFT_SQL) { reply('error', { reqId: reqId, message: 'SuiteQL transport unavailable' }); return; }
        var cap = Math.max(1, Math.min(MAX_CAP, parseInt(payload.cap, 10) || MAX_CAP));
        runAll(def, cap, function (err, rows) {
            if (err) { reply('error', { reqId: reqId, message: err.message || err.code || 'query' }); return; }
            reply('rows', { reqId: reqId, rows: rows });
        });
    });

    function reply(type, payload) {
        window.postMessage({ dest: 'extension_ghb', type: type, payload: payload }, '*');
    }
})();
