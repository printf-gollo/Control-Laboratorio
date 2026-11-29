import { obtenerSesion, mostrarAlerta } from "./api.js";

export function inicializarModuloReportes({
  tipoId = "rep-tipo",
  inicioId = "rep-inicio",
  finId = "rep-fin",
  excelBtnId = "btn-export-excel",
  pdfBtnId = "btn-export-pdf",
} = {}) {
  document.getElementById(excelBtnId)?.addEventListener("click", () => {
    descargarArchivoReporte("excel", { tipoId, inicioId, finId });
  });

  document.getElementById(pdfBtnId)?.addEventListener("click", () => {
    descargarArchivoReporte("pdf", { tipoId, inicioId, finId });
  });
}

async function descargarArchivoReporte(formato, { tipoId, inicioId, finId }) {
  const sesion = obtenerSesion();
  if (!sesion) return;

  const tipo = document.getElementById(tipoId)?.value || "inventario";
  const inicio = document.getElementById(inicioId)?.value || "";
  const fin = document.getElementById(finId)?.value || "";

  const params = new URLSearchParams();
  params.set("tipo", tipo);
  params.set("formato", formato);
  if (inicio) params.set("fecha_inicio", inicio);
  if (fin) params.set("fecha_fin", fin);

  try {
    const response = await fetch(
      `/api/reportes/exportar?${params.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${sesion.token}`,
        },
      },
    );

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.mensaje || "No se pudo generar el reporte.");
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
