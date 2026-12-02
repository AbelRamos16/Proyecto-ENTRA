# ENTRA: arquitectura y convenciones

## Responsabilidades

- **MVC:** `src/controllers/` convierte solicitudes HTTP en acciones; `src/models/` aplica reglas y consulta Supabase; `src/views/` produce HTML escapado. Los módulos del navegador en `src/client/` mejoran interacción sin sustituir validaciones del servidor.
- **Estados explícitos:** proyecto (`draft`/`published`), búsqueda (`searching`/`open`/`closed`) y colaboración (`active`/`completed`/`cancelled`) son estados distintos. Las RPC y restricciones de PostgreSQL protegen las transiciones sensibles.
- **Adaptadores:** `AudioStorage` es la frontera entre ENTRA y Supabase Storage. `ProposalNotifier` permite cambiar el proveedor de correo sin acoplar el flujo de propuestas a Resend; si no hay credenciales de correo, el flujo principal continúa.
- **Validación en servidor:** formatos, límites, autorización, propiedad del audio, enlaces y roles se comprueban antes de guardar. La interfaz ofrece feedback, pero no es la autoridad.

## Archivos grandes y Storage

Los nuevos audios viven en el bucket privado `entra-audio`. El servidor entrega tickets de subida firmados con una ruta que contiene el dueño y el tipo (`projects/`, `proposals/` o `releases/`). El navegador sube el archivo directamente a Storage; la aplicación comprueba el contenido real y guarda en PostgreSQL la ruta y metadatos, nunca el binario nuevo. La migración `20261203_audio_storage_releases.sql` conserva la lectura de registros antiguos `bytea` mientras se ejecuta el backfill.

## BEM y UI

Los bloques y elementos se nombran `bloque__elemento`; las variantes, `bloque--modificador`. El estudio nuevo usa `studio-room__...` y `studio-room__...--...`. El diseño reutiliza los tokens Black Pearl, Turquoise Sea y Flush Orange, incluye foco visible, controles de al menos 44 px cuando son interactivos y respeta `prefers-reduced-motion`. Al tocar estilos existentes, conservar nombres públicos hasta actualizar juntos las vistas, scripts y CSS que los consumen.

## Colaboración y resultados

La propuesta aceptada abre chat privado y una colaboración activa. Al cerrarla, los participantes registran qué ocurrió. Si la comparten, pueden incluir título de lanzamiento, enlace, audio final y crédito de discográfica. Las discográficas son un tipo de perfil público; `account_type` no concede permisos administrativos.

## Ramas de trabajo

Cada integrante conserva una rama funcional corta desde `main`; commits pequeños permiten revisar avances progresivos. Evitar editar el mismo módulo a la vez: coordinar los archivos compartidos (`server.ts`, migraciones, layout y modelos de dominio) antes de tocarlos. Integrar mediante PR y resolver el orden de migraciones antes de desplegar.
