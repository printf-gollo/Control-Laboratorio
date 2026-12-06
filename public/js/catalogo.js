import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  formatearFecha,
  badgeEstado,
} from "./api.js";

const sesion = protegerVista(["Alumno", "Encargado", "Administrador"]);
if (sesion) {
  inicializar();
}

const equiposSeleccionados = new Map();

async function inicializar() {
  const navExtra = document.getElementById("nav-extra");
  const esGestor =
    sesion.usuario.rol === "Encargado" ||
    sesion.usuario.rol === "Administrador";

  if (sesion.usuario.rol === "Administrador") {
    navExtra.innerHTML = '<a href="/admin.html">Panel Admin</a>';
  } else if (sesion.usuario.rol === "Encargado") {
    navExtra.innerHTML = '<a href="/encargado.html">Panel Encargado</a>';
  }

  if (esGestor) {
    document.getElementById("titulo-historial").textContent =
      "Prestamos que Acepte o Administre Personalmente";
    document.getElementById("subtitulo-historial").textContent =
      "Se muestran unicamente los prestamos gestionados bajo tu cuenta.";
    document.getElementById("col-hist-alumno").style.display = "table-cell";
  }

  configurarTabs();
  await cargarCatalogosAuxiliares();
  await Promise.all([buscarEquipos(), buscarHistorial()]);

  document
    .getElementById("filtro-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await buscarEquipos();
    });

  document
    .getElementById("btn-limpiar-catalogo")
    .addEventListener("click", async () => {
      document.getElementById("f-nombre").value = "";
      document.getElementById("f-categoria").value = "";
      document.getElementById("f-laboratorio").value = "";
      document.getElementById("f-estado").value = "";
      await buscarEquipos();
    });

  document
    .getElementById("contenedor-catalogo-labs")
    .addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-id]");
      if (!btn) return;
      const id = Number(btn.dataset.id);
      const nombre = btn.dataset.nombre;
      const max = Number(btn.dataset.max) || 1;

      if (equiposSeleccionados.has(id)) {
        equiposSeleccionados.delete(id);
        renderSeleccionados();
        buscarEquipos();
        return;
      }

      const inputCant = document.querySelector(`input[data-cant-eq="${id}"]`);
      const cantIngresada = Number(inputCant?.value);

      if (!Number.isInteger(cantIngresada) || cantIngresada < 1) {
        mostrarAlerta(
          "global-alert",
          `Ingresa una cantidad valida (minimo 1 unidad) para "${nombre}".`,
          "error",
        );
        document
          .getElementById("global-alert")
          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      if (cantIngresada > max) {
        mostrarAlerta(
          "global-alert",
          `Estas pidiendo ${cantIngresada} unidad(es) de "${nombre}", pero solo hay ${max} disponible(s).`,
          "error",
        );
        document
          .getElementById("global-alert")
          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      equiposSeleccionados.set(id, { nombre, cantidad: cantIngresada, max });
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

  document
    .getElementById("buscar-historial-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await buscarHistorial();
    });

  document
    .getElementById("btn-limpiar-historial")
    .addEventListener("click", async () => {
      document.getElementById("hist-folio").value = "";
      document.getElementById("hist-fecha").value = "";
      await buscarHistorial();
    });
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
      if (btn.dataset.tab === "tab-historial") buscarHistorial();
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

  const query = params.toString() ? `?${params.toString()}` : "";
  const contenedor = document.getElementById("contenedor-catalogo-labs");

  try {
    const equipos = await apiFetch(`/equipos${query}`);

    if (equipos.length === 0) {
      contenedor.innerHTML =
        '<p class="text-muted">No se encontraron equipos con esos criterios.</p>';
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
          .map((eq) => {
            const itemSel = equiposSeleccionados.get(eq.id_equipo);
            const hayStock =
              eq.estado !== "Baja" && Number(eq.cantidad_disponible) > 0;
            let accionHtml = '<span class="text-muted">Sin unidades</span>';

            if (hayStock) {
              const valCant = itemSel ? itemSel.cantidad : 1;
              accionHtml = itemSel
                ? `<div class="acciones-cell">
                     <input type="number" data-cant-eq="${eq.id_equipo}" value="${valCant}" min="1" disabled style="width: 68px; padding: 0.3rem 0.45rem;">
                     <button type="button" class="btn btn-warning btn-sm" data-id="${eq.id_equipo}" data-nombre="${escapeHTML(eq.nombre)}" data-max="${eq.cantidad_disponible}">Quitar</button>
                   </div>`
                : `<div class="acciones-cell">
                     <input type="number" data-cant-eq="${eq.id_equipo}" value="1" min="1" style="width: 68px; padding: 0.3rem 0.45rem;" title="Unidades a pedir">
                     <button type="button" class="btn btn-primary btn-sm" data-id="${eq.id_equipo}" data-nombre="${escapeHTML(eq.nombre)}" data-max="${eq.cantidad_disponible}">Seleccionar</button>
                   </div>`;
            }

            return `
              <tr>
                <td><strong>${escapeHTML(eq.nombre)}</strong></td>
                <td>${escapeHTML(eq.numero_serie || "S/N")}</td>
                <td>${escapeHTML(eq.categoria_nombre)}</td>
                <td><strong>${eq.cantidad_disponible}</strong> / ${eq.cantidad_total}</td>
                <td>${badgeEstado(eq.estado)}</td>
                <td>${accionHtml}</td>
              </tr>
            `;
          })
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
                    <th>Equipo</th>
                    <th>No. Serie</th>
                    <th>Categoria</th>
                    <th>Disponibles</th>
                    <th>Estado</th>
                    <th>Cantidad y Accion</th>
                  </tr>
                </thead>
                <tbody>${filasHtml}</tbody>
              </table>
            </div>
          </div>
        `;
      })
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

function renderSeleccionados() {
  let totalUnidades = 0;
  equiposSeleccionados.forEach((item) => {
    totalUnidades += item.cantidad;
  });
  document.getElementById("contador-seleccion").textContent = totalUnidades;

  const lista = document.getElementById("lista-seleccionados");
  if (equiposSeleccionados.size === 0) {
    lista.innerHTML =
      '<li class="text-muted">Aun no has seleccionado equipos.</li>';
    return;
  }

  lista.innerHTML = Array.from(equiposSeleccionados.entries())
    .map(
      ([id, item]) =>
        `<li style="margin-bottom: 0.35rem;"><strong>${escapeHTML(item.nombre)}</strong> — ${item.cantidad} unidad(es) <button type="button" class="btn btn-danger btn-sm" data-remove="${id}">X</button></li>`,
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

  for (const [, item] of equiposSeleccionados.entries()) {
    if (item.cantidad > item.max) {
      mostrarAlerta(
        "global-alert",
        `Estas pidiendo ${item.cantidad} unidad(es) de "${item.nombre}", pero solo hay ${item.max} disponible(s).`,
        "error",
      );
      return;
    }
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

  const equiposPayload = Array.from(equiposSeleccionados.entries()).map(
    ([id_equipo, item]) => ({
      id_equipo,
      cantidad: item.cantidad,
    }),
  );

  try {
    const resp = await apiFetch("/prestamos", {
      method: "POST",
      body: JSON.stringify({
        fecha_inicio: fechaInicio,
        fecha_limite: fechaLimite,
        equipos: equiposPayload,
        observaciones,
      }),
    });

    mostrarAlerta(
      "global-alert",
      `${resp.mensaje} (Folio #${resp.id_prestamo})`,
      "success",
    );
    equiposSeleccionados.clear();
    renderSeleccionados();
    document.getElementById("solicitud-form").reset();
    await Promise.all([buscarEquipos(), buscarHistorial()]);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function buscarHistorial() {
  const folio = document.getElementById("hist-folio").value.trim();
  const fecha = document.getElementById("hist-fecha").value.trim();
  const esGestor =
    sesion.usuario.rol === "Encargado" ||
    sesion.usuario.rol === "Administrador";

  const params = new URLSearchParams();
  if (esGestor) params.set("mis_gestionados", "true");
  if (folio) params.set("id_prestamo", folio);
  if (fecha) params.set("fecha", fecha);

  const query = params.toString() ? `?${params.toString()}` : "";
  const tbody = document.getElementById("tabla-historial");
  const colSpan = esGestor ? 7 : 6;

  try {
    const prestamos = await apiFetch(`/prestamos${query}`);

    if (prestamos.length === 0) {
      const msgVacio = esGestor
        ? "No tienes prestamos aceptados o administrados personalmente con esos filtros."
        : "No se encontraron prestamos o solicitudes registradas.";
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="text-muted">${msgVacio}</td></tr>`;
      return;
    }

    tbody.innerHTML = prestamos
      .map((p) => {
        const listaEq = p.equipos
          .map(
            (eq) =>
              `${escapeHTML(eq.equipo_nombre)} <strong>(x${eq.cantidad || 1})</strong>`,
          )
          .join(", ");
        const retraso =
          p.estado === "Vencido" ? ` (${p.dias_retraso} dias de retraso)` : "";
        const colAlumno = esGestor
          ? `<td>${escapeHTML(p.alumno_nombre)} <span class="text-muted">(ID: ${p.id_usuario})</span></td>`
          : "";

        return `
          <tr>
            <td><strong>#${p.id_prestamo}</strong></td>
            ${colAlumno}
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
