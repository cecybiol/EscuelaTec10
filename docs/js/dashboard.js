document.addEventListener("DOMContentLoaded", async () => {
  try {
    if (!await prepararModulo('dashboard.ver')) return;
    recargarModulo = cargarDatos;
    initTeclaEspacioEnCards();
    initBotonAlertas();
    await cargarDatos();

    const titulo = document.querySelector('.titulo');
    if (titulo) {
      const btnInd = document.createElement('button');
      btnInd.type = 'button';
      btnInd.className = 'btn btn--secondary';
      btnInd.textContent = 'Actualizar Indicadores';
      btnInd.addEventListener('click', actualizarIndicadores);

      const btnMov = document.createElement('button');
      btnMov.type = 'button';
      btnMov.className = 'btn btn--secondary';
      btnMov.textContent = 'Actualizar Movimientos';
      btnMov.addEventListener('click', actualizarMovimientos);

      titulo.append(btnInd, btnMov, action('Actualizar', cargarDatos, 'secondary'));
    }
  } catch (e) {
    mostrarEstado('error', e.message, true);
  }
});

// ---------------------------------------------------------------------------
// Estado de carga y error de datos (E1-09)
// ---------------------------------------------------------------------------

const NOMBRES_COLECCION = {
  herramientas: "Herramientas",
  insumos: "Insumos",
  repuestos: "Repuestos",
  usuarios: "Usuarios",
  prestamos: "Préstamos",
  dashboard: "Indicadores",
  movimientos: "Movimientos",
};

/**
 * Consulta MariaDB a través de la API y avisa en pantalla si algo falló.
 * Conserva en memoria los últimos datos válidos por sección para tolerar fallos parciales.
 */
let datosServidor = {};
const leerColeccionServidor = (nombre) => datosServidor[nombre] ?? null;
const TIPOS_MOVIMIENTO = { ingreso: 'Ingreso', egreso: 'Egreso', prestamo: 'Préstamo', devolucion: 'Devolución' };

// Colecciones que no se pudieron cargar en el último intento
let coleccionesFallidas = new Set();

/**
 * Actualiza de forma independiente los INDICADORES (cards, alertas y gráfico de préstamos).
 * Si falla, conserva los datos previos si existían; si nunca cargaron, marca solo indicadores como fallidos.
 */
async function actualizarIndicadores() {
  try {
    const resumen = await api('dashboard');

    // Actualizamos solo las claves de indicadores sin tocar 'movimientos'
    datosServidor = {
      ...datosServidor,
      ...resumen,
    };

    // Limpiamos errores previos de indicadores
    ['dashboard', 'herramientas', 'insumos', 'prestamos'].forEach((c) => coleccionesFallidas.delete(c));
    coleccionesFallidas.delete('todas');

    actualizarResumen();
    renderAlertas();
    renderGraficoPrestamos();
    evaluarEstadoGlobal();
  } catch (error) {
    console.error('Error al actualizar indicadores:', error);
    const hayDatosPrevios =
      leerColeccionServidor('herramientas') !== null ||
      leerColeccionServidor('insumos') !== null ||
      leerColeccionServidor('prestamos') !== null;

    if (!hayDatosPrevios) {
      // Nunca se cargaron: mostramos "—" en las cards de indicadores
      ['dashboard', 'herramientas', 'insumos', 'prestamos'].forEach((c) => coleccionesFallidas.add(c));
      actualizarResumen();
      renderAlertas();
      renderGraficoPrestamos();
    }
    // Si YA había datos previos, NO pisamos datosServidor ni ponemos "—": se conservan en pantalla.
    mostrarEstado('error', 'No se pudieron actualizar los indicadores. Se conservan los datos disponibles.', true);
  }
}

/**
 * Actualiza de forma independiente los MOVIMIENTOS recientes.
 * Si falla, conserva los movimientos previos si existían en pantalla.
 */
