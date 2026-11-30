(function () {
    'use strict';

    if (window.__nsftSrFetcherLoaded) return;
    window.__nsftSrFetcherLoaded = true;

    let translations = {};

    window.addEventListener('message', function (event) {
        if (event.source !== window) return;
        const d = event.data;
        if (!d || typeof d !== 'object') return;
        if (d.dest === 'fetcher_sr' && d.type === 'getRecord_SR') {
            if (d.translations) {
                translations = d.translations;
            }
            fetchData();
        } else if (d.dest === 'fetcher_sr' && d.type === 'getLogs_SR') {
            fetchLogs(d.scriptId, d.requestId);
        } else if (d.dest === 'fetcher_sr' && d.type === 'updateDeployments_SR') {
            updateDeployments(d.changes, d.requestId);
        }
    });

    function sendMessageToExtension(type, text = null, data = null, extra = {}) {
        window.postMessage(Object.assign({ dest: 'extension_sr', type, text, data }, extra), '*');
    }

    function fetchLogs(scriptId, requestId) {
        const T = window.NSFT_SQL;
        if (!T || !scriptId) {
            sendMessageToExtension('logs_error', 'SuiteQL transport o scriptId faltante', null, { requestId });
            return;
        }
        {
            const sql = `
                SELECT * FROM (
                    SELECT TO_CHAR(n.date, 'YYYY-MM-DD HH24:MI:SS') AS ts,
                           n.type AS type,
                           n.title AS title,
                           n.detail AS detail
                    FROM ScriptNote n
                    WHERE n.scripttype = ?
                    ORDER BY n.date DESC
                ) WHERE ROWNUM <= 100
            `;

            T.run({
                rest: sql.replace('n.scripttype = ?', 'n.scripttype = ' + T.lit(scriptId)),
                sql: sql,
                params: [scriptId],
                limit: 100
            }, function (err, rows) {
                if (err) {
                    sendMessageToExtension('logs_error', err.message || err.code || 'unknown', null, { requestId });
                    return;
                }
                sendMessageToExtension('logs_success', null, rows || [], { requestId });
            });
        }
    }

    function updateDeployments(changes, requestId) {
        if (!Array.isArray(changes) || changes.length === 0) {
            sendMessageToExtension('bulk_error', 'No hay cambios', null, { requestId });
            return;
        }
        if (typeof require !== 'function') {
            sendMessageToExtension('bulk_error', 'RequireJS no encontrado', null, { requestId });
            return;
        }
        require(['N/record'], function (record) {
            const results = [];
            changes.forEach(function (change) {
                try {
                    const boolValue = (change.isdeployed === true) ||
                        (typeof change.isdeployed === 'string' && /^t(rue)?$/i.test(change.isdeployed));
                    record.submitFields({
                        type: record.Type.SCRIPT_DEPLOYMENT,
                        id: change.deploymentId,
                        values: { isdeployed: boolValue }
                    });
                    results.push({ deploymentId: change.deploymentId, ok: true });
                } catch (e) {
                    results.push({
                        deploymentId: change.deploymentId,
                        ok: false,
                        error: (e && e.message) || String(e)
                    });
                }
            });
            sendMessageToExtension('bulk_success', null, results, { requestId });
        });
    }

    function fetchData() {
        try {
            if (typeof nlapiGetRecordType === 'undefined' || typeof nlapiGetRecordId === 'undefined') {
                const currentUrl = window.location.href;
                if (currentUrl.includes('custlist.nl') || currentUrl.includes('custrecord.nl')) {
                    const urlParams = new URLSearchParams(window.location.search);
                    const custListId = urlParams.get('id');
                    if (custListId) {
                        handleCustomList(custListId);
                        return;
                    }
                }
                sendMessageToExtension('error', translations.sr_error_not_scriptable_page || 'Not a recognized scriptable record page.');
                return;
            }

            const recordType = nlapiGetRecordType();
            const recordId = nlapiGetRecordId();
            const context = (typeof nlapiGetContext === 'function') ? nlapiGetContext() : null;
            const company = context ? context.company.replace('_', '-') : '';

            if (!recordType) {
                sendMessageToExtension('error', translations.sr_error_no_record_type || 'Could not determine Record Type.');
                return;
            }

            const T = window.NSFT_SQL;
            if (!T) {
                sendMessageToExtension('error', translations.sr_error_require_not_found || 'RequireJS not found. Cannot load N/query.');
                return;
            }

            {
                let _scripts = null, _wfs = null, _enviado = false;
                const intentaEnviar = function () {
                    if (_enviado || _scripts === null || _wfs === null) return;
                    _enviado = true;
                    sendMessageToExtension('success', translations.sr_data_retrieved || 'Data retrieved', {
                        scriptDeployments: _scripts,
                        workflows: _wfs,
                        isCustomList: false
                    });
                };
                fetchRunsForMe(recordType);
                cargaWorkflows(recordType, recordId, company, function (lista) { _wfs = lista; intentaEnviar(); });
                try {
                    const functionFields = [
                        'beforesubmitfunction', 'summarizefunction', 'mapfunction', 'getinputdatafunction',
                        'beforeloadfunction', 'aftersubmitfunction', 'reducefunction', 'getfunction',
                        'beforeinstallfunction', 'afterupdatefunction', 'postfunction',
                        'beforeuninstallfunction', 'deletefunction', 'saverecordfunction',
                        'validatelinefunction', 'validateinsertfunction', 'pageinitfunction',
                        'lineinitfunction', 'validatedeletefunction', 'recalcfunction',
                        'validatefieldfunction', 'putfunction', 'afterinstallfunction',
                        'fieldchangedfunction', 'beforeupdatefunction', 'defaultfunction',
                        'postsourcingfunction'
                    ];

                    let sql = `
                        SELECT
                             s.name, s.apiversion, s.id as script_internal_id, s.scriptid as script_text_id, s.scripttype, s.description, s.scriptfile, s.isinactive,
                            sd.primarykey as deployment_id, sd.scriptid as deployment_text_id, sd.status, sd.isdeployed,
                            BUILTIN.DF(s.owner) AS owner,
                            ${functionFields.map(f => `s.${f}`).join(', ')}
                        FROM
                            ScriptDeployment sd
                        INNER JOIN
                            Script s ON sd.script = s.id
                        WHERE
                            sd.recordtype IN (?, 'RECORD')
                    `;

                    T.run({
                        rest: sql.replace('sd.recordtype IN (?,', 'sd.recordtype IN (' + T.lit(String(recordType).toUpperCase()) + ','),
                        sql: sql,
                        params: [String(recordType).toUpperCase()],
                        limit: 1000
                    }, function (qErr, results) {
                        if (qErr) {
                            _enviado = true;
                            sendMessageToExtension('error', (translations.sr_error_logic || 'SuiteQL/Logic Error: ') + (qErr.message || qErr.code || ''));
                            return;
                        }
                        try {

                        var scriptDeploymentResults = {};
                        results.forEach((row) => {
                            const rawScriptType = row.scripttype || 'UNKNOWN';
                            let scriptType = rawScriptType;
                            if (scriptType === 'USEREVENT') scriptType = translations.sr_script_type_user_event || 'USER EVENT';
                            else if (scriptType === 'ACTION') scriptType = translations.sr_script_type_workflow_action || 'WORKFLOW ACTION';

                            if (!scriptDeploymentResults[rawScriptType]) {
                                scriptDeploymentResults[rawScriptType] = [];
                            }

                            let functions = [];
                            functionFields.forEach(f => {
                                let val = row[f.toLowerCase()];
                                if (val && val !== 'F') functions.push({ type: f.replace('function', ''), name: val });
                            });

                            scriptDeploymentResults[rawScriptType].push({
                                name: row.name,
                                scriptId: row.script_internal_id,
                                scriptTextId: row.script_text_id,
                                deploymentId: row.deployment_id,
                                deploymentTextId: row.deployment_text_id,
                                status: row.status,
                                isDeployed: row.isdeployed,
                                isInactive: row.isinactive,
                                scriptType: scriptType,
                                rawScriptType: rawScriptType,
                                scriptFile: `https://${company}.app.netsuite.com/app/common/record/edittextmediaitem.nl?id=${row.scriptfile}&e=T&l=T&target=filesize&syntaxHighlighting=T`,
                                url: `https://${company}.app.netsuite.com/app/common/scripting/script.nl?id=${row.script_internal_id}`,
                                owner: row.owner,
                                apiVersion: row.apiversion,
                                description: row.description,
                                functions: functions
                            });
                        });

                        _scripts = scriptDeploymentResults;
                        intentaEnviar();

                        } catch (e) {
                            sendMessageToExtension('error', (translations.sr_error_logic || 'SuiteQL/Logic Error: ') + e.message);
                        }
                    });
                } catch (e) {
                    sendMessageToExtension('error', (translations.sr_error_logic || 'SuiteQL/Logic Error: ') + e.message);
                }
            }

        } catch (globalE) {
            sendMessageToExtension('error', (translations.sr_error_global || 'Global Fetch Error: ') + globalE.message);
        }
    }

    function cargaWorkflows(recordType, recordId, company, listo) {
        const RT = String(recordType || '').toUpperCase();
        const urlDe = (id) => `https://${company}.app.netsuite.com/app/common/workflow/setup/nextgen/workflowdesktop.nl?id=${id}&e=T&whence=`;
        const viaVieja = function () {
            var workflowResults = [];
            try {
                if (typeof nlapiSearchRecord === 'function') {
                    var workflowSearch = nlapiSearchRecord('workflow', null,
                        [['subrecordtype', 'anyof', recordType.toUpperCase()]],
                        [
                            new nlobjSearchColumn('name'),
                            new nlobjSearchColumn('releasestatus'),
                            new nlobjSearchColumn('owner'),
                        ]
                    );

                    let workflowMap = {};

                    if (workflowSearch) {
                        workflowSearch.forEach(result => {
                            let workflowId = result.getId();
                            let wfObj = {
                                name: result.getValue('name'),
                                releasestatus: result.getValue('releasestatus'),
                                owner: result.getText('owner'),
                                id: workflowId,
                                url: `https://${company}.app.netsuite.com/app/common/workflow/setup/nextgen/workflowdesktop.nl?id=${workflowId}&e=T&whence=`,
                                currentState: ""
                            };
                            workflowResults.push(wfObj);
                            workflowMap[workflowId] = wfObj;
                        });
                    }

                    if (recordId && workflowResults.length > 0) {
                        var workflowStateSearch = nlapiSearchRecord(recordType, null,
                            [
                                ['internalid', 'anyof', recordId],
                                'AND',
                                ['workflow.workflow', 'anyof', Object.keys(workflowMap)],
                            ],
                            [
                                new nlobjSearchColumn('currentstate', 'workflow', null),
                                new nlobjSearchColumn('workflow', 'workflow', null)
                            ]
                        );
                        if (workflowStateSearch) {
                            workflowStateSearch.forEach(result => {
                                let workflowId = result.getValue('workflow', 'workflow');
                                let currentState = result.getText('currentstate', 'workflow');
                                if (workflowMap[workflowId]) {
                                    workflowMap[workflowId].currentState = currentState;
                                }
                            });
                        }
                    }
                }

            } catch (wfErr) {
                if (wfErr && wfErr.code !== 'SSS_INVALID_SRCH_COLUMN_JOIN') {
                    console.warn('NSFT: Workflow Search Error', wfErr);
                }
            }
            listo(workflowResults);
        };
        if (typeof require !== 'function') { try { viaVieja(); } catch (e) { listo([]); } return; }
        try {
            require(['N/search'], function (search) {
                if (!search || !search.create) { try { viaVieja(); } catch (e) { listo([]); } return; }
                search.create({
                    type: 'workflow',
                    filters: [['subrecordtype', 'anyof', RT]],
                    columns: ['name', 'releasestatus', 'owner']
                }).run().getRange.promise({ start: 0, end: 1000 }).then(function (res) {
                    const lista = [];
                    const mapa = {};
                    (res || []).forEach(function (r) {
                        const w = {
                            name: r.getValue({ name: 'name' }),
                            releasestatus: r.getValue({ name: 'releasestatus' }),
                            owner: r.getText({ name: 'owner' }),
                            id: r.id,
                            url: urlDe(r.id),
                            currentState: ''
                        };
                        lista.push(w);
                        mapa[r.id] = w;
                    });
                    if (!recordId || !lista.length) { listo(lista); return; }
                    search.create({
                        type: recordType,
                        filters: [['internalid', 'anyof', recordId], 'AND', ['workflow.workflow', 'anyof', Object.keys(mapa)]],
                        columns: [
                            search.createColumn({ name: 'currentstate', join: 'workflow' }),
                            search.createColumn({ name: 'workflow', join: 'workflow' })
                        ]
                    }).run().getRange.promise({ start: 0, end: 1000 }).then(function (st) {
                        (st || []).forEach(function (r) {
                            const wid = r.getValue({ name: 'workflow', join: 'workflow' });
                            if (mapa[wid]) mapa[wid].currentState = r.getText({ name: 'currentstate', join: 'workflow' });
                        });
                        listo(lista);
                    }, function () { listo(lista); });
                }, function () { try { viaVieja(); } catch (e) { listo([]); } });
            }, function () { try { viaVieja(); } catch (e) { listo([]); } });
        } catch (e) { try { viaVieja(); } catch (e2) { listo([]); } }
    }

    function fetchRunsForMe(recordType) {
        const T = window.NSFT_SQL;
        if (!T) return;
        let ctx = null;
        try { ctx = (typeof nlapiGetContext === 'function') ? nlapiGetContext() : null; } catch (e) { ctx = null; }
        const num = (fn) => {
            try {
                const v = ctx && typeof ctx[fn] === 'function' ? String(ctx[fn]()) : '';
                return /^-?\d{1,12}$/.test(v) ? v : null;
            } catch (e) { return null; }
        };
        const me = num('getUser');
        const role = num('getRole');
        const sub = num('getSubsidiary');
        const dep = num('getDepartment');
        if (!me) { sendMessageToExtension('runs_error', 'no-user'); return; }

        const casa = [
            "sd.allemployees = 'T'",
            "sd.allroles = 'T'",
            'sd.audience IN (SELECT m.audience FROM audienceemployeemap m WHERE m.employee = ' + me + ')'
        ];
        if (role) casa.push('sd.audience IN (SELECT o.audience FROM audiencerolemap o WHERE o.role = ' + role + ')');
        if (sub) casa.push('sd.audience IN (SELECT u.audience FROM audiencesubsidiarymap u WHERE u.subsidiary = ' + sub + ')');
        if (dep) casa.push('sd.audience IN (SELECT d.audience FROM audiencedepartmentmap d WHERE d.department = ' + dep + ')');

        const armar = (conGrupo) => [
            'SELECT sd.primarykey AS deployment_id, s.id AS script_id, s.scripttype AS script_type, CASE',
            "  WHEN s.isinactive = 'T' THEN 'INACTIVE'",
            "  WHEN sd.isdeployed = 'F' THEN 'UNDEPLOYED'",
            "  WHEN sd.status = 'TESTING' AND (s.owner IS NULL OR s.owner <> " + me + ") THEN 'TESTING'",
            '  WHEN ' + casa.join(' OR ') + " THEN 'RUNS'",
            conGrupo ? "  WHEN sd.audience IN (SELECT g.audience FROM audiencegroupmap g WHERE g.group IS NOT NULL) THEN 'GROUP'" : '',
            "  ELSE 'AUDIENCE' END AS runs",
            'FROM ScriptDeployment sd INNER JOIN Script s ON sd.script = s.id',
            "WHERE sd.recordtype IN (?, 'RECORD')"
        ].join(' ');
        const tipo = String(recordType || '').toUpperCase();
        const spec = (conGrupo) => {
            const q = armar(conGrupo);
            return {
                rest: q.replace('sd.recordtype IN (?,', 'sd.recordtype IN (' + T.lit(tipo) + ','),
                sql: q,
                params: [tipo],
                limit: 1000
            };
        };
        const principal = spec(true);
        principal.fallback = spec(false);

        T.run(principal, function (err, rows) {
            if (err) { sendMessageToExtension('runs_error', err.message || err.code || 'query'); return; }
            const map = {};
            const clientes = new Set();
            (rows || []).forEach((r) => {
                const id = r.deployment_id != null ? r.deployment_id : r.DEPLOYMENT_ID;
                const runs = String(r.runs || r.RUNS || '');
                if (id != null) map[String(id)] = runs;
                const st = String(r.script_type || r.SCRIPT_TYPE || '').toUpperCase();
                const sid = r.script_id != null ? r.script_id : r.SCRIPT_ID;
                if (runs === 'RUNS' && st === 'CLIENT' && sid != null) clientes.add(String(sid));
            });
            let yo = '';
            try { yo = ctx && typeof ctx.getName === 'function' ? String(ctx.getName() || '') : ''; } catch (e) { yo = ''; }
            limiteClientes(tipo, clientes.size, ctx, function (limite) {
                sendMessageToExtension('runs_success', null, map, { me: yo, limite: limite });
            });
        });
    }

    function limiteClientes(tipo, cuantos, ctx, listo) {
        const out = { tipo: tipo, sinLimite: null, orden: null };
        let hecho = false;
        const tope = setTimeout(function () { fin(); }, 15000);
        const fin = function () { if (!hecho) { hecho = true; clearTimeout(tope); listo(out); } };

        const conPref = function (v) {
            out.sinLimite = v === true || v === 'T' ? true : (v === false || v === 'F' ? false : null);
            if (out.sinLimite === true || cuantos <= 10) { fin(); return; }
            leeOrden(tipo, function (orden) { out.orden = orden; fin(); });
        };

        if (typeof require === 'function') {
            try {
                require(['N/runtime'], function (rt) {
                    let v = null;
                    try { v = rt.getCurrentUser().getPreference({ name: 'REMOVECLIENTGOVERNANCELIMIT' }); } catch (e) { v = null; }
                    conPref(v);
                }, function () { conPref(null); });
                return;
            } catch (e) { }
        }
        let v = null;
        try { v = ctx && typeof ctx.getPreference === 'function' ? ctx.getPreference('REMOVECLIENTGOVERNANCELIMIT') : null; } catch (e) { v = null; }
        conPref(v);
    }

    function leeOrden(tipo, listo) {
        let ctl = null;
        try { ctl = new AbortController(); } catch (e) { ctl = null; }
        const plazo = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) { } }, 10000);
        fetch('/app/common/scripting/scriptedrecord.nl?id=' + encodeURIComponent(String(tipo || '').toUpperCase()), {
            credentials: 'same-origin',
            signal: ctl ? ctl.signal : undefined
        }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
            clearTimeout(plazo);
            if (!html) { listo(null); return; }
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const ids = [];
            let vista = false;
            ['client_splits', 'clientlocalized_splits'].forEach(function (tid) {
                const t = doc.getElementById(tid);
                if (!t) return;
                vista = true;
                t.querySelectorAll('tr:not(.uir-machine-headerrow)').forEach(function (tr) {
                    if (tr.querySelectorAll('td').length < 2) return;
                    const a = tr.querySelector('a[href]');
                    const m = a ? String(a.getAttribute('href') || '').match(/[?&]id=(\d+)/) : null;
                    if (m && ids.indexOf(m[1]) < 0) ids.push(m[1]);
                });
            });
            listo(vista ? ids : null);
        }).catch(function () { clearTimeout(plazo); listo(null); });
    }

    function handleCustomList(custListId) {
        const T = window.NSFT_SQL;
        if (!T) return;

        const head = 'SELECT name, id, fieldvaluetype, fieldvaluetyperecord, lower(scriptid) fieldid ' +
                     'FROM customfield ' +
                     "WHERE fieldvaluetype = 'List/Record' " +
                     'AND fieldvaluetyperecord = ';
        T.run({
            rest: head + T.lit(custListId),
            sql: head + '?',
            params: [custListId],
            limit: 1000
        }, function (err, results) {
            if (err) {
                sendMessageToExtension('error', err.message || err.code || 'query');
                return;
            }
            sendMessageToExtension('success', translations.sr_custom_list_retrieved || 'Custom List data retrieved', {
                customListId: custListId,
                customListFields: results || [],
                isCustomList: true
            });
        });
    }

})();
