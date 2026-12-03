# Intercambio Navidad — Cloudflare Pages + D1

## Archivos
- `index.html`: interfaz adaptable a móviles.
- `functions/api/[[path]].js`: API de Pages Functions.
- `migrations/0001_initial.sql`: tablas D1.

## Antes de publicar
1. En D1 `intercambio-navidad`, abre Console y ejecuta el contenido de `migrations/0001_initial.sql`.
2. En Pages > Settings > Variables and secrets, agrega un **secret** llamado `ADMIN_PASSWORD` con una contraseña fuerte. Configúralo para Production (y Preview solo si lo necesitas).
3. Confirma que el binding D1 se llama exactamente `DB` y apunta a `intercambio-navidad`.
4. Sube/reemplaza `index.html`, la carpeta `functions` y `migrations` en la raíz del repositorio GitHub. Cloudflare Pages desplegará automáticamente.

## Flujo de uso
1. Organizador configura evento con contraseña y clave para participantes.
2. Cada registro devuelve un enlace privado; entrégalo directamente a esa persona.
3. Organizador consulta participantes/cartas y ejecuta el sorteo.
4. Participantes abren `/?resultado=TOKEN` para ver solo su asignación.

## Notas importantes
- No uses participantes reales hasta probar con datos ficticios.
- La contraseña no va en el HTML; solo como secret `ADMIN_PASSWORD` en Cloudflare.
- Guarda los enlaces privados: la app no envía correos ni recupera enlaces perdidos.
- Esta primera entrega es una base funcional; antes de uso real conviene añadir controles de edición/eliminación, rotación/reinicio de sorteo y protección anti-abuso.