async function actualizarMovimientos() {
  try {
    const movimientos = await api('movimientos');

    // Actualizamos solo 'movimientos' sin tocar los indicadores
    datosServidor = {
      ...datosServidor,
      movimientos,
    };

    coleccionesFallidas.delete('movimientos');
    coleccionesFallidas.delete('todas');

    renderMovimientos();
    evaluarEstadoGlobal();
  } catch (error) {
    console.error('Error al actualizar movimientos:', error);
    const hayDatosPrevios = Array.isArray(leerColeccionServidor('movimientos'));

    if (!hayDatosPrevios) {
      // Nunca se cargaron movimientos: mostramos fila de error en la tabla
      coleccionesFallidas.add('movimientos');
      renderMovimientos();
    }
    // Si YA había movimientos cargados, NO borramos la tabla: se conservan los registros visibles.
    mostrarEstado('error', 'No se pudieron actualizar los movimientos. Se conservan los datos disponibles.', true);
  }
}

/**
 * Ejecuta ambas cargas en paralelo pero de forma totalmente independiente (allSettled).
 * Un fallo en una consulta jamás cancela ni borra los datos de la otra.
 */
async function cargarDatos() {
  mostrarEstado('info', 'Cargando datos…');
  await Promise.allSettled([
    actualizarIndicadores(),
    actualizarMovimientos(),
  ]);
  evaluarEstadoGlobal();
}

/** Limpia el banner superior solo si ninguna de las dos secciones tiene error activo. */
function evaluarEstadoGlobal() {
  const estadoContenedor = document.getElementById("estado-datos");
  if (!estadoContenedor) return;
  const hayErrorActual = estadoContenedor.querySelector(".estado-datos__msg--error");
  if (coleccionesFallidas.size === 0 && !hayErrorActual) {
    limpiarEstado();
  }
}

function describirError(error) {
  const nombre = NOMBRES_COLECCION[error.coleccion] || "los datos";
  if (error.tipo === "http") return `${nombre} (no se encontró el archivo: ${error.mensaje})`;
  if (error.tipo === "json") return `${nombre} (el archivo no tiene un formato válido)`;
  return `${nombre} (sin conexión o archivo inaccesible)`;
}

/**
 * Escribe un mensaje en el contenedor accesible #estado-datos (role="status").
 * tipo: "info" | "error". Si conReintento es true agrega un botón "Reintentar".
 */
function mostrarEstado(tipo, texto, conReintento = false) {
  const contenedor = document.getElementById("estado-datos");
  if (!contenedor) return;

  const mensaje = document.createElement("p");
  mensaje.classList.add("estado-datos__msg", `estado-datos__msg--${tipo}`);
  mensaje.textContent = texto;

  if (conReintento) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.classList.add("estado-datos__reintentar");
    boton.textContent = "Reintentar";
    // Reintenta sin recargar toda la página, conservando lo que ya funciona
    boton.addEventListener("click", () => {
      limpiarEstado();
      cargarDatos();
    });
    mensaje.appendChild(boton);
  }

  contenedor.replaceChildren(mensaje);
}

function limpiarEstado() {
  const contenedor = document.getElementById("estado-datos");
  if (contenedor) contenedor.replaceChildren();
}

// ---------------------------------------------------------------------------
// Resumen de las cards con datos reales (E1-04)
// ---------------------------------------------------------------------------

const ESTADOS_PRESTAMO = [
  { clave: "activo", etiqueta: "Activos", color: "var(--primary)", clase: "azul" },
  { clave: "devuelto", etiqueta: "Devueltos", color: "var(--success)", clase: "verde" },
  { clave: "vencido", etiqueta: "Vencidos", color: "var(--danger)", clase: "rojo" },
];

const ESTADO_OTROS = { clave: "otros", etiqueta: "Otros estados", color: "#9aa5ad", clase: "gris" };

function contarPrestamosPorEstado(listaPrestamos) {
  const conocidos = ESTADOS_PRESTAMO.map((estado) => estado.clave);
  const conteo = { activo: 0, devuelto: 0, vencido: 0, otros: 0, total: listaPrestamos.length };

  listaPrestamos.forEach((prestamo) => {
    const estado = String(prestamo.estado ?? "").trim().toLowerCase();
    if (conocidos.includes(estado)) conteo[estado] += 1;
    else conteo.otros += 1;
  });

  return conteo;
}

