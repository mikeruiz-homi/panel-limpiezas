# Panel de Limpiezas, Fase A

Página propia donde los encargados ven y confirman la lista de limpiezas del día y gerencia ve todo.
Supabase da el login por correo y la base de datos; GitHub Pages sirve la página estática. El motor
sigue corriendo en tu Mac y solo sube resultados. La Fase A no toca MaintainX.

```
Mac (4:30 y 12:00)                Supabase                          Navegador
limpiezas_propuesta.py  ──CSV──►  panel_sync.py ──service key──►   tablas (RLS)  ◄──anon key + sesión──  web/ (GitHub Pages)
```

Estructura: `supabase/schema.sql`, `web/` (sitio sin build), `diseno/` (prototipos aprobados), `../scripts/panel_sync.py`.

## Seguridad en una mirada
- El repositorio es público: **no lleva datos ni llaves secretas**. `web/config.js` solo tiene la URL y la anon key (públicas por diseño; las protege RLS).
- La **service_role key** solo vive en `.env` de tu Mac. Nunca en `web/`, nunca en git.
- `web/demo-data.json` contiene datos reales (unidades, llegadas). Está en `panel_limpiezas/.gitignore`: **no lo subas**. Para publicar, el repositorio nuevo debe contener solo lo de `web/` sin ese archivo.
- Login: solo correos de la tabla `usuarios_aprobados` (Auth Hook "Before User Created") y RLS en todas las tablas. Nadie puede borrar ni editar `decisiones` ni `confirmaciones`.

## 1. Crear el proyecto de Supabase
1. Entra a supabase.com, crea cuenta (o inicia sesión) y pulsa **New project**.
2. Nombre p. ej. `panel-limpiezas`, región cercana (us-east o México si aparece), contraseña de base de datos fuerte (guárdala en tu gestor; no se usa en el panel).
3. Espera a que termine de crearse (1 a 2 minutos).

## 2. Correr `schema.sql`
1. Menú **SQL Editor** › **New query**.
2. Pega todo `supabase/schema.sql` y pulsa **Run**. Se puede volver a correr sin problema.
3. Verifica en **Table Editor** que existen: `usuarios_aprobados`, `propuestas`, `proyeccion`, `plano_unidades`, `decisiones`, `confirmaciones`, todas con RLS activo (candado verde).

## 3. Configurar Auth
1. **Authentication › Providers › Email**: déjalo activo, con *Enable email signup* activo (el hook del punto 2 es el filtro). No necesitas contraseñas: la página solo usa código o enlace.
2. **Authentication › Hooks › Before User Created**: elige **Postgres function** y selecciona `public.hook_solo_aprobados`. Con esto Supabase rechaza crear usuarios de correos que no estén aprobados y activos.
   - Alternativa más estricta (opcional, además del hook): en **Providers › Email** desactiva *Allow new users to sign up* y da de alta cada usuario con **Authentication › Users › Add user › Send invitation**. El login ya no crea cuentas; la página usa `shouldCreateUser: true`, así que con esta alternativa cambia ese valor a `false` en `web/data.js`.
3. **Authentication › URL Configuration**: *Site URL* = la URL de tu GitHub Pages (paso 7), p. ej. `https://TU-USUARIO.github.io/panel-limpiezas/`. En *Redirect URLs* agrega la misma. Para pruebas locales agrega también `http://127.0.0.1:8000`.
4. **Authentication › Email Templates**. Hay que editar **dos**: *Magic Link* (usuarios existentes) y *Confirm signup* (primer ingreso). Pon en ambos Asunto `Tu código para entrar a Limpiezas` y cuerpo:
   ```html
   <h2>Panel de Limpiezas</h2>
   <p>Tu código de acceso es:</p>
   <p style="font-size:28px;font-weight:600;letter-spacing:4px">{{ .Token }}</p>
   <p>También puedes entrar con este enlace: <a href="{{ .ConfirmationURL }}">Entrar al panel</a></p>
   <p>Si no lo pediste, ignora este correo. El código vence en una hora.</p>
   ```
5. (Recomendado) **Authentication › Rate Limits**: deja los límites por defecto. El correo integrado de Supabase tiene tope bajo de envíos por hora; si se queda corto, configura SMTP propio en **Settings › SMTP**.

## 4. Llaves y `.env`
En **Project Settings › API** copia:
| Dónde va | Nombre exacto | Valor |
|---|---|---|
| `.env` en la raíz del proyecto (Mac) | `SUPABASE_URL` | Project URL (`https://xxxx.supabase.co`) |
| `.env` (Mac) | `SUPABASE_SERVICE_ROLE_KEY` | clave `service_role` (SECRETA) |
| `web/config.js` (público) | `SUPABASE_URL` | la misma Project URL |
| `web/config.js` (público) | `SUPABASE_ANON_KEY` | clave `anon` / publishable |

