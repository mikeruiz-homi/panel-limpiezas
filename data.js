/* Capa de datos: Supabase (producción) o demo-data.json (sin configuración). */
(function () {
  'use strict';
  var SB_SRC = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
  var SB_SRI = 'sha384-GFr3yTh5lJznCbZfpTtXnwboFsxqtTQoeTZCRHhE0579KrRmlCzen5AA8ohaB5ug';
  var cfg = window.PANEL_CONFIG || {};
  var configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.SUPABASE_URL || '') && !/TU-PROYECTO/i.test(cfg.SUPABASE_URL) &&
    !!cfg.SUPABASE_ANON_KEY && !/TU-ANON/i.test(cfg.SUPABASE_ANON_KEY);
  var demoForzado = /[?&]demo=1/.test(location.search);
  var D = { demo: !configured || demoForzado, sb: null, demoData: null, demoPerfil: null };
  var LS = 'panel_limpiezas_demo_v1';

  function lsGet() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return D._mem || {}; } }
  function lsSet(o) { D._mem = o; try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) { /* sin almacenamiento: queda en memoria */ } }

  function cargarScript(src, sri) {
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = src; s.integrity = sri; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = function () { no(new Error('No se pudo cargar supabase-js')); }; document.head.appendChild(s);
    });
  }

  D.init = function () {
    if (D.demo) {
      return fetch('demo-data.json', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('Falta web/demo-data.json. Genera con: python3 -I scripts/panel_sync.py --demo');
        return r.json();
      }).then(function (j) { D.demoData = j; });
    }
    return cargarScript(SB_SRC, SB_SRI).then(function () {
      D.sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    });
  };

  /* ---- sesión ---- */
  D.email = function () {
    if (D.demo) return Promise.resolve('demo@ejemplo.com');
    return D.sb.auth.getSession().then(function (r) { return r.data && r.data.session ? r.data.session.user.email : null; });
  };
  D.enviarCodigo = function (email) {
    return D.sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } })
      .then(function (r) { if (r.error) throw r.error; });
  };
  D.verificar = function (email, token) {
    return D.sb.auth.verifyOtp({ email: email, token: token, type: 'email' }).then(function (r) { if (r.error) throw r.error; });
  };
  D.salir = function () { return D.demo ? Promise.resolve() : D.sb.auth.signOut(); };

  /* ---- perfil ---- */
  D.perfil = function () {
    if (D.demo) return Promise.resolve(D.demoPerfil);
    return D.email().then(function (e) {
      if (!e) return null;
      return D.sb.from('usuarios_aprobados').select('email,nombre,rol,complejos,activo').eq('email', e.toLowerCase()).maybeSingle()
        .then(function (r) { if (r.error) throw r.error; return r.data && r.data.activo ? r.data : null; });
    });
  };

  /* ---- lectura del día ---- */
  function todos(q) { return q.then(function (r) { if (r.error) throw r.error; return r.data || []; }); }

  D.cargarDia = function (perfil) {
    if (D.demo) {
      var d = D.demoData, st = lsGet(), vis = function (c) { return perfil.rol === 'gerencia' || perfil.complejos.indexOf(c) >= 0; };
      return Promise.resolve({
        fecha: d.fecha, corrida: d.corrida,
        propuestas: d.propuestas.filter(function (r) { return vis(r.complejo); }),
        proyeccion: d.proyeccion.filter(function (r) { return perfil.rol === 'gerencia' || (r.complejo !== '(total)' && vis(r.complejo)); }),
        plano: d.plano_unidades.filter(function (r) { return vis(r.complejo); }),
        decisiones: (st.decisiones || []).filter(function (r) { return r.fecha === d.fecha && vis(r.complejo); }),
        confirmaciones: (st.confirmaciones || []).filter(function (r) { return r.fecha === d.fecha && vis(r.complejo); })
      });
    }
    var sb = D.sb;
    return todos(sb.from('propuestas').select('fecha,corrida').order('fecha', { ascending: false }).order('corrida', { ascending: false }).limit(1)).then(function (l) {
      if (!l.length) return { fecha: null, corrida: null, propuestas: [], proyeccion: [], plano: [], decisiones: [], confirmaciones: [] };
      var f = l[0].fecha, c = l[0].corrida;
      return Promise.all([
        todos(sb.from('propuestas').select('*').eq('fecha', f).eq('corrida', c).order('complejo').limit(5000)),
        todos(sb.from('proyeccion').select('*').order('fecha_base', { ascending: false }).order('dia').limit(5000)),
        todos(sb.from('plano_unidades').select('*').limit(5000)),
        todos(sb.from('decisiones').select('*').eq('fecha', f).order('ts').limit(5000)),
        todos(sb.from('confirmaciones').select('*').eq('fecha', f).order('ts').limit(5000))
      ]).then(function (a) {
        var fb = a[1].length ? a[1][0].fecha_base : null;
        return { fecha: f, corrida: c, propuestas: a[0], proyeccion: a[1].filter(function (r) { return r.fecha_base === fb; }), plano: a[2], decisiones: a[3], confirmaciones: a[4] };
      });
    });
  };

  /* ---- escritura (solo inserción) ---- */
  D.decidir = function (perfil, fila) {   // fila: {fecha, complejo, unidad, accion, motivo}
    if (D.demo) {
      var st = lsGet(); st.decisiones = (st.decisiones || []).concat([Object.assign({}, fila, { email: perfil.email, ts: new Date().toISOString() })]); lsSet(st); return Promise.resolve();
    }
    return D.sb.from('decisiones').insert(fila).then(function (r) { if (r.error) throw r.error; });
  };
  D.confirmar = function (perfil, fila) {   // fila: {fecha, complejo, total}
    if (D.demo) {
      var st = lsGet(); st.confirmaciones = (st.confirmaciones || []).concat([Object.assign({}, fila, { email: perfil.email, ts: new Date().toISOString() })]); lsSet(st); return Promise.resolve();
    }
    return D.sb.from('confirmaciones').insert(fila).then(function (r) { if (r.error) throw r.error; });
  };
  D.reiniciarDemo = function () { lsSet({}); };

  window.Data = D;
})();
