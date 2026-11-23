# La Toscana SL — tienda + panel de administración

Funciona gratis en **Cloudflare Workers**: la tienda, el panel, los datos (base D1) y las fotos (KV).
No hay servidor que mantener.

Los pedidos no se pagan en la página: el cliente arma el pedido y se envía por **WhatsApp**.

## Direcciones
- Tienda: `https://la-toscana.<tu-cuenta>.workers.dev` (o el dominio propio)
- Panel:  `/admin/`

## Qué puede hacer el panel
- **Productos y precios**: cambiar precios de todas las presentaciones y guardar con un clic.
- **Agregar producto nuevo**: nombre, descripción, categoría, foto (se achica sola) y precios.
- **Editar / ocultar / eliminar** productos.
- **Subir o bajar precios**: un porcentaje para todos, con vista previa antes de aplicar.
- **Personas con acceso** (solo la persona dueña): da y quita accesos, restablece contraseñas y ve la actividad.
- **Mi cuenta**: cambiar la contraseña.

## Carpetas
- `public/`: la tienda (`index.html`, `css/`, `js/`, `assets/`) y el panel (`admin/`).
- `public/js/data.js`: WhatsApp, redes, presentaciones, preguntas frecuentes y productos iniciales.
- `src/worker.js`: la API del panel y las fotos.
- `wrangler.jsonc`: configuración de Cloudflare.

## Probar en la compu
```bash
npm install
echo "ADMIN_PASSWORD=una-clave-de-prueba" > .dev.vars
npm run dev            # → http://localhost:8787  (panel: /admin/)
```

## Publicar cambios
```bash
npx wrangler deploy
```
Si el repositorio está conectado a Cloudflare (Workers Builds), alcanza con `git push`.
Los productos, precios y fotos cargados desde el panel **no se borran** al publicar.

## Primer ingreso
Usuario: el de `ADMIN_USER` en `wrangler.jsonc`. Contraseña: el secreto `ADMIN_PASSWORD`
(`npx wrangler secret put ADMIN_PASSWORD`). Al entrar, el panel pide elegir una contraseña propia.

## Si la persona dueña olvida su contraseña
```bash
npx wrangler secret put ADMIN_PASSWORD          # una contraseña temporal nueva
npx wrangler d1 execute la-toscana --remote --command "DELETE FROM kv WHERE k='users'"
```
Se vuelve a crear la cuenta dueña con esa contraseña temporal (las demás personas hay que agregarlas de nuevo).

## Copia de seguridad
```bash
npx wrangler d1 export la-toscana --remote --output respaldo.sql
```
Además, D1 guarda automáticamente el historial de los últimos días ("Time Travel": 7 días en el plan gratis).

## Seguridad
- Solo entran las personas que agrega la persona dueña. No hay registro público.
- Contraseñas con hash PBKDF2 y sesión en cookie `HttpOnly` + `SameSite=Strict` que vence a las 8 h.
- Bloqueo del login tras 6 intentos fallidos (15 minutos).
- Al quitar el acceso a alguien o cambiar su contraseña, su sesión deja de funcionar al instante.
