# ENTRA · Administración MVC y colaboración musical

ENTRA conecta músicos mediante demos y hooks. Cada artista prepara un proyecto privado, publica cuando está listo y recibe propuestas musicales de otras cuentas.

## Estado actual

- **Descubrir:** carrusel horizontal con retratos de artistas, hook seleccionado, título, género, BPM y colaboración buscada. Navegación táctil, rueda y teclado; movimiento reducido cuando el navegador lo solicita.
- **Búsqueda:** título o artista, género, instrumento necesario, BPM y estado del proyecto. Los filtros se conservan al cargar páginas adicionales.
- **Proyectos:** CRUD, borradores privados, publicación y retirada; validaciones de audio, duración, hook y referencias a catálogos en servidor.
- **Instrumentales:** las publicaciones simuladas del feed usan instrumentales reales de Jamendo y muestran el crédito, la pista y su licencia. Los proyectos de artistas conservan sus propios audios.
- **Propuestas:** mensaje con muestra opcional; se puede adjuntar una toma ya hecha o abrir un estudio aparte con hook resaltado, grabación, reverb y delay. El destinatario acepta o rechaza.
- **Perfil:** biografía, nombre, instrumentos, géneros, foto y banner. Los perfiles pueden ser de artistas o discográficas; esto no concede permisos administrativos. El artista gestiona sus publicaciones y el estado actual de búsqueda.
- **Biblioteca:** accesos separados a Mis proyectos, Guardados y Colaboraciones. Una propuesta aceptada crea como máximo una colaboración, con chat privado. Al completarla se puede registrar el resultado, título de lanzamiento, enlace, audio final y discográfica acreditada.
- **Notificaciones:** solicitudes, decisiones, cambios de colaboración y moderación; buzón con contador de no leídas. Si se configura Gmail o Resend, una propuesta nueva también genera correo al destinatario.
- **Administración:** catálogos, artistas, proyectos y reportes. Ocultar/restaurar publicaciones con motivo, sin borrar sus datos; la visibilidad se respeta en feed, perfiles, audio público y nuevas propuestas.

Aceptar una propuesta no mezcla pistas ni transfiere la autoría del proyecto. El avance musical del proyecto se sigue editando desde su ficha. Los audios enviados son tomas separadas: se recomienda grabar con audífonos.

## Tecnologías y MVC

Node.js 24, TypeScript, Express, HTML/CSS y JavaScript del navegador; Supabase Auth y PostgreSQL.

- `src/models/`: validación y acceso a datos. `project.ts`, `catalog.ts`, `user.ts`, `admin.ts`, `feed.ts`, `proposal.ts` y `community.ts`.
- `src/controllers/`: rutas HTTP, formularios, sesión, CSRF y respuestas. Los controladores delegan reglas y persistencia a los modelos.
- `src/views/`: HTML escapado, formularios, perfiles, biblioteca y administración.
- `src/client/`: audio/hook, carrusel, grabador, catálogo dependiente y contador de avisos.
- `public/`: estilos, tipografías, logo y recursos gráficos.
- `supabase/migrations/`: cambios de estructura y reglas PostgreSQL.
- `tests/`: pruebas de validación, permisos, formularios y contratos HTTP.

`src/server.ts` construye y exporta Express. Los controladores privados requieren una sesión de aplicación y los cambios comprueban el token CSRF. Las claves administrativas solo se usan en servidor.

## Ejecutar localmente

Requisitos: Node.js 24.16 o compatible con la versión indicada en `package.json`, npm y un proyecto Supabase.

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Completar en `.env`:

```dotenv
PORT=3000
SUPABASE_URL=https://TU_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=TU_CLAVE_PUBLICABLE
SUPABASE_SERVICE_ROLE_KEY=TU_CLAVE_SECRETA
JAMENDO_CLIENT_ID=TU_CLIENT_ID_DE_JAMENDO
```

`JAMENDO_CLIENT_ID` solo hace falta para cargar instrumentales de Jamendo en las publicaciones simuladas del feed; si falta, el feed conserva el audio de muestra. No subir `.env` ni credenciales a Git. En Vercel usar los mismos nombres de variables y marcar la clave administrativa como Secret.

Aplicar en SQL Editor, por orden:

