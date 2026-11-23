(function () {
    'use strict';

    const COMMON_LIST_FIELDS = [
        'entity', 'customer', 'vendor', 'employee', 'subsidiary',
        'department', 'class', 'location', 'currency', 'account',
        'status', 'createdby', 'salesrep', 'partner'
    ];

    let translations = {};

    const BASE = (function () {
        try {
            const s = document.currentScript;
            return (s && s.src) ? s.src.replace(/scripts\/modules\/.*$/, '') : '';
        } catch (e) { return ''; }
    })();
    function nada() {}
    function pideRequire(cb) {
        if (typeof require === 'function') { cb(require, nada); return; }
        if (window.NSFT_Require) { window.NSFT_Require.get(cb); return; }
        if (!BASE) { cb(null, nada); return; }
        const s = document.createElement('script');
        s.src = BASE + 'scripts/modules/_shared/nsft_require_prestado.js';
        s.onload = function () {
            this.remove();
            if (window.NSFT_Require) window.NSFT_Require.get(cb); else cb(null, nada);
        };
        s.onerror = function () { this.remove(); cb(null, nada); };
        (document.head || document.documentElement).appendChild(s);
    }

    const LIST_PAGE = 1000;
    const LIST_CAP = 20000;
    const LIST_FROM = ' FROM savedsearch s';
    const LIST_COLS = 's.id, s.name, s.scriptid, s.searchtype';
    const LIST_FROM_OWNER = LIST_FROM + ' LEFT JOIN employee e ON e.id = s.owner';
    const LIST_COLS_OWNER = LIST_COLS + ", TRIM(e.firstname || ' ' || e.lastname) AS ownername";
    function listSearches(reqId) {
        const T = window.NSFT_SQL;
        const reply = (payload) => window.postMessage({ type: 'nsft-export-search-list-result', payload: Object.assign({ reqId }, payload) }, '*');
        if (!T) { reply({ error: 'SuiteQL' }); return; }
        const rows = [];
        let last = -2147483648;
        const spec = (cols, from) => ({
            rest: 'SELECT ' + cols + from + ' WHERE s.id > ' + T.lit(last) + ' ORDER BY s.id',
            sql: 'SELECT ' + cols + from + ' WHERE s.id > ? ORDER BY s.id FETCH FIRST ' + LIST_PAGE + ' ROWS ONLY',
            params: [last],
            limit: LIST_PAGE,
            borrowRequire: true
        });
        (function next() {
            T.run(Object.assign(spec(LIST_COLS_OWNER, LIST_FROM_OWNER), { fallback: spec(LIST_COLS, LIST_FROM) }), (err, page) => {
                if (err) { reply({ error: err.message || err.code || 'SuiteQL' }); return; }
                page = page || [];
                for (let i = 0; i < page.length; i++) {
                    const r = page[i];
                    rows.push({
                        id: String(r.id),
                        name: r.name || '',
                        scriptid: r.scriptid || '',
                        type: r.searchtype || '',
                        owner: r.ownername || ''
                    });
                }
                const tail = page.length ? Number(page[page.length - 1].id) : NaN;
                if (page.length < LIST_PAGE || rows.length >= LIST_CAP || !(tail > last)) {
                    reply({ rows: rows.slice(0, LIST_CAP) });
                    return;
                }
                last = tail;
                next();
            });
        })();
    }

    window.addEventListener('message', (event) => {
        if (event.source !== window || !event.data) return;
        if (event.data.type === 'nsft-export-search-init') {
            if (event.data.translations) {
                translations = event.data.translations;
            }
            runExportSearch(event.data.id);
        } else if (event.data.type === 'nsft-export-search-list') {
            listSearches(event.data.reqId);
        } else if (event.data.type === 'nsft-export-search-execute') {
            if (typeof require !== 'function' && /\brequire\s*\(/.test(event.data.code || '')) {
                const code = event.data.code;
                pideRequire((req, release) => {
                    try {
                        if (!req) throw new Error('require');
                        (new Function('require', code))(req);
                        if (!avisaSolo(code)) avisaEjecutado(code, null);
                    } catch (e) {
                        avisaEjecutado(code, e);
                    }
                    setTimeout(release, 60000);
                });
                return;
            }
            try {
                const exec = window.eval || eval;
                exec(event.data.code);
                if (!avisaSolo(event.data.code)) avisaEjecutado(event.data.code, null);
            } catch (e) {
                avisaEjecutado(event.data.code, e);
            }
        }
    });

    const avisaSolo = (code) => String(code || '').indexOf('nsft-export-search-executed') !== -1;

    function avisaEjecutado(code, e) {
        if (!e) {
                let varName = 'search';
                const exported = String(code || '').match(/window\.(\w+)\s*=/);
                const declared = String(code || '').match(/var\s+(\w+)\s*=/);
                if (exported) varName = exported[1];
                else if (declared) varName = declared[1];

                console.log(
                    "%c[NSFT]%c " + translations.consoleSuccess + "%c" + varName,
                    "color: #ff9f43; font-weight: bold;",
                    "color: inherit;",
                    "font-weight: bold; color: #2ecc71;"
                );

                window.postMessage({
                    type: 'nsft-export-search-executed',
                    payload: { ok: true, varName }
                }, '*');
            return;
        }
        console.error(translations.execError, e);
        window.postMessage({
            type: 'nsft-export-search-executed',
            payload: { ok: false, details: e && e.message ? e.message : '' }
        }, '*');
    }

    function runExportSearch(id) {
        const recordId = id || new URLSearchParams(window.location.search).get('id');

        if (!recordId) {
            window.postMessage({ type: 'nsft-export-search-error', payload: { error: 'no_id' } }, '*');
            return;
        }

        pideRequire((req, release) => {
            if (!req) {
                window.postMessage({ type: 'nsft-export-search-error', payload: { error: 'require_undefined' } }, '*');
                return;
            }
            try { cargaBusqueda(recordId, req); } finally { setTimeout(release, 30000); }
        });
    }

    function cargaBusqueda(recordId, require) {

        let hecho = false;
        const falla = (detalle) => {
            if (hecho) return;
            hecho = true;
            window.postMessage({ type: 'nsft-export-search-error', payload: { error: 'load_failed', details: detalle || '' } }, '*');
        };
        const plazo = setTimeout(() => falla('timeout'), 20000);
        require(['N/search'], function (search) {
            if (hecho) return;
            hecho = true;
            clearTimeout(plazo);
            let searchObj;
            try {
                searchObj = search.load({ id: recordId });
                generateAndSendCode(searchObj);
            } catch (e) {
                console.error(e.message);
                attemptDiscovery(recordId, search, e);
            }
        }, function (e) {
            clearTimeout(plazo);
            falla((e && e.message) || 'N/search');
        });
    }

    function attemptDiscovery(recordId, search, originalError) {
        try {
            const deLaPagina = String(new URLSearchParams(window.location.search).get('id') || '') === String(recordId)
                && /\/app\/common\/search\/search\.nl/i.test(window.location.pathname);
            const scriptDynamic = deLaPagina ? document.getElementById('script_dynamic') : null;
            const typeSrc = scriptDynamic ? scriptDynamic.getAttribute('src') : '';

            if (typeSrc) {
                const regex = /.*?searchtype=(\w+)/gm;
                const match = regex.exec(typeSrc);

                if (match && match[1]) {
                    const type = match[1].toLowerCase();
                    const searchObj = search.load({ id: recordId, type });
                    generateAndSendCode(searchObj);
                    return;
                }
            }
            throw originalError;
        } catch (err) {
            window.postMessage({
                type: 'nsft-export-search-error',
                payload: { error: 'load_failed', details: err.message }
            }, '*');
        }
    }

    function definicionBusqueda(search, filters, columns) {
        try {
            let title = '';
            try { title = search.title || ''; } catch (e) { }
            return JSON.parse(JSON.stringify({
                id: search.id,
                title: title,
                searchType: search.searchType,
                filterExpression: filters,
                columns: (columns || []).map((c) => ({
                    name: c.name || null,
                    join: c.join || null,
                    summary: c.summary || null,
                    formula: c.formula || null,
                    label: c.label || null,
                    sort: c.sortdir || null,
                    fn: c['function'] || null
                })),
                settings: search.settings || []
            }));
        } catch (e) {
            return null;
        }
    }

    const q = (v) => JSON.stringify(String(v == null ? '' : v));

    const esOperador = (x) => typeof x === 'string' && /^(and|or)$/i.test(x);
    function esCualquiera(f) {
        if (!Array.isArray(f) || typeof f[0] !== 'string' || typeof f[1] !== 'string') return false;
        if (String(f[1]).toLowerCase() !== 'anyof') return false;
        const valores = [].concat.apply([], f.slice(2));
        return valores.length > 0 && valores.every((v) => v === '@ALL@');
    }
    function sinCualquiera(expr) {
        if (!Array.isArray(expr)) return expr;
        if (typeof expr[0] === 'string' && !esOperador(expr[0]) && String(expr[0]).toUpperCase() !== 'NOT') return expr;
        const out = [];
        for (let i = 0; i < expr.length; i++) {
            let el = expr[i];
            if (esOperador(el)) { out.push(el); continue; }
            if (typeof el === 'string' && el.toUpperCase() === 'NOT') { out.push(el); continue; }
            if (esCualquiera(el)) el = null;
            else if (Array.isArray(el)) {
                el = sinCualquiera(el);
                if (Array.isArray(el) && !el.length) el = null;
            }
            if (el === null) {
                if (out.length && esOperador(out[out.length - 1])) out.pop();
                else if (out.length && typeof out[out.length - 1] === 'string' && out[out.length - 1].toUpperCase() === 'NOT') out.pop();
                else if (esOperador(expr[i + 1])) i++;
                continue;
            }
            out.push(el);
        }
        while (out.length && esOperador(out[0])) out.shift();
        while (out.length && esOperador(out[out.length - 1])) out.pop();
        return out;
    }

    function generateAndSendCode(search) {
        try {
            const searchType = search.searchType;
            const original = search.filterExpression || [];
            const filters = sinCualquiera(original);
            const limpiados = JSON.stringify(filters) !== JSON.stringify(original);

            let filterExpr = "[\n";
            if (filters.length > 0) {
                const filterStrings = filters.map(f => `   ${JSON.stringify(f)}`);
                filterExpr += filterStrings.join(', \n');
            }
            if (filterExpr === "[\n") filterExpr = "[";


            const columns = search.columns;

            const VAR_TOKEN = '__NSFT_SEARCH_VAR__';
            const searchVar = VAR_TOKEN;
            const defaultVarName = `${searchType}Search`;

            function buildSS1Columns(noLabels) {
                return columns.map(c => {
                    const join = c.join ? q(c.join) : 'null';
                    const summary = c.summary ? q(c.summary) : 'null';

                    let col = (join === 'null' && summary === 'null')
                        ? `   new nlobjSearchColumn(${q(c.name)})`
                        : `   new nlobjSearchColumn(${q(c.name)},${join},${summary})`;

                    if (c.formula) col += `.setFormula(${q(c.formula)})`;
                    if (c.sortdir) col += `.setSort(${c.sortdir === 'DESC'})`;
                    if (!noLabels && c.label) col += `.setLabel(${q(c.label)})`;
                    return col;
                }).join(', \n');
            }



            function buildSS2Columns(noLabels) {
                const body = columns.map(c => {
                    if (!c.formula && !c.join && !c.summary && !c.sortdir) {
                        if (noLabels || !c.label) return `      ${q(c.name)}`;
                        return `      search.createColumn({name: ${q(c.name)}, label: ${q(c.label)}})`;
                    }

                    const props = [];
                    props.push(`         name: ${q(c.name)}`);
                    if (c.join) props.push(`         join: ${q(c.join)}`);
                    if (c.summary) props.push(`         summary: ${q(c.summary)}`);
                    if (c.formula) props.push(`         formula: ${q(c.formula)}`);
                    if (c.sortdir) props.push(`         sort: search.Sort.${c.sortdir}`);
                    if (!noLabels && c.label) props.push(`         label: ${q(c.label)}`);

                    return `      search.createColumn({\n${props.join(',\n')}\n      })`;
                }).join(',\n');

                let str = `[\n${body}`;
                if (body.length > 0) str += '\n   ]';
                else str += '   ]';
                return str;
            }


            let ss2FilterExpr = filterExpr.replace(/   /g, "      ");
            if (ss2FilterExpr === '[' || ss2FilterExpr.length === 0) ss2FilterExpr = "[";
            ss2FilterExpr += "\n   ],";

            let settingsStr = '';
            if (search.settings && search.settings.length > 0) {
                settingsStr = `   settings: [\n${search.settings.map((st) => '      ' + JSON.stringify(st)).join(',\n')}\n   ],\n`;
            }

            function columnVars(keyword, objectArgs, indent) {
                return columns.map(c => {
                    const keySource = (c.name && !c.formula) ? c.name : (c.label || c.name);
                    const key = (keySource || 'column').toLowerCase().replace(/[^a-z0-9_]/g, '_');

                    let method = "getValue";
                    if (COMMON_LIST_FIELDS.includes(c.name) && !c.summary && !c.formula) {
                        method = "getText";
                    }

                    let arg;
                    if (objectArgs) {
                        const args = [`name: ${q(c.name)}`];
                        if (c.join) args.push(`join: ${q(c.join)}`);
                        if (c.summary) args.push(`summary: ${q(c.summary)}`);
                        if (c.formula) args.push(`formula: ${q(c.formula)}`);
                        arg = `{ ${args.join(', ')} }`;
                    } else {
                        const parts = [q(c.name)];
                        if (c.join || c.summary) parts.push(c.join ? q(c.join) : 'null');
                        if (c.summary) parts.push(q(c.summary));
                        arg = parts.join(', ');
                    }

                    return `${indent}${keyword} ${key} = result.${method}(${arg});`;
                }).join('\n');
            }

            const buildSS2 = (noLabels, includeLoop) => {
                let code = `const ${searchVar} = search.create({
   type: ${q(searchType)},
${settingsStr}   filters:
   ${ss2FilterExpr}
   columns:
   ${buildSS2Columns(noLabels)}
});`;
                if (includeLoop) {
                    code += `

${searchVar}.run().each(function(result){
${columnVars('const', true, '    ')}
    return true;
});`;
                }
                return code;
            };

            const buildSS1 = (noLabels, includeLoop) => {
                let code = `var ${searchVar} = nlapiSearchRecord(${q(searchType)},null,\n`;
                code += `${filterExpr}\n], \n`;
                code += `[\n${buildSS1Columns(noLabels)}\n]);`;
                if (includeLoop) {
                    code += `

if (${searchVar}) {
    for (var i = 0; i < ${searchVar}.length; i++) {
        var result = ${searchVar}[i];
${columnVars('var', false, '        ')}
    }
}`;
                }
                return code;
            };

            const variants = {};
            [false, true].forEach((noLabels) => {
                [true, false].forEach((includeLoop) => {
                    const key = `${noLabels ? 'nolabels' : 'labels'}_${includeLoop ? 'loop' : 'noloop'}`;
                    variants[key] = {
                        ss1: buildSS1(noLabels, includeLoop),
                        ss2: buildSS2(noLabels, includeLoop)
                    };
                });
            });

            const resultsVar = `${searchVar}Results`;
            const aviso = (ok, extra) => `window.postMessage({ type: 'nsft-export-search-executed', payload: { ok: ${ok}, ${extra} } }, '*');`;
            const searchCode2Console = `require(['N/search'], function(search) {
    try {
        var ${searchVar} = search.load({ id: ${q(search.id)}, type: ${q(searchType)} });
${limpiados ? `        ${searchVar}.filterExpression = ${JSON.stringify(filters)};\n` : ''}        var pagedData = ${searchVar}.runPaged({ pageSize: 1000 });
        var ${resultsVar} = [];

        pagedData.pageRanges.forEach(function(pageRange) {
            var page = pagedData.fetch({ index: pageRange.index });
            ${resultsVar} = ${resultsVar}.concat(page.data);
        });

        console.log(${q(translations.totalResults)}, ${resultsVar}.length);
        console.log(${resultsVar});
        window.${resultsVar} = ${resultsVar};
        console.log("%c[NSFT]%c " + ${q(translations.consoleSuccess)} + "%c" + ${q(resultsVar)}, "color: #ff9f43; font-weight: bold;", "color: inherit;", "font-weight: bold; color: #2ecc71;");
        ${aviso('true',`varName: ${q(resultsVar)}, total: ${resultsVar}.length`)}
    } catch(e) {
        console.error(e.message);
        ${aviso('false', 'details: e.message')}
    }
}, function(e) {
    console.error(e && e.message);
    ${aviso('false', "details: (e && e.message) || 'N/search'")}
});`;

            window.postMessage({
                type: 'nsft-export-search-success',
                payload: {
                    variants,
                    info: {
                        varName: defaultVarName,
                        searchType: searchType,
                        columns: columns.length,
                        filters: filters.filter(Array.isArray).length
                    },
                    definicion: definicionBusqueda(search, filters, columns),
                    ss2console: searchCode2Console
                }
            }, '*');

        } catch (err) {
            window.postMessage({
                type: 'nsft-export-search-error',
                payload: { error: 'gen_failed', details: err.message }
            }, '*');
        }
    }
})();
