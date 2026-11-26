import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  formatearFecha,
  badgeEstado,
} from "./api.js";

const sesion = protegerVista(["Encargado", "Administrador"]);
let listaPrestamosCache = [];
let listaEquiposCache = [];
let accionModalActual = null;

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
  await Promise.all([
    cargarPrestamos(),
    cargarInventario(),
    cargarMantenimientos(),
  ]);

  document
    .getElementById("filtro-estado-prestamo")
    .addEventListener("change", cargarPrestamos);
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

  // Delegacion de eventos en tablas
  document
    .getElementById("tabla-prestamos")
    .addEventListener("click", manejarClickPrestamo);
  document
    .getElementById("tabla-inventario")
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

  document.getElementById("eq-laboratorio").innerHTML = labs
    .map(
      (l) =>
        `<option value="${l.id_laboratorio}">${escapeHTML(l.nombre)}</option>`,
    )
    .join("");
}

/* ==================== PRESTAMOS ==================== */
async function cargarPrestamos() {
  const estado = document.getElementById("filtro-estado-prestamo").value;
  const query = estado ? `?estado=${encodeURIComponent(estado)}` : "";

  try {
    listaPrestamosCache = await apiFetch(`/prestamos${query}`);
    const tbody = document.getElementById("tabla-prestamos");

    if (listaPrestamosCache.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="text-muted">No hay prestamos en esta vista.</td></tr>';
      return;
    }

    tbody.innerHTML = listaPrestamosCache
      .map((p) => {
        const equiposTxt = p.equipos
          .map((e) => escapeHTML(e.equipo_nombre))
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
            <td>${escapeHTML(p.solicitante_nombre)}<br><span class="text-muted">${escapeHTML(p.solicitante_matricula || "")}</span></td>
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
        <textarea id="motivo-rechazo" rows="3" required placeholder="Indica al solicitante por que se rechaza..."></textarea>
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
          <label>${escapeHTML(eq.equipo_nombre)} - Condicion de salida</label>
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
      .map(
        (eq) => `
        <div class="card" style="background:#f9fafb; margin-bottom:0.75rem;">
          <strong>${escapeHTML(eq.equipo_nombre)}</strong>
          <div class="form-group" style="margin-top:0.5rem;">
            <label>Condicion fisica de recepcion</label>
            <select data-cond-entrada="${eq.id_equipo}">
              <option value="Bueno">Bueno (Regresa a Disponible)</option>
              <option value="Dañado">Dañado (Enviar a Mantenimiento)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Detalle de falla (si aplica)</label>
            <input type="text" data-falla="${eq.id_equipo}" placeholder="Describe el daño para mantenimiento">
          </div>
        </div>`,
      )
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
        const falla = document
          .querySelector(`[data-falla="${eq.id_equipo}"]`)
          .value.trim();
        return {
          id_equipo: eq.id_equipo,
          condicion_devolucion: cond,
          abrir_mantenimiento: cond === "Dañado",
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
      cargarInventario(),
      cargarMantenimientos(),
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

/* ==================== INVENTARIO ==================== */
async function cargarInventario() {
  try {
    listaEquiposCache = await apiFetch("/equipos");
    const tbody = document.getElementById("tabla-inventario");

    tbody.innerHTML = listaEquiposCache
      .map(
        (eq) => `
        <tr>
          <td>${eq.id_equipo}</td>
          <td><strong>${escapeHTML(eq.nombre)}</strong></td>
          <td>${escapeHTML(eq.numero_serie || "S/N")}</td>
          <td>${escapeHTML(eq.categoria_nombre)}</td>
          <td>${escapeHTML(eq.laboratorio_nombre)}</td>
          <td>${badgeEstado(eq.estado)}</td>
          <td class="acciones-cell">
            <button class="btn btn-secondary btn-sm" data-edit-eq="${eq.id_equipo}">Editar</button>
            ${eq.estado !== "Baja" ? `<button class="btn btn-danger btn-sm" data-baja-eq="${eq.id_equipo}">Baja</button>` : ""}
          </td>
        </tr>`,
      )
      .join("");

    // Actualizar select de equipos disponibles para mantenimiento
    const disponibles = listaEquiposCache.filter(
      (eq) => eq.estado === "Disponible",
    );
    document.getElementById("mant-equipo").innerHTML =
      disponibles.length > 0
        ? disponibles
            .map(
              (eq) =>
                `<option value="${eq.id_equipo}">${escapeHTML(eq.nombre)} (${escapeHTML(eq.numero_serie || "S/N")})</option>`,
            )
            .join("")
        : '<option value="">No hay equipos disponibles</option>';
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function guardarEquipo(e) {
  e.preventDefault();
  const id = document.getElementById("eq-id").value;
  const payload = {
    nombre: document.getElementById("eq-nombre").value.trim(),
    numero_serie: document.getElementById("eq-serie").value.trim(),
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
      mostrarAlerta("global-alert", resp.mensaje, "success");
    }

    resetFormEquipo();
    await cargarInventario();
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
    document.getElementById("eq-categoria").value = eq.id_categoria;
    document.getElementById("eq-laboratorio").value = eq.id_laboratorio;
    document.getElementById("eq-estado").value = eq.estado;
    document.getElementById("grupo-eq-estado").style.display = "flex";
    document.getElementById("btn-cancelar-equipo").style.display =
      "inline-flex";
    return;
  }

  const btnBaja = e.target.closest("button[data-baja-eq]");
  if (btnBaja) {
    const id = Number(btnBaja.dataset.bajaEq);
    try {
      const resp = await apiFetch(`/equipos/${id}/baja`, { method: "PATCH" });
      mostrarAlerta("global-alert", resp.mensaje, "success");
      await cargarInventario();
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
  document.getElementById("grupo-eq-estado").style.display = "none";
  document.getElementById("btn-cancelar-equipo").style.display = "none";
}

/* ==================== MANTENIMIENTOS ==================== */
async function cargarMantenimientos() {
  try {
    const lista = await apiFetch("/mantenimiento");
    const tbody = document.getElementById("tabla-mantenimientos");

    if (lista.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="7" class="text-muted">No hay mantenimientos registrados.</td></tr>';
      return;
    }

    tbody.innerHTML = lista
      .map(
        (m) => `
        <tr>
          <td>#${m.id_mantenimiento}</td>
          <td>${escapeHTML(m.equipo_nombre)}</td>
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
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function crearMantenimiento(e) {
  e.preventDefault();
  const id_equipo = Number(document.getElementById("mant-equipo").value);
  const descripcion = document.getElementById("mant-desc").value.trim();

  if (!id_equipo) return;

  try {
    const resp = await apiFetch("/mantenimiento", {
      method: "POST",
      body: JSON.stringify({ id_equipo, descripcion }),
    });
    mostrarAlerta("global-alert", resp.mensaje, "success");
    document.getElementById("mant-form").reset();
    await Promise.all([cargarMantenimientos(), cargarInventario()]);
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
    await Promise.all([cargarMantenimientos(), cargarInventario()]);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}