1. `20261028_music_catalogs.sql`
2. `20261028_artist_profiles.sql`
3. `20261117_feed_publication.sql`
4. `20261118_audio_proposals.sql`
5. `20261118_artist_community.sql`
6. `20261201_collaboration_features.sql`
7. `20261202_artist_profile_media.sql`
8. `20261203_audio_storage_releases.sql`

La migración crea el bucket privado `entra-audio`, amplía los resultados compartibles y añade perfiles de discográfica. Después de aplicarla, corre una vez `node scripts/migrate-audio-to-storage.mjs` con las credenciales del `.env` para copiar los audios antiguos desde `bytea` a Storage. El proceso borra el binario de la fila solo después de confirmar la subida y la actualización; se puede volver a ejecutar si una tanda queda pendiente.

La migración histórica `20261028_admin_assignments.sql` conserva soporte de reasignaciones antiguas; la administración actual edita contenido sin transferirlo automáticamente.

## Datos y permisos

- `auth.users`: cuentas administradas por Supabase Auth.
- `profiles`: identidad pública, rol, tipo de perfil (artista o discográfica), biografía, preferencias musicales y rutas de foto/banner opcionales. Las imágenes públicas se guardan en `entra-artist-media`; solo el servidor autenticado puede subirlas o quitarlas.
- `app_sessions`: sesión de aplicación, hash del identificador, CSRF y caducidad.
- `projects`: ficha, catálogos, ruta privada del MP3, hook, publicación y moderación. `audio_bytes` se conserva temporalmente para lecturas antiguas durante la migración.
- `entra_catalog_items`: géneros, instrumentos y colaboraciones; `parent_id` vincula colaboración e instrumento.
- `entra_proposals`: mensaje, ruta privada de muestra opcional, destinatario y decisión.
- `entra_collaborations`: vínculo único con propuesta aceptada, participantes, estado y material final que puede compartirse.
- `entra_saved_projects`: publicaciones guardadas por usuario.
- `entra_notifications`: avisos por destinatario y fecha de lectura.
- `entra_reports`: reporte, resolución y administrador responsable.

Los roles del producto son artista (`user`) y administrador (`superadmin`). El registro nunca concede administración. Las tablas nuevas tienen RLS activada y acceso reservado al servidor; los modelos limitan lectura y escritura al usuario o participante correspondiente. Las funciones administrativas vuelven a verificar el rol en PostgreSQL. Los datos públicos del perfil no incluyen correos, contraseñas ni sesiones.

La moderación conserva el proyecto y notifica el motivo. El autor puede editarlo, pero únicamente administración puede restaurar la visibilidad. Los borradores y las publicaciones ocultas no aparecen en perfiles públicos ni en resultados. Una colaboración ya aceptada conserva su propuesta privada para sus participantes.

## Subir música y colaborar

**Publicar un beat:** Nuevo proyecto → seleccionar MP3 → elegir hook → Guardar borrador → Publicar. La subida usa un ticket firmado y va directamente a `entra-audio`, con límite de 10 MB. PostgreSQL guarda la ruta, nombre y duración.

**Proponer una colaboración:** Colaborar → escuchar el hook → abrir el estudio o adjuntar una toma → describir el aporte → enviar. El estudio tiene reverb y delay de monitorización y exporta una toma WAV; también se acepta WAV/MP3 externo. El audio va a Storage directamente, y el servidor vuelve a comprobar peso (10 MB), formato, duración (hasta 60 segundos), dueño y mensaje. El micrófono requiere HTTPS o localhost y permiso del usuario.

**Compartir el resultado:** En Biblioteca → Colaboraciones → marcar completada → contar qué ocurrió. Opcionalmente añade título de lanzamiento, enlace, audio final y discográfica intermediaria. Marca “Mostrar el resultado en mi perfil” para compartir esa ficha.

**Correo de propuestas (opcional):** puedes usar Gmail SMTP añadiendo `GMAIL_USER` y `GMAIL_APP_PASSWORD` en Vercel y en `.env` local. `GMAIL_APP_PASSWORD` debe ser una contraseña de aplicación creada en la cuenta de Google con verificación en dos pasos; nunca uses la contraseña normal. Gmail tiene prioridad si están presentes ambas variables. Como alternativa puedes configurar `RESEND_API_KEY` y `NOTIFICATION_FROM_EMAIL` para Resend. Si no se configura proveedor de correo, ENTRA conserva las notificaciones internas y no intenta enviar correo. Gmail está pensado para uso personal y puede bloquear automatizaciones; respeta sus límites de envío.

