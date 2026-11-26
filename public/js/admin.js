import {
  protegerVista,
  apiFetch,
  escapeHTML,
  mostrarAlerta,
  badgeEstado,
} from "./api.js";
import { inicializarModuloReportes } from "./reportes.js";

const sesion = protegerVista(["Administrador"]);
let usuariosCache = [];

if (sesion) {
  cargarUsuarios();
  inicializarModuloReportes();
  document
    .getElementById("usuario-form")
    .addEventListener("submit", guardarUsuario);
  document
    .getElementById("btn-cancelar-usr")
    .addEventListener("click", resetFormUsuario);
  document
    .getElementById("tabla-usuarios")
    .addEventListener("click", manejarClickTabla);
}

async function cargarUsuarios() {
  try {
    usuariosCache = await apiFetch("/usuarios");
    const tbody = document.getElementById("tabla-usuarios");

    tbody.innerHTML = usuariosCache
      .map((u) => {
        const esActivo = u.estado === "Activo";
        const btnEstado = esActivo
          ? `<button class="btn btn-danger btn-sm" data-estado="Inactivo" data-id="${u.id_usuario}">Desactivar</button>`
          : `<button class="btn btn-success btn-sm" data-estado="Activo" data-id="${u.id_usuario}">Reactivar</button>`;

        return `
          <tr>
            <td>${u.id_usuario}</td>
            <td><strong>${escapeHTML(u.nombre)}</strong></td>
            <td>${escapeHTML(u.correo)}</td>
            <td>${escapeHTML(u.matricula || "—")}</td>
            <td>${escapeHTML(u.rol)}</td>
            <td>${badgeEstado(u.estado)}</td>
            <td class="acciones-cell">
              <button class="btn btn-secondary btn-sm" data-edit="${u.id_usuario}">Editar</button>
              ${btnEstado}
            </td>
          </tr>
        `;
      })
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function guardarUsuario(e) {
  e.preventDefault();
  const id = document.getElementById("usr-id").value;
  const payload = {
    nombre: document.getElementById("usr-nombre").value.trim(),
    correo: document.getElementById("usr-correo").value.trim(),
    matricula: document.getElementById("usr-matricula").value.trim(),
    id_rol: Number(document.getElementById("usr-rol").value),
    password: document.getElementById("usr-password").value,
  };

  try {
    if (id) {
      const resp = await apiFetch(`/usuarios/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
    } else {
      const resp = await apiFetch("/usuarios", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
    }

    resetFormUsuario();
    await cargarUsuarios();
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function manejarClickTabla(e) {
  const btnEdit = e.target.closest("button[data-edit]");
  if (btnEdit) {
    const usr = usuariosCache.find(
      (u) => u.id_usuario === Number(btnEdit.dataset.edit),
    );
    if (!usr) return;
    document.getElementById("titulo-form-usuario").textContent =
      `Editar Usuario #${usr.id_usuario}`;
    document.getElementById("usr-id").value = usr.id_usuario;
    document.getElementById("usr-nombre").value = usr.nombre;
    document.getElementById("usr-correo").value = usr.correo;
    document.getElementById("usr-matricula").value = usr.matricula || "";
    document.getElementById("usr-rol").value = usr.id_rol;
    const passInput = document.getElementById("usr-password");
    passInput.value = "";
    passInput.required = false;
    document.getElementById("label-password").textContent =
      "Nueva contraseña (dejar vacío para conservar)";
    document.getElementById("btn-cancelar-usr").style.display = "inline-flex";
    return;
  }

  const btnEstado = e.target.closest("button[data-estado]");
  if (btnEstado) {
    const id = Number(btnEstado.dataset.id);
    const estado = btnEstado.dataset.estado;
    try {
      const resp = await apiFetch(`/usuarios/${id}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado }),
      });
      mostrarAlerta("global-alert", resp.mensaje, "success");
      await cargarUsuarios();
    } catch (error) {
      mostrarAlerta("global-alert", error.message, "error");
    }
  }
}

function resetFormUsuario() {
  document.getElementById("titulo-form-usuario").textContent =
    "Registrar Nuevo Usuario";
  document.getElementById("usuario-form").reset();
  document.getElementById("usr-id").value = "";
  const passInput = document.getElementById("usr-password");
  passInput.required = true;
  document.getElementById("label-password").textContent =
    "Contraseña (mín. 6 caracteres) *";
  document.getElementById("btn-cancelar-usr").style.display = "none";
}
