import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  badgeEstado,
} from "./api.js";
import { inicializarModuloReportes } from "./reportes.js";

const sesion = protegerVista(["Administrador"]);
let listaUsuarios = [];

if (sesion) {
  inicializar();
}

async function inicializar() {
  configurarTabs();

  inicializarModuloReportes({
    tipoId: "rep-tipo",
    inicioId: "rep-inicio",
    finId: "rep-fin",
    previewBtnId: "btn-previsualizar",
    previewContainerId: "contenedor-preview-reporte",
    excelBtnId: "btn-excel",
    pdfBtnId: "btn-pdf",
  });

  await cargarUsuarios();

  document
    .getElementById("usuario-form")
    .addEventListener("submit", crearUsuario);
  document
    .getElementById("buscar-usuario")
    .addEventListener("input", renderizarUsuarios);
  document
    .getElementById("tabla-usuarios")
    .addEventListener("click", manejarAccionUsuario);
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

async function cargarUsuarios() {
  try {
    listaUsuarios = await apiFetch("/usuarios");
    renderizarUsuarios();
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

function renderizarUsuarios() {
  const tbody = document.getElementById("tabla-usuarios");
  const termino = (document.getElementById("buscar-usuario")?.value || "")
    .trim()
    .toLowerCase();

  const filtrados = listaUsuarios.filter((u) => {
    if (!termino) return true;
    return (
      String(u.id_usuario).includes(termino) ||
      u.nombre.toLowerCase().includes(termino)
    );
  });

  if (filtrados.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="text-muted">No se encontraron usuarios con ese criterio.</td></tr>';
    return;
  }

  tbody.innerHTML = filtrados
    .map((u) => {
      const esMismo = u.id_usuario === sesion.usuario.id_usuario;
      return `
        <tr>
          <td><strong>${u.id_usuario}</strong></td>
          <td>${escapeHTML(u.nombre)}</td>
          <td>${escapeHTML(u.correo)}</td>
          <td><span class="badge badge-info">${escapeHTML(u.rol)}</span></td>
          <td>${u.activo ? badgeEstado("Disponible").replace("Disponible", "Activo") : badgeEstado("Baja").replace("Baja", "Inactivo")}</td>
          <td class="acciones-cell">
            ${
              esMismo
                ? '<span class="text-muted">Sesion actual</span>'
                : `<button class="btn ${u.activo ? "btn-danger" : "btn-success"} btn-sm" data-toggle-id="${u.id_usuario}" data-activo="${u.activo ? 1 : 0}">
                    ${u.activo ? "Desactivar" : "Activar"}
                   </button>
                   <button class="btn btn-danger btn-sm" style="background:#7f1d1d;" data-delete-id="${u.id_usuario}" data-delete-nombre="${escapeHTML(u.nombre)}">
                    Eliminar
                   </button>`
            }
          </td>
        </tr>
      `;
    })
    .join("");
}

async function crearUsuario(e) {
  e.preventDefault();
  const id_usuario = document.getElementById("usr-id").value.trim();
  const nombre = document.getElementById("usr-nombre").value.trim();
  const correo = document
    .getElementById("usr-correo")
    .value.trim()
    .toLowerCase();
  const password = document.getElementById("usr-password").value;
  const rol = document.getElementById("usr-rol").value;

  if (!/^[1-9]\d{5}$/.test(id_usuario)) {
    mostrarAlerta(
      "global-alert",
      "El ID universitario debe tener exactamente 6 digitos numericos (sin iniciar en 0).",
      "error",
    );
    return;
  }

  if (listaUsuarios.some((u) => String(u.id_usuario) === id_usuario)) {
    mostrarAlerta(
      "global-alert",
      "Ya existe una cuenta registrada con ese ID universitario.",
      "error",
    );
    return;
  }

  if (listaUsuarios.some((u) => u.correo.trim().toLowerCase() === correo)) {
    mostrarAlerta(
      "global-alert",
      "Ya existe una cuenta registrada con ese correo electronico.",
      "error",
    );
    return;
  }

  try {
    const resp = await apiFetch("/usuarios", {
      method: "POST",
      body: JSON.stringify({ id_usuario, nombre, correo, password, rol }),
    });
    mostrarAlerta(
      "global-alert",
      `${resp.mensaje} (ID: ${resp.id_usuario})`,
      "success",
    );
    document.getElementById("usuario-form").reset();
    await cargarUsuarios();
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function manejarAccionUsuario(e) {
  const btnToggle = e.target.closest("button[data-toggle-id]");
  if (btnToggle) {
    const id = Number(btnToggle.dataset.toggleId);
    const activoActual = Number(btnToggle.dataset.activo) === 1;

    try {
      const resp = await apiFetch(`/usuarios/${id}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ activo: !activoActual }),
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
      await cargarUsuarios();
    } catch (error) {
      mostrarAlerta("global-alert", error.message, "error");
    }
    return;
  }

  const btnDelete = e.target.closest("button[data-delete-id]");
  if (btnDelete) {
    const id = Number(btnDelete.dataset.deleteId);
    const nombre = btnDelete.dataset.deleteNombre || id;
    if (
      !confirm(
        `¿Seguro que deseas eliminar permanentemente la cuenta de "${nombre}" (ID: ${id})?`,
      )
    ) {
      return;
    }

    try {
      const resp = await apiFetch(`/usuarios/${id}`, {
        method: "DELETE",
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
      await cargarUsuarios();
    } catch (error) {
      mostrarAlerta("global-alert", error.message, "error");
    }
  }
}