let ultimoResumen = null;

const esNumero = (valor) => typeof valor === "number" && Number.isFinite(valor);

const soloObjetos = (coleccion) =>
  Array.isArray(coleccion) ? coleccion.filter((item) => item && typeof item === "object") : null;

function clasificarInsumos(listaInsumos) {
  return listaInsumos.reduce(
    (acumulado, insumo) => {
      if (!esNumero(insumo.stockMinimo)) acumulado.sinMinimo += 1;

      if (!esNumero(insumo.stock)) acumulado.sinStock += 1;
      else if (insumo.stock <= 0) acumulado.agotados.push(insumo);
      else if (esNumero(insumo.stockMinimo) && insumo.stock <= insumo.stockMinimo) acumulado.bajos.push(insumo);
      return acumulado;
    },
    { agotados: [], bajos: [], sinMinimo: 0, sinStock: 0 }
  );
}

/**
 * Calcula los indicadores de las cards a partir de las colecciones.
 * Cada entrega/préstamo registrado cuenta como 1 operación (sin importar si incluye 2 o más ejemplares).
 */
function calcularResumen({ herramientas = null, insumos = null, prestamos = null } = {}) {
  const listaHerramientas = soloObjetos(herramientas);
  const listaInsumos = soloObjetos(insumos);
  const listaPrestamos = soloObjetos(prestamos);

  const estadoInsumos = listaInsumos ? clasificarInsumos(listaInsumos) : null;

  // Cuenta entregas/préstamos únicos (si una entrega tiene 2 ejemplares, sigue siendo 1 préstamo/entrega)
  const idsUnicosPrestamos = new Set();
  const prestamosActivos = listaPrestamos
    ? listaPrestamos.filter((p) => {
        if (!['activo', 'vencido'].includes(String(p.estado ?? '').trim().toLowerCase())) return false;
        const idEntrega = p.prestamo_id ?? p.entrega_id ?? p.id;
        if (idEntrega !== undefined && idEntrega !== null) {
          if (idsUnicosPrestamos.has(idEntrega)) return false;
          idsUnicosPrestamos.add(idEntrega);
        }
        return true;
      }).length
    : null;

  return {
    herramientas: listaHerramientas ? listaHerramientas.length : null,
    insumos: listaInsumos ? listaInsumos.length : null,
    prestamosActivos,
    alertas: estadoInsumos ? estadoInsumos.agotados.length + estadoInsumos.bajos.length : null,
    insumosSinMinimo: estadoInsumos ? estadoInsumos.sinMinimo : null,
  };
}

function describirMetrica(metrica, valor, resumen) {
  const plural = (n, singular, pluralTexto) => `${n} ${n === 1 ? singular : pluralTexto}`;

  if (valor === null) {
    return metrica === "prestamosActivos"
      ? "Préstamos activos: pendiente de datos"
      : "Sin datos disponibles";
  }
  if (metrica === "herramientas") return plural(valor, "herramienta registrada", "herramientas registradas");
  if (metrica === "insumos") return plural(valor, "insumo registrado", "insumos registrados");
  if (metrica === "prestamosActivos") return plural(valor, "préstamo activo", "préstamos activos");

  const base = plural(valor, "alerta activa", "alertas activas");
  return resumen.insumosSinMinimo > 0
    ? `${base}. ${resumen.insumosSinMinimo} insumos sin stock mínimo definido: no se evalúa stock bajo`
    : base;
}

function renderResumen(resumen) {
  document.querySelectorAll(".cards .card[data-metrica]").forEach((card) => {
    const metrica = card.dataset.metrica;
    const valor = resumen[metrica];
    const titulo = card.querySelector("h2");

    titulo.textContent =
      valor === null ? "—" : typeof formatNumber === "function" ? formatNumber(valor) : String(valor);
    titulo.setAttribute("aria-label", describirMetrica(metrica, valor, resumen));
  });
}

