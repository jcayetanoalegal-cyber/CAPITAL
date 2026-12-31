# CAPITAL · Fase 1

Aplicación web progresiva (PWA) de finanzas personales. Español, PEN/USD, zona America/Lima.
Sin servidor, sin dependencias, sin paso de compilación: HTML + CSS + JavaScript (módulos ES).
Los datos se guardan **solo en el dispositivo** (IndexedDB, con copia en localStorage).

## Estructura

```
index.html              Página de la app (PWA)
manifest.webmanifest    Instalación en pantalla de inicio
sw.js                   Service worker: funcionamiento sin conexión
css/tokens.css          Identidad visual: colores, tamaños, radios y sombras (claro y oscuro)
css/styles.css          Componentes; solo usa las variables de tokens.css
icons/                  Iconos (iPhone y Android/Windows)
js/money.js             Aritmética exacta en céntimos y tipos de cambio x1e6 (BigInt)
js/dates.js             Fechas ISO en America/Lima
js/seed.js              Configuración inicial editable (cuentas, tarjetas, presupuesto, fondos, obligaciones)
js/ledger.js            Libro mayor: saldos, patrimonio, resultados, fondos, obligaciones, tarjetas
js/calendar.js          Régimen de trabajo y descanso, ciudad por día, eventos, superposiciones, exportación ICS
js/budget.js            Presupuesto por días efectivos y proyección de flujo de caja
js/store.js             Persistencia, validación, respaldo y restauración
js/export.js            CSV (separador ; con BOM, compatible con Excel en Windows)
js/ui.js, js/app.js     Interfaz, navegación, tema, PIN
js/views/*.js           Inicio, Movimientos, Planificación, Patrimonio, Más, Registro rápido
tests/                  Pruebas de aceptación (Node) y prueba de interfaz (Playwright)
```

## Probar en tu computadora (Windows)

Hace falta servir los archivos por HTTP (abrir `index.html` con doble clic no funciona con módulos):

```
cd capital
python -m http.server 8080
```

y abre `http://localhost:8080`. Pruebas contables: `node --test tests/acceptance.test.mjs`.

## Publicar gratis para instalar en el iPhone

La app necesita una dirección **HTTPS** propia para instalarse y funcionar sin conexión. Opciones sin costo
(todas requieren crear una cuenta gratuita; hazlo tú, CAPITAL no envía datos a ninguna de ellas: solo alojan los archivos de la app).

**Opción A · Netlify Drop (la más simple, sin Git)**
1. Entra en https://app.netlify.com/drop e inicia sesión.
2. Arrastra la carpeta `capital` completa.
3. Netlify te da una dirección `https://<nombre>.netlify.app`. Puedes cambiar el nombre en *Site settings*.
4. Para actualizar, vuelve a arrastrar la carpeta en *Deploys*.

**Opción B · Cloudflare Pages** (Workers & Pages › Create › Pages › *Upload assets*, sube la carpeta).

**Opción C · GitHub Pages**
1. Crea un repositorio **privado o público** y sube el contenido de `capital`.
2. *Settings › Pages › Deploy from a branch › main / root*.
3. Dirección: `https://<usuario>.github.io/<repo>/`. (En cuentas gratuitas, Pages requiere repositorio público; el código no debe contener datos personales: los reales se escriben en la app y las pruebas usan cifras ficticias.)

### Instalar en el iPhone
1. Abre la dirección en **Safari**.
2. Compartir › **Añadir a pantalla de inicio**.
3. Abre siempre CAPITAL desde ese icono. Los datos de la app instalada son independientes de los de Safari.

### En Windows
Abre la dirección en Edge o Chrome › menú › *Instalar CAPITAL*. Los datos de Windows y del iPhone son
independientes hasta la fase 2 (sincronización). Para pasar datos: Más › Copia de seguridad en un equipo y
Más › Restaurar en el otro.

## Copias de seguridad
- Más › **Copia de seguridad completa (JSON)**: todo (cuentas, movimientos, fondos, configuración).
- Más › Restaurar: desde archivo o pegando el texto.
- Movimientos › **CSV** (mes) o Más › Exportar todos los movimientos.
- Planificación › Calendario › **.ics** para Calendario de Apple (con aviso 2 días antes).

iOS puede borrar datos de sitios web no usados durante semanas; las apps añadidas a la pantalla de inicio
están exentas en la práctica, pero exporta una copia JSON con regularidad (por ejemplo, cada semana a iCloud Drive).

## Modelo contable (resumen)
- Cada movimiento se descompone en líneas por cuenta y moneda. Saldo positivo = activo; negativo = pasivo.
- Gasto: reduce una cuenta o aumenta la deuda de una tarjeta. Ingreso: aumenta una cuenta.
- Transferencia (incluye retiros de efectivo, pagos de tarjeta, aportes a inversiones, préstamos recibidos y amortizaciones): no es gasto ni ingreso.
- Cambio de moneda: sale una moneda y entra otra; guarda el tipo de cambio efectivo; la comisión identificable es el único gasto.
- Saldos y deudas de apertura viven en la cuenta/tarjeta: no generan gastos históricos. Las obligaciones indican cuánto y cuándo pagar; sus pagos son transferencias vinculadas.
- Fondos: asignaciones internas de la liquidez confirmada; no suman activos y no pueden superar la liquidez sin asignar.
- Saldos desconocidos = `null` ("Pendiente"), nunca 0. El patrimonio se marca "Parcial" mientras falten.
- Importes en céntimos enteros; conversiones con BigInt y redondeo half-up.

## Limitaciones conocidas (fase 1)
- Sin sincronización entre dispositivos (fase 2; requerirá un servicio con autenticación, que se hará solo con tu autorización).
- Sin notificaciones con la app cerrada. Las alertas se ven al abrir la app; para avisos del sistema usa el .ics.
- Los Atajos de Apple abren el registro rápido prellenado (`#/add?type=expense&amount=12&category=comidas&account=m:yape`); no registran en segundo plano.
- Botones del Centro de Control: un Atajo pide monto y categoría y envía `Gasto 25.5 Comidas` o `Ingreso 100 Otros ingresos` al buzón privado (`js/buttons.js`, `js/cloud.js`). CAPITAL lo registra al abrirse. La guía está en Inicio › Siri y botones.
- El PIN es un bloqueo local de la interfaz; no cifra los datos. No hay Face ID.
- Inversiones: cuentas con valoración manual. Rentabilidad, distribución y módulo empresarial: fase 3.

## Mi panorama
Inicio › Cómo vas muestra tres anillos (presupuesto, ahorro, objetivo). Al tocarlos se abren cinco páginas a pantalla completa que se pueden guardar como imagen. Cálculos en `js/panorama.js`, dibujo en `js/views/panorama.js`. El ahorro reparte el sueldo por días: parte del sueldo + otros ingresos − gastos.
