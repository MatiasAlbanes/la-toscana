# La Toscana SL — tienda + panel de administración

Sin dependencias: solo hace falta **Node 18 o más nuevo**.

## 1) Encender la tienda
```bash
cd pagina
node server.js        # o:  npm start
```
- Tienda: http://localhost:3000
- Panel:  http://localhost:3000/admin/

### Primer ingreso al panel
La primera vez que se enciende, el servidor crea la cuenta de la persona dueña y muestra el
usuario y una contraseña temporal en la pantalla (también quedan en `data/CREDENCIALES-INICIALES.txt`).
Al entrar, el panel pide elegir una contraseña propia y ese archivo se borra solo.

Opcional: definir usuario y contraseña desde el principio:
```bash
ADMIN_USER=santiago ADMIN_PASSWORD='una-clave-larga' node server.js
```

## 2) Qué puede hacer el panel
- **Productos y precios**: cambiar precios de todas las presentaciones y guardar con un clic.
- **Agregar producto nuevo**: nombre, descripción, categoría, foto (se achica sola) y precios.
- **Editar / ocultar / eliminar** productos.
- **Subir o bajar precios**: un porcentaje para todos, con vista previa antes de aplicar.
- **Personas con acceso** (solo la persona dueña): da y quita accesos, restablece contraseñas y ve la actividad reciente.
- **Mi cuenta**: cambiar la contraseña.

## 3) Seguridad
- Solo entran las personas que la dueña/el dueño agrega. No hay registro público.
- Contraseñas guardadas con hash `scrypt`; la sesión es una cookie `HttpOnly` + `SameSite=Strict` que vence a las 8 h.
- Se bloquea el login tras 6 intentos fallidos (15 minutos).
- Al quitar el acceso a alguien o cambiar su contraseña, su sesión deja de funcionar al instante.
- Las personas "editoras" no pueden dar ni quitar accesos (el servidor lo impide, no solo el panel).
- Las carpetas `data/` y el código del servidor no se pueden descargar desde internet.

## 4) Publicarla en internet
Necesita un servidor que ejecute Node (no sirve un hosting solo de archivos como GitHub Pages).
Opciones simples: **Render**, **Railway**, **Fly.io** o un VPS.
- Comando de inicio: `node server.js`
- Activar **HTTPS** (lo hacen solos esos servicios) y definir `TRUST_PROXY=1` si hay un proxy delante.
- **Importante:** la carpeta `data/` guarda productos, precios, fotos y usuarios. En el hosting hay que
  asociarle un **disco persistente**; si no, se pierde cada vez que se reinicia.
- Hacé copias de seguridad de `data/` de vez en cuando.

Si se abre `index.html` directo (sin servidor), la tienda funciona con los productos de `js/data.js`
y sin precios; el panel solo funciona con el servidor encendido.

## Carpetas
- `server.js`: servidor y API. · `admin/`: panel. · `js/` `css/` `assets/`: tienda.
- `data/`: se crea sola (productos, usuarios, fotos subidas, registro de actividad).