La organización MVC, el adaptador de Storage, el adaptador de correo y las convenciones BEM están descritos en `docs/arquitectura-y-estandares.md`.

El feed usa paginación por fecha/ID y no descarga los bytes de audio en la lista. La reproducción carga cada demo cuando corresponde y reproduce solo el hook. Una solicitud a un proyecto propio, retirado u oculto se rechaza; el destinatario se determina en servidor.

## Cuenta y ejemplos para demostración

La cuenta existente `Abelramos` tiene rol `superadmin`, configurado en Supabase a petición del titular; no está codificado en el frontend. El inicio de sesión admite diferencias de mayúsculas/minúsculas en el nombre. Su perfil incluye dos publicaciones de demostración, un borrador y accesos a toda su actividad.

Se prepararon ejemplos identificados como **Demo ENTRA** o **[Ejemplo ENTRA]**: guardados, propuestas pendiente/aceptada/rechazada, colaboración activa/completada, avisos y un reporte resuelto con ocultación/restauración reversible. Los proyectos y las cuentas anteriores se conservan.

Los diez usuarios `entra.demo.` son ficticios y tienen dos publicaciones cada uno. El feed sustituye de forma temporal el audio de esas publicaciones por instrumentales Jamendo, con créditos y licencia; no modifica los proyectos ni sus audios guardados. Sus retratos fueron generados con imagegen. El atlas está en `public/art/entra-artists-atlas.png` y su asignación en `src/views/artist-art.ts`. Las cuentas reales mantienen su inicial y el recurso gráfico de ENTRA; no se les atribuyen rostros inventados.

Para repetir únicamente la carga original de artistas/publicaciones se requiere FFmpeg:

```powershell
node scripts/seed-demo.mjs --dry-run
node scripts/seed-demo.mjs --env-file .env --project-ref TU_PROJECT_REF --ffmpeg-path ffmpeg
```

El script comprueba el destino y evita sustituir cuentas reales. Guarda contraseñas aleatorias en `.demo-data/credentials.private.json`, excluido de Git. No publicar ese archivo. Los ejemplos de actividad de Abel se cargaron con un script local privado y no se ejecutan al arrancar ni al desplegar.

## Verificación

```powershell
npm run typecheck
npm run test:local
```

Las pruebas locales usan modelos sustitutos y no modifican la base real. Cubren validaciones, sesión, CSRF, catálogos relacionados, alcance por usuario, perfiles, búsqueda, publicación, propuestas, audio privado, biblioteca y moderación. `npm test` también incluye pruebas de integración que pueden crear datos temporales; usar una base de prueba.

Las migraciones se verificaron además en PostgreSQL aislado: repetición, permisos, destinatarios, publicaciones privadas, colaboración única, notificaciones, cierre y moderación reversible, incluso con catálogos desactivados. Se revisó el navegador en escritorio y a 390 × 844. Una grabación real requiere comprobar el permiso y el dispositivo físico del usuario.

## Despliegue

Sitio: https://entra-admin-mvc-i5c1.vercel.app

Repositorio: https://github.com/AbelRamos16/ENTRA-Admin-MVC

Vercel usa Express, raíz del repositorio y Node 24. `vercel.json` incluye los scripts del cliente e instala las dependencias de compilación. Las migraciones deben aplicarse antes de desplegar una versión que las requiere. La rama de producción es `main`. También se conserva `render.yaml` como alternativa de servidor.

## Identidad visual

Black Pearl `#04141E`, Turquoise Sea `#64DBE8` y Flush Orange `#FF6D04`. Las transiciones respetan movimiento reducido, los estados tienen etiquetas y los controles conservan foco visible. Prompt de los retratos: atlas fotográfico 5 × 2, diez músicos adultos ficticios distintos, sin textos ni logos, fondo Black Pearl y luces turquesa/naranja.

## Integrantes

Abel Ramos y Julián Pacheco · Grupo 9 · ISWZ 3101 · NRC 5489.
