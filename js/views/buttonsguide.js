// Guía para poner "Registrar gasto" y "Registrar ingreso" en el Centro de Control, con botones para copiar cada dato.
import * as store from '../store.js';
import { getCloud, DEFAULT_REPO } from '../cloud.js';
import { categoryLines } from '../buttons.js';
import { openSheet, toast } from '../ui.js';

export function openButtonsGuide() {
  const cloud = getCloud();
  const copy = {
    url: () => `https://api.github.com/repos/${cloud?.repo || DEFAULT_REPO}/issues`,
    auth: () => `Bearer ${cloud.token}`,
    cats: () => categoryLines(store.get(), 'expense').join('\n'),
    incs: () => categoryLines(store.get(), 'income').join('\n'),
  };
  const c = (k, l) => `<button type="button" class="btn sm" data-copy-k="${k}" style="display:block;margin:8px 0 8px">Copiar ${l}</button>`;
  openSheet('Botones del Centro de Control', cloud ? `
    <div class="card small guide">
      <p>Vas a crear un atajo una sola vez. Toca cada botón <b>Copiar</b> cuando el paso lo pida y pégalo en la app Atajos.</p>
      <h3>1. Crea "Botón gasto"</h3>
      <ol>
        <li>Abre <b>Atajos</b>, toca <b>+</b> y ponle de nombre <b>Botón gasto</b>. Usa ese nombre para no confundirlo con tu atajo de Siri.</li>
        <li>Busca y agrega la acción <b>Solicitar entrada</b>. Cambia <b>Texto</b> por <b>Número</b> y escribe la pregunta <b>¿Cuánto?</b></li>
        <li>Agrega la acción <b>Texto</b> y pega dentro la lista.${c('cats', 'lista de gastos')}</li>
        <li>Agrega <b>Dividir texto</b>. Debe decir <b>por Líneas nuevas</b>.</li>
        <li>Agrega <b>Seleccionar de la lista</b>.</li>
        <li>Agrega <b>Obtener contenido de URL</b> y pega la dirección.${c('url', 'dirección')}</li>
        <li>En esa acción toca la flechita. En <b>Método</b> elige <b>POST</b>.</li>
        <li>En <b>Encabezados</b> agrega uno. Clave: <b>Authorization</b>. En el valor pega la llave.${c('auth', 'llave')}</li>
        <li>En <b>Cuerpo de la solicitud</b> deja <b>JSON</b> y agrega un campo de <b>Texto</b>. Clave: <b>title</b>. En el valor escribe <b>Gasto</b>, un espacio, elige <b>Entrada proporcionada</b> sobre el teclado, otro espacio y elige <b>Ítem seleccionado</b>.</li>
        <li>Agrega <b>Mostrar notificación</b> con el texto <b>Gasto registrado</b>.</li>
      </ol>
      <h3>2. Crea "Botón ingreso"</h3>
      <ol>
        <li>En Atajos, mantén el dedo sobre <b>Botón gasto</b> y toca <b>Duplicar</b>. Ponle de nombre <b>Botón ingreso</b>.</li>
        <li>En la acción <b>Texto</b>, borra la lista y pega la de ingresos.${c('incs', 'lista de ingresos')}</li>
        <li>En <b>title</b>, cambia la palabra <b>Gasto</b> por <b>Ingreso</b>. Cambia también la notificación.</li>
      </ol>
      <h3>3. Ponlos en el Centro de Control</h3>
      <ol>
        <li>Desliza hacia abajo desde la esquina superior derecha.</li>
        <li>Toca <b>+</b> arriba a la izquierda y luego <b>Agregar un control</b>.</li>
        <li>Toca <b>Atajo</b>, luego <b>Seleccionar</b>, y elige <b>Botón gasto</b>. Repite con <b>Botón ingreso</b>.</li>
      </ol>
      <p><b>Pruébalo</b> con S/ 1 y abre CAPITAL: verás el aviso de registrado. Después puedes borrarlo en Movimientos. La primera vez, el iPhone te pedirá permiso para conectarse a api.github.com: toca <b>Permitir</b>.</p>
      <p class="muted">Los nombres de las acciones pueden variar un poco según tu versión de iOS. Los gastos entran como pagados con tu medio habitual y los ingresos, en tu cuenta de sueldo. Necesitas internet al registrar. La llave es como una contraseña: no compartas estos atajos.</p>
    </div>` : `
    <div class="card small guide"><p>Primero conecta el buzón privado: en esta pantalla, toca <b>Guía: crear y pegar la llave</b>, sigue los pasos 1 y 2, y toca <b>Conectar</b>. Luego vuelve aquí y te aparecerán los pasos de los botones.</p></div>`, {
    onMount(el) {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-copy-k]');
        if (!b) return;
        try { await navigator.clipboard.writeText(copy[b.dataset.copyK]()); toast('Copiado. Pégalo en Atajos'); } catch { toast('No se pudo copiar. Inténtalo otra vez'); }
      });
    },
  });
}
