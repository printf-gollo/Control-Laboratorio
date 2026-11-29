import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  badgeEstado,
} from "./api.js";
import { inicializarModuloReportes } from "./reportes.js";

const sesion = protegerVista(["Administrador"]);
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
    .getElementById("tabla-usuarios")
    .addEventListener("change", cambiarRol);
  document
    .getElementById("tabla-usuarios")
    .addEventListener("click", toggleEstadoUsuario);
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
    const usuarios = await apiFetch("/usuarios");
    const tbody = document.getElementById("tabla-usuarios");

    if (usuarios.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="text-muted">No hay usuarios registrados.</td></tr>';
      return;
    }

    tbody.innerHTML = usuarios
      .map((u) => {
        const esMismo = u.id_usuario === sesion.usuario.id_usuario;
        return `
          <tr>
            <td><strong>${u.id_usuario}</strong></td>
            <td>${escapeHTML(u.nombre)}</td>
            <td>${escapeHTML(u.correo)}</td>
            <td>
              <select data-rol-id="${u.id_usuario}" ${esMismo ? "disabled" : ""}>
                <option value="Alumno" ${u.rol === "Alumno" ? "selected" : ""}>Alumno</option>
                <option value="Encargado" ${u.rol === "Encargado" ? "selected" : ""}>Encargado</option>
                <option value="Administrador" ${u.rol === "Administrador" ? "selected" : ""}>Administrador</option>
              </select>
            </td>
            <td>${u.activo ? badgeEstado("Disponible").replace("Disponible", "Activo") : badgeEstado("Baja").replace("Baja", "Inactivo")}</td>
            <td>
              ${
                esMismo
                  ? '<span class="text-muted">Sesion actual</span>'
                  : `<button class="btn ${u.activo ? "btn-danger" : "btn-success"} btn-sm" data-toggle-id="${u.id_usuario}" data-activo="${u.activo ? 1 : 0}">
                      ${u.activo ? "Desactivar" : "Activar"}
                     </button>`
              }
            </td>
          </tr>
        `;
      })
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function crearUsuario(e) {
  e.preventDefault();
  const id_usuario = document.getElementById("usr-id").value.trim();
  const nombre = document.getElementById("usr-nombre").value.trim();
  const correo = document.getElementById("usr-correo").value.trim();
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

async function cambiarRol(e) {
  const select = e.target.closest("select[data-rol-id]");
  if (!select) return;
  const id = Number(select.dataset.rolId);
  const rol = select.value;

  try {
    const resp = await apiFetch(`/usuarios/${id}/rol`, {
      method: "PATCH",
      body: JSON.stringify({ rol }),
    });
    mostrarAlerta("global-alert", resp.mensaje, "success");
    await cargarUsuarios();
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function toggleEstadoUsuario(e) {
  const btn = e.target.closest("button[data-toggle-id]");
  if (!btn) return;
  const id = Number(btn.dataset.toggleId);
  const activoActual = Number(btn.dataset.activo) === 1;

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
}
