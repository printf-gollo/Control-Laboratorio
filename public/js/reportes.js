import { apiFetch, obtenerSesion, escapeHTML, mostrarAlerta } from "./api.js";

export function inicializarModuloReportes() {
  const form = document.getElementById("reportes-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    await cargarVistaPreviaReporte();
  });

  document.getElementById("btn-export-excel")?.addEventListener("click", () => {
    descargarArchivoReporte("excel");
  });

  document.getElementById("btn-export-pdf")?.addEventListener("click", () => {
    descargarArchivoReporte("pdf");
  });

  cargarVistaPreviaReporte();
}

function obtenerParametrosReporte() {
  const params = new URLSearchParams();
  const tipo = document.getElementById("rep-tipo").value;
  const inicio = document.getElementById("rep-inicio").value;
  const fin = document.getElementById("rep-fin").value;

  params.set("tipo", tipo);
  if (inicio) params.set("fecha_inicio", inicio);
  if (fin) params.set("fecha_fin", fin);
  return { tipo, queryString: params.toString() };
}

async function cargarVistaPreviaReporte() {
  const { queryString } = obtenerParametrosReporte();
  try {
    const data = await apiFetch(`/reportes/datos?${queryString}`);
    document.getElementById("rep-titulo").textContent = data.titulo;

    const thead = document.getElementById("rep-thead");
    const tbody = document.getElementById("rep-tbody");

    thead.innerHTML = `<tr>${data.columnas
      .map((c) => `<th>${escapeHTML(c.header)}</th>`)
      .join("")}</tr>`;

    if (data.filas.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${data.columnas.length}" class="text-muted">No hay datos en el rango seleccionado.</td></tr>`;
      return;
    }

    tbody.innerHTML = data.filas
      .map(
        (fila) =>
          `<tr>${data.columnas
            .map((c) => `<td>${escapeHTML(fila[c.key] ?? "—")}</td>`)
            .join("")}</tr>`,
      )
      .join("");
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}

async function descargarArchivoReporte(formato) {
  const { tipo, queryString } = obtenerParametrosReporte();
  const sesion = obtenerSesion();
  if (!sesion) return;

  try {
    const response = await fetch(
      `/api/reportes/exportar?${queryString}&formato=${formato}`,
      {
        headers: {
          Authorization: `Bearer ${sesion.token}`,
        },
      },
    );

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.mensaje || "No se pudo descargar el reporte.");
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `reporte_${tipo}.${formato === "excel" ? "xlsx" : "pdf"}`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.URL.revokeObjectURL(url);
  } catch (error) {
    mostrarAlerta("global-alert", error.message, "error");
  }
}
