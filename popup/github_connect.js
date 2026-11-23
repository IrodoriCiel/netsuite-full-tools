(function () {
    'use strict';

    const GH_APP = {
        clientId: 'Iv23liG5iYAdYZjIOAya',
        slug: 'nsft-backup'
    };

    const ORIGENES = ['https://github.com/login/*', 'https://api.github.com/*'];
    const DEVICE_URL = 'https://github.com/login/device/code';
    const TOKEN_URL = 'https://github.com/login/oauth/access_token';
    const API = 'https://api.github.com';
    const GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

    const K = {
        token: 'nsftGithubToken',
        login: 'nsftGithubLogin',
        auth: 'nsftGithubAuth'
    };

    const t = (k, subs) => { try { return chrome.i18n.getMessage(k, subs) || ''; } catch (e) { return ''; } };
    const $ = (id) => document.getElementById(id);

    let _sondeo = 0;

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-i18n]').forEach((el) => {
            const m = t(el.getAttribute('data-i18n'));
            if (m) el.textContent = m;
        });
        document.title = t('ghc_title') || document.title;

        if (!GH_APP.clientId || !GH_APP.slug) {
            $('b-empezar').hidden = true;
            estado(false, t('ghc_not_configured'));
            return;
        }

        $('b-empezar').addEventListener('click', empezar);
    });

    function paso(id) {
        ['p-inicio', 'p-codigo'].forEach((p) => { $(p).hidden = p !== id; });
    }

    function estado(ok, texto) {
        const el = $('estado');
        el.hidden = !texto;
        el.className = 'estado ' + (ok ? 'ok' : 'no');
        el.textContent = texto || '';
    }

    function form(obj) {
        return new URLSearchParams(obj).toString();
    }

    function empezar() {
        estado(true, '');
        chrome.permissions.request({ origins: ORIGENES }, async (granted) => {
            if (chrome.runtime.lastError || !granted) { estado(false, t('ghc_perm_denied')); return; }
            $('b-empezar').disabled = true;
            try {
                const res = await fetch(DEVICE_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
                    body: form({ client_id: GH_APP.clientId })
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok || j.error || !j.device_code || !j.user_code) {
                    throw new Error(j.error_description || j.error || ('HTTP ' + res.status));
                }
                $('codigo').textContent = j.user_code;
                $('b-abrir').onclick = () => copiarYAbrir(j.user_code, j.verification_uri || 'https://github.com/login/device');
                paso('p-codigo');
                esperarToken(j.device_code, Number(j.interval) || 5, Number(j.expires_in) || 900);
            } catch (e) {
                $('b-empezar').disabled = false;
                estado(false, t('ghc_err', [String((e && e.message) || e)]));
            }
        });
    }

    function copiarYAbrir(codigo, url) {
        try { navigator.clipboard.writeText(codigo); } catch (e) { }
        try { chrome.tabs.create({ url }); } catch (e) { window.open(url, '_blank', 'noopener'); }
    }

    function esperarToken(deviceCode, intervalo, caduca) {
        const fin = Date.now() + caduca * 1000;
        let espera = Math.max(5, intervalo);
        clearTimeout(_sondeo);
        const pregunta = async () => {
            if (Date.now() > fin) { volverAEmpezar(t('ghc_expired')); return; }
            let j = {};
            try {
                const res = await fetch(TOKEN_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
                    body: form({ client_id: GH_APP.clientId, device_code: deviceCode, grant_type: GRANT })
                });
                j = await res.json().catch(() => ({}));
            } catch (e) { j = {}; }
            if (j.access_token) { conectado(j.access_token); return; }
            if (j.error === 'slow_down') espera += 5;
            else if (j.error === 'expired_token') { volverAEmpezar(t('ghc_expired')); return; }
            else if (j.error === 'access_denied') { volverAEmpezar(t('ghc_denied')); return; }
            _sondeo = setTimeout(pregunta, espera * 1000);
        };
        _sondeo = setTimeout(pregunta, espera * 1000);
    }

    function volverAEmpezar(texto) {
        clearTimeout(_sondeo);
        $('b-empezar').disabled = false;
        paso('p-inicio');
        estado(false, texto);
    }

    function api(path, token) {
        return fetch(API + path, {
            headers: {
                Authorization: 'Bearer ' + token,
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28'
            }
        }).then((r) => {
            if (!r.ok) throw new Error('GitHub ' + r.status);
            return r.json();
        });
    }

    async function conectado(token) {
        let login = '';
        try { login = String(((await api('/user', token)) || {}).login || ''); } catch (e) { login = ''; }
        chrome.storage.local.set({ [K.token]: token, [K.login]: login, [K.auth]: 'app' }, () => {
            $('p-codigo').hidden = true;
            estado(true, login ? t('ghc_done', [login]) : t('ghc_done_anon'));
            setTimeout(() => window.close(), 2500);
        });
    }
})();
