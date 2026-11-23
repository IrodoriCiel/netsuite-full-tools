(function () {
    'use strict';
    if (window.NSFT_Herramientas) window.NSFT_Herramientas.vigila('#nsft-ghb-modal', 'github');

    const STORAGE_KEY = 'enableGithubBackup';
    const TOKEN_KEY = 'nsftGithubToken';
    const LOGIN_KEY = 'nsftGithubLogin';
    const AUTH_KEY = 'nsftGithubAuth';
    const REPO_KEY = 'githubBackupRepo';
    const BRANCH_KEY = 'githubBackupBranch';
    const PREFIX_KEY = 'githubBackupPrefix';
    const PREFIX_CUSTOM_KEY = 'githubBackupPrefixCustom';
    const GROUPBY_KEY = 'nsftGithubGroupBy';
    const SOLO_MIOS_KEY = 'nsftGithubSoloMios';
    const RAICES_AJENAS = new Set(['-16', '-19']);
    const MODAL_ID = 'nsft-ghb-modal';
    const NSFT_THEME_KEY = 'nsftTheme';
    const GH_API = 'https://api.github.com';
    const GH_APP_SLUG = 'nsft-backup';
    const CONCURRENCY = 3;

    if (window.__nsftGithubBackupInit) return;
    window.__nsftGithubBackupInit = true;

    let enabled = false;
    let _theme = 'light';

    try {
        if (window.NSFT_RecordButtons && NSFT_RecordButtons.isHeaderlessPage && NSFT_RecordButtons.isHeaderlessPage()) return;
    } catch (e) { }

    chrome.storage.local.get({ [STORAGE_KEY]: true, [NSFT_THEME_KEY]: 'light' }, (items) => {
        enabled = !!items[STORAGE_KEY];
        _theme = items[NSFT_THEME_KEY] || 'light';
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes[STORAGE_KEY]) {
            enabled = !!changes[STORAGE_KEY].newValue;
            if (!enabled) closeModal();
        }
        if (changes[NSFT_THEME_KEY]) {
            _theme = changes[NSFT_THEME_KEY].newValue || 'light';
            const m = document.getElementById(MODAL_ID);
            if (m) {
                m.setAttribute('data-theme', resolveTheme());
                const card = m.querySelector('.nsft-ghb-card');
                if (card) card.setAttribute('data-theme', resolveTheme());
            }
        }
    });

    function resolveTheme() {
        return _theme === 'dark' ? 'dark' : 'light';
    }

    window.addEventListener('nsft-show-github-backup', () => {
        openModal();
        if (window.NSFT_ShortcutCoach) window.NSFT_ShortcutCoach.hint('github_backup');
    });

    if (window.NSFT_Shortcuts && window.NSFT_Shortcuts.bind) {
        window.NSFT_Shortcuts.bind('github_backup', {
            label: chrome.i18n.getMessage('enableGithubBackupLabel') || 'Backup to GitHub',
            defaultCombo: { ctrlKey: false, shiftKey: true, altKey: true, code: 'KeyB' },
            storageKey: 'githubBackupShortcut',
            event: 'nsft-show-github-backup',
            group: chrome.i18n.getMessage('cheatsheet_group_global') || 'Global',
            order: 44,
            isEnabled: () => enabled
        });
    }

    function noAutofill(input) {
        if (!input) return;
        input.autocomplete = 'off';
        input.setAttribute('autocorrect', 'off');
        input.setAttribute('autocapitalize', 'off');
        input.setAttribute('spellcheck', 'false');
        input.setAttribute('data-1p-ignore', '');
        input.setAttribute('data-lpignore', 'true');
        input.setAttribute('data-form-type', 'other');
    }

    const MARCAS = ['\uE000', '\uE001', '\uE002', '\uE003'];
    const _moldes = Object.create(null);

    function guardaMolde(key) {
        if (key in _moldes) return;
        try { const m = chrome.i18n.getMessage(key, MARCAS); if (m) _moldes[key] = m; } catch (e) { }
    }

    function msg(key, subs, fallback) {
        try {
            const m = chrome.i18n.getMessage(key, subs);
            if (m) { guardaMolde(key); return m; }
        } catch (e) { }
        const molde = _moldes[key];
        if (molde) {
            const s = subs == null ? [] : [].concat(subs);
            return molde.replace(/[\uE000-\uE003]/g, (c) => {
                const v = s[c.charCodeAt(0) - 0xE000];
                return v == null ? '' : String(v);
            });
        }
        return fallback;
    }

    function preparaMoldes() {
        ['ghb_listing', 'ghb_reading', 'ghb_progress', 'ghb_done', 'ghb_cancelled', 'ghb_error', 'ghb_none']
            .forEach(guardaMolde);
    }

    const GRUPO_SIN_TIPO = 'Libreria';
    const CARPETA_RAIZ = '(raíz)';
    function etiquetaGrupo(k) {
        if (k === GRUPO_SIN_TIPO) return msg('ghb_group_library', null, 'Librerías');
        if (k === CARPETA_RAIZ) return msg('ghb_group_root', null, '(raíz)');
        return k;
    }

    function accountSubdomain() {
        const m = location.hostname.match(/^([a-z0-9]+(?:[-_][a-z0-9]+)*)\./i);
        return m ? m[1].toLowerCase() : location.hostname.toLowerCase();
    }

    function slugify(s) {
        return String(s || '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }

    const GHB_LEGAL_RE = /[ ,.]+(s\.?\s*a\.?\s*p\.?\s*i\.?\s*de\s*c\.?\s*v\.?|s\.?\s*a\.?\s*b\.?\s*de\s*c\.?\s*v\.?|s\.?\s*a\.?\s*de\s*c\.?\s*v\.?|s\.?\s*de\s*r\.?\s*l\.?\s*de\s*c\.?\s*v\.?|s\.?\s*de\s*r\.?\s*l\.?|s\.?\s*a\.?\s*p\.?\s*i\.?|s\.?\s*a\.?\s*b\.?|s\.?a\.?s|s\.?r\.?l\.?|s\.?\s*a\.?|a\.?\s*c\.?|s\.?\s*c\.?|ltda\.?|inc\.?|llc\.?|ltd\.?|gmbh\.?|ag\.?|n\.?v\.?|b\.?v\.?|p\.?l\.?c\.?|corporation|corp\.?|company|co\.?)(?=\s|,|\.|$)/i;
    const GHB_TAX_RE = /[ ,.()/-]+(?:rfc|cuit|cnpj|ein|nif|vat|nit|ruc|tax\s*id|tax)[ :.]/i;
    const GHB_FILLER = new Set(['DE', 'DEL', 'LA', 'EL', 'LAS', 'LOS', 'A', 'AL', 'Y', 'E', 'O', 'U', 'POR', 'PARA', 'CON', 'SOBRE', 'EN', 'THE', 'OF', 'AND', 'BY', 'FOR', 'IN', 'ON', 'AT', 'TO', '&', '-', '|', '/']);
    const GHB_PREFIXES = ['DESARROLLOS', 'DESARROLLADORA', 'GRUPO', 'GRUPOS', 'EMPRESA', 'EMPRESAS', 'SOCIEDAD', 'INSTITUTO', 'CENTRO', 'COMPA\u00d1\u00cdA', 'COMPA\u00d1IA', 'HOLDING', 'HOLDINGS', 'INMOBILIARIA', 'CORPORACI\u00d3N', 'CORPORACION', 'CORPORATIVO', 'COMERCIAL', 'COMERCIALIZADORA', 'SERVICIOS', 'SERVICIO', 'INDUSTRIAS', 'INDUSTRIA', 'INDUSTRIAL', 'CONSTRUCTORA', 'DISTRIBUIDORA', 'OPERADORA', 'PROYECTOS', 'NEGOCIOS', 'PROMOTORA', 'INVERSIONES', 'TRANSPORTES', 'LOGISTICA', 'LOG\u00cdSTICA', 'TECNOLOG\u00cdA', 'TECNOLOGIA', 'SOLUCIONES', 'PRODUCTOS', 'GLOBAL', 'INTERNACIONAL', 'NACIONAL', 'GROUP', 'GROUPS', 'ENTERPRISE', 'ENTERPRISES', 'COMPANY', 'COMPANIES', 'CORPORATION', 'CORPORATE', 'COMMERCIAL', 'SERVICES', 'SERVICE', 'INDUSTRIES', 'INDUSTRY', 'INDUSTRIAL', 'CONSTRUCTION', 'DISTRIBUTION', 'OPERATIONS', 'MANUFACTURING', 'PROJECTS', 'CONSULTING', 'INVESTMENTS', 'TRANSPORT', 'LOGISTICS', 'TECHNOLOGY', 'TECHNOLOGIES', 'SOLUTIONS', 'PRODUCTS', 'INTERNATIONAL', 'GLOBAL', 'WORLDWIDE', 'PARTNERS', 'VENTURES'];

    function extractBrand(fullName) {
        let s = String(fullName || '').trim();
        if (!s) return '';
        const tax = s.match(GHB_TAX_RE);
        if (tax && tax.index > 0) { const h = s.substring(0, tax.index).trim(); if (h) s = h; }
        const legal = s.match(GHB_LEGAL_RE);
        if (legal && legal.index > 0) { const h = s.substring(0, legal.index).trim(); if (h) s = h; }
        let stripped = true;
        while (stripped) {
            stripped = false;
            const upper = s.toUpperCase();
            for (const p of GHB_PREFIXES) {
                if (upper.startsWith(p + ' ')) { const rest = s.substring(p.length + 1).trim(); if (rest) { s = rest; stripped = true; break; } }
            }
        }
        const all = s.split(/\s+/).filter(Boolean);
        const meaningful = all.filter(w => !GHB_FILLER.has(w.toUpperCase()));
        const pool = meaningful.length ? meaningful : all;
        const res = pool.slice(0, 2).join(' ');
        return (res || pool[0] || '').toUpperCase();
    }

    function suggestPrefix() {
        return new Promise((resolve) => {
            const env = (window.NSFT_ENV && NSFT_ENV.envFromUrl && NSFT_ENV.envFromUrl(location.href)) || null;
            const envCode = env && env.code ? env.code.toLowerCase() : '';
            chrome.storage.local.get({ nsftAccountInfoCache: {} }, (it) => {
                const cache = it.nsftAccountInfoCache || {};
                let name = '';
                const sub = accountSubdomain().replace(/-/g, '_');
                const corte = sub.lastIndexOf('_');
                const claves = corte >= 0
                    ? [sub.slice(0, corte + 1) + sub.slice(corte + 1).toUpperCase()]
                    : [sub.toUpperCase(), sub.toUpperCase() + '_PRD'];
                claves.forEach((k) => { if (!name && cache[k] && cache[k].companyName) name = cache[k].companyName; });
                if (!name) {
                    const t = /NetSuite\s*\(([^)]+)\)/.exec(document.title || '');
                    if (t) name = t[1];
                }
                const brand = extractBrand(name) || accountSubdomain().toUpperCase();
                resolve(brand + (envCode ? ' ' + envCode.toUpperCase() : ''));
            });
        });
    }

    function loadCfg() {
        return new Promise((resolve) => {
            chrome.storage.local.get({
                [TOKEN_KEY]: '', [REPO_KEY]: '', [BRANCH_KEY]: 'main', [PREFIX_KEY]: 'suitescripts', [PREFIX_CUSTOM_KEY]: false,
                [LOGIN_KEY]: '', [AUTH_KEY]: ''
            }, (it) => resolve({
                token: it[TOKEN_KEY] || '',
                login: it[LOGIN_KEY] || '',
                auth: it[AUTH_KEY] || '',
                repo: it[REPO_KEY] || '',
                branch: it[BRANCH_KEY] || 'main',
                prefix: it[PREFIX_KEY] || 'suitescripts',
                prefixCustom: it[PREFIX_CUSTOM_KEY] === true
            }));
        });
    }
    function saveCfg(cfg) {
        return new Promise((resolve) => {
            chrome.storage.local.set({
                [TOKEN_KEY]: cfg.token, [REPO_KEY]: cfg.repo,
                [BRANCH_KEY]: cfg.branch, [PREFIX_KEY]: cfg.prefix
            }, resolve);
        });
    }

    let _ghbFetcherReady = null;
    let _ghbReq = 0;

    function ensureGhbFetcher() {
        if (_ghbFetcherReady) return _ghbFetcherReady;
        _ghbFetcherReady = new Promise((resolve) => {
            if (window.NSFT_SuiteQLRest && window.NSFT_SuiteQLRest.ensureTransport) {
                window.NSFT_SuiteQLRest.ensureTransport();
            }
            const s = document.createElement('script');
            s.async = false;
            s.src = chrome.runtime.getURL('scripts/modules/github_backup/github_backup_fetcher.js');
            s.onload = function () { this.remove(); resolve(); };
            s.onerror = function () { this.remove(); resolve(); };
            (window.NSFT_AfterLoad ? window.NSFT_AfterLoad.append(s) : (document.head || document.documentElement).appendChild(s));
        });
        return _ghbFetcherReady;
    }

    function suiteqlAll(which, cap) {
        if (!which) return Promise.reject(new Error(msg('ghb_err_suiteql', ['—'], 'SuiteQL: —')));
        const reqId = ++_ghbReq;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                window.removeEventListener('message', onMsg);
                reject(new Error(msg('ghb_err_suiteql', ['timeout'], 'SuiteQL: timeout')));
            }, 300000);
            function onMsg(ev) {
                if (ev.source !== window) return;
                const d = ev.data;
                if (!d || d.dest !== 'extension_ghb') return;
                const pl = d.payload || {};
                if (pl.reqId !== reqId) return;
                clearTimeout(timer);
                window.removeEventListener('message', onMsg);
                if (d.type === 'rows') resolve(pl.rows || []);
                else reject(new Error(msg('ghb_err_suiteql', [pl.message || '—'], 'SuiteQL: ' + (pl.message || ''))));
            }
            window.addEventListener('message', onMsg);
            ensureGhbFetcher().then(() => {
                window.postMessage({ dest: 'fetcher_ghb', type: 'query', payload: { which: which, cap: cap, reqId: reqId } }, '*');
            });
        });
    }

    async function listScriptFiles() {
        const raw = await suiteqlAll('files', 20000);
        raw.sort((x, y) => String(x.filename || '').localeCompare(String(y.filename || '')));
        const rows = []; const seenF = new Set();
        raw.forEach((r) => { const k = String(r.fileid); if (!seenF.has(k)) { seenF.add(k); rows.push(r); } });
        const folders = await suiteqlAll('folders', 20000);
        const byId = {};
        folders.forEach((f) => { byId[String(f.id)] = { name: f.name || String(f.id), parent: f.parent != null ? String(f.parent) : null }; });
        const pathCache = {};
        const pathOf = (id) => {
            id = id != null ? String(id) : null;
            if (!id) return '';
            if (pathCache[id]) return pathCache[id];
            const parts = []; let cur = id, guard = 0;
            while (cur && byId[cur] && guard++ < 40) { parts.unshift(byId[cur].name); cur = byId[cur].parent; }
            const p = parts.join('/');
            pathCache[id] = p;
            return p;
        };
        const raizCache = {};
        const raizDe = (id) => {
            id = id != null ? String(id) : null;
            if (!id) return '';
            if (id in raizCache) return raizCache[id];
            let cur = id, guard = 0;
            while (byId[cur] && byId[cur].parent && byId[byId[cur].parent] && guard++ < 40) cur = byId[cur].parent;
            raizCache[id] = cur;
            return cur;
        };
        rows.forEach((r) => {
            r.folderpath = pathOf(r.folderid) || '(raíz)';
            r.rootid = raizDe(r.folderid);
        });
        return rows;
    }

    async function fetchFileText(fileUrl) {
        const res = await fetch(new URL(fileUrl, location.origin).href, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
    }


    const GH_ORIGIN = GH_API + '/*';

    function ghbEnsureHostPermission() {
        return new Promise((resolve) => {
            if (!chrome.permissions || !chrome.permissions.request) { resolve(true); return; }
            try {
                chrome.permissions.request({ origins: [GH_ORIGIN] }, (granted) => {
                    if (chrome.runtime.lastError) { resolve(false); return; }
                    resolve(!!granted);
                });
            } catch (e) { resolve(true); }
        });
    }

    function ghHeaders(token) {
        return {
            'Authorization': 'Bearer ' + token,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28'
        };
    }

    function toB64(str) {
        const bytes = new TextEncoder().encode(str);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
    }

    async function ghGetTree(cfg) {
        const url = GH_API + '/repos/' + cfg.repo + '/git/trees/' + encodeURIComponent(cfg.branch) + '?recursive=1';
        const res = await fetch(url, { headers: ghHeaders(cfg.token) });
        if (res.status === 404 || res.status === 409) return {};
        if (!res.ok) throw new Error('GitHub ' + res.status);
        const j = await res.json();
        const map = {};
        (j.tree || []).forEach((t) => { if (t.type === 'blob') map[t.path] = t.sha; });
        return map;
    }

    async function gitBlobSha(bytes) {
        const header = new TextEncoder().encode('blob ' + bytes.length + '\0');
        const buf = new Uint8Array(header.length + bytes.length);
        buf.set(header, 0); buf.set(bytes, header.length);
        const digest = await crypto.subtle.digest('SHA-1', buf);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    const TREE_FILES = 300;
    const TREE_BYTES = 3 * 1024 * 1024;

    function refPath(rama) {
        return String(rama).split('/').map(encodeURIComponent).join('/');
    }

    async function ghJson(cfg, method, path, body) {
        const headers = ghHeaders(cfg.token);
        if (body) headers['Content-Type'] = 'application/json';
        const res = await fetch(GH_API + '/repos/' + cfg.repo + path, {
            method: method, headers: headers, body: body ? JSON.stringify(body) : undefined
        });
        let j = null;
        try { j = await res.json(); } catch (e) { j = null; }
        if (!res.ok) {
            const err = new Error('GitHub ' + res.status + (j && j.message ? ': ' + j.message : ''));
            err.status = res.status;
            throw err;
        }
        return j;
    }

    async function ghBase(cfg, intento) {
        const punta = async (rama) => {
            const r = await ghJson(cfg, 'GET', '/git/ref/heads/' + refPath(rama));
            const c = await ghJson(cfg, 'GET', '/git/commits/' + r.object.sha);
            return { commit: r.object.sha, tree: c.tree.sha };
        };
        const noHay = (e) => e && (e.status === 404 || e.status === 409);
        try { return Object.assign(await punta(cfg.branch), { nueva: false }); } catch (e) { if (!noHay(e)) throw e; }
        const repo = await ghJson(cfg, 'GET', '');
        const porDefecto = repo.default_branch || 'main';
        if (porDefecto !== cfg.branch) {
            try { return Object.assign(await punta(porDefecto), { nueva: true }); } catch (e) { if (!noHay(e)) throw e; }
        }
        if (intento) throw new Error(msg('ghb_err_empty', null, 'No se pudo preparar el repositorio vacío.'));
        await ghJson(cfg, 'PUT', '/contents/README.md', {
            message: msg('ghb_commit_init', null, 'Inicia el repositorio de respaldos'),
            content: toB64('# ' + cfg.repo.split('/')[1] + '\n\n'
                + msg('ghb_readme', null, 'Copia de los SuiteScripts de NetSuite hecha con NetSuite Full Tools.') + '\n')
        });
        return ghBase(cfg, true);
    }

    async function ghListRepos(token) {
        const get = async (path) => {
            const r = await fetch(GH_API + path, { headers: ghHeaders(token) });
            if (!r.ok) throw new Error('GitHub ' + r.status);
            return r.json();
        };
        const inst = await get('/user/installations?per_page=100');
        const lista = [];
        for (const i of (inst.installations || [])) {
            for (let pag = 1; pag <= 10; pag++) {
                const r = await get('/user/installations/' + i.id + '/repositories?per_page=100&page=' + pag);
                const rs = r.repositories || [];
                rs.forEach((x) => lista.push({ full: x.full_name, branch: x.default_branch || 'main' }));
                if (rs.length < 100) break;
            }
        }
        return lista.sort((a, b) => a.full.localeCompare(b.full));
    }

    async function ghListBranches(token, repo) {
        const get = async (path) => {
            const r = await fetch(GH_API + path, { headers: ghHeaders(token) });
            if (r.status === 404 || r.status === 409) return null;
            if (!r.ok) throw new Error('GitHub ' + r.status);
            return r.json();
        };
        const info = await get('/repos/' + repo);
        const porDefecto = info && info.default_branch;
        const nombres = [];
        for (let pag = 1; pag <= 10; pag++) {
            const rs = (await get('/repos/' + repo + '/branches?per_page=100&page=' + pag)) || [];
            rs.forEach((b) => { if (b && b.name) nombres.push(b.name); });
            if (rs.length < 100) break;
        }
        nombres.sort((a, b) => (a === porDefecto ? -1 : b === porDefecto ? 1 : a.localeCompare(b)));
        return nombres;
    }

    async function ghCheckRepo(cfg) {
        const res = await fetch(GH_API + '/repos/' + cfg.repo, { headers: ghHeaders(cfg.token) });
        if (res.status === 401) throw new Error(msg('ghb_err_auth', null, 'Token inválido o sin permiso.'));
        if (res.status === 404) throw new Error(msg('ghb_err_repo', null, 'Repositorio no encontrado (¿owner/repo correcto y el token tiene acceso?).'));
        if (!res.ok) throw new Error('GitHub ' + res.status);
        return true;
    }

    function sanitizeSeg(s) {
        return String(s || '').replace(/[\x00-\x1f<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '').trim() || '_';
    }

    function buildJobs(scripts, prefix, groupBy, allow) {
        const seen = new Set();
        const jobs = [];
        const base = prefix.replace(/^\/+|\/+$/g, '');
        scripts.forEach((s) => {
            const key = groupBy === 'folder' ? (s.folderpath || '(raíz)') : (s.scripttype || 'Libreria');
            if (typeof allow === 'function' ? !allow(s) : (allow && !allow.has(key))) return;
            const sub = groupBy === 'folder'
                ? String(key).split('/').map(sanitizeSeg).join('/')
                : sanitizeSeg(key);
            const fname = sanitizeSeg(s.filename || (s.fileid + '.js'));
            const path = base + '/' + sub + '/' + fname;
            if (seen.has(path)) return;
            seen.add(path);
            jobs.push({ path, url: s.fileurl, name: s.scriptname });
        });
        return jobs;
    }

    async function runBackup(cfg, jobs, ui, signal) {
        ui.busy(msg('ghb_checking', null, 'Verificando repositorio…'));
        await ghCheckRepo(cfg);
        if (!jobs.length) { ui.status(msg('ghb_none', null, 'No hay scripts seleccionados.')); return; }

        const tree = await ghGetTree(cfg);

        const total = jobs.length;
        let done = 0, skipped = 0, failed = 0;
        ui.progress(0, total);
        const toPush = [];
        let next = 0;
        const dlWorker = async () => {
            for (;;) {
                const i = next++;
                if (i >= jobs.length || signal.aborted) return;
                const job = jobs[i];
                try {
                    const text = await fetchFileText(job.url);
                    const bytes = new TextEncoder().encode(text);
                    const sha = await gitBlobSha(bytes);
                    if (tree[job.path] === sha) {
                        skipped++;
                    } else {
                        toPush.push({ path: job.path, text: text });
                    }
                } catch (e) {
                    failed++;
                    ui.log('⚠ ' + job.path + ' — ' + (e && e.message || e));
                }
                done++;
                ui.progress(done, total);
                ui.status(msg('ghb_reading', [String(done), String(total)], 'Comparando ' + done + ' de ' + total + '…'));
            }
        };
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, dlWorker));
        if (signal.aborted) { ui.status(msg('ghb_cancelled', null, 'Respaldo cancelado.')); return; }

        if (!toPush.length) {
            ui.status(msg('ghb_done', ['0', String(skipped), String(failed)],
                'Listo: 0 subidos, ' + skipped + ' sin cambios, ' + failed + ' con error.'));
            chrome.storage.local.set({ nsftGithubLastBackup: Date.now() });
            return;
        }

        const base = await ghBase(cfg);
        let arbol = base.tree;
        let up = 0;
        for (let i = 0; i < toPush.length;) {
            if (signal.aborted) { ui.status(msg('ghb_cancelled', null, 'Respaldo cancelado.')); return; }
            const lote = [];
            let peso = 0;
            while (i < toPush.length && lote.length < TREE_FILES && (peso < TREE_BYTES || !lote.length)) {
                const it = toPush[i++];
                lote.push({ path: it.path, mode: '100644', type: 'blob', content: it.text });
                peso += it.text.length;
            }
            const t = await ghJson(cfg, 'POST', '/git/trees', arbol ? { base_tree: arbol, tree: lote } : { tree: lote });
            arbol = t.sha;
            up += lote.length;
            ui.progress(up, toPush.length);
            ui.status(msg('ghb_progress', [String(up), String(toPush.length)], 'Subiendo ' + up + ' de ' + toPush.length + '…'));
        }
        if (signal.aborted) { ui.status(msg('ghb_cancelled', null, 'Respaldo cancelado.')); return; }

        const d = new Date();
        const fecha = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
            + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        const mensaje = cfg.message ? cfg.message : toPush.length === 1
            ? msg('ghb_commit_msg_one', [cfg.prefix, fecha], 'Respaldo NSFT · ' + cfg.prefix + ' · ' + fecha + ' · 1 archivo')
            : msg('ghb_commit_msg', [cfg.prefix, fecha, String(toPush.length)],
                'Respaldo NSFT · ' + cfg.prefix + ' · ' + fecha + ' · ' + toPush.length + ' archivos');
        const commit = await ghJson(cfg, 'POST', '/git/commits', { message: mensaje, tree: arbol, parents: [base.commit] });
        if (base.nueva) {
            await ghJson(cfg, 'POST', '/git/refs', { ref: 'refs/heads/' + cfg.branch, sha: commit.sha });
        } else {
            await ghJson(cfg, 'PATCH', '/git/refs/heads/' + refPath(cfg.branch), { sha: commit.sha });
        }
        const pushed = toPush.length;

        if (signal.aborted) { ui.status(msg('ghb_cancelled', null, 'Respaldo cancelado.')); return; }
        ui.status(msg('ghb_done', [String(pushed), String(skipped), String(failed)],
            'Listo: ' + pushed + ' subidos, ' + skipped + ' sin cambios, ' + failed + ' con error.'));
        chrome.storage.local.set({ nsftGithubLastBackup: Date.now() });
    }

    let _abort = null;

    let _onCfgChange = null;
    let _onFocus = null;

    function closeModal() {
        if (_abort) { _abort.abort(); _abort = null; }
        if (_onCfgChange) { chrome.storage.onChanged.removeListener(_onCfgChange); _onCfgChange = null; }
        if (_onFocus) { window.removeEventListener('focus', _onFocus); _onFocus = null; }
        const m = document.getElementById(MODAL_ID);
        if (m) m.remove();
    }

    async function openModal() {
        if (document.getElementById(MODAL_ID)) { closeModal(); return; }
        preparaMoldes();
        const cfg = await loadCfg();
        if (!cfg.prefixCustom) {
            cfg.prefix = await suggestPrefix();
        }

        const overlay = document.createElement('div');
        overlay.id = MODAL_ID;
        overlay.className = 'nsft-ghb-overlay nsft-modal-backdrop';
        overlay.setAttribute('data-theme', resolveTheme());
        overlay.addEventListener('mousedown', (e) => { if (e.target === overlay && !_abort) closeModal(); });

        const lastTs = await new Promise((r) => chrome.storage.local.get({ nsftGithubLastBackup: 0 }, (it) => r(it.nsftGithubLastBackup || 0)));
        const vistaGuardada = await new Promise((r) => chrome.storage.local.get({ [GROUPBY_KEY]: '' }, (it) => r(it[GROUPBY_KEY] || '')));
        const soloMiosGuardado = await new Promise((r) => chrome.storage.local.get({ [SOLO_MIOS_KEY]: false }, (it) => r(it[SOLO_MIOS_KEY] === true)));
        const vistaInicial = vistaGuardada === 'type' || vistaGuardada === 'folder'
            ? vistaGuardada
            : (lastTs ? 'type' : 'folder');

        const card = document.createElement('div');
        card.className = 'nsft-ghb-card nsft-modal nsft-modal--dialog';
        card.setAttribute('data-theme', resolveTheme());
        card.innerHTML =
            '<div class="nsft-modal-header">' +
                '<span class="nsft-modal-title">' +
                    '<span class="nsft-ghb-headicon">' + GH_ICON + '</span>' +
                    '' + esc(msg('ghb_title', null, 'Respaldar SuiteScripts a GitHub')) +
                '</span>' +
                '<div class="nsft-header-actions">' +
                    '<button type="button" class="nsft-ghb-x nsft-modal-btn-close" title="' + esc(msg('ghb_close', null, 'Cerrar')) + '">✕</button>' +
                '</div>' +
            '</div>' +
            '<div class="nsft-ghb-body">' +
                '<div class="nsft-ghb-col nsft-ghb-col-left">' +
                    '<div class="nsft-ghb-sub">' + esc(msg('ghb_sub', null, 'Solo se subirán los scripts que hayan cambiado desde el último respaldo.')) + '</div>' +
                    '<div class="nsft-ghb-conn">' +
                        '<div id="nsft-ghb-conn-off">' +
                            '<button type="button" class="nsft-ghb-btn nsft-ghb-run nsft-ghb-connect" id="nsft-ghb-connect">' +
                                GH_ICON + '<span>' + esc(msg('ghb_connect', null, 'Conectar con GitHub')) + '</span></button>' +
                            '<div class="nsft-ghb-help">' + esc(msg('ghb_connect_help', null, 'Inicias sesión en GitHub y eliges o creas el repositorio. Sin tokens.')) + '</div>' +
                        '</div>' +
                        '<div class="nsft-ghb-conn-on" id="nsft-ghb-conn-on" hidden>' +
                            '<span class="nsft-ghb-conn-who" id="nsft-ghb-conn-who"></span>' +
                            '<span class="nsft-ghb-conn-acts">' +
                                '<a href="#" class="nsft-ghb-link" id="nsft-ghb-conn-out">' + esc(msg('ghb_disconnect', null, 'Desconectar')) + '</a>' +
                            '</span>' +
                        '</div>' +
                    '</div>' +
                    '<details class="nsft-ghb-guide" id="nsft-ghb-pat">' +
                        '<summary class="nsft-ghb-guide-sum">' +
                            '<span class="nsft-ghb-guide-i">i</span>' +
                            '<span class="nsft-ghb-guide-title">' + esc(msg('ghb_pat_title', null, 'O usa un token personal')) + '</span>' +
                            '<span class="nsft-ghb-guide-hint">' + esc(msg('ghb_pat_hint', null, 'avanzado')) + '</span>' +
                        '</summary>' +
                        '<ol class="nsft-ghb-guide-steps">' +
                            '<li>' + esc(msg('ghb_step1', null, 'Crea un token fine-grained en GitHub:')) +
                                ' <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer" class="nsft-ghb-link">github.com/settings/personal-access-tokens/new ↗</a></li>' +
                            '<li>' + esc(msg('ghb_step2', null, 'En Repository access, marca «Only select repositories» y elige tu repo.')) + '</li>' +
                            '<li>' + esc(msg('ghb_step3', null, 'En Permissions → Repository permissions, pon Contents en «Read and write».')) + '</li>' +
                            '<li>' + esc(msg('ghb_step4', null, 'Copia el token y pégalo abajo junto al repositorio.')) + '</li>' +
                        '</ol>' +
                    '<label class="nsft-ghb-lbl">' + esc(msg('ghb_f_token', null, 'Token de acceso personal')) + '</label>' +
                    '<div class="nsft-ghb-secret">' +
                        '<input type="text" class="nsft-ghb-in nsft-ghb-secretin" id="nsft-ghb-token" placeholder="github_pat_…">' +
                        '<span class="nsft-ghb-inbtns">' +
                            '<button type="button" class="nsft-ghb-iconbtn" id="nsft-ghb-clear" title="' + esc(msg('ghb_clear', null, 'Borrar token')) + '">' + TRASH_ICON + '</button>' +
                            '<button type="button" class="nsft-ghb-iconbtn nsft-ghb-eye" id="nsft-ghb-reveal" title="' + esc(msg('ghb_show', null, 'Mostrar')) + '">' + EYE_ICON + '</button>' +
                        '</span>' +
                    '</div>' +
                    '<div class="nsft-ghb-help nsft-ghb-pat-help">' + esc(msg('ghb_token_help', null, 'Se guarda solo en este navegador. Permiso requerido: Contents · lectura y escritura.')) + '</div>' +
                    '</details>' +
                    '<label class="nsft-ghb-lbl">' + esc(msg('ghb_f_repo', null, 'Repositorio')) + '</label>' +
                    '<input type="text" class="nsft-ghb-in" id="nsft-ghb-repo" placeholder="owner/repo" autocomplete="off">' +
                    '<div class="nsft-ghb-repopick" id="nsft-ghb-repopick" hidden>' +
                        '<select id="nsft-ghb-repo-sel"></select>' +
                        '<div class="nsft-ghb-newrepo" id="nsft-ghb-newrepo" hidden>' +
                            '<input type="text" class="nsft-ghb-in" id="nsft-ghb-newrepo-name" autocomplete="off" spellcheck="false">' +
                            '<select id="nsft-ghb-newrepo-vis">' +
                                '<option value="private">' + esc(msg('ghb_repo_vis_private', null, 'Privado')) + '</option>' +
                                '<option value="public">' + esc(msg('ghb_repo_vis_public', null, 'Público')) + '</option>' +
                            '</select>' +
                            '<button type="button" class="nsft-ghb-btn nsft-ghb-run" id="nsft-ghb-newrepo-go">' + esc(msg('ghb_repo_new_go', null, 'Crear')) + '</button>' +
                        '</div>' +
                        '<div class="nsft-ghb-help" id="nsft-ghb-repo-help"></div>' +
                        '<div class="nsft-ghb-help nsft-ghb-repolinks">' +
                            '<a href="https://github.com/new" target="_blank" rel="noopener noreferrer" class="nsft-ghb-link">' + esc(msg('ghb_repo_create', null, 'Crear uno en GitHub')) + ' ↗</a>' +
                            ' · <a href="https://github.com/apps/' + GH_APP_SLUG + '/installations/new" target="_blank" rel="noopener noreferrer" class="nsft-ghb-link">' + esc(msg('ghb_repo_add', null, 'Dar acceso a otro')) + ' ↗</a>' +
                        '</div>' +
                    '</div>' +
                    '<div class="nsft-ghb-row2">' +
                        '<div><label class="nsft-ghb-lbl">' + esc(msg('ghb_f_branch', null, 'Rama')) + '</label>' +
                            '<div class="nsft-ghb-branchpick" id="nsft-ghb-branchpick" hidden><select id="nsft-ghb-branch-sel"></select></div>' +
                            '<input type="text" class="nsft-ghb-in" id="nsft-ghb-branch" placeholder="main" autocomplete="off"></div>' +
                        '<div><label class="nsft-ghb-lbl">' + esc(msg('ghb_f_prefix', null, 'Carpeta base')) + '</label>' +
                            '<input type="text" class="nsft-ghb-in" id="nsft-ghb-prefix" placeholder="suitescripts" autocomplete="off"></div>' +
                    '</div>' +
                    '<label class="nsft-ghb-lbl" for="nsft-ghb-msg">' + esc(msg('ghb_f_msg', null, 'Mensaje del commit')) +
                        ' <span class="nsft-ghb-opt">' + esc(msg('ghb_f_msg_opt', null, '(opcional)')) + '</span></label>' +
                    '<input type="text" class="nsft-ghb-in" id="nsft-ghb-msg" autocomplete="off" maxlength="300">' +
                    '<div class="nsft-ghb-dest" id="nsft-ghb-dest"></div>' +
                    '<div class="nsft-ghb-status" id="nsft-ghb-status"></div>' +
                    '<div class="nsft-ghb-bar" id="nsft-ghb-bar" hidden><div class="nsft-ghb-barfill" id="nsft-ghb-barfill"></div></div>' +
                    '<div class="nsft-ghb-logs" id="nsft-ghb-logs"></div>' +
                '</div>' +
                '<div class="nsft-ghb-col nsft-ghb-col-right nsft-ghb-types" id="nsft-ghb-types" hidden>' +
                    '<div class="nsft-ghb-types-head">' +
                        '<span class="nsft-ghb-scriptslbl">' + esc(msg('ghb_scripts', null, 'Scripts')) + '<span class="nsft-ghb-totalbadge" id="nsft-ghb-totalbadge"></span></span>' +
                        '<span class="nsft-ghb-groupby">' +
                            '<button type="button" class="nsft-ghb-tab' + (vistaInicial === 'type' ? ' nsft-ghb-tab-on' : '') + '" data-g="type">' + esc(msg('ghb_by_type', null, 'Tipo')) + '</button>' +
                            '<button type="button" class="nsft-ghb-tab' + (vistaInicial === 'folder' ? ' nsft-ghb-tab-on' : '') + '" data-g="folder">' + esc(msg('ghb_by_folder', null, 'Carpeta')) + '</button>' +
                        '</span>' +
                        '<span class="nsft-ghb-types-actions">' +
                            '<a href="#" id="nsft-ghb-all">' + esc(msg('ghb_all', null, 'Todos')) + '</a> · ' +
                            '<a href="#" id="nsft-ghb-none">' + esc(msg('ghb_none_sel', null, 'Ninguno')) + '</a>' +
                        '</span>' +
                    '</div>' +
                    '<label class="nsft-ghb-solobar">' +
                        '<input type="checkbox" id="nsft-ghb-solo"' + (soloMiosGuardado ? ' checked' : '') + '>' +
                        '<span>' + esc(msg('ghb_solo_mios', null, 'Solo los míos')) + '</span>' +
                        '<span class="nsft-ghb-opt">' + esc(msg('ghb_solo_mios_hint', null, '(sin SuiteBundles ni SuiteApps)')) + '</span>' +
                    '</label>' +
                    '<div class="nsft-ghb-types-list" id="nsft-ghb-types-list"></div>' +
                    '<div class="nsft-ghb-types-foot" id="nsft-ghb-types-foot"></div>' +
                '</div>' +
            '</div>' +
            '<div class="nsft-ghb-foot">' +
                '<span class="nsft-ghb-last" id="nsft-ghb-last"></span>' +
                '<span class="nsft-ghb-footbtns">' +
                    '<button type="button" class="nsft-ghb-btn" id="nsft-ghb-cancel">' + esc(msg('ghb_close', null, 'Cerrar')) + '</button>' +
                    '<button type="button" class="nsft-ghb-btn nsft-ghb-run nsft-ghb-run-main" id="nsft-ghb-run" disabled>' + CLOUD_UP_ICON + '<span>' + esc(msg('ghb_run', null, 'Respaldar ahora')) + '</span></button>' +
                '</span>' +
            '</div>';

        overlay.appendChild(card);
        document.documentElement.appendChild(overlay);

        const $ = (id) => document.getElementById(id);
        ['nsft-ghb-token', 'nsft-ghb-repo', 'nsft-ghb-branch', 'nsft-ghb-prefix', 'nsft-ghb-newrepo-name', 'nsft-ghb-msg'].forEach((id) => noAutofill($(id)));
        if (window.NSFT_SetCombo) {
            window.NSFT_SetCombo.convierte($('nsft-ghb-branch-sel'), {
                host: card,
                buscar: {
                    placeholder: msg('ghb_branch_find', null, 'Buscar rama…'),
                    limpiar: msg('sql_find_clear', null, 'Limpiar búsqueda'),
                    vacio: msg('ghb_branch_find_none', null, 'Ninguna rama coincide.')
                }
            });
            window.NSFT_SetCombo.convierte($('nsft-ghb-repo-sel'), {
                host: card,
                buscar: {
                    placeholder: msg('ghb_repo_find', null, 'Buscar en tus repositorios…'),
                    limpiar: msg('sql_find_clear', null, 'Limpiar búsqueda'),
                    vacio: msg('ghb_repo_find_none', null, 'Ningún repositorio coincide.')
                }
            });
        }
        $('nsft-ghb-token').value = cfg.token;
        $('nsft-ghb-repo').value = cfg.repo;
        $('nsft-ghb-branch').value = cfg.branch;
        $('nsft-ghb-prefix').value = cfg.prefix;
        let _auth = cfg.auth, _login = cfg.login;
        const pintaConexion = () => {
            const conApp = _auth === 'app' && !!$('nsft-ghb-token').value.trim();
            $('nsft-ghb-conn-off').hidden = conApp;
            $('nsft-ghb-conn-on').hidden = !conApp;
            $('nsft-ghb-conn-who').textContent = _login
                ? msg('ghb_connected_as', [_login], 'Conectado como ' + _login)
                : msg('ghb_connected', null, 'Conectado a GitHub');
            $('nsft-ghb-pat').hidden = conApp;
            $('nsft-ghb-repo').hidden = conApp;
            $('nsft-ghb-repopick').hidden = !conApp;
            $('nsft-ghb-branchpick').hidden = !conApp;
            if (!conApp) $('nsft-ghb-branch').hidden = false;
            if (conApp) { cargaRepos(); cargaRamas(); }
        };

        const OTRA = '__nsft_otra__';
        let _ramas = null, _ramasDe = '';
        const cargaRamas = async () => {
            const repo = $('nsft-ghb-repo').value.trim();
            const token = $('nsft-ghb-token').value.trim();
            if (!repo || !token || !/^[^/]+\/[^/]+$/.test(repo)) { _ramas = null; _ramasDe = ''; pintaRamas(); return; }
            _ramasDe = repo;
            try {
                const lista = await ghListBranches(token, repo);
                if (_ramasDe !== repo) return;
                _ramas = lista;
            } catch (e) {
                _ramas = null;
            }
            pintaRamas();
        };
        const pintaRamas = () => {
            const sel = $('nsft-ghb-branch-sel');
            const actual = $('nsft-ghb-branch').value.trim() || 'main';
            let lista = (_ramas || []).slice();
            const conocida = lista.indexOf(actual) !== -1;
            if (!lista.length) lista = [actual];
            sel.textContent = '';
            lista.forEach((r) => {
                const o = document.createElement('option');
                o.value = r;
                o.textContent = r;
                sel.appendChild(o);
            });
            const otra = document.createElement('option');
            otra.value = OTRA;
            otra.dataset.nsftFijo = '1';
            otra.textContent = '＋ ' + msg('ghb_branch_other', null, 'Otra rama…');
            sel.appendChild(otra);
            const nueva = _ramas && _ramas.length && !conocida;
            sel.value = nueva ? OTRA : actual;
            if (!$('nsft-ghb-branchpick').hidden) $('nsft-ghb-branch').hidden = !nueva;
            if (window.NSFT_SetCombo) window.NSFT_SetCombo.refresca($('nsft-ghb-branchpick'));
        };
        $('nsft-ghb-branch-sel').addEventListener('change', () => {
            const v = $('nsft-ghb-branch-sel').value;
            const input = $('nsft-ghb-branch');
            if (v === OTRA) {
                input.hidden = false;
                if ((_ramas || []).indexOf(input.value.trim()) !== -1) input.value = '';
                input.placeholder = msg('ghb_branch_new_ph', null, 'nombre-de-la-rama');
                input.focus();
            } else {
                input.hidden = true;
                input.value = v;
                chrome.storage.local.set({ [BRANCH_KEY]: v });
            }
            updateDest();
            syncRunEnabled();
        });
        $('nsft-ghb-branch').addEventListener('change', () => {
            const v = $('nsft-ghb-branch').value.trim();
            if (v) chrome.storage.local.set({ [BRANCH_KEY]: v });
        });

        let _repos = null, _cargando = false;
        const cargaRepos = async () => {
            if (_cargando) return;
            const token = $('nsft-ghb-token').value.trim();
            if (!token) return;
            _cargando = true;
            $('nsft-ghb-repo-help').textContent = msg('ghb_repo_loading', null, 'Buscando tus repositorios…');
            try {
                _repos = await ghListRepos(token);
                pintaRepos();
            } catch (e) {
                $('nsft-ghb-repo-help').textContent = msg('ghb_error', [String((e && e.message) || e)], 'Error: ' + ((e && e.message) || e));
            } finally {
                _cargando = false;
            }
        };
        const pintaRepos = () => {
            const sel = $('nsft-ghb-repo-sel');
            const actual = $('nsft-ghb-repo').value.trim();
            sel.textContent = '';
            let lista = _repos || [];
            if (actual && !lista.some((r) => r.full === actual)) {
                lista = lista.concat([{ full: actual }]).sort((a, b) => a.full.localeCompare(b.full));
            }
            const hay = lista.length > 0;
            if (!actual) {
                const o = document.createElement('option');
                o.value = '';
                o.textContent = msg('ghb_repo_pick', null, 'Elige un repositorio…');
                sel.appendChild(o);
            }
            lista.forEach((r) => {
                const o = document.createElement('option');
                o.value = r.full;
                o.textContent = r.full;
                sel.appendChild(o);
            });
            const nuevo = document.createElement('option');
            nuevo.value = NUEVO;
            nuevo.dataset.nsftFijo = '1';
            nuevo.textContent = '＋ ' + msg('ghb_repo_new', null, 'Crear repositorio nuevo…');
            sel.appendChild(nuevo);
            sel.value = actual || '';
            $('nsft-ghb-newrepo').hidden = true;
            if (window.NSFT_SetCombo) window.NSFT_SetCombo.refresca($('nsft-ghb-repopick'));
            $('nsft-ghb-repo-help').textContent = hay ? '' : msg('ghb_repo_none', null, 'La app aún no tiene acceso a ningún repositorio: crea uno nuevo aquí o da acceso a uno que ya tengas.');
        };
        const NUEVO = '__nsft_nuevo__';
        const nombrePropuesto = () => 'suitescripts-' + (String($('nsft-ghb-prefix').value || 'netsuite')
            .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'netsuite');
        const eligeRepo = (full, branch) => {
            $('nsft-ghb-repo').value = full;
            $('nsft-ghb-branch').value = branch || 'main';
            chrome.storage.local.set({ [REPO_KEY]: full, [BRANCH_KEY]: branch || 'main' });
            if (!_abort) $('nsft-ghb-status').textContent = '';
            updateDest();
            syncRunEnabled();
            cargaRamas();
        };
        const creaRepo = async () => {
            const nombre = $('nsft-ghb-newrepo-name').value.trim();
            const help = $('nsft-ghb-repo-help');
            if (!/^[A-Za-z0-9._-]{1,100}$/.test(nombre)) { help.textContent = msg('ghb_repo_new_bad', null, 'Usa letras, números, guiones o puntos, sin espacios.'); return; }
            const btn = $('nsft-ghb-newrepo-go');
            btn.disabled = true;
            help.textContent = msg('ghb_repo_new_busy', null, 'Creando el repositorio…');
            try {
                const res = await fetch(GH_API + '/user/repos', {
                    method: 'POST',
                    headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders($('nsft-ghb-token').value.trim())),
                    body: JSON.stringify({
                        name: nombre, private: $('nsft-ghb-newrepo-vis').value !== 'public', auto_init: true,
                        description: msg('ghb_repo_new_desc', null, 'Respaldo de SuiteScripts de NetSuite (NetSuite Full Tools)')
                    })
                });
                let j = null;
                try { j = await res.json(); } catch (e) { j = null; }
                if (res.status === 422) { help.textContent = msg('ghb_repo_new_exists', null, 'Ya tienes un repositorio con ese nombre: elige otro.'); return; }
                if (!res.ok) { help.textContent = msg('ghb_repo_new_denied', null, 'GitHub no deja crearlo desde aquí: créalo en GitHub y dale acceso a la app.'); return; }
                eligeRepo(j.full_name, j.default_branch);
                let visible = false;
                try {
                    const r = await fetch(GH_API + '/repos/' + j.full_name, { headers: ghHeaders($('nsft-ghb-token').value.trim()) });
                    visible = r.ok;
                } catch (e) { visible = false; }
                if (visible) {
                    _repos = (_repos || []).filter((r) => r.full !== j.full_name)
                        .concat([{ full: j.full_name, branch: j.default_branch || 'main' }])
                        .sort((a, b) => a.full.localeCompare(b.full));
                    pintaRepos();
                }
                help.textContent = visible
                    ? msg('ghb_repo_new_done', [j.full_name], 'Creado: ' + j.full_name)
                    : msg('ghb_repo_new_noaccess', [j.full_name], 'Se creó ' + j.full_name + ', pero la app aún no tiene acceso: dáselo con «Dar acceso a otro».');
            } catch (e) {
                help.textContent = msg('ghb_error', [String((e && e.message) || e)], 'Error: ' + ((e && e.message) || e));
            } finally {
                btn.disabled = false;
            }
        };
        const avisoVisibilidad = () => {
            $('nsft-ghb-repo-help').textContent = $('nsft-ghb-newrepo-vis').value === 'public'
                ? msg('ghb_repo_new_public', null, 'Público: cualquiera podrá ver tus scripts.')
                : msg('ghb_repo_new_help', null, 'Privado: sólo tú, y quien invites, podréis verlo.');
        };
        $('nsft-ghb-newrepo-vis').addEventListener('change', avisoVisibilidad);
        $('nsft-ghb-newrepo-go').addEventListener('click', creaRepo);
        $('nsft-ghb-newrepo-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); creaRepo(); } });
        $('nsft-ghb-repo-sel').addEventListener('change', () => {
            const v = $('nsft-ghb-repo-sel').value;
            const crear = v === NUEVO;
            $('nsft-ghb-newrepo').hidden = !crear;
            if (crear) {
                const n = $('nsft-ghb-newrepo-name');
                if (!n.value) n.value = nombrePropuesto();
                $('nsft-ghb-newrepo-vis').value = 'private';
                avisoVisibilidad();
                n.focus();
                n.select();
                return;
            }
            const r = (_repos || []).find((x) => x.full === v);
            if (r) eligeRepo(r.full, r.branch);
            else if (v && v === $('nsft-ghb-repo').value.trim()) { }
            else { $('nsft-ghb-repo').value = ''; updateDest(); syncRunEnabled(); }
        });
        _onFocus = () => { if (!$('nsft-ghb-repopick').hidden && $('nsft-ghb-newrepo').hidden) cargaRepos(); };
        window.addEventListener('focus', _onFocus);
        if (cfg.token && cfg.auth !== 'app') $('nsft-ghb-pat').open = true;
        if (lastTs) {
            const d = new Date(lastTs);
            const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
            $('nsft-ghb-last').textContent = msg('ghb_last', [hh], 'Último respaldo: hoy, ' + hh);
        }

        card.querySelector('.nsft-ghb-x').addEventListener('click', closeModal);
        $('nsft-ghb-cancel').addEventListener('click', () => { if (_abort) _abort.abort(); else closeModal(); });
        $('nsft-ghb-reveal').addEventListener('click', () => {
            const t = $('nsft-ghb-token');
            const show = t.classList.contains('nsft-ghb-secretin');
            t.classList.toggle('nsft-ghb-secretin', !show);
            $('nsft-ghb-reveal').innerHTML = show ? EYE_OFF_ICON : EYE_ICON;
            $('nsft-ghb-reveal').title = show ? msg('ghb_hide', null, 'Ocultar') : msg('ghb_show', null, 'Mostrar');
        });
        $('nsft-ghb-clear').addEventListener('click', (e) => {
            e.preventDefault();
            $('nsft-ghb-token').value = '';
            $('nsft-ghb-token').classList.add('nsft-ghb-secretin');
            $('nsft-ghb-reveal').innerHTML = EYE_ICON;
            $('nsft-ghb-reveal').title = msg('ghb_show', null, 'Mostrar');
            chrome.storage.local.remove(TOKEN_KEY);
            $('nsft-ghb-token').focus();
            syncRunEnabled();
        });

        const abreConectar = (e) => {
            if (e) e.preventDefault();
            try {
                chrome.runtime.sendMessage({ action: 'nsftGhbConnect' }, () => { void chrome.runtime.lastError; });
            } catch (err) { }
        };
        $('nsft-ghb-connect').addEventListener('click', abreConectar);
        $('nsft-ghb-conn-out').addEventListener('click', (e) => {
            e.preventDefault();
            chrome.storage.local.remove([TOKEN_KEY, LOGIN_KEY, AUTH_KEY]);
        });

        _onCfgChange = (changes, area) => {
            if (area !== 'local' || !document.getElementById(MODAL_ID)) return;
            const nuevo = (k) => (changes[k] ? (changes[k].newValue || '') : null);
            let toca = false;
            if (changes[TOKEN_KEY]) { $('nsft-ghb-token').value = nuevo(TOKEN_KEY); toca = true; }
            if (changes[REPO_KEY]) {
                $('nsft-ghb-repo').value = nuevo(REPO_KEY);
                if (_repos) pintaRepos();
                toca = true;
            }
            if (changes[BRANCH_KEY]) { $('nsft-ghb-branch').value = nuevo(BRANCH_KEY) || 'main'; if (_ramas) pintaRamas(); toca = true; }
            if (changes[LOGIN_KEY]) { _login = nuevo(LOGIN_KEY); toca = true; }
            if (changes[AUTH_KEY]) { _auth = nuevo(AUTH_KEY); toca = true; }
            if (!toca) return;
            pintaConexion();
            updateDest();
            syncRunEnabled();
        };
        chrome.storage.onChanged.addListener(_onCfgChange);

        const ui = {
            status: (t) => { const el = $('nsft-ghb-status'); if (el) el.textContent = t; },
            busy: (t) => { const el = $('nsft-ghb-status'); if (el) { el.innerHTML = '<span class="nsft-ghb-spin"></span>'; el.appendChild(document.createTextNode(t)); } },
            progress: (d, t) => { const bar = $('nsft-ghb-bar'), fill = $('nsft-ghb-barfill'); if (bar) bar.hidden = false; if (fill) fill.style.width = t ? Math.round(d / t * 100) + '%' : '0%'; },
            log: (t) => { const l = $('nsft-ghb-logs'); if (l) { const d = document.createElement('div'); d.textContent = t; l.appendChild(d); l.scrollTop = l.scrollHeight; } }
        };

        let _scripts = null;
        let _groupBy = vistaInicial;
        let _counts = null;
        let _listing = false;

        const readCfg = () => ({
            token: $('nsft-ghb-token').value.trim(),
            repo: $('nsft-ghb-repo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, ''),
            branch: $('nsft-ghb-branch').value.trim() || 'main',
            prefix: $('nsft-ghb-prefix').value.trim() || 'suitescripts',
            message: $('nsft-ghb-msg').value.trim()
        });
        const pintaEjemploMsg = () => {
            $('nsft-ghb-msg').placeholder = msg('ghb_msg_ph', [$('nsft-ghb-prefix').value.trim() || 'suitescripts'],
                'Respaldo NSFT · ' + ($('nsft-ghb-prefix').value.trim() || 'suitescripts') + ' · fecha · archivos');
        };
        $('nsft-ghb-prefix').addEventListener('input', pintaEjemploMsg);
        pintaEjemploMsg();

        const updateDest = () => {
            const c = readCfg();
            const el = $('nsft-ghb-dest');
            el.textContent = '';
            if (!(c.repo && /^[^/]+\/[^/]+$/.test(c.repo))) return;
            const seg = (t) => String(t).split('/').map(encodeURIComponent).join('/');
            const url = 'https://github.com/' + seg(c.repo) + '/tree/' + seg(c.branch) + '/' + seg(c.prefix);
            const legible = 'https://github.com/' + c.repo + '/tree/' + c.branch + '/' + c.prefix;
            const plantilla = msg('ghb_dest', ['\uE000'], '● Destino: \uE000');
            const [antes, despues] = plantilla.split('\uE000');
            const a = document.createElement('a');
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.className = 'nsft-ghb-link';
            a.textContent = legible;
            el.append(antes || '', a, despues || '');
        };
        ['nsft-ghb-repo', 'nsft-ghb-branch', 'nsft-ghb-prefix'].forEach((id) => $(id).addEventListener('input', updateDest));

        const faltaCfg = () => {
            const c = readCfg();
            if (!c.token) return msg('ghb_need_connect', null, 'Conecta con GitHub o pega un token personal.');
            return msg('ghb_need_repo', null, 'Elige el repositorio (owner/repo).');
        };

        const cfgReady = () => {
            const c = readCfg();
            return !!c.token && /^[^/]+\/[^/]+$/.test(c.repo);
        };

        const syncRunEnabled = () => {
            const btn = $('nsft-ghb-run');
            if (!btn || _abort) return;
            const ready = !_listing && !!_scripts && cfgReady();
            btn.disabled = !ready;
            btn.title = ready ? ''
                : _listing ? msg('ghb_listing', null, 'Listando scripts…')
                    : !_scripts ? msg('ghb_none', null, 'No se encontraron scripts.')
                        : faltaCfg();
        };
        ['nsft-ghb-token', 'nsft-ghb-repo'].forEach((id) => $(id).addEventListener('input', syncRunEnabled));
        $('nsft-ghb-token').addEventListener('input', () => {
            if (_auth === 'app') { _auth = ''; chrome.storage.local.remove([AUTH_KEY, LOGIN_KEY]); }
        });
        $('nsft-ghb-prefix').addEventListener('input', () => chrome.storage.local.set({ [PREFIX_CUSTOM_KEY]: true }));
        updateDest();
        pintaConexion();

        let _soloMios = soloMiosGuardado;
        const esPropio = (f) => !RAICES_AJENAS.has(String(f.rootid));
        const lista = () => (_soloMios ? _scripts.filter(esPropio) : _scripts);
        function computeCounts() {
            _counts = {};
            lista().forEach((s) => {
                const key = _groupBy === 'folder' ? (s.folderpath || '(raíz)') : (s.scripttype || 'Libreria');
                _counts[key] = (_counts[key] || 0) + 1;
            });
        }
        function renderList() {
            const list = $('nsft-ghb-types-list');
            list.innerHTML = '';
            if (_groupBy === 'folder') renderTree(list);
            else renderTipos(list);
            $('nsft-ghb-types').hidden = false;
        }

        const _abiertas = new Set();
        const _fuera = new Set();
        const idDe = (f) => String(f.fileid);

        function buildTree() {
            const root = { name: '', full: '', children: {}, files: [] };
            lista().forEach((f) => {
                let node = root, acc = '';
                String(f.folderpath || '(raíz)').split('/').forEach((seg) => {
                    acc = acc ? acc + '/' + seg : seg;
                    if (!node.children[seg]) node.children[seg] = { name: seg, full: acc, children: {}, files: [] };
                    node = node.children[seg];
                });
                node.files.push(f);
            });
            const cuenta = (n) => {
                let t = n.files.length, m = n.files.filter((f) => !_fuera.has(idDe(f))).length;
                Object.values(n.children).forEach((c) => { cuenta(c); t += c.total; m += c.marcados; });
                n.total = t; n.marcados = m;
            };
            cuenta(root);
            return root;
        }

        function archivosDe(node, out) {
            node.files.forEach((f) => out.push(f));
            Object.values(node.children).forEach((c) => archivosDe(c, out));
            return out;
        }

        function guias(row, depth) {
            for (let g = 0; g < depth; g++) { const gd = document.createElement('span'); gd.className = 'nsft-ghb-tguide'; row.appendChild(gd); }
        }

        function renderTree(list) {
            const top = list.scrollTop;
            list.textContent = '';
            const root = buildTree();
            const repinta = () => { renderTree(list); updateFoot(); };
            const walk = (node, depth) => {
                Object.keys(node.children).sort().forEach((seg) => {
                    const c = node.children[seg];
                    const abierta = _abiertas.has(c.full);
                    const row = document.createElement('div');
                    row.className = 'nsft-ghb-treerow';
                    row.style.paddingLeft = '8px';
                    guias(row, depth);
                    const caret = document.createElement('span');
                    caret.className = 'nsft-ghb-caret';
                    caret.textContent = abierta ? '▾' : '▸';
                    const cb = document.createElement('input');
                    cb.type = 'checkbox';
                    cb.checked = c.marcados > 0 && c.marcados === c.total;
                    cb.indeterminate = c.marcados > 0 && c.marcados < c.total;
                    const ic = document.createElement('span'); ic.className = 'nsft-ghb-folder'; ic.innerHTML = abierta ? FOLDER_OPEN : FOLDER_CLOSED;
                    const name = document.createElement('span'); name.className = 'nsft-ghb-typename'; name.textContent = depth === 0 ? etiquetaGrupo(seg) : seg;
                    const cnt = document.createElement('span'); cnt.className = 'nsft-ghb-typecount';
                    cnt.textContent = c.marcados === c.total ? c.total : c.marcados + ' / ' + c.total;
                    row.appendChild(caret); row.appendChild(cb); row.appendChild(ic); row.appendChild(name); row.appendChild(cnt);
                    list.appendChild(row);
                    const alterna = (e) => {
                        e.preventDefault(); e.stopPropagation();
                        if (abierta) _abiertas.delete(c.full); else _abiertas.add(c.full);
                        renderTree(list);
                    };
                    caret.addEventListener('click', alterna);
                    name.addEventListener('click', alterna);
                    ic.addEventListener('click', alterna);
                    cb.addEventListener('change', () => {
                        archivosDe(c, []).forEach((f) => { if (cb.checked) _fuera.delete(idDe(f)); else _fuera.add(idDe(f)); });
                        repinta();
                    });
                    if (!abierta) return;
                    walk(c, depth + 1);
                    c.files.slice().sort((x, y) => String(x.filename || '').localeCompare(String(y.filename || ''))).forEach((f) => {
                        const fr = document.createElement('label');
                        fr.className = 'nsft-ghb-treerow nsft-ghb-filerow';
                        fr.style.paddingLeft = '8px';
                        guias(fr, depth + 1);
                        const vacio = document.createElement('span'); vacio.className = 'nsft-ghb-caret nsft-ghb-caret-empty';
                        const fcb = document.createElement('input');
                        fcb.type = 'checkbox';
                        fcb.checked = !_fuera.has(idDe(f));
                        const fic = document.createElement('span'); fic.className = 'nsft-ghb-file'; fic.innerHTML = FILE_ICON;
                        const fname = document.createElement('span'); fname.className = 'nsft-ghb-typename'; fname.textContent = f.filename || idDe(f);
                        if (f.scripttype) fname.title = f.scripttype;
                        fr.appendChild(vacio); fr.appendChild(fcb); fr.appendChild(fic); fr.appendChild(fname);
                        list.appendChild(fr);
                        fcb.addEventListener('change', () => {
                            if (fcb.checked) _fuera.delete(idDe(f)); else _fuera.add(idDe(f));
                            repinta();
                        });
                    });
                });
            };
            walk(root, 0);
            list.scrollTop = top;
        }

        const _tiposAbiertos = new Set();
        function renderTipos(list) {
            const top = list.scrollTop;
            list.textContent = '';
            const grupos = {};
            lista().forEach((f) => { const k = f.scripttype || 'Libreria'; (grupos[k] = grupos[k] || []).push(f); });
            const repinta = () => { renderTipos(list); updateFoot(); };
            Object.keys(grupos).sort().forEach((k) => {
                const files = grupos[k];
                const total = files.length;
                const marcados = files.filter((f) => !_fuera.has(idDe(f))).length;
                const abierto = _tiposAbiertos.has(k);
                const row = document.createElement('div');
                row.className = 'nsft-ghb-treerow';
                row.style.paddingLeft = '8px';
                const caret = document.createElement('span');
                caret.className = 'nsft-ghb-caret';
                caret.textContent = abierto ? '▾' : '▸';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = marcados > 0 && marcados === total;
                cb.indeterminate = marcados > 0 && marcados < total;
                const name = document.createElement('span'); name.className = 'nsft-ghb-typename'; name.textContent = etiquetaGrupo(k);
                const cnt = document.createElement('span'); cnt.className = 'nsft-ghb-typecount';
                cnt.textContent = marcados === total ? total : marcados + ' / ' + total;
                row.appendChild(caret); row.appendChild(cb); row.appendChild(name); row.appendChild(cnt);
                list.appendChild(row);
                const alterna = (e) => {
                    e.preventDefault(); e.stopPropagation();
                    if (abierto) _tiposAbiertos.delete(k); else _tiposAbiertos.add(k);
                    renderTipos(list);
                };
                caret.addEventListener('click', alterna);
                name.addEventListener('click', alterna);
                cb.addEventListener('change', () => {
                    files.forEach((f) => { if (cb.checked) _fuera.delete(idDe(f)); else _fuera.add(idDe(f)); });
                    repinta();
                });
                if (!abierto) return;
                files.slice().sort((x, y) => String(x.filename || '').localeCompare(String(y.filename || ''))).forEach((f) => {
                    const fr = document.createElement('label');
                    fr.className = 'nsft-ghb-treerow nsft-ghb-filerow';
                    fr.style.paddingLeft = '8px';
                    guias(fr, 1);
                    const vacio = document.createElement('span'); vacio.className = 'nsft-ghb-caret nsft-ghb-caret-empty';
                    const fcb = document.createElement('input');
                    fcb.type = 'checkbox';
                    fcb.checked = !_fuera.has(idDe(f));
                    const fic = document.createElement('span'); fic.className = 'nsft-ghb-file'; fic.innerHTML = FILE_ICON;
                    const fname = document.createElement('span'); fname.className = 'nsft-ghb-typename'; fname.textContent = f.filename || idDe(f);
                    const fpath = document.createElement('span'); fpath.className = 'nsft-ghb-filepath';
                    fpath.textContent = f.folderpath || '';
                    fpath.title = f.folderpath || '';
                    fr.appendChild(vacio); fr.appendChild(fcb); fr.appendChild(fic); fr.appendChild(fname); fr.appendChild(fpath);
                    list.appendChild(fr);
                    fcb.addEventListener('change', () => {
                        if (fcb.checked) _fuera.delete(idDe(f)); else _fuera.add(idDe(f));
                        repinta();
                    });
                });
            });
            list.scrollTop = top;
        }

        function filtroSeleccion() {
            const propio = (f) => !_soloMios || esPropio(f);
            return (f) => propio(f) && !_fuera.has(idDe(f));
        }
        function updateFoot() {
            const foot = $('nsft-ghb-types-foot');
            if (!foot || !_scripts) return;
            const pasa = filtroSeleccion();
            const selCount = _scripts.filter(pasa).length;
            const total = lista().length;
            foot.textContent = msg('ghb_foot', [String(selCount), String(total)],
                selCount + ' de ' + total + ' scripts seleccionados');
            const badge = $('nsft-ghb-totalbadge');
            if (badge) badge.textContent = selCount;
        }

        async function ensureLoaded() {
            if (_scripts) return true;
            _listing = true;
            syncRunEnabled();
            $('nsft-ghb-types').hidden = false;
            $('nsft-ghb-types-list').innerHTML =
                '<div class="nsft-ghb-loading"><span class="nsft-ghb-spin"></span>' +
                esc(msg('ghb_listing', null, 'Listando scripts…')) + '</div>';
            try {
                _scripts = await listScriptFiles();
                if (!_scripts.length) {
                    _scripts = null;
                    const sinScripts = msg('ghb_none', null, 'No se encontraron scripts.');
                    $('nsft-ghb-types-list').innerHTML = window.NSFT_Herramientas
                        ? window.NSFT_Herramientas.vacio('bandeja', sinScripts)
                        : '<div class="nsft-ghb-loading">' + esc(sinScripts) + '</div>';
                    return false;
                }
                computeCounts(); renderList();
                updateFoot();
                return true;
            } finally {
                _listing = false;
                syncRunEnabled();
            }
        }

        card.querySelectorAll('.nsft-ghb-tab').forEach((tab) => tab.addEventListener('click', () => {
            _groupBy = tab.getAttribute('data-g');
            chrome.storage.local.set({ [GROUPBY_KEY]: _groupBy });
            card.querySelectorAll('.nsft-ghb-tab').forEach((t) => t.classList.toggle('nsft-ghb-tab-on', t === tab));
            if (_scripts) { computeCounts(); renderList(); updateFoot(); }
        }));
        $('nsft-ghb-solo').addEventListener('change', () => {
            _soloMios = $('nsft-ghb-solo').checked;
            chrome.storage.local.set({ [SOLO_MIOS_KEY]: _soloMios });
            if (_scripts) { computeCounts(); renderList(); updateFoot(); }
        });
        $('nsft-ghb-all').addEventListener('click', (e) => {
            e.preventDefault();
            _fuera.clear();
            if (_groupBy === 'folder') renderTree($('nsft-ghb-types-list')); else renderTipos($('nsft-ghb-types-list'));
            updateFoot();
        });
        $('nsft-ghb-none').addEventListener('click', (e) => {
            e.preventDefault();
            (_scripts || []).forEach((f) => _fuera.add(idDe(f)));
            if (_groupBy === 'folder') renderTree($('nsft-ghb-types-list')); else renderTipos($('nsft-ghb-types-list'));
            updateFoot();
        });
        $('nsft-ghb-types-list').addEventListener('change', () => updateFoot());

        syncRunEnabled();
        ensureLoaded()
            .then(() => { if (!cfgReady()) ui.status(faltaCfg()); })
            .catch((e) => ui.status(msg('ghb_error', [String(e && e.message || e)], 'Error: ' + (e && e.message || e))));

        $('nsft-ghb-run').addEventListener('click', async () => {
            const c = readCfg();
            if (!c.token || !/^[^/]+\/[^/]+$/.test(c.repo)) { ui.status(faltaCfg()); return; }
            const okPerm = await ghbEnsureHostPermission();
            if (!okPerm) { ui.status(msg('ghb_need_perm', null, 'Se necesita permiso para conectar con api.github.com.')); return; }
            await saveCfg(c);
            $('nsft-ghb-run').disabled = true;
            _abort = new AbortController();
            try {
                if (!_scripts) {
                    await ghCheckRepo(c);
                    if (!(await ensureLoaded())) return;
                }
                const pasa = filtroSeleccion();
                if (!_scripts.some(pasa)) { ui.status(msg('ghb_pick_one', null, 'Selecciona al menos un elemento.')); return; }
                const jobs = buildJobs(_scripts, c.prefix, _groupBy, pasa);
                $('nsft-ghb-logs').textContent = '';
                await runBackup(c, jobs, ui, _abort.signal);
                if (!_abort.signal.aborted) $('nsft-ghb-msg').value = '';
                const hh = new Date();
                $('nsft-ghb-last').textContent = msg('ghb_last', [String(hh.getHours()).padStart(2, '0') + ':' + String(hh.getMinutes()).padStart(2, '0')], 'Último respaldo: hoy');
            } catch (e) {
                ui.status(msg('ghb_error', [String(e && e.message || e)], 'Error: ' + (e && e.message || e)));
            } finally {
                _abort = null;
                syncRunEnabled();
                ui.progress(0, 0);
                const bar = $('nsft-ghb-bar'); if (bar) bar.hidden = true;
            }
        });
    }

    const GH_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5z"/></svg>';
    const TRASH_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
    const EYE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    const FOLDER_CLOSED = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    const CLOUD_UP_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13v8"/><path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="m8 17 4-4 4 4"/></svg>';
    const FILE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="15" rx="3" fill="#F0DB4F"/><text x="8" y="12" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="8" font-weight="700" fill="#323330">JS</text></svg>';
    const FOLDER_OPEN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2H6a2 2 0 0 0-1.9 1.4L3 18z"/><path d="M3 18l1.9-6.6A2 2 0 0 1 6.8 10H21a2 2 0 0 1 1.9 2.6L21 18a2 2 0 0 1-2 1.4H5a2 2 0 0 1-2-1.4z"/></svg>';

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
})();
