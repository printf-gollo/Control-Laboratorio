const API_BASE = "/api";

export function guardarSesion(token, usuario) {
  localStorage.setItem("token", token);
  localStorage.setItem("usuario", JSON.stringify(usuario));
}

export function obtenerSesion() {
  const token = localStorage.getItem("token");
  const rawUser = localStorage.getItem("usuario");
  if (!token || !rawUser) return null;
  try {
    return { token, usuario: JSON.parse(rawUser) };
  } catch {
    cerrarSesion();
    return null;
  }
}

export function cerrarSesion() {
  localStorage.removeItem("token");
  localStorage.removeItem("usuario");
  window.location.href = "/index.html";
}

export function redirigirPorRol(rol) {
  if (rol === "Administrador") window.location.href = "/admin.html";
  else if (rol === "Encargado") window.location.href = "/encargado.html";
  else window.location.href = "/catalogo.html";
}

export function protegerVista(rolesPermitidos) {
  const sesion = obtenerSesion();
  if (!sesion) {
    window.location.href = "/index.html";
    return null;
  }
  if (!rolesPermitidos.includes(sesion.usuario.rol)) {
    redirigirPorRol(sesion.usuario.rol);
    return null;
  }
  const userLabel = document.getElementById("user-info");
  if (userLabel) {
    userLabel.textContent = `${sesion.usuario.nombre} (${sesion.usuario.rol})`;
  }
  const btnLogout = document.getElementById("btn-logout");
  if (btnLogout) {
    btnLogout.addEventListener("click", cerrarSesion);
  }
  return sesion;
}

export async function apiFetch(endpoint, options = {}) {
  const sesion = obtenerSesion();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (sesion?.token) {
    headers["Authorization"] = `Bearer ${sesion.token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (response.status === 401 && endpoint !== "/auth/login") {
    cerrarSesion();
    throw new Error("Sesión expirada.");
  }

  if (!response.ok) {
    const detalle = data.errores?.[0]?.msg ? ` (${data.errores[0].msg})` : "";
    throw new Error(
      (data.mensaje || "Error al procesar la solicitud.") + detalle,
    );
  }

  return data;
}

// Escapa caracteres HTML para prevenir XSS al renderizar datos de BD
export function escapeHTML(valor) {
  if (valor === null || valor === undefined) return "";
  return String(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function mostrarAlerta(idElemento, mensaje, tipo = "error") {
  const el = document.getElementById(idElemento);
  if (!el) return;
  el.textContent = mensaje;
  el.className = `alert show ${tipo === "success" ? "alert-success" : "alert-error"}`;
  setTimeout(() => {
    el.classList.remove("show");
  }, 5000);
}

export function formatearFecha(fechaStr) {
  if (!fechaStr) return "—";
  const fecha = new Date(fechaStr);
  if (Number.isNaN(fecha.getTime())) return fechaStr;
  return fecha.toLocaleString("es-MX", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function badgeEstado(estado) {
  const mapa = {
    Disponible: "badge-success",
    Aprobado: "badge-success",
    Devuelto: "badge-success",
    Activo: "badge-info",
    Solicitado: "badge-warn",
    Prestado: "badge-warn",
    "En mantenimiento": "badge-warn",
    Vencido: "badge-danger",
    Rechazado: "badge-danger",
    Baja: "badge-danger",
    Inactivo: "badge-danger",
  };
  const clase = mapa[estado] || "badge-info";
  return `<span class="badge ${clase}">${escapeHTML(estado)}</span>`;
}