function actualizarResumen() {
  const leer = (nombre) =>
    coleccionesFallidas.has("todas") || coleccionesFallidas.has(nombre) ? null : leerColeccionServidor(nombre);

  ultimoResumen = calcularResumen({
    herramientas: leer("herramientas"),
    insumos: leer("insumos"),
    prestamos: leer("prestamos"),
  });
  renderResumen(ultimoResumen);
}

// ---------------------------------------------------------------------------
// Movimientos recientes y alertas con datos reales (E1-05)
// ---------------------------------------------------------------------------

const MAX_MOVIMIENTOS = 5;
const MAX_ALERTAS = 5;

const textoONulo = (valor) => (typeof valor === "string" && valor.trim() ? valor.trim() : null);
const etiquetaDeTipo = (tipo) => (Object.keys(TIPOS_MOVIMIENTO).includes(tipo) ? TIPOS_MOVIMIENTO[tipo] : null);

function aTextoDia(fecha) {
  const dos = (n) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

function seleccionarMovimientosRecientes(movimientos, maximo = MAX_MOVIMIENTOS) {
  const lista = soloObjetos(movimientos);
  if (!lista) return [];

  return lista
    .map((movimiento, posicion) => ({
      movimiento,
      posicion,
      hora: parseFecha(movimiento.fecha)?.getTime() ?? null,
    }))
    .sort((a, b) => {
      if (a.hora === null && b.hora === null) return a.posicion - b.posicion;
      if (a.hora === null) return 1;
      if (b.hora === null) return -1;
      return b.hora - a.hora || b.posicion - a.posicion;
    })
    .slice(0, maximo)
    .map((item) => item.movimiento);
}

function crearCelda(etiqueta, contenido) {
  const celda = document.createElement("td");
  celda.dataset.label = etiqueta;
  if (typeof contenido === "string") celda.textContent = contenido;
  else celda.appendChild(contenido);
  return celda;
}

function crearFilaMovimiento(movimiento) {
  const fila = document.createElement("tr");

  fila.appendChild(crearCelda("Elemento", textoONulo(movimiento.elemento) ?? "—"));

  const etiqueta = etiquetaDeTipo(movimiento.tipo);
  const insignia = document.createElement("span");
  insignia.classList.add("badge", etiqueta ? `badge--${movimiento.tipo}` : "badge--otro");
  insignia.textContent = etiqueta ?? textoONulo(movimiento.tipo) ?? "—";
  fila.appendChild(crearCelda("Tipo", insignia));

  fila.appendChild(crearCelda("Responsable", textoONulo(movimiento.responsable) ?? "—"));

  const fecha = parseFecha(movimiento.fecha);
  if (fecha) {
    const hora = document.createElement("time");
    hora.dateTime = aTextoDia(fecha);
    hora.textContent = formatDate(fecha);
    fila.appendChild(crearCelda("Fecha", hora));
  } else {
    const faltante = movimiento.fecha === undefined || movimiento.fecha === null || movimiento.fecha === "";
    fila.appendChild(crearCelda("Fecha", faltante ? "Sin fecha" : "Fecha inválida"));
  }

  return fila;
}

function crearFilaMensaje(texto, tipo) {
  const fila = document.createElement("tr");

  const celda = document.createElement("td");
  celda.colSpan = 4;
  celda.classList.add("movimientos__mensaje", `movimientos__mensaje--${tipo}`);
  celda.textContent = texto;

  fila.appendChild(celda);
  return fila;
}

function renderMovimientos() {
  const cuerpo = document.getElementById("movimientos-cuerpo");
  if (!cuerpo) return;

  cuerpo.replaceChildren();

  if (coleccionesFallidas.has("todas") || coleccionesFallidas.has("movimientos")) {
    cuerpo.appendChild(crearFilaMensaje("No se pudieron cargar los movimientos.", "error"));
    return;
  }

  const recientes = seleccionarMovimientosRecientes(leerColeccionServidor("movimientos"));
  if (recientes.length === 0) {
    cuerpo.appendChild(crearFilaMensaje("Todavía no hay movimientos registrados.", "vacio"));
    return;
  }

  recientes.forEach((movimiento) => cuerpo.appendChild(crearFilaMovimiento(movimiento)));
}

function crearItemAlerta(texto, tipo) {
  const item = document.createElement("li");
  item.classList.add("alerta", `alerta--${tipo}`);
  item.textContent = texto;
  return item;
}

function renderAlertas() {
  const lista = document.getElementById("alertas-lista");
  const nota = document.getElementById("alertas-nota");
  if (!lista) return;

  lista.replaceChildren();
  if (nota) nota.textContent = "";

  const insumos = coleccionesFallidas.has("todas") || coleccionesFallidas.has("insumos")
    ? null
    : soloObjetos(leerColeccionServidor("insumos"));

  if (!insumos) {
    lista.appendChild(crearItemAlerta("No se pudieron cargar las alertas.", "error"));
    return;
  }

  const { agotados, bajos, sinMinimo } = clasificarInsumos(insumos);
  const nombreDe = (insumo) => textoONulo(insumo.nombre) ?? "Insumo sin nombre";

  const alertas = [
    ...agotados.map((insumo) => ({ tipo: "agotado", texto: `${nombreDe(insumo)}: agotado.` })),
    ...bajos.map((insumo) => ({
      tipo: "bajo",
      texto: `${nombreDe(insumo)}: stock bajo (quedan ${insumo.stock}, mínimo ${insumo.stockMinimo}).`,
    })),
  ];

  if (alertas.length === 0) {
    lista.appendChild(crearItemAlerta("No hay alertas activas.", "vacio"));
  }

  alertas.slice(0, MAX_ALERTAS).forEach((alerta) => lista.appendChild(crearItemAlerta(alerta.texto, alerta.tipo)));

  if (alertas.length > MAX_ALERTAS) {
    const restantes = alertas.length - MAX_ALERTAS;
    const item = document.createElement("li");
    item.classList.add("alerta", "alerta--mas");

    const enlace = document.createElement("a");
    enlace.href = "insumos.html";
    enlace.textContent = `Ver ${restantes === 1 ? "1 alerta más" : `${restantes} alertas más`} en Insumos`;

    item.appendChild(enlace);
    lista.appendChild(item);
  }

  if (nota && sinMinimo > 0) {
    nota.textContent =
      sinMinimo === 1
        ? "1 insumo no tiene stock mínimo definido: no se evalúa su stock bajo."
        : `${sinMinimo} insumos no tienen stock mínimo definido: no se evalúa su stock bajo.`;
  }
}

// ---------------------------------------------------------------------------
// Gráfico "Préstamos por estado" con datos reales (E1-13)
// ---------------------------------------------------------------------------

function repartirPorcentajes(cantidades) {
  const total = cantidades.reduce((suma, cantidad) => suma + cantidad, 0);
  if (total === 0) return cantidades.map(() => 0);

  const porcentajes = cantidades.map((cantidad) => Math.floor((cantidad * 100) / total));
  const faltan = 100 - porcentajes.reduce((suma, porcentaje) => suma + porcentaje, 0);

  cantidades
    .map((cantidad, posicion) => ({ posicion, resto: (cantidad * 100) % total }))
    .sort((a, b) => b.resto - a.resto || a.posicion - b.posicion)
    .slice(0, faltan)
    .forEach(({ posicion }) => (porcentajes[posicion] += 1));

  return porcentajes;
}

function calcularDistribucionPrestamos(prestamos) {
  const lista = soloObjetos(prestamos);
  if (!lista) return null;
  if (lista.length === 0) return { total: 0, segmentos: [], gradiente: null };

  const conteo = contarPrestamosPorEstado(lista);
  const definiciones = conteo.otros > 0 ? [...ESTADOS_PRESTAMO, ESTADO_OTROS] : ESTADOS_PRESTAMO;
  const cantidades = definiciones.map((definicion) => conteo[definicion.clave]);
  const porcentajes = repartirPorcentajes(cantidades);

  const segmentos = definiciones.map((definicion, posicion) => ({
    ...definicion,
    cantidad: cantidades[posicion],
    porcentaje: porcentajes[posicion],
  }));

  let acumulado = 0;
  const tramos = segmentos
    .filter((segmento) => segmento.cantidad > 0)
    .map((segmento) => {
      const desde = (acumulado / conteo.total) * 100;
      acumulado += segmento.cantidad;
      const hasta = (acumulado / conteo.total) * 100;
      return `${segmento.color} ${desde.toFixed(2)}% ${hasta.toFixed(2)}%`;
    });

  return { total: conteo.total, segmentos, gradiente: `conic-gradient(${tramos.join(", ")})` };
}

function crearItemLeyenda(texto, clase) {
  const item = document.createElement("li");
  if (clase) item.classList.add(clase);
  item.textContent = texto;
  return item;
}

function renderGraficoPrestamos() {
  const circulo = document.getElementById("grafico-circulo");
  const leyenda = document.getElementById("grafico-leyenda");
  const nota = document.getElementById("grafico-nota");
  if (!circulo || !leyenda) return;

  leyenda.replaceChildren();
  if (nota) nota.textContent = "";
  circulo.style.removeProperty("--grafico");

  const prestamos =
    coleccionesFallidas.has("todas") || coleccionesFallidas.has("prestamos") ? null : leerColeccionServidor("prestamos");
  const distribucion = calcularDistribucionPrestamos(prestamos);

  if (!distribucion) {
    leyenda.appendChild(crearItemLeyenda("No se pudieron cargar los préstamos.", "grafico__mensaje--error"));
    return;
  }
  if (distribucion.total === 0) {
    leyenda.appendChild(crearItemLeyenda("Todavía no hay préstamos registrados.", "grafico__mensaje"));
    return;
  }

  circulo.style.setProperty("--grafico", distribucion.gradiente);

  distribucion.segmentos.forEach((segmento) => {
    const item = document.createElement("li");

    const punto = document.createElement("span");
    punto.classList.add("b", segmento.clase);
    punto.setAttribute("aria-hidden", "true");

    item.append(punto, `${segmento.etiqueta}: ${segmento.cantidad} (${segmento.porcentaje}%)`);
    leyenda.appendChild(item);
  });

  if (nota) {
    nota.textContent = `Total: ${distribucion.total} ${distribucion.total === 1 ? "préstamo" : "préstamos"}.`;
  }
}

// ---------------------------------------------------------------------------
// Interacción en las cards (E1-06)
// ---------------------------------------------------------------------------

function initTeclaEspacioEnCards() {
  document.querySelectorAll(".cards a.card__enlace").forEach((enlace) => {
    enlace.addEventListener("keydown", (evento) => {
      const conModificador = evento.ctrlKey || evento.metaKey || evento.altKey || evento.shiftKey;
      if (evento.key !== " " || evento.repeat || conModificador) return;

      evento.preventDefault();
      enlace.click();
    });
  });
}

let temporizadorResaltado = null;

function irAlDetalleDeAlertas() {
  const panel = document.getElementById("alertas-panel");
  const cantidad = ultimoResumen ? ultimoResumen.alertas : null;

  if (cantidad === null) {
    showAlert("No se pudieron cargar las alertas.", "error");
  } else if (cantidad === 0) {
    showAlert("No hay alertas activas.", "success");
  } else {
    const texto = cantidad === 1 ? "Hay 1 alerta activa" : `Hay ${cantidad} alertas activas`;
    showAlert(`${texto}: mirá el detalle en el panel de Alertas.`, "warning");
  }

  if (!panel) return;
  const sinAnimacion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  panel.scrollIntoView({ behavior: sinAnimacion ? "auto" : "smooth", block: "center" });
  panel.focus({ preventScroll: true });

  panel.classList.add("alertas--resaltado");
  clearTimeout(temporizadorResaltado);
  temporizadorResaltado = setTimeout(() => panel.classList.remove("alertas--resaltado"), 2000);
}

function initBotonAlertas() {
  const boton = document.querySelector(".cards button.card__enlace");
  if (boton) boton.addEventListener("click", irAlDetalleDeAlertas);
}