/* Panel de Limpiezas: interfaz. Sin build. Todo dato se escapa con esc() antes de entrar al HTML. */
(function () {
  'use strict';
  var D = window.Data, app = document.getElementById('app');
  var DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], DOWL = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MOTIVOS = ['Check-in temprano', 'Huésped VIP', 'Estancia del dueño', 'Se ve mal', 'Otro'];
  var CLS = {
    obligatoria: { n: 'Obligatoria', c: 'o', color: '#1D3F9E', fg: '#1D3F9E', bg: '#EEF2FC' },
    colchon: { n: 'Colchón', c: 'c', color: '#4F7BE0', fg: '#24428F', bg: '#EEF2FC' },
    nivelacion: { n: 'Adelantada', c: 'n', color: '#A8BFF3', fg: '#24428F', bg: '#EEF2FC' },
    diferible: { n: 'Diferible', c: 'd', color: '#98A2B3', fg: '#344054', bg: '#F2F4F7' }
  };
  var S = { perfil: null, dia: null, tab: 'prog', abierto: null, cx: null, reabrir: {}, filtro: '', demoSel: 'G', temp: {}, error: null, loginPaso: 1, loginMsg: null };

  /* ---------- utilidades ---------- */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dp(iso) { var p = String(iso).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function corta(iso) {   // 'jue 26'; si cae fuera de la próxima semana agrega el mes ('mié 9 dic')
    if (!iso) return ''; var d = dp(iso), t = DOW[d.getUTCDay()] + ' ' + d.getUTCDate();
    if (S.dia && S.dia.fecha) { var k = (d - dp(S.dia.fecha)) / 864e5; if (k > 6 || k < 0) t += ' ' + MES[d.getUTCMonth()]; }
    return t;
  }
  function diaMes(iso) { var d = dp(iso); return d.getUTCDate() + ' ' + MES[d.getUTCMonth()]; }
  function larga(iso) { var d = dp(iso); return d.getUTCDate() + ' de ' + MESL[d.getUTCMonth()] + ' de ' + d.getUTCFullYear(); }
  function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.className = 'show'; clearTimeout(toast.t); toast.t = setTimeout(function () { e.className = ''; }, 3500); }
  function mx() {   // ahora en Ciudad de México
    var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { fecha: p.year + '-' + p.month + '-' + p.day, h: +p.hour };
  }
  function horaMX(ts) { try { return new Date(ts).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { return ''; } }
  function abierto(fecha) {   // el encargado edita hasta las 10:00 (el servidor lo vuelve a exigir)
    if (D.demo) return true; var n = mx(); return n.fecha < fecha || (n.fecha === fecha && n.h < 10);
  }
  function plural(n, s, p) { return n + ' ' + (n === 1 ? s : p); }
  function cuenta(rows) { var c = { cand: rows.length, obligatoria: 0, colchon: 0, nivelacion: 0, diferible: 0 }; rows.forEach(function (r) { c[r.clasificacion]++; }); return c; }
  function etiqueta(r) { return r.departamento || r.unidad_guesty; }
  function grupoPor(rows, f) { var o = {}; rows.forEach(function (r) { (o[f(r)] = o[f(r)] || []).push(r); }); return o; }

  /* ---------- modelo derivado ---------- */
  function vigentes() {   // decisión vigente por (complejo, unidad): la última; solo "agregar" cuenta
    var m = {}; S.dia.decisiones.forEach(function (d) { m[d.complejo + '|' + d.unidad] = d; }); return m;
  }
  function agregadasDe(cx, vig) { return Object.keys(vig).map(function (k) { return vig[k]; }).filter(function (d) { return d.complejo === cx && d.accion === 'agregar'; }); }
  function confDe(cx) {
    var ult = null; S.dia.confirmaciones.forEach(function (c) { if (c.complejo === cx) ult = c; });
    if (!ult) return { c: null, ok: false };
    var cambio = S.dia.decisiones.some(function (d) { return d.complejo === cx && d.ts > ult.ts; });
    return { c: ult, ok: !cambio };
  }
  function misComplejos() { return S.perfil.rol === 'gerencia' ? S.dia.propuestas.map(function (r) { return r.complejo; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort() : S.perfil.complejos.slice().sort(); }

  /* ---------- piezas de HTML ---------- */
  function cabecera(activo) {
    var g = S.perfil && S.perfil.rol === 'gerencia', d = S.dia, demo = '';
    if (D.demo) {
      var opts = '<option value="G"' + (S.demoSel === 'G' ? ' selected' : '') + '>Gerencia (todos los complejos)</option>' +
        D.demoData.complejos.map(function (c) { return '<option value="E:' + esc(c) + '"' + (S.demoSel === 'E:' + c ? ' selected' : '') + '>Encargado · ' + esc(c) + '</option>'; }).join('');
      demo = '<div class="demo-bar"><strong>Modo demo</strong><span>Datos del ' + esc(larga(D.demoData.fecha)) + '. Lo que captures se guarda solo en este navegador.</span>' +
        '<label>Ver como <select id="demoSel" aria-label="Ver como">' + opts + '</select></label><button type="button" class="btn" data-act="reiniciar">Reiniciar demo</button></div>';
    }
    var nav = g ? '<nav class="tabs" aria-label="Secciones"><a href="#/"' + (activo === 'hoy' ? ' aria-current="page"' : '') + '>Hoy</a><a href="#/planos"' + (activo === 'planos' ? ' aria-current="page"' : '') + '>Planos</a></nav>' : '';
    var estado = d && d.fecha ? '<span class="pill"><span class="dot"></span>Propuesta ' + esc(d.corrida) + ' lista</span><span class="who">Próxima corrida ' + (d.corrida === '04:30' ? '12:00' : 'mañana 04:30') + '</span>' : '<span class="pill warn">Sin propuesta cargada</span>';
    return demo + '<header class="top"><div class="top-in"><div class="brand"><div class="logo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg></div>' +
      '<strong>Operación</strong><span class="muted" aria-hidden="true">/</span><span style="font-weight:500">Limpiezas</span></div>' + nav +
      '<div class="top-r">' + estado + '<span class="who">' + esc(S.perfil ? S.perfil.email : '') + '</span>' + (D.demo ? '' : '<button type="button" class="btn" data-act="salir">Salir</button>') + '</div></div></header>';
  }
  function legend() {
    return '<div class="legend"><span><i class="sw h"></i>Como hoy</span><span><i class="sw o"></i>Obligatoria</span><span><i class="sw c"></i>Colchón</span><span><i class="sw n"></i>Adelantada</span></div>';
  }

  /* ---------- login ---------- */
  function vistaLogin() {
    var paso2 = S.loginPaso === 2, msg = S.loginMsg ? '<div class="msg ' + S.loginMsg.t + '" role="alert">' + esc(S.loginMsg.m) + '</div>' : '';
    app.innerHTML = '<main id="main" class="login"><form class="card" data-form="' + (paso2 ? 'verificar' : 'enviar') + '" novalidate><div class="brand"><div class="logo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg></div><strong>Operación</strong><span class="muted">/</span><span style="font-weight:500">Limpiezas</span></div>' +
      '<h1>Entrar</h1><p class="muted">' + (paso2 ? 'Te enviamos un código al correo. Escríbelo aquí o abre el enlace del mismo correo.' : 'Escribe tu correo. Solo entran correos autorizados por gerencia.') + '</p>' + msg +
      '<label>Correo<input class="field" type="email" name="email" autocomplete="email" inputmode="email" required value="' + esc(S.temp.email || '') + '"' + (paso2 ? ' readonly' : '') + '></label>' +
      (paso2 ? '<label>Código<input class="field num" type="text" name="codigo" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]*" maxlength="10" required autofocus></label>' : '') +
      '<button type="submit" class="btn primary">' + (paso2 ? 'Entrar' : 'Enviar código') + '</button>' +
      (paso2 ? '<button type="button" class="btn link" data-act="otro">Usar otro correo o reenviar</button>' : '') + '</form></main>';
  }
  function vistaSinAcceso() {
    app.innerHTML = '<main id="main" class="login"><div class="card"><h1>Sin acceso</h1><p class="muted">El correo ' + esc(S.temp.email || '') + ' no tiene permiso para este panel, o fue desactivado. Pide a gerencia que lo dé de alta.</p><button type="button" class="btn primary" data-act="salir">Salir</button></div></main>';
  }
  function vistaError(m) { app.innerHTML = '<main id="main" class="login"><div class="card"><h1>No se pudo cargar</h1><p class="msg err" role="alert">' + esc(m) + '</p><button type="button" class="btn primary" data-act="recargar">Reintentar</button></div></main>'; }

  /* ---------- gerencia: Hoy ---------- */
  function vistaGerencia() {
    var d = S.dia; if (!d.fecha) { app.innerHTML = cabecera('hoy') + '<main id="main" class="wrap"><div class="card empty">Todavía no hay propuesta cargada. El motor sube la primera a las 4:30.</div></main>'; return; }
    var P = d.propuestas, c = cuenta(P), vig = vigentes();
    var addAll = Object.keys(vig).map(function (k) { return vig[k]; }).filter(function (x) { return x.accion === 'agregar'; });
    var sale = P.filter(function (r) { return r.estado === 'sale hoy'; }).length, prev = P.filter(function (r) { return r.estado !== 'sale hoy'; }).length;
    var hoy = c.obligatoria + c.colchon + c.nivelacion, pc = function (n) { return hoy ? (n / hoy * 100).toFixed(1) + '%' : '0%'; };
    var tot = d.proyeccion.filter(function (r) { return r.complejo === '(total)'; }).sort(function (a, b) { return a.dia < b.dia ? -1 : 1; });
    var pHoy = 0, pNiv = 0; tot.forEach(function (r) { pHoy = Math.max(pHoy, r.como_hoy); pNiv = Math.max(pNiv, r.obligatorias + r.colchon + r.nivelacion); });
    var pico = tot.length ? '<p class="v num">' + pNiv + ' <small>vs ' + pHoy + '</small></p><p class="d">nivelado contra salidas como hoy (' + (pHoy ? (pNiv / pHoy - 1 >= 0 ? '+' : '−') + Math.abs(Math.round((pNiv / pHoy - 1) * 100)) + '%' : '—') + ')</p>' : '<p class="v">—</p><p class="d">sin proyección cargada</p>';
    var f = new Date(dp(d.fecha));
    var chart = '';
    if (tot.length) {
      var H = 210, MAX = Math.max.apply(null, tot.map(function (r) { return Math.max(r.como_hoy, r.obligatorias + r.colchon + r.nivelacion); })) || 1, px = function (n) { return Math.round(n / MAX * H) + 'px'; };
      chart = '<div class="chart" role="img" aria-label="Carga por día: ' + esc(tot.map(function (r) { return corta(r.dia) + ' ' + (r.obligatorias + r.colchon + r.nivelacion) + ' nivelada, ' + r.como_hoy + ' como hoy'; }).join('; ')) + '">' +
        tot.map(function (r) {
          var niv = r.obligatorias + r.colchon + r.nivelacion;
          return '<div class="day"><div class="col"><span class="num">' + r.como_hoy + '</span><div class="bar-h" style="height:' + px(r.como_hoy) + '"></div></div>' +
            '<div class="col n"><span class="num">' + niv + '</span><div style="width:100%;height:' + px(r.nivelacion) + ';background:#A8BFF3;border-radius:3px 3px 0 0"></div><div style="width:100%;height:' + px(r.colchon) + ';background:#4F7BE0"></div><div style="width:100%;height:' + px(r.obligatorias) + ';background:#1D3F9E"></div></div></div>';
        }).join('') + '</div><div class="xl">' + tot.map(function (r) { var q = dp(r.dia); return '<div><b>' + DOW[q.getUTCDay()].replace(/^./, function (m) { return m.toUpperCase(); }) + '</b><span class="num muted">' + esc(diaMes(r.dia)) + '</span></div>'; }).join('') + '</div>';
    } else chart = '<p class="empty">La proyección de 7 días aún no se ha cargado.</p>';

    app.innerHTML = cabecera('hoy') + '<main id="main" class="wrap">' +
      '<div class="head-row"><div><p class="sub">' + DOWL[f.getUTCDay()] + '</p><h1>' + esc(larga(d.fecha)) + '</h1></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-act="exportar">Exportar lista final (CSV)</button></div></div>' +
      '<section class="kpis" aria-label="Resumen del día">' +
      '<div class="card kpi"><p class="l">Salidas hoy</p><p class="v num">' + sale + '</p><p class="d">unidades de limpieza, más ' + prev + ' sucias de días previos</p></div>' +
      '<div class="card kpi"><p class="l">A limpiar hoy</p><p class="v num">' + (hoy + addAll.length) + '</p><div class="stack" aria-hidden="true"><div style="width:' + pc(c.obligatoria) + ';background:#1D3F9E"></div><div style="width:' + pc(c.colchon) + ';background:#4F7BE0"></div><div style="width:' + pc(c.nivelacion) + ';background:#A8BFF3"></div></div><p class="d num">' + c.obligatoria + ' obligatorias · ' + c.colchon + ' colchón · ' + c.nivelacion + ' adelantadas' + (addAll.length ? ' · ' + addAll.length + ' agregadas' : '') + '</p></div>' +
      '<div class="card kpi"><p class="l">Diferidas</p><p class="v num">' + (c.diferible - addAll.length) + '</p><p class="d">cada una con fecha límite' + (addAll.length ? '; ' + addAll.length + ' ya agregadas por encargados' : '') + '</p></div>' +
      '<div class="card kpi"><p class="l">Pico de la semana</p>' + pico + '</div></section>' +
      '<div class="row2"><section class="card big" style="flex:999 1 640px;min-width:0" aria-labelledby="carga"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:baseline"><div><h2 id="carga">Carga de los próximos 7 días</h2><p class="hint">Unidades de limpieza por día. En El Doce un departamento cuenta como una.</p></div>' + legend() + '</div>' + chart + '</section>' +
      '<section class="card big rules" aria-labelledby="reglas"><h2 id="reglas">Cómo se decide</h2>' +
      '<div class="r"><i class="sw o"></i><div><b>Obligatoria</b><p>Llega alguien hoy, faltan suites limpias del tipo o ya lleva 2 días sucia.</p></div></div>' +
      '<div class="r"><i class="sw c"></i><div><b>Colchón</b><p>10% de las llegadas del complejo, para reservas de último minuto.</p></div></div>' +
      '<div class="r"><i class="sw n"></i><div><b>Adelantada</b><p>Sobra capacidad hoy: se adelanta una diferida para que no se junte con un día pesado.</p></div></div>' +
      '<div class="r"><i class="sw d"></i><div><b>Diferida</b><p>No hace falta hoy. El encargado puede agregarla con un motivo antes de las 10:00.</p></div></div>' +
      '<p class="foot">Máximo 2 días sucia · colchón 10% por complejo · capacidad = promedio semanal del complejo.</p></section></div>' +
      '<section class="card tbl-card" aria-labelledby="complejos"><div class="tbl-head"><div><h2 id="complejos">Por complejo</h2><p class="hint">Los encargados confirman su lista antes de las 10:00.</p></div>' +
      '<label>Buscar<input class="field" type="search" id="buscar" placeholder="Complejo" value="' + esc(S.filtro) + '"></label></div><div class="scroll"><table><thead><tr><th scope="col">Complejo</th><th scope="col">Candidatas</th><th scope="col">Obligatorias</th><th scope="col">Colchón</th><th scope="col">Adelantadas</th><th scope="col">Diferidas</th><th scope="col">Adicionales por motivo</th><th scope="col" class="tl" style="width:200px">Distribución</th><th scope="col" class="tl">Confirmación</th></tr></thead><tbody id="tbody"></tbody></table></div></section>' +
      '<p class="foot-note">Propuesta del ' + esc(diaMes(d.fecha)) + ' · corrida ' + esc(d.corrida) + '. Fuente: Guesty (reservas) y MaintainX (órdenes de limpieza).</p></main>';
    pintaTabla();
  }
  function pintaTabla() {
    var tb = document.getElementById('tbody'); if (!tb) return;
    var by = grupoPor(S.dia.propuestas, function (r) { return r.complejo; }), vig = vigentes(), q = S.filtro.trim().toLowerCase();
    var filas = Object.keys(by).filter(function (k) { return !q || k.toLowerCase().indexOf(q) >= 0; }).sort(function (a, b) { return by[b].length - by[a].length || a.localeCompare(b); });
    tb.innerHTML = filas.map(function (k) {
      var c = cuenta(by[k]), add = agregadasDe(k, vig), cf = confDe(k), pc = function (n) { return c.cand ? (n / c.cand * 100).toFixed(1) + '%' : '0%'; };
      var porMotivo = {}; add.forEach(function (a) { porMotivo[a.motivo || 'Sin motivo'] = (porMotivo[a.motivo || 'Sin motivo'] || 0) + 1; });
      var det = Object.keys(porMotivo).map(function (m) { return esc(m) + ' ' + porMotivo[m]; }).join(' · ');
      var conf = cf.c ? (cf.ok ? '<span class="chip ok">Confirmado ' + esc(horaMX(cf.c.ts)) + ' · ' + cf.c.total + '</span>' : '<span class="chip warn">Cambió tras confirmar</span>') : '<span class="chip warn">Pendiente</span>';
      return '<tr><td><a class="cx" href="#/plano/' + encodeURIComponent(k) + '" aria-label="Plano de ' + esc(k) + '">' + esc(k) + '</a></td><td class="num">' + c.cand + '</td><td class="num">' + c.obligatoria + '</td><td class="num">' + c.colchon + '</td><td class="num">' + c.nivelacion + '</td><td class="num muted">' + c.diferible + '</td>' +
        '<td class="num" style="white-space:normal;max-width:240px">' + (add.length ? '<b>' + add.length + '</b><br><small class="muted">' + det + '</small>' : '<span class="muted">0</span>') + '</td>' +
        '<td class="tl"><div class="dist" role="img" aria-label="' + c.obligatoria + ' obligatorias, ' + c.colchon + ' colchón, ' + c.nivelacion + ' adelantadas, ' + c.diferible + ' diferidas"><div style="width:' + pc(c.obligatoria) + ';background:#1D3F9E"></div><div style="width:' + pc(c.colchon) + ';background:#4F7BE0"></div><div style="width:' + pc(c.nivelacion) + ';background:#A8BFF3"></div></div></td><td class="tl">' + conf + '</td></tr>';
    }).join('') || '<tr><td colspan="9" class="empty">Sin resultados</td></tr>';
  }
  function exportar() {
    var vig = vigentes(), rows = [['complejo', 'unidad', 'departamento', 'clasificacion', 'origen', 'motivo']];
    S.dia.propuestas.forEach(function (r) {
      var a = vig[r.complejo + '|' + r.unidad_guesty], agregada = a && a.accion === 'agregar';
      if (r.clasificacion !== 'diferible' || agregada) rows.push([r.complejo, r.unidad_guesty, r.departamento || '', r.clasificacion, agregada ? 'agregada por encargado' : 'propuesta', agregada ? a.motivo : '']);
    });
    var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'limpiezas_final_' + S.dia.fecha + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ---------- encargado (celular) ---------- */
  function razon(r, fecha) {
    if (r.clasificacion === 'colchon') return 'Colchón para reservas de último minuto';
    if (r.clasificacion === 'nivelacion') return 'Adelantada · límite ' + corta(r.fecha_limite);
    if ((r.dias_sucia || 0) >= 2) return 'Lleva ' + r.dias_sucia + ' días sucia';
    if (r.proxima_llegada === fecha) return 'Llega hoy' + (r.personas_proxima_llegada ? ' · ' + plural(r.personas_proxima_llegada, 'persona', 'personas') : '');
    if (r.proxima_llegada) return 'Llega ' + corta(r.proxima_llegada) + (r.personas_proxima_llegada ? ' · ' + plural(r.personas_proxima_llegada, 'persona', 'personas') : '');
    return (r.motivo || 'Obligatoria').replace(/^\([a-z]\)\s*/i, '');
  }
  function tipoTxt(r) { return (r.tipo || '') + (r.cuartos_sucios > 1 ? ' · ' + r.cuartos_sucios + ' cuartos' : ''); }
  function vistaEncargado() {
    var d = S.dia, cxs = misComplejos();
    if (!cxs.length) { app.innerHTML = cabecera('hoy') + '<main id="main" class="wrap"><div class="card empty">Tu usuario no tiene complejos asignados. Pide a gerencia que los agregue.</div></main>'; return; }
    if (!d.fecha) { app.innerHTML = cabecera('hoy') + '<main id="main" class="wrap"><div class="card empty">Todavía no hay propuesta del día. Se publica a las 4:30.</div></main>'; return; }
    if (cxs.indexOf(S.cx) < 0) S.cx = cxs[0];
    var cx = S.cx, rows = d.propuestas.filter(function (r) { return r.complejo === cx; }), vig = vigentes();
    var prog = rows.filter(function (r) { return r.clasificacion !== 'diferible'; }), dif = rows.filter(function (r) { return r.clasificacion === 'diferible'; });
    var addMap = {}; agregadasDe(cx, vig).forEach(function (a) { addMap[a.unidad] = a; });
    var nAdd = dif.filter(function (r) { return addMap[r.unidad_guesty]; }).length, total = prog.length + nAdd;
    var cf = confDe(cx), ok = cf.ok && !S.reabrir[cx], edita = abierto(d.fecha), f = dp(d.fecha);
    var badge = ok ? '<span class="badge ok">Confirmado</span>' : edita ? '<span class="badge warn">Confirmar antes de 10:00</span>' : '<span class="badge off">Cerrado a las 10:00</span>';
    var list;
    if (S.tab === 'prog') {
      list = prog.map(function (r) { var k = CLS[r.clasificacion]; return '<div class="item"><span class="strip" style="background:' + k.color + '"></span><div class="mid"><div class="code"><b>' + esc(etiqueta(r)) + '</b><span>' + esc(tipoTxt(r)) + '</span></div><p class="r1">' + esc(razon(r, d.fecha)) + '</p></div><span class="tag" style="color:' + k.fg + ';background:' + k.bg + '">' + k.n + '</span></div>'; }).join('') ||
        '<p class="intro">Sin limpiezas programadas para este complejo hoy.</p>';
    } else {
      list = '<p class="intro">Ninguna tiene llegada hoy. Agrega solo las que necesites y elige el motivo.</p>' + (dif.map(function (r) {
        var a = addMap[r.unidad_guesty], u = r.unidad_guesty, abre = S.abierto === u && !a;
        var next = r.proxima_llegada ? 'Llega ' + corta(r.proxima_llegada) + (r.personas_proxima_llegada ? ' · ' + plural(r.personas_proxima_llegada, 'persona', 'personas') : '') : 'Sin llegada próxima';
        return '<div class="item col" style="border-color:' + (a ? '#1D3F9E' : '#E3E6EB') + '"><div class="top2"><div class="mid"><div class="code"><b>' + esc(etiqueta(r)) + '</b><span>' + esc(tipoTxt(r)) + '</span></div><p class="r1">' + esc(next) + '</p><p class="r2">Límite ' + esc(corta(r.fecha_limite)) + '</p></div>' +
          (a ? '<button type="button" class="btn on" data-act="quitar" data-u="' + esc(u) + '" aria-label="Quitar ' + esc(etiqueta(r)) + '"' + (edita ? '' : ' disabled') + '>Agregada</button>' : '<button type="button" class="btn" data-act="abrir" data-u="' + esc(u) + '" aria-expanded="' + abre + '"' + (edita ? '' : ' disabled') + '>Agregar</button>') + '</div>' +
          (a ? '<p class="motivo">Motivo: ' + esc(a.motivo) + '</p>' : '') +
          (abre ? '<div class="reasons"><p>¿Por qué hay que limpiarla hoy?</p><div>' + MOTIVOS.map(function (m) { return '<button type="button" class="chipbtn" data-act="motivo" data-u="' + esc(u) + '" data-m="' + esc(m) + '">' + esc(m) + '</button>'; }).join('') + '</div></div>' : '') + '</div>';
      }).join('') || '<p class="intro">No hay diferibles.</p>');
    }
    var foot = ok ? '<div class="okbox"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Confirmado · ' + plural(cf.c.total, 'limpieza', 'limpiezas') + '</div>' + (edita ? '<button type="button" class="btn link" style="display:flex;margin:8px auto 0;width:auto" data-act="editar">Editar</button>' : '') :
      (edita ? '<button type="button" class="btn primary" data-act="confirmar">Confirmar día · ' + plural(total, 'limpieza', 'limpiezas') + '</button><p>Si no confirmas, a las 10:00 queda la sugerencia.</p>' : '<p style="margin:0">Pasaron las 10:00: queda la sugerencia del motor' + (cf.c ? ' y tu última confirmación' : '') + '.</p>');
    app.innerHTML = (D.demo ? cabecera('hoy').split('<header')[0] : '') + '<div class="enc"><div class="enc-bar"><span>' + esc(S.perfil.email) + '</span><span><a href="#/plano/' + encodeURIComponent(cx) + '" class="back">Ver plano</a>' + (D.demo ? '' : ' · <button type="button" class="btn link" style="min-height:44px" data-act="salir">Salir</button>') + '</span></div>' +
      '<header class="enc-head"><div class="t"><div><p class="date">' + DOWL[f.getUTCDay()] + ' ' + esc(diaMes(d.fecha)) + '</p>' +
      (cxs.length > 1 ? '<label class="sr" for="selCx">Complejo</label><select class="field" id="selCx">' + cxs.map(function (c) { return '<option' + (c === cx ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' : '<h1>' + esc(cx) + '</h1>') + '</div>' + badge + '</div>' +
      '<div class="mini"><div><b class="num">' + prog.length + '</b><span>Programadas</span></div><div><b class="num">' + dif.length + '</b><span>Diferibles</span></div><div><b class="num">' + nAdd + '</b><span>Agregadas</span></div></div>' +
      '<div class="seg" role="tablist" aria-label="Vista"><button type="button" role="tab" aria-selected="' + (S.tab === 'prog') + '" data-act="tab" data-t="prog">Programadas · ' + prog.length + '</button><button type="button" role="tab" aria-selected="' + (S.tab === 'dif') + '" data-act="tab" data-t="dif">Diferibles · ' + (dif.length - nAdd) + '</button></div></header>' +
      '<main id="main" class="list">' + list + '</main><footer class="enc-foot">' + foot + '</footer></div>';
  }

  /* ---------- plano ---------- */
  function ubica(code) {
    var c = String(code).toUpperCase().trim(), m;
    if (/^(SOTANO|TIENDITA)/.test(c)) return null;
    if ((m = /^B SUITE #(\d+)$/.exec(c))) return { g: 'Suites', f: 'Suites', s: 'B #' + m[1], k: 'B' + m[1] };
    if ((m = /^SUITE #(\d+)$/.exec(c))) return { g: 'Suites', f: 'Suites', s: '#' + m[1], k: m[1].padStart(3, '0') };
    if ((m = /^PHA(\d)\d\d$/.exec(c))) return { g: 'Torre A', f: 'Piso ' + m[1], s: c, k: 'A9' + c.slice(3) };
    if ((m = /^([ABC])(\d+)$/.exec(c))) return { g: 'Torre ' + m[1], f: m[2].length === 3 && m[2][0] !== '0' ? 'Piso ' + m[2][0] : 'Planta baja', s: c, k: c };
    return { g: 'Otros', f: 'Otros', s: c, k: c };
  }
  function celda(label, cls, title, stale) { return '<div class="cell ' + cls + '" role="img" aria-label="' + esc(title) + '" title="' + esc(title) + '">' + esc(label) + (stale ? '<i aria-hidden="true"></i>' : '') + '</div>'; }
  function vistaPlano(cx) {
    var d = S.dia, cxs = misComplejos();
    if (cxs.indexOf(cx) < 0) { app.innerHTML = cabecera('planos') + '<main id="main" class="wrap"><a class="back" href="#/">Volver</a><div class="card empty">No tienes acceso a ese complejo.</div></main>'; return; }
    var rows = d.propuestas.filter(function (r) { return r.complejo === cx; }), vig = vigentes(), total = 0, st = { o: 0, c: 0, n: 0, d: 0, a: 0 }, stale = 0, cuerpo, resumen;
    function clsDe(r) { var a = vig[cx + '|' + r.unidad_guesty]; return r.clasificacion === 'diferible' && a && a.accion === 'agregar' ? 'a' : CLS[r.clasificacion].c; }
    function nombre(k) { return { o: 'Obligatoria', c: 'Colchón', n: 'Adelantada', d: 'Diferible', a: 'Agregada por el encargado', x: 'Sin acción' }[k]; }
    if (cx === 'El Doce') {
      var porDep = {}; rows.forEach(function (r) { if (r.departamento) porDep[r.departamento] = r; });
      var deps = d.plano.filter(function (p) { return p.complejo === cx; }).map(function (p) { return p.departamento; });
      Object.keys(porDep).forEach(function (k) { if (deps.indexOf(k) < 0) deps.push(k); });
      var G = {}; deps.forEach(function (c) { var u = ubica(c); if (u) { G[u.g] = G[u.g] || {}; (G[u.g][u.f] = G[u.g][u.f] || []).push({ code: c, u: u }); } });
      total = deps.filter(function (c) { return ubica(c); }).length;
      var orden = ['Torre A', 'Torre B', 'Torre C', 'Suites', 'Otros'].filter(function (g) { return G[g]; });
      cuerpo = '<div class="groups">' + orden.map(function (g) {
        var pisos = Object.keys(G[g]).sort(function (a, b) { var n = function (x) { return x === 'Planta baja' ? 0 : (parseInt(x.replace(/\D/g, ''), 10) || 0); }; return n(a) - n(b); }), gs = { o: 0, d: 0 }, gn = 0;
        var html = pisos.map(function (p) {
          return '<div class="floor"><p>' + esc(p) + '</p><div class="cells">' + G[g][p].sort(function (a, b) { return a.u.k.localeCompare(b.u.k, 'es', { numeric: true }); }).map(function (it) {
            var r = porDep[it.code], k = r ? clsDe(r) : 'x', old = r && (r.dias_sucia || 0) >= 2; gn++;
            if (r) { st[k]++; if (k !== 'd') gs.o++; else gs.d++; if (old) stale++; }
            return celda(it.u.s, k, it.code + ' · ' + nombre(k) + (old ? ' · sucia ' + r.dias_sucia + ' días' : ''), old);
          }).join('') + '</div></div>';
        }).join('');
        return '<section class="group" aria-label="' + esc(g) + '"><div class="gh"><h2>' + esc(g) + '</h2><span class="num">' + gs.o + ' hoy · ' + gs.d + ' dif. · ' + gn + ' deptos</span></div>' + html + '</section>';
      }).join('') + '</div>';
      resumen = 'El Doce · ' + total + ' departamentos';
    } else {
      total = rows.length;
      cuerpo = '<section class="group"><div class="gh"><h2>Unidades candidatas</h2><span class="num">' + total + '</span></div><div class="cells wide">' + rows.slice().sort(function (a, b) { return etiqueta(a).localeCompare(etiqueta(b), 'es', { numeric: true }); }).map(function (r) {
        var k = clsDe(r), old = (r.dias_sucia || 0) >= 2; st[k]++; if (old) stale++; return celda(etiqueta(r), k, etiqueta(r) + ' · ' + nombre(k) + (old ? ' · sucia ' + r.dias_sucia + ' días' : ''), old);
      }).join('') + '</div></section>';
      resumen = cx + ' · ' + plural(total, 'unidad candidata', 'unidades candidatas');
    }
    var f = dp(d.fecha), g = S.perfil.rol === 'gerencia';
    app.innerHTML = (g ? cabecera('planos') : (D.demo ? cabecera('x').split('<header')[0] : '')) + '<main id="main" class="wrap"><a class="back" href="' + (g ? '#/planos' : '#/') + '">← ' + (g ? 'Todos los planos' : 'Volver a mi lista') + '</a>' +
      '<div class="head-row"><div><p class="sub">Plano del día · ' + DOWL[f.getUTCDay()].toLowerCase() + ' ' + esc(diaMes(d.fecha)) + '</p><h1>' + esc(resumen) + '</h1></div>' +
      '<div class="plano-legend"><span><i class="sw o"></i>Obligatoria <b class="num muted">' + st.o + '</b></span><span><i class="sw c"></i>Colchón <b class="num muted">' + st.c + '</b></span><span><i class="sw n"></i>Adelantada <b class="num muted">' + st.n + '</b></span><span><i class="sw d"></i>Diferible <b class="num muted">' + st.d + '</b></span><span><i class="sw a"></i>Agregada <b class="num muted">' + st.a + '</b></span>' + (cx === 'El Doce' ? '<span><i class="sw x"></i>Sin acción (ocupada o limpia)</span>' : '') + '<span><i class="dotw"></i>Sucia 2 días o más <b class="num muted">' + stale + '</b></span></div></div>' + cuerpo +
      '<p class="foot-note">' + (cx === 'El Doce' ? 'Un cuadro = un departamento (una limpieza cubre todos sus cuartos vacíos). Sótano 2 y Tiendita no se muestran.' : 'Solo se muestran las unidades candidatas del día.') + '</p></main>';
  }
  function vistaPlanos() {
    var d = S.dia, by = grupoPor(d.propuestas, function (r) { return r.complejo; });
    app.innerHTML = cabecera('planos') + '<main id="main" class="wrap"><div class="head-row"><div><p class="sub">Planos</p><h1>Elige un complejo</h1></div></div><div class="kpis">' + Object.keys(by).sort().map(function (k) {
      var c = cuenta(by[k]); return '<a class="card kpi" style="text-decoration:none;color:inherit;min-height:44px" href="#/plano/' + encodeURIComponent(k) + '"><p class="l">' + plural(c.cand, 'candidata', 'candidatas') + '</p><p class="v" style="font-size:20px">' + esc(k) + '</p><p class="d num">' + c.obligatoria + ' obl. · ' + c.colchon + ' col. · ' + c.nivelacion + ' adel. · ' + c.diferible + ' dif.</p></a>';
    }).join('') + '</div></main>';
  }

  /* ---------- enrutado ---------- */
  function render() {
    if (!S.perfil) return;
    var h = location.hash, m = /^#\/plano\/(.+)$/.exec(h), y = render.h === h ? window.scrollY : 0; render.h = h;
    if (m) vistaPlano(decodeURIComponent(m[1]));
    else if (h === '#/planos' && S.perfil.rol === 'gerencia') vistaPlanos();
    else if (S.perfil.rol === 'gerencia') vistaGerencia(); else vistaEncargado();
    window.scrollTo(0, y);
  }
  function armarPerfilDemo() {
    var sel = S.demoSel;
    D.demoPerfil = sel === 'G' ? { email: 'demo@ejemplo.com', nombre: 'Demo gerencia', rol: 'gerencia', complejos: [] } : { email: 'demo@ejemplo.com', nombre: 'Demo encargado', rol: 'encargado', complejos: [sel.slice(2)] };
    S.cx = null;
  }
  function recargarDia() { return D.cargarDia(S.perfil).then(function (x) { S.dia = x; }); }

  function entrar() {
    var p = D.demo ? (armarPerfilDemo(), Promise.resolve(D.demoPerfil)) : D.email().then(function (e) { S.temp.email = e || S.temp.email; return e ? D.perfil() : 'login'; });
    return p.then(function (perfil) {
      if (perfil === 'login') { S.perfil = null; return vistaLogin(); }
      if (!perfil) { S.perfil = null; return vistaSinAcceso(); }
      S.perfil = perfil; return recargarDia().then(render);
    }).catch(function (e) { vistaError(e && e.message ? e.message : 'Error desconocido'); });
  }

  /* ---------- eventos ---------- */
  function guardar(p, okMsg) {
    return p.then(function () { return recargarDia(); }).then(function () { if (okMsg) toast(okMsg); render(); }).catch(function (e) {
      var m = e && (e.code === '42501' || /row-level security/i.test(e.message || '')) ? 'Ya pasaron las 10:00 o no tienes permiso para este complejo.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.';
      toast(m); render();
    });
  }
  app.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]'); if (!b || b.disabled) return;
    var a = b.getAttribute('data-act'), u = b.getAttribute('data-u'), cx = S.cx, d = S.dia;
    if (a === 'salir') { D.salir().then(function () { S.perfil = null; S.dia = null; S.loginPaso = 1; S.loginMsg = null; vistaLogin(); }); }
    else if (a === 'recargar') location.reload();
    else if (a === 'otro') { S.loginPaso = 1; S.loginMsg = null; vistaLogin(); }
    else if (a === 'reiniciar') { D.reiniciarDemo(); recargarDia().then(function () { toast('Demo reiniciada'); render(); }); }
    else if (a === 'exportar') exportar();
    else if (a === 'tab') { S.tab = b.getAttribute('data-t'); S.abierto = null; render(); }
    else if (a === 'abrir') { S.abierto = S.abierto === u ? null : u; render(); }
    else if (a === 'motivo') { S.abierto = null; guardar(D.decidir(S.perfil, { fecha: d.fecha, complejo: cx, unidad: u, accion: 'agregar', motivo: b.getAttribute('data-m') }), 'Agregada'); }
    else if (a === 'quitar') { guardar(D.decidir(S.perfil, { fecha: d.fecha, complejo: cx, unidad: u, accion: 'quitar', motivo: '' }), 'Quitada'); }
    else if (a === 'editar') { S.reabrir[cx] = true; render(); }
    else if (a === 'confirmar') {
      var rows = d.propuestas.filter(function (r) { return r.complejo === cx; }), n = rows.filter(function (r) { return r.clasificacion !== 'diferible'; }).length, vig = vigentes();
      n += rows.filter(function (r) { return r.clasificacion === 'diferible' && vig[cx + '|' + r.unidad_guesty] && vig[cx + '|' + r.unidad_guesty].accion === 'agregar'; }).length;
      S.reabrir[cx] = false; guardar(D.confirmar(S.perfil, { fecha: d.fecha, complejo: cx, total: n }), 'Día confirmado');
    }
  });
  app.addEventListener('submit', function (ev) {
    var f = ev.target.closest('form[data-form]'); if (!f) return; ev.preventDefault();
    var email = (f.elements.email.value || '').trim().toLowerCase(); S.temp.email = email;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { S.loginMsg = { t: 'err', m: 'Escribe un correo válido.' }; return vistaLogin(); }
    var btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    if (f.getAttribute('data-form') === 'enviar') {
      D.enviarCodigo(email).then(function () { S.loginPaso = 2; S.loginMsg = { t: 'info', m: 'Código enviado. Revisa tu correo (y la carpeta de spam).' }; vistaLogin(); })
        .catch(function () { S.loginMsg = { t: 'err', m: 'No se pudo enviar el código. Verifica que tu correo esté autorizado e inténtalo en un minuto.' }; S.loginPaso = 1; vistaLogin(); });
    } else {
      var tok = (f.elements.codigo.value || '').replace(/\s/g, '');
      D.verificar(email, tok).then(function () { S.loginMsg = null; return entrar(); })
        .catch(function () { S.loginMsg = { t: 'err', m: 'Código incorrecto o vencido. Pide uno nuevo.' }; vistaLogin(); });
    }
  });
  app.addEventListener('input', function (ev) { if (ev.target.id === 'buscar') { S.filtro = ev.target.value; pintaTabla(); } });
  app.addEventListener('change', function (ev) {
    if (ev.target.id === 'demoSel') { S.demoSel = ev.target.value; location.hash = '#/'; entrar(); }
    else if (ev.target.id === 'selCx') { S.cx = ev.target.value; S.abierto = null; render(); }
  });
  window.addEventListener('hashchange', render);

  /* ---------- arranque ---------- */
  app.innerHTML = '<main id="main" class="login"><p class="muted">Cargando…</p></main>';
  D.init().then(function () {
    entrar();
    if (!D.demo && D.sb) D.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN' && !S.perfil) entrar(); });   // enlace mágico
  }).catch(function (e) { vistaError(e && e.message ? e.message : 'Error de carga'); });
})();
