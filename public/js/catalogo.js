import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  formatearFecha,
  badgeEstado,
} from "./api.js";

const sesion = protegerVista(["Solicitante", "Encargado", "Administrador"]);
if (sesion) {
  inicializar();
}

const equiposSeleccionados = new Map();

async function inicializar() {
  // Enlace de regreso si entro un Encargado o Admin
  const navExtra = document.getElementById("nav-extra");
  if (sesion.usuario.rol === "Administrador") {
    navExtra.innerHTML = '<a href="/admin.html">Panel Admin</a>';
  } else if (sesion.usuario.rol === "Encargado") {
    navExtra.innerHTML = '<a href="/encargado.html">Panel Encargado</a>';
  }

  configurarTabs();
  await cargarCatalogosAuxiliares();
  await buscarEquipos();
  await cargarHistorial();

  document
    .getElementById("filtro-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await buscarEquipos();
    });

  document.getElementById("tabla-equipos").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-id]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const nombre = btn.dataset.nombre;
    if (equiposSeleccionados.has(id)) {
      equiposSeleccionados.delete(id);
    } else {
      equiposSeleccionados.set(id, nombre);
    }
    renderSeleccionados();
    buscarEquipos();
  });

  document
    .getElementById("lista-seleccionados")
    .addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-remove]");
      if (!btn) return;
      equiposSeleccionados.delete(Number(btn.dataset.remove));
      renderSeleccionados();
      buscarEquipos();
    });

  document
    .getElementById("solicitud-form")
    .addEventListener("submit", enviarSolicitud);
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
      if (btn.dataset.tab === "tab-historial") cargarHistorial();
    });
  });
}

async function cargarCatalogosAuxiliares() {
  try {
    const [categorias, laboratorios] = await Promise.all([
      apiFetch("/equipos/categorias"),
      apiFetch("/equipos/laboratorios"),
    ]);

    const selCat = document.getElementById("f-categoria");
    categorias.forEach((c) => {
      selCat.insertAdjacentHTML(
        "beforeend",
        `<option value="${c.id_categoria}">${escapeHTML(c.nombre)}</option>`,
      );
    });

    const selLab = document.getElementById("f-laboratorio");
    laboratorios.forEach((l) => {
      selLab.insertAdjacentHTML(
        "beforeend",
        `<option value="${l.id_laboratorio}">${escapeHTML(l.nombre)}</option>`,
      );
    });
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function buscarEquipos() {
  const params = new URLSearchParams();
  const nombre = document.getElementById("f-nombre").value.trim();
  const cat = document.getElementById("f-categoria").value;
  const lab = document.getElementById("f-laboratorio").value;
  const estado = document.getElementById("f-estado").value;

  if (nombre) params.set("nombre", nombre);
  if (cat) params.set("id_categoria", cat);
  if (lab) params.set("id_laboratorio", lab);
  if (estado) params.set("estado", estado);

  try {
    const equipos = await apiFetch(`/equipos?${params.toString()}`);
    const tbody = document.getElementById("tabla-equipos");

    if (equipos.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="text-muted">No se encontraron equipos con esos filtros.</td></tr>';
      return;
    }

    tbody.innerHTML = equipos
      .map((eq) => {
        const seleccionado = equiposSeleccionados.has(eq.id_equipo);
        let accionHtml = '<span class="text-muted">No disponible</span>';
        if (eq.estado === "Disponible") {
          accionHtml = seleccionado
            ? `<button type="button" class="btn btn-warning btn-sm" data-id="${eq.id_equipo}" data-nombre="${escapeHTML(eq.nombre)}">Quitar</button>`
            : `<button type="button" class="btn btn-primary btn-sm" data-id="${eq.id_equipo}" data-nombre="${escapeHTML(eq.nombre)}">Seleccionar</button>`;
        }

        return `
          <tr>
            <td><strong>${escapeHTML(eq.nombre)}</strong></td>
            <td>${escapeHTML(eq.numero_serie || "S/N")}</td>
            <td>${escapeHTML(eq.categoria_nombre)}</td>
            <td>${escapeHTML(eq.laboratorio_nombre)}</td>
            <td>${badgeEstado(eq.estado)}</td>
            <td>${accionHtml}</td>
          </tr>
        `;
      })
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

function renderSeleccionados() {
  document.getElementById("contador-seleccion").textContent =
    equiposSeleccionados.size;
  const lista = document.getElementById("lista-seleccionados");
  if (equiposSeleccionados.size === 0) {
    lista.innerHTML =
      '<li class="text-muted">Aun no has seleccionado equipos del catalogo.</li>';
    return;
  }

  lista.innerHTML = Array.from(equiposSeleccionados.entries())
    .map(
      ([id, nombre]) =>
        `<li style="margin-bottom: 0.35rem;">${escapeHTML(nombre)} <button type="button" class="btn btn-danger btn-sm" data-remove="${id}">X</button></li>`,
    )
    .join("");
}

async function enviarSolicitud(e) {
  e.preventDefault();
  if (equiposSeleccionados.size === 0) {
    mostrarAlerta(
      "global-alert",
      "Selecciona al menos un equipo disponible antes de solicitar.",
      "error",
    );
    return;
  }

  const fechaInicio = document.getElementById("fecha-inicio").value;
  const fechaLimite = document.getElementById("fecha-limite").value;
  const observaciones = document.getElementById("observaciones").value.trim();

  if (new Date(fechaLimite) <= new Date(fechaInicio)) {
    mostrarAlerta(
      "global-alert",
      "La fecha de devolucion debe ser posterior a la fecha de inicio.",
      "error",
    );
    return;
  }

  try {
    const resp = await apiFetch("/prestamos", {
      method: "POST",
      body: JSON.stringify({
        fecha_inicio: fechaInicio,
        fecha_limite: fechaLimite,
        equipos: Array.from(equiposSeleccionados.keys()),
        observaciones,
      }),
    });

    mostrarAlerta("global-alert", resp.mensaje, "success");
    equiposSeleccionados.clear();
    renderSeleccionados();
    document.getElementById("solicitud-form").reset();
    await buscarEquipos();
    await cargarHistorial();
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function cargarHistorial() {
  try {
    const prestamos = await apiFetch("/prestamos");
    const tbody = document.getElementById("tabla-historial");

    if (prestamos.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="text-muted">No tienes prestamos registrados.</td></tr>';
      return;
    }

    tbody.innerHTML = prestamos
      .map((p) => {
        const listaEq = p.equipos
          .map((eq) => escapeHTML(eq.equipo_nombre))
          .join(", ");
        const retraso =
          p.estado === "Vencido" ? ` (${p.dias_retraso} dias de retraso)` : "";
        return `
          <tr>
            <td>#${p.id_prestamo}</td>
            <td>${listaEq}</td>
            <td>${formatearFecha(p.fecha_inicio || p.fecha_prestamo)}</td>
            <td>${formatearFecha(p.fecha_limite)}</td>
            <td>${badgeEstado(p.estado)}<span class="text-muted">${retraso}</span></td>
            <td>${escapeHTML(p.observaciones || "—")}</td>
          </tr>
        `;
      })
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}
