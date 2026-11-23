(function () {
    'use strict';

    if (window.NSFT_SetCombo) return;

    const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
        + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>';

    let abierta = null;

    function cierra(elegido) {
        if (!abierta) return;
        const a = abierta;
        abierta = null;
        a.lista.remove();
        a.boton.classList.remove('is-open');
        a.boton.setAttribute('aria-expanded', 'false');
        document.removeEventListener('mousedown', a.fuera, true);
        document.removeEventListener('keydown', a.tecla, true);
        if (!elegido && a.op.fin) a.op.fin();
    }

    function escHtml(t) {
        return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function abre(select, boton, op, pinta) {
        cierra();
        const host = op.host || boton.closest('.nsft-set-raiz');
        if (!host) return;
        const lista = document.createElement('div');
        lista.className = 'nsft-set-lista';
        lista.setAttribute('role', 'listbox');

        const items = [];
        let input = null, barra = null, vacio = null;
        const filtra = () => {
            if (!input) return;
            const q = input.value;
            const t = q.trim();
            const TS = window.NSFT_TextSearch;
            barra.classList.toggle('has-query', !!q);
            let vistas = 0;
            items.forEach((it) => {
                const casa = it.fijo || !t || (TS ? TS.match(it.texto, t) : it.texto.toLowerCase().indexOf(t.toLowerCase()) !== -1);
                it.b.hidden = !casa;
                if (casa && !it.fijo) vistas++;
                if (t && !it.fijo && TS) it.et.innerHTML = TS.markHtml(it.texto, t, 'nsft-set-hl');
                else it.et.textContent = it.texto;
            });
            vacio.hidden = !t || vistas > 0;
            boton.nsftTermino = q;
        };
        if (op.buscar) {
            lista.classList.add('con-buscador');
            barra = document.createElement('div');
            barra.className = 'nsft-set-buscar';
            input = document.createElement('input');
            input.type = 'text';
            input.className = 'nsft-set-buscar-in';
            input.autocomplete = 'off';
            input.spellcheck = false;
            input.setAttribute('data-lpignore', 'true');
            input.placeholder = op.buscar.placeholder || '';
            const x = document.createElement('button');
            x.type = 'button';
            x.className = 'nsft-set-buscar-x';
            x.title = op.buscar.limpiar || '';
            x.setAttribute('aria-label', op.buscar.limpiar || '');
            x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
            x.addEventListener('click', (ev) => { ev.stopPropagation(); input.value = ''; filtra(); input.focus(); });
            input.addEventListener('input', filtra);
            input.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    const primero = items.find((it) => !it.b.hidden && !it.fijo) || items.find((it) => !it.b.hidden);
                    if (primero) primero.b.click();
                } else if (ev.key === 'ArrowDown') {
                    ev.preventDefault();
                    const primero = items.find((it) => !it.b.hidden);
                    if (primero) primero.b.focus();
                }
            });
            barra.append(input, x);
            lista.appendChild(barra);
            vacio = document.createElement('div');
            vacio.className = 'nsft-set-vacio';
            vacio.textContent = op.buscar.vacio || '';
            vacio.hidden = true;
        }

        Array.from(select.options).forEach((o) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'nsft-set-lista-i';
            b.setAttribute('role', 'option');
            const puesto = o.value === select.value;
            b.setAttribute('aria-selected', String(puesto));
            const tic = document.createElement('span');
            tic.className = 'nsft-set-lista-tic';
            tic.setAttribute('aria-hidden', 'true');
            tic.textContent = puesto ? '✓' : '';
            const et = document.createElement('span');
            et.textContent = o.textContent;
            b.append(tic, et);
            items.push({ b, et, texto: o.textContent, fijo: o.dataset.nsftFijo === '1' });
            if (op.previa) {
                b.addEventListener('mouseenter', () => op.previa(o.value));
                b.addEventListener('focus', () => op.previa(o.value));
            }
            b.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (op.confirma) op.confirma(o.value);
                select.value = o.value;
                boton.nsftTermino = '';
                pinta();
                cierra(true);
                select.dispatchEvent(new Event('change', { bubbles: true }));
            });
            lista.appendChild(b);
        });
        if (op.fin) lista.addEventListener('mouseleave', () => op.fin());
        if (vacio) lista.appendChild(vacio);

        host.appendChild(lista);
        const rHost = host.getBoundingClientRect();
        const rBoton = boton.getBoundingClientRect();
        lista.style.left = (rBoton.left - rHost.left) + 'px';
        lista.style.minWidth = rBoton.width + 'px';
        const arriba = rBoton.bottom - rHost.top + 2;
        lista.style.top = Math.max(8, Math.min(arriba, host.clientHeight - lista.offsetHeight - 8)) + 'px';

        const fuera = (ev) => {
            if (lista.contains(ev.target) || boton.contains(ev.target)) return;
            ev.stopPropagation();
            cierra();
        };
        const tecla = (ev) => {
            if (ev.key !== 'Escape') return;
            ev.stopPropagation();
            ev.preventDefault();
            if (input && input.value) { input.value = ''; filtra(); input.focus(); return; }
            cierra();
        };
        document.addEventListener('mousedown', fuera, true);
        document.addEventListener('keydown', tecla, true);
        abierta = { boton, lista, op, fuera, tecla };
        boton.classList.add('is-open');
        boton.setAttribute('aria-expanded', 'true');
        if (input) {
            input.value = boton.nsftTermino || '';
            filtra();
            setTimeout(() => input.focus(), 0);
        }
    }

    function convierte(select, opciones) {
        if (!select || select.dataset.nsftCombo) return;
        select.dataset.nsftCombo = '1';
        const op = opciones || {};
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'nsft-set-combo';
        boton.setAttribute('aria-haspopup', 'listbox');
        boton.setAttribute('aria-expanded', 'false');
        const texto = document.createElement('span');
        texto.className = 'nsft-set-combo-t';
        boton.appendChild(texto);
        boton.insertAdjacentHTML('beforeend', CHEVRON);
        select.hidden = true;
        select.after(boton);

        const pinta = () => {
            const o = select.options[select.selectedIndex];
            texto.textContent = o ? o.textContent : '';
        };
        boton.nsftPinta = pinta;
        pinta();
        boton.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (abierta && abierta.boton === boton) { cierra(); return; }
            abre(select, boton, op, pinta);
        });
    }

    function refresca(raiz) {
        if (!raiz) return;
        raiz.querySelectorAll('.nsft-set-combo').forEach((b) => { if (b.nsftPinta) b.nsftPinta(); });
    }

    window.NSFT_SetCombo = { convierte, refresca };
})();
