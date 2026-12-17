# Despliegue de Mapa

## Interfaz en GitHub Pages

El workflow `.github/workflows/pages.yml` compila el paquete React/Vite de
`artifacts/mapa` y publica únicamente `artifacts/mapa/dist/public` como artefacto
de Pages. No reemplaza ni elimina archivos fuente ni recursos del repositorio,
incluidos `index.html`, `adv.html`, `README.md` y `yo.jpg` de la raíz.

El workflow configura `BASE_PATH=/` para el dominio de usuario
`https://craftplay777.github.io` y establece el `PORT` que Vite requiere.

Cuando la API de Replit tenga una URL pública HTTPS, añade esta variable del
repositorio en **Settings → Secrets and variables → Actions → Variables**:

- `VITE_MAPA_API_BASE_URL`: solo el origen de la API, por ejemplo
  `https://<host-publico-de-replit>`; no incluyas `/api`.

Esta URL es configuración pública del frontend, no un secreto. Si falta o no es
válida durante una compilación de producción, Mapa muestra un aviso y no consulta
GPS/IP ni envía datos. Nunca usa una ruta relativa `/api` contra el dominio de
GitHub Pages.

GitHub Pages debe usar **GitHub Actions** como fuente de compilación y
publicación.

## API y correo en Replit

La API Express ya está configurada como el artefacto `API Server`. Su ruta es
`POST /api/mapa/diagnostic`; el frontend solo la llama después del consentimiento.
El backend resuelve la alternativa por IP y la geocodificación inversa. Solo
envía correo mediante Resend cuando existen las dos variables requeridas.

Añade estos valores a **Replit Secrets** para el despliegue de la API; nunca los
incluyas en el frontend, en variables de GitHub ni en el repositorio:

- `RESEND_API_KEY`: la clave de API de Resend.
- `RESEND_FROM_EMAIL`: una dirección remitente de un dominio verificado en Resend.

`RESEND_FROM_EMAIL` no es una credencial de API, pero debe permanecer en la
configuración de Replit, no en el código fuente. La API también requiere
`SESSION_SECRET` para el HMAC del límite de frecuencia; esa variable ya existe
en este espacio de trabajo.

La API devuelve `emailStatus: "not_configured"` y no llama a Resend hasta que
ambos valores estén configurados. No publiques la API hasta disponer de una URL
HTTPS pública y de estas variables. Después de publicarla, configura
`VITE_MAPA_API_BASE_URL` en GitHub y vuelve a ejecutar el workflow de Pages.

La API permite CORS desde `https://craftplay777.github.io` y desde los orígenes
locales de Vite en los puertos 22147 y 5173. Las solicitudes de la vista previa
de Replit que son del mismo origen no necesitan una excepción de CORS.

## Estado pendiente

La URL pública de la API y `RESEND_API_KEY`/`RESEND_FROM_EMAIL` todavía deben
configurarse. Mientras falte la URL, el frontend publicado no solicita ubicación
ni hace llamadas a una ruta relativa. No se debe publicar la API hasta que estén
disponibles la URL y las variables de correo.
