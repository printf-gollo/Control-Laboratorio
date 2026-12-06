import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  formatearFecha,
  badgeEstado,
} from "./api.js";
import { inicializarModuloReportes } from "./reportes.js";

const sesion = protegerVista(["Encargado", "Administrador"]);
let listaPrestamosCache = [];
let listaEquiposCache = [];
let equiposMantCache = [];
let accionModalActual = null;
let filtroInventarioActivo = false;
let filtroMantActivo = false;

if (sesion) {
  inicializar();
}

async function inicializar() {
  if (sesion.usuario.rol === "Administrador") {
    document.getElementById("nav-extra").innerHTML =
      '<a href="/admin.html">Panel Usuarios / Admin</a>';
  }

  configurarTabs();
  await cargarCatalogos();

  inicializarModuloReportes({
    tipoId: "rep-mant-tipo",
    inicioId: "rep-mant-inicio",
    finId: "rep-mant-fin",
    excelBtnId: "btn-mant-excel",
    pdfBtnId: "btn-mant-pdf",
  });

  await Promise.all([
    cargarPrestamos(),
    cargarInventarioCompleto(),
    cargarEquiposParaMantenimiento(),
    cargarMantenimientosActivos(),
  ]);

  document
    .getElementById("buscar-prestamos-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await cargarPrestamos();
    });

  document
    .getElementById("btn-limpiar-prestamos")
    .addEventListener("click", async () => {
      document.getElementById("prestamo-usuario-id").value = "";
      document.getElementById("filtro-estado-prestamo").value = "";
      await cargarPrestamos();
    });

  document
    .getElementById("buscar-equipo-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await buscarEquipoExacto();
    });

  document
    .getElementById("btn-limpiar-inventario")
    .addEventListener("click", async () => {
      document.getElementById("inv-valor").value = "";
      await cargarInventarioCompleto();
    });

  document
    .getElementById("filtrar-equipos-mant-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await cargarEquiposParaMantenimiento();
    });

  document
    .getElementById("btn-limpiar-equipos-mant")
    .addEventListener("click", async () => {
      document.getElementById("mant-filtro-nombre").value = "";
      document.getElementById("mant-filtro-lab").value = "";
      document.getElementById("mant-filtro-estado").value = "";
      await cargarEquiposParaMantenimiento();
    });

  document
    .getElementById("tabla-equipos-mant")
    .addEventListener("click", manejarSeleccionEquipoMant);

  document.getElementById("mant-equipo-id").addEventListener("input", () => {
    actualizarIndicadorEquipoSeleccionado();
    renderizarTablaEquiposMant();
  });

  document
    .getElementById("buscar-mant-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await buscarMantenimientos();
    });

  document
    .getElementById("btn-ver-mant-activos")
    .addEventListener("click", async () => {
      document.getElementById("mant-valor").value = "";
      await cargarMantenimientosActivos();
    });

  document
    .getElementById("equipo-form")
    .addEventListener("submit", guardarEquipo);
  document
    .getElementById("btn-cancelar-equipo")
    .addEventListener("click", resetFormEquipo);
  document
    .getElementById("mant-form")
    .addEventListener("submit", crearMantenimiento);
  document
    .getElementById("btn-cerrar-modal")
    .addEventListener("click", cerrarModal);
  document
    .getElementById("modal-form")
    .addEventListener("submit", procesarModal);

  document
    .getElementById("tabla-prestamos")
    .addEventListener("click", manejarClickPrestamo);
  document
    .getElementById("contenedor-inventario-labs")
    .addEventListener("click", manejarClickInventario);
  document
    .getElementById("tabla-mantenimientos")
    .addEventListener("click", manejarClickMantenimiento);
}

function configurarTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".tab-btn")
        .forEach((b) => b.classList.remove("active"));
      document
        .querySelectorAll(".tab-panel")
        .forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
    });
  });
}