Línea de ejemplo para `.env` (sin comillas; no la pegues en el chat ni en git):
```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<la service_role>
```
Mientras `web/config.js` tenga los valores de ejemplo (`TU-PROYECTO`), la página corre en modo demo.

## 5. Dar de alta correos
En **SQL Editor** (el correo va en minúsculas; los complejos con el nombre exacto de la propuesta, p. ej. `El Doce`, `Villa Maria Teresa`, `Hacienda Santa Barbara`):
```sql
insert into usuarios_aprobados (email, nombre, rol, complejos) values
  ('gerente@tuempresa.com',  'Gerencia',          'gerencia',  '{}'),
  ('ana@correo.com',         'Ana, El Doce',      'encargado', array['El Doce']),
  ('luis@correo.com',        'Luis, Reforma y Balsas', 'encargado', array['Suites Reforma','Balsas']);
```
Baja: `update usuarios_aprobados set activo = false where email = 'ana@correo.com';` (pierde acceso a datos de inmediato). Cambiar complejos: `update usuarios_aprobados set complejos = array['El Doce'] where email = '...';`

El encargado edita hasta las 10:00 hora de Ciudad de México del día de la propuesta (lo exige también la base de datos); gerencia puede siempre.

## 6. Subir datos desde la Mac
```
python3 -I scripts/limpiezas_propuesta.py 2026-11-25     # genera propuesta y proyección en datos/
python3 -I scripts/panel_sync.py --dry                    # ver qué subiría (sin red)
python3 -I scripts/panel_sync.py                          # sube (upsert) la propuesta más reciente
python3 -I scripts/panel_sync.py 2026-11-25 --corrida 12:00
python3 -I scripts/panel_sync.py --demo                   # regenera web/demo-data.json
```
`limpiezas_propuesta.py` ahora también escribe `datos/limpiezas_proyeccion_<FECHA>.csv` (7 días, por complejo y total).
Probar localmente: `cd panel_limpiezas/web && python3 -m http.server 8000` y abre `http://127.0.0.1:8000`.

## 7. Publicar en GitHub Pages
1. Crea cuenta en github.com si no tienes y un **repositorio nuevo público**, p. ej. `panel-limpiezas`.
2. Sube **solo el contenido de `panel_limpiezas/web/`** a la raíz del repositorio, **sin `demo-data.json`** (y edita `config.js` con tus dos valores públicos). Nada de `.env`, `datos/` ni `scripts/`.
3. **Settings › Pages › Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, carpeta `/ (root)`. Guarda.
4. Espera 1 a 2 minutos; la URL aparece arriba. Ponla en Supabase (paso 3.3) como Site URL.
(Si prefieres subir todo `panel_limpiezas/` y elegir la carpeta `web/`, Pages solo permite `/` o `/docs`; por eso se recomienda un repositorio con el contenido de `web/` en la raíz.)

## 8. Programar `panel_sync.py` a las 4:30 y 12:00 (launchd)
El motor debe correr antes del sync. Archivo de ejemplo `~/Library/LaunchAgents/com.limpiezas.panel-sync.plist` (**no está instalado**; ajusta la ruta y el comando que genera la propuesta):
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.limpiezas.panel-sync</string>
  <key>ProgramArguments</key><array>
    <string>/bin/zsh</string><string>-lc</string>
    <string>cd /Users/mr/Compartida/Macs/PL_Guesty &amp;&amp; D=$(date +%F) &amp;&amp; python3 -I scripts/limpiezas_propuesta.py $D &amp;&amp; python3 -I scripts/panel_sync.py $D</string>
  </array>
  <key>StartCalendarInterval</key><array>
    <dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>30</integer></dict>
    <dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
  </array>
  <key>StandardOutPath</key><string>/tmp/panel-sync.log</string>
  <key>StandardErrorPath</key><string>/tmp/panel-sync.err</string>
</dict></plist>
```
Para instalarlo cuando quieras: `launchctl load ~/Library/LaunchAgents/com.limpiezas.panel-sync.plist` (y `launchctl unload ...` para quitarlo). El Mac debe estar encendido y con sesión a esas horas; si estaba dormido, launchd corre la tarea al despertar.

## Pendientes conocidos / Fase C
- La creación de órdenes en MaintainX (Fase C) correrá en la Mac y leerá `decisiones` y `confirmaciones` con la service key.
- Sin Supabase real no se pudo probar el login ni las políticas RLS; revisa el paso 3 y prueba con un correo aprobado y uno no aprobado.