async function cargarCatalogos() {
  const [cats, labs] = await Promise.all([
    apiFetch("/equipos/categorias"),
    apiFetch("/equipos/laboratorios"),
  ]);

  document.getElementById("eq-categoria").innerHTML = cats
    .map(
      (c) =>
        `<option value="${c.id_categoria}">${escapeHTML(c.nombre)}</option>`,
    )
    .join("");

  const opcionesLab = labs
    .map(
      (l) =>
        `<option value="${l.id_laboratorio}">${escapeHTML(l.nombre)}</option>`,
    )
    .join("");

  document.getElementById("eq-laboratorio").innerHTML = opcionesLab;
  document.getElementById("mant-filtro-lab").innerHTML =
    `<option value="">Todos los laboratorios</option>${opcionesLab}`;
}

/* ==================== 1. PRESTAMOS Y SOLICITUDES ==================== */
async function cargarPrestamos() {
  const params = new URLSearchParams();
  const idUsuario = document.getElementById("prestamo-usuario-id").value.trim();
  const estado = document.getElementById("filtro-estado-prestamo").value;

  if (idUsuario) {
    if (!/^[1-9]\d{5}$/.test(idUsuario)) {
      mostrarAlerta(
        "global-alert",
        "El ID del alumno debe contener exactamente 6 digitos numericos.",
        "error",
      );
      return;
    }
    params.set("id_usuario", idUsuario);
  }
  if (estado) params.set("estado", estado);

  const query = params.toString() ? `?${params.toString()}` : "";

  try {
    listaPrestamosCache = await apiFetch(`/prestamos${query}`);
    const tbody = document.getElementById("tabla-prestamos");

    if (listaPrestamosCache.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="text-muted">No se encontraron prestamos o solicitudes con esos filtros.</td></tr>';
      return;
    }

    tbody.innerHTML = listaPrestamosCache
      .map((p) => {
        const equiposTxt = p.equipos
          .map(
            (e) =>
              `${escapeHTML(e.equipo_nombre)} <strong>(x${e.cantidad || 1})</strong>`,
          )
          .join("<br>");
        const retraso =
          p.estado === "Vencido"
            ? `<br><small style="color:#b91c1c;">+${p.dias_retraso} dias vencido</small>`
            : "";
        let botones = '<span class="text-muted">Sin acciones</span>';

        if (p.estado === "Solicitado") {
          botones = `
            <button class="btn btn-success btn-sm" data-accion="aprobar" data-id="${p.id_prestamo}">Aprobar</button>
            <button class="btn btn-danger btn-sm" data-accion="rechazar" data-id="${p.id_prestamo}">Rechazar</button>
          `;
        } else if (p.estado === "Aprobado") {
          botones = `<button class="btn btn-primary btn-sm" data-accion="entregar" data-id="${p.id_prestamo}">Registrar Entrega</button>`;
        } else if (p.estado === "Activo" || p.estado === "Vencido") {
          botones = `<button class="btn btn-warning btn-sm" data-accion="devolver" data-id="${p.id_prestamo}">Registrar Devolucion</button>`;
        }

        return `
          <tr>
            <td><strong>#${p.id_prestamo}</strong></td>
            <td>${escapeHTML(p.alumno_nombre)} <span class="text-muted">(ID: ${p.id_usuario})</span></td>
            <td>${equiposTxt}</td>
            <td>Inicio: ${formatearFecha(p.fecha_inicio || p.fecha_prestamo)}<br>Limite: ${formatearFecha(p.fecha_limite)}</td>
            <td>${badgeEstado(p.estado)}${retraso}</td>
            <td class="acciones-cell">${botones}</td>
          </tr>
        `;
      })
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function manejarClickPrestamo(e) {
  const btn = e.target.closest("button[data-accion]");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const accion = btn.dataset.accion;
  const prestamo = listaPrestamosCache.find((p) => p.id_prestamo === id);
  if (!prestamo) return;

  if (accion === "aprobar") {
    try {
      const resp = await apiFetch(`/prestamos/${id}/responder`, {
        method: "PATCH",
        body: JSON.stringify({ decision: "Aprobado" }),
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
      await cargarPrestamos();
    } catch (error) {
      mostrarAlerta("global-alert", error.message, "error");
    }
    return;
  }

  if (accion === "rechazar") {
    accionModalActual = { tipo: "rechazar", id };
    document.getElementById("modal-titulo").textContent =
      `Rechazar Solicitud #${id}`;
    document.getElementById("modal-contenido").innerHTML = `
      <div class="form-group">
        <label for="motivo-rechazo">Motivo del rechazo (obligatorio) *</label>
        <textarea id="motivo-rechazo" rows="3" required placeholder="Indica al alumno por que se rechaza..."></textarea>
      </div>
    `;
    abrirModal();
  } else if (accion === "entregar") {
    accionModalActual = { tipo: "entregar", id, equipos: prestamo.equipos };
    document.getElementById("modal-titulo").textContent =
      `Entregar Equipos - Prestamo #${id}`;
    document.getElementById("modal-contenido").innerHTML = prestamo.equipos
      .map(
        (eq) => `
        <div class="form-group">
          <label>${escapeHTML(eq.equipo_nombre)} (x${eq.cantidad || 1}) - Condicion de salida</label>
          <input type="text" data-cond-salida="${eq.id_equipo}" value="Bueno" required>
        </div>`,
      )
      .join("");
    abrirModal();
  } else if (accion === "devolver") {
    const pendientes = prestamo.equipos.filter((eq) => !eq.fecha_devolucion);
    accionModalActual = { tipo: "devolver", id, equipos: pendientes };
    document.getElementById("modal-titulo").textContent =
      `Devolucion - Prestamo #${id}`;
    document.getElementById("modal-contenido").innerHTML = pendientes
      .map((eq) => {
        const cant = eq.cantidad || 1;
        return `
        <div class="card" style="background:#f9fafb; margin-bottom:0.75rem;">
          <strong>${escapeHTML(eq.equipo_nombre)} (x${cant} unidad(es))</strong>
          <div class="form-group" style="margin-top:0.5rem;">
            <label>Condicion fisica de recepcion</label>
            <select data-cond-entrada="${eq.id_equipo}">
              <option value="Bueno">Bueno (Todas regresan a Disponible)</option>
              <option value="Dañado">Dañado (Enviar unidades dañadas a Mantenimiento)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Unidades dañadas (si seleccionaste Dañado)</label>
            <input type="number" data-cant-danada="${eq.id_equipo}" min="1" max="${cant}" value="${cant}">
          </div>
          <div class="form-group">
            <label>Detalle de falla (si aplica)</label>
            <input type="text" data-falla="${eq.id_equipo}" placeholder="Describe el daño para mantenimiento">
          </div>
        </div>`;
      })
      .join("");
    abrirModal();
  }
}

async function procesarModal(e) {
  e.preventDefault();
  if (!accionModalActual) return;

  try {
    if (accionModalActual.tipo === "rechazar") {
      const observaciones = document
        .getElementById("motivo-rechazo")
        .value.trim();
      const resp = await apiFetch(
        `/prestamos/${accionModalActual.id}/responder`,
        {
          method: "PATCH",
          body: JSON.stringify({ decision: "Rechazado", observaciones }),
        },
      );
      mostrarAlerta("global-alert", resp.mensaje, "success");
    } else if (accionModalActual.tipo === "entregar") {
      const condiciones = accionModalActual.equipos.map((eq) => ({
        id_equipo: eq.id_equipo,
        estado_equipo_entregado: document
          .querySelector(`[data-cond-salida="${eq.id_equipo}"]`)
          .value.trim(),
      }));
      const resp = await apiFetch(
        `/prestamos/${accionModalActual.id}/entregar`,
        {
          method: "PATCH",
          body: JSON.stringify({ condiciones }),
        },
      );
      mostrarAlerta("global-alert", resp.mensaje, "success");
    } else if (accionModalActual.tipo === "devolver") {
      const devoluciones = accionModalActual.equipos.map((eq) => {
        const cond = document.querySelector(
          `[data-cond-entrada="${eq.id_equipo}"]`,
        ).value;
        const cantDanada =
          Number(
            document.querySelector(`[data-cant-danada="${eq.id_equipo}"]`)
              .value,
          ) || 1;
        const falla = document
          .querySelector(`[data-falla="${eq.id_equipo}"]`)
          .value.trim();
        return {
          id_equipo: eq.id_equipo,
          condicion_devolucion: cond,
          abrir_mantenimiento: cond === "Dañado",
          cantidad_danada: cond === "Dañado" ? cantDanada : 0,
          descripcion_falla: falla,
        };
      });
      const resp = await apiFetch(
        `/prestamos/${accionModalActual.id}/devolver`,
        {
          method: "PATCH",
          body: JSON.stringify({ devoluciones }),
        },
      );
      mostrarAlerta("global-alert", resp.mensaje, "success");
    }

    cerrarModal();
    await Promise.all([
      cargarPrestamos(),
      refrescarInventarioActual(),
      cargarEquiposParaMantenimiento(),
      refrescarMantenimientoActual(),
    ]);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

function abrirModal() {
  document.getElementById("modal-backdrop").classList.add("open");
}

function cerrarModal() {
  document.getElementById("modal-backdrop").classList.remove("open");
  accionModalActual = null;
}

/* ==================== 2. INVENTARIO SECCIONADO POR LABORATORIO ==================== */
function renderizarInventarioPorLaboratorio(equipos) {
  const contenedor = document.getElementById("contenedor-inventario-labs");

  if (equipos.length === 0) {
    contenedor.innerHTML =
      '<p class="text-muted">No se encontraron equipos registrados con ese criterio.</p>';
    return;
  }

  const grupos = new Map();
  equipos.forEach((eq) => {
    const claveLab = eq.laboratorio_nombre || "Sin laboratorio";
    if (!grupos.has(claveLab)) {
      grupos.set(claveLab, {
        ubicacion: eq.laboratorio_ubicacion || "",
        items: [],
      });
    }
    grupos.get(claveLab).items.push(eq);
  });

  contenedor.innerHTML = Array.from(grupos.entries())
    .map(([nombreLab, info]) => {
      const ubicacionTxt = info.ubicacion
        ? ` — ${escapeHTML(info.ubicacion)}`
        : "";
      const filasHtml = info.items
        .map(
          (eq) => `
          <tr>
            <td>${eq.id_equipo}</td>
            <td><strong>${escapeHTML(eq.nombre)}</strong></td>
            <td>${escapeHTML(eq.numero_serie || "S/N")}</td>
            <td>${escapeHTML(eq.categoria_nombre)}</td>
            <td><strong>${eq.cantidad_disponible}</strong> / ${eq.cantidad_total}</td>
            <td>${badgeEstado(eq.estado)}</td>
            <td class="acciones-cell">
              <button class="btn btn-secondary btn-sm" data-edit-eq="${eq.id_equipo}">Editar</button>
              <button class="btn btn-danger btn-sm" style="background:#7f1d1d;" data-delete-eq="${eq.id_equipo}" data-delete-nombre="${escapeHTML(eq.nombre)}">Eliminar</button>
            </td>
          </tr>`,
        )
        .join("");

      return `
        <div style="margin-bottom: 1.5rem; border: 1px solid var(--border); border-radius: 8px; overflow: hidden;">
          <div style="background: #f3f4f6; padding: 0.65rem 1rem; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
            <strong style="color: var(--primary);">${escapeHTML(nombreLab)}<span class="text-muted" style="font-weight: normal;">${ubicacionTxt}</span></strong>
            <span class="badge badge-info">${info.items.length} equipo(s)</span>
          </div>
          <div class="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nombre</th>
                  <th>No. Serie</th>
                  <th>Categoria</th>
                  <th>Disponibles</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>${filasHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    })
    .join("");
}

async function cargarInventarioCompleto() {
  filtroInventarioActivo = false;
  try {
    listaEquiposCache = await apiFetch("/equipos");
    renderizarInventarioPorLaboratorio(listaEquiposCache);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function buscarEquipoExacto() {
  const criterio = document.getElementById("inv-criterio").value;
  const valor = document.getElementById("inv-valor").value.trim();
  if (!valor) return;

  filtroInventarioActivo = true;
  const params = new URLSearchParams();
  params.set("exacto", "true");
  if (criterio === "id") params.set("id_equipo", valor);
  else params.set("nombre", valor);

  try {
    listaEquiposCache = await apiFetch(`/equipos?${params.toString()}`);
    renderizarInventarioPorLaboratorio(listaEquiposCache);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function refrescarInventarioActual() {
  if (
    filtroInventarioActivo &&
    document.getElementById("inv-valor").value.trim() !== ""
  ) {
    await buscarEquipoExacto();
  } else {
    await cargarInventarioCompleto();
  }
}

async function guardarEquipo(e) {
  e.preventDefault();
  const id = document.getElementById("eq-id").value;
  const nombreLimpio = document.getElementById("eq-nombre").value.trim();

  if (
    listaEquiposCache.some(
      (eq) =>
        eq.nombre.trim().toLowerCase() === nombreLimpio.toLowerCase() &&
        String(eq.id_equipo) !== String(id),
    )
  ) {
    mostrarAlerta(
      "global-alert",
      "Ya existe un equipo registrado con ese nombre.",
      "error",
    );
    return;
  }

  const payload = {
    nombre: nombreLimpio,
    numero_serie: document.getElementById("eq-serie").value.trim(),
    cantidad_total: Number(document.getElementById("eq-cantidad").value),
    id_categoria: Number(document.getElementById("eq-categoria").value),
    id_laboratorio: Number(document.getElementById("eq-laboratorio").value),
  };

  try {
    if (id) {
      payload.estado = document.getElementById("eq-estado").value;
      const resp = await apiFetch(`/equipos/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
    } else {
      const resp = await apiFetch("/equipos", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      mostrarAlerta(
        "global-alert",
        `${resp.mensaje} (ID asignado: #${resp.id_equipo})`,
        "success",
      );
    }

    resetFormEquipo();
    await Promise.all([
      refrescarInventarioActual(),
      cargarEquiposParaMantenimiento(),
    ]);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function manejarClickInventario(e) {
  const btnEdit = e.target.closest("button[data-edit-eq]");
  if (btnEdit) {
    const eq = listaEquiposCache.find(
      (x) => x.id_equipo === Number(btnEdit.dataset.editEq),
    );
    if (!eq) return;
    document.getElementById("titulo-form-equipo").textContent =
      `Editar Equipo #${eq.id_equipo}`;
    document.getElementById("eq-id").value = eq.id_equipo;
    document.getElementById("eq-nombre").value = eq.nombre;
    document.getElementById("eq-serie").value = eq.numero_serie || "";
    document.getElementById("eq-cantidad").value = eq.cantidad_total;
    document.getElementById("eq-categoria").value = eq.id_categoria;
    document.getElementById("eq-laboratorio").value = eq.id_laboratorio;
    document.getElementById("eq-estado").value =
      eq.estado === "Baja" ? "Baja" : "Disponible";
    document.getElementById("grupo-eq-estado").style.display = "flex";
    document.getElementById("btn-cancelar-equipo").style.display =
      "inline-flex";
    document
      .getElementById("equipo-form")
      .scrollIntoView({ behavior: "smooth", block: "nearest" });
    return;
  }

  const btnDelete = e.target.closest("button[data-delete-eq]");
  if (btnDelete) {
    const id = Number(btnDelete.dataset.deleteEq);
    const nombre = btnDelete.dataset.deleteNombre || `#${id}`;
    if (
      !confirm(
        `¿Seguro que deseas eliminar permanentemente el equipo "${nombre}" (ID: #${id})?`,
      )
    ) {
      return;
    }

    try {
      const resp = await apiFetch(`/equipos/${id}`, { method: "DELETE" });
      mostrarAlerta("global-alert", resp.mensaje, "success");
      await Promise.all([
        refrescarInventarioActual(),
        cargarEquiposParaMantenimiento(),
      ]);
    } catch (error) {
      mostrarAlerta("global-alert", error.message, "error");
    }
  }
}

function resetFormEquipo() {
  document.getElementById("titulo-form-equipo").textContent =
    "Registrar Nuevo Equipo";
  document.getElementById("equipo-form").reset();
  document.getElementById("eq-id").value = "";
  document.getElementById("eq-cantidad").value = 1;
  document.getElementById("grupo-eq-estado").style.display = "none";
  document.getElementById("btn-cancelar-equipo").style.display = "none";
}

/* ==================== 3. MANTENIMIENTOS ==================== */
async function cargarEquiposParaMantenimiento() {
  const params = new URLSearchParams();
  const nombre = document.getElementById("mant-filtro-nombre").value.trim();
  const lab = document.getElementById("mant-filtro-lab").value;
  const estado = document.getElementById("mant-filtro-estado").value;

  if (nombre) params.set("nombre", nombre);
  if (lab) params.set("id_laboratorio", lab);
  if (estado) params.set("estado", estado);

  const query = params.toString() ? `?${params.toString()}` : "";

  try {
    equiposMantCache = await apiFetch(`/equipos${query}`);
    renderizarTablaEquiposMant();
    actualizarIndicadorEquipoSeleccionado();
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

function renderizarTablaEquiposMant() {
  const tbody = document.getElementById("tabla-equipos-mant");
  const idSeleccionado = Number(
    document.getElementById("mant-equipo-id").value,
  );

  if (equiposMantCache.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="8" class="text-muted">No se encontraron equipos con esos filtros.</td></tr>';
    return;
  }

  tbody.innerHTML = equiposMantCache
    .map((eq) => {
      const esSeleccionado = idSeleccionado === eq.id_equipo;
      const hayStock =
        eq.estado !== "Baja" && Number(eq.cantidad_disponible) > 0;
      let accionHtml = '<span class="text-muted">Sin unidades</span>';

      if (hayStock) {
        accionHtml = esSeleccionado
          ? `<button type="button" class="btn btn-success btn-sm" data-select-mant-eq="${eq.id_equipo}">Seleccionado</button>`
          : `<button type="button" class="btn btn-primary btn-sm" data-select-mant-eq="${eq.id_equipo}">Seleccionar</button>`;
      }

      return `
        <tr>
          <td>${eq.id_equipo}</td>
          <td><strong>${escapeHTML(eq.nombre)}</strong></td>
          <td>${escapeHTML(eq.numero_serie || "S/N")}</td>
          <td>${escapeHTML(eq.categoria_nombre)}</td>
          <td>${escapeHTML(eq.laboratorio_nombre)}</td>
          <td><strong>${eq.cantidad_disponible}</strong> / ${eq.cantidad_total}</td>
          <td>${badgeEstado(eq.estado)}</td>
          <td>${accionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function actualizarIndicadorEquipoSeleccionado() {
  const infoEl = document.getElementById("mant-equipo-seleccionado-info");
  const inputCant = document.getElementById("mant-cantidad");
  const idSeleccionado = Number(
    document.getElementById("mant-equipo-id").value,
  );

  if (!idSeleccionado) {
    infoEl.textContent = "";
    inputCant.removeAttribute("max");
    return;
  }

  const eq = equiposMantCache.find((x) => x.id_equipo === idSeleccionado);
  if (eq) {
    infoEl.textContent = `Equipo seleccionado: #${eq.id_equipo} — ${eq.nombre} (${eq.cantidad_disponible} disponible(s))`;
    inputCant.max = eq.cantidad_disponible;
  } else {
    infoEl.textContent = `Equipo seleccionado: ID #${idSeleccionado}`;
  }
}

function manejarSeleccionEquipoMant(e) {
  const btn = e.target.closest("button[data-select-mant-eq]");
  if (!btn) return;

  const id = Number(btn.dataset.selectMantEq);
  document.getElementById("mant-equipo-id").value = id;
  document.getElementById("mant-cantidad").value = 1;
  actualizarIndicadorEquipoSeleccionado();
  renderizarTablaEquiposMant();

  const inputDesc = document.getElementById("mant-desc");
  inputDesc.focus();
  document
    .getElementById("mant-form")
    .scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderizarTablaMantenimientos(lista, mensajeVacio) {
  const tbody = document.getElementById("tabla-mantenimientos");

  if (lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-muted">${escapeHTML(mensajeVacio)}</td></tr>`;
    return;
  }

  tbody.innerHTML = lista
    .map(
      (m) => `
      <tr>
        <td>#${m.id_mantenimiento}</td>
        <td><strong>${escapeHTML(m.equipo_nombre)}</strong><br><span class="text-muted">${escapeHTML(m.numero_serie || "S/N")}</span></td>
        <td><strong>${m.cantidad || 1}</strong></td>
        <td>${badgeEstado(m.equipo_estado)}</td>
        <td>${escapeHTML(m.responsable_nombre)}</td>
        <td>${formatearFecha(m.fecha_inicio)}</td>
        <td>${m.fecha_fin ? formatearFecha(m.fecha_fin) : badgeEstado("En mantenimiento")}</td>
        <td>${escapeHTML(m.descripcion)}</td>
        <td>
          ${!m.fecha_fin ? `<button class="btn btn-success btn-sm" data-cerrar-mant="${m.id_mantenimiento}">Cerrar y Liberar</button>` : '<span class="text-muted">Cerrado</span>'}
        </td>
      </tr>`,
    )
    .join("");
}

async function cargarMantenimientosActivos() {
  filtroMantActivo = false;
  document.getElementById("subtitulo-mant").textContent =
    "Mostrando equipos actualmente en mantenimiento";
  try {
    const lista = await apiFetch("/mantenimiento?activos=true");
    renderizarTablaMantenimientos(
      lista,
      "No hay equipos en mantenimiento actualmente.",
    );
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function buscarMantenimientos() {
  const criterio = document.getElementById("mant-criterio").value;
  const valor = document.getElementById("mant-valor").value.trim();
  if (!valor) return;

  filtroMantActivo = true;
  document.getElementById("subtitulo-mant").textContent =
    `Resultados de busqueda (${criterio === "id" ? "ID" : "Equipo"}: "${valor}")`;

  const params = new URLSearchParams();
  if (criterio === "id") params.set("id_mantenimiento", valor);
  else params.set("nombre_equipo", valor);

  try {
    const lista = await apiFetch(`/mantenimiento?${params.toString()}`);
    renderizarTablaMantenimientos(
      lista,
      "No se encontraron registros de mantenimiento con ese criterio.",
    );
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function refrescarMantenimientoActual() {
  if (
    filtroMantActivo &&
    document.getElementById("mant-valor").value.trim() !== ""
  ) {
    await buscarMantenimientos();
  } else {
    await cargarMantenimientosActivos();
  }
}

async function crearMantenimiento(e) {
  e.preventDefault();
  const id_equipo = Number(document.getElementById("mant-equipo-id").value);
  const cantidad = Number(document.getElementById("mant-cantidad").value) || 1;
  const descripcion = document.getElementById("mant-desc").value.trim();

  if (!id_equipo) return;

  try {
    const resp = await apiFetch("/mantenimiento", {
      method: "POST",
      body: JSON.stringify({ id_equipo, cantidad, descripcion }),
    });
    mostrarAlerta(
      "global-alert",
      `${resp.mensaje} (ID Mantenimiento: #${resp.id_mantenimiento})`,
      "success",
    );
    document.getElementById("mant-form").reset();
    document.getElementById("mant-cantidad").value = 1;
    document.getElementById("mant-equipo-seleccionado-info").textContent = "";
    await Promise.all([
      cargarEquiposParaMantenimiento(),
      refrescarMantenimientoActual(),
      refrescarInventarioActual(),
    ]);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function manejarClickMantenimiento(e) {
  const btn = e.target.closest("button[data-cerrar-mant]");
  if (!btn) return;
  const id = Number(btn.dataset.cerrarMant);

  try {
    const resp = await apiFetch(`/mantenimiento/${id}/cerrar`, {
      method: "PATCH",
      body: JSON.stringify({ notas_cierre: "Revision completada" }),
    });
    mostrarAlerta("global-alert", resp.mensaje, "success");
    await Promise.all([
      cargarEquiposParaMantenimiento(),
      refrescarMantenimientoActual(),
      refrescarInventarioActual(),
    ]);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}
