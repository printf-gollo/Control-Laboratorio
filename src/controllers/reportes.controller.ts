import { Request, Response } from "express";
import { RowDataPacket } from "mysql2";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { pool } from "../db";

type TipoReporte = "mas-prestados" | "vencidos" | "inventario";

interface ConfigReporte {
  titulo: string;
  columnas: { header: string; key: string; width: number }[];
  filas: Record<string, unknown>[];
}

const formatearFechaCorta = (valor: unknown): string => {
  if (!valor) return "—";
  const fecha = new Date(String(valor));
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleDateString("es-MX", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
};

const validarRangoFechas = (
  fechaInicio?: string,
  fechaFin?: string,
): boolean => {
  const regexFecha = /^\d{4}-\d{2}-\d{2}$/;
  if (fechaInicio && !regexFecha.test(fechaInicio)) return false;
  if (fechaFin && !regexFecha.test(fechaFin)) return false;
  return true;
};

async function construirDatosReporte(
  tipo: TipoReporte,
  fechaInicio?: string,
  fechaFin?: string,
): Promise<ConfigReporte> {
  // Sincronizar préstamos vencidos antes de generar cualquier reporte
  await pool.execute(
    "UPDATE PRESTAMO SET estado = 'Vencido' WHERE estado = 'Activo' AND fecha_limite < NOW()",
  );

  if (tipo === "mas-prestados") {
    const condiciones = [
      "p.estado IN ('Aprobado', 'Activo', 'Devuelto', 'Vencido')",
    ];
    const params: string[] = [];

    if (fechaInicio) {
      condiciones.push("DATE(COALESCE(p.fecha_inicio, p.fecha_prestamo)) >= ?");
      params.push(fechaInicio);
    }
    if (fechaFin) {
      condiciones.push("DATE(COALESCE(p.fecha_inicio, p.fecha_prestamo)) <= ?");
      params.push(fechaFin);
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT e.id_equipo, e.nombre AS equipo, COALESCE(e.numero_serie, 'S/N') AS numero_serie,
              c.nombre AS categoria, l.nombre AS laboratorio,
              COUNT(dp.id_detalle) AS total_prestamos,
              MAX(COALESCE(p.fecha_inicio, p.fecha_prestamo)) AS ultimo_prestamo
       FROM DETALLE_PRESTAMO dp
       INNER JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
       INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
       WHERE ${condiciones.join(" AND ")}
       GROUP BY e.id_equipo, e.nombre, e.numero_serie, c.nombre, l.nombre
       ORDER BY total_prestamos DESC, e.nombre ASC`,
      params,
    );

    return {
      titulo: "Reporte de Equipos Más Prestados",
      columnas: [
        { header: "ID", key: "id_equipo", width: 10 },
        { header: "Equipo", key: "equipo", width: 34 },
        { header: "No. Serie", key: "numero_serie", width: 18 },
        { header: "Categoría", key: "categoria", width: 26 },
        { header: "Laboratorio", key: "laboratorio", width: 28 },
        { header: "Total Préstamos", key: "total_prestamos", width: 18 },
        { header: "Último Préstamo", key: "ultimo_prestamo", width: 18 },
      ],
      filas: rows.map((r) => ({
        id_equipo: r.id_equipo,
        equipo: r.equipo,
        numero_serie: r.numero_serie,
        categoria: r.categoria,
        laboratorio: r.laboratorio,
        total_prestamos: Number(r.total_prestamos),
        ultimo_prestamo: formatearFechaCorta(r.ultimo_prestamo),
      })),
    };
  }

  if (tipo === "vencidos") {
    const condiciones = ["p.estado = 'Vencido'"];
    const params: string[] = [];

    if (fechaInicio) {
      condiciones.push("DATE(p.fecha_limite) >= ?");
      params.push(fechaInicio);
    }
    if (fechaFin) {
      condiciones.push("DATE(p.fecha_limite) <= ?");
      params.push(fechaFin);
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT p.id_prestamo, u.nombre AS solicitante, COALESCE(u.matricula, 'N/A') AS matricula,
              u.correo, p.fecha_limite,
              GREATEST(1, DATEDIFF(NOW(), p.fecha_limite)) AS dias_retraso,
              GROUP_CONCAT(e.nombre SEPARATOR ', ') AS equipos
       FROM PRESTAMO p
       INNER JOIN USUARIO u ON p.id_usuario = u.id_usuario
       INNER JOIN DETALLE_PRESTAMO dp ON p.id_prestamo = dp.id_prestamo
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       WHERE ${condiciones.join(" AND ")}
       GROUP BY p.id_prestamo, u.nombre, u.matricula, u.correo, p.fecha_limite
       ORDER BY dias_retraso DESC`,
      params,
    );

    return {
      titulo: "Reporte de Préstamos Vencidos",
      columnas: [
        { header: "Folio", key: "id_prestamo", width: 10 },
        { header: "Solicitante", key: "solicitante", width: 26 },
        { header: "Matrícula", key: "matricula", width: 15 },
        { header: "Correo", key: "correo", width: 26 },
        { header: "Equipos", key: "equipos", width: 35 },
        { header: "Fecha Límite", key: "fecha_limite", width: 16 },
        { header: "Días Retraso", key: "dias_retraso", width: 15 },
      ],
      filas: rows.map((r) => ({
        id_prestamo: `#${r.id_prestamo}`,
        solicitante: r.solicitante,
        matricula: r.matricula,
        correo: r.correo,
        equipos: r.equipos,
        fecha_limite: formatearFechaCorta(r.fecha_limite),
        dias_retraso: Number(r.dias_retraso),
      })),
    };
  }

  // Reporte por defecto: 'inventario'
  const condicionesJoin = [
    "p.estado IN ('Aprobado', 'Activo', 'Devuelto', 'Vencido')",
  ];
  const params: string[] = [];

  if (fechaInicio) {
    condicionesJoin.push(
      "DATE(COALESCE(p.fecha_inicio, p.fecha_prestamo)) >= ?",
    );
    params.push(fechaInicio);
  }
  if (fechaFin) {
    condicionesJoin.push(
      "DATE(COALESCE(p.fecha_inicio, p.fecha_prestamo)) <= ?",
    );
    params.push(fechaFin);
  }

  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT e.id_equipo, e.nombre AS equipo, COALESCE(e.numero_serie, 'S/N') AS numero_serie,
            c.nombre AS categoria, l.nombre AS laboratorio, e.estado,
            COUNT(dp.id_detalle) AS prestamos_periodo
     FROM EQUIPO e
     INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
     INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
     LEFT JOIN DETALLE_PRESTAMO dp ON e.id_equipo = dp.id_equipo
     LEFT JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo AND ${condicionesJoin.join(" AND ")}
     GROUP BY e.id_equipo, e.nombre, e.numero_serie, c.nombre, l.nombre, e.estado
     ORDER BY e.estado ASC, e.nombre ASC`,
    params,
  );

  return {
    titulo: "Reporte de Estado del Inventario",
    columnas: [
      { header: "ID", key: "id_equipo", width: 10 },
      { header: "Equipo", key: "equipo", width: 32 },
      { header: "No. Serie", key: "numero_serie", width: 18 },
      { header: "Categoría", key: "categoria", width: 25 },
      { header: "Laboratorio", key: "laboratorio", width: 26 },
      { header: "Estado Actual", key: "estado", width: 18 },
      { header: "Préstamos (Periodo)", key: "prestamos_periodo", width: 20 },
    ],
    filas: rows.map((r) => ({
      id_equipo: r.id_equipo,
      equipo: r.equipo,
      numero_serie: r.numero_serie,
      categoria: r.categoria,
      laboratorio: r.laboratorio,
      estado: r.estado,
      prestamos_periodo: Number(r.prestamos_periodo),
    })),
  };
}

// GET /api/reportes/datos - Vista previa en JSON
export const obtenerDatosReporte = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const tipo = (req.query.tipo as TipoReporte) || "inventario";
  const fechaInicio =
    typeof req.query.fecha_inicio === "string" && req.query.fecha_inicio !== ""
      ? req.query.fecha_inicio
      : undefined;
  const fechaFin =
    typeof req.query.fecha_fin === "string" && req.query.fecha_fin !== ""
      ? req.query.fecha_fin
      : undefined;

  if (!["mas-prestados", "vencidos", "inventario"].includes(tipo)) {
    res.status(400).json({ mensaje: "Tipo de reporte inválido." });
    return;
  }

  if (!validarRangoFechas(fechaInicio, fechaFin)) {
    res
      .status(400)
      .json({ mensaje: "Formato de fecha inválido. Usa YYYY-MM-DD." });
    return;
  }

  try {
    const reporte = await construirDatosReporte(tipo, fechaInicio, fechaFin);
    res.json(reporte);
  } catch (error) {
    console.error("Error al generar datos del reporte:", error);
    res.status(500).json({ mensaje: "Error interno al consultar el reporte." });
  }
};

// GET /api/reportes/exportar - Descarga en Excel (.xlsx) o PDF (.pdf)
export const exportarReporte = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const tipo = (req.query.tipo as TipoReporte) || "inventario";
  const formato = req.query.formato === "pdf" ? "pdf" : "excel";
  const fechaInicio =
    typeof req.query.fecha_inicio === "string" && req.query.fecha_inicio !== ""
      ? req.query.fecha_inicio
      : undefined;
  const fechaFin =
    typeof req.query.fecha_fin === "string" && req.query.fecha_fin !== ""
      ? req.query.fecha_fin
      : undefined;

  if (!["mas-prestados", "vencidos", "inventario"].includes(tipo)) {
    res.status(400).json({ mensaje: "Tipo de reporte inválido." });
    return;
  }

  if (!validarRangoFechas(fechaInicio, fechaFin)) {
    res
      .status(400)
      .json({ mensaje: "Formato de fecha inválido. Usa YYYY-MM-DD." });
    return;
  }

  try {
    const reporte = await construirDatosReporte(tipo, fechaInicio, fechaFin);
    const rangoTexto =
      fechaInicio || fechaFin
        ? `Periodo: ${fechaInicio || "Inicio"} al ${fechaFin || "Actualidad"}`
        : "Periodo: Histórico completo";

    if (formato === "excel") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Reporte");

      // Fila de título institucional
      sheet.mergeCells(1, 1, 1, reporte.columnas.length);
      const titleCell = sheet.getCell("A1");
      titleCell.value = `Control de Laboratorio UAA - ${reporte.titulo} (${rangoTexto})`;
      titleCell.font = { bold: true, size: 12, color: { argb: "FF1B396A" } };

      // Configurar encabezados en fila 3
      const headerRow = sheet.getRow(3);
      reporte.columnas.forEach((col, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = col.header;
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF1B396A" },
        };
        sheet.getColumn(idx + 1).width = col.width;
      });

      // Agregar filas de datos
      reporte.filas.forEach((fila, rowIdx) => {
        const row = sheet.getRow(rowIdx + 4);
        reporte.columnas.forEach((col, colIdx) => {
          row.getCell(colIdx + 1).value =
            (fila[col.key] as ExcelJS.CellValue) ?? "";
        });
      });

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="reporte_${tipo}.xlsx"`,
      );

      await workbook.xlsx.write(res);
      res.end();
      return;
    }

    // Exportación a PDF
    const doc = new PDFDocument({ margin: 40, size: "LETTER" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="reporte_${tipo}.pdf"`,
    );
    doc.pipe(res);

    doc
      .fontSize(16)
      .fillColor("#1b396a")
      .text("Control de Equipos de Laboratorio - UAA", { align: "left" });
    doc.fontSize(13).fillColor("#111827").text(reporte.titulo);
    doc
      .fontSize(9)
      .fillColor("#6b7280")
      .text(
        `${rangoTexto} | Generado el: ${new Date().toLocaleString("es-MX")}`,
      );
    doc.moveDown(1);

    if (reporte.filas.length === 0) {
      doc
        .fontSize(11)
        .fillColor("#374151")
        .text("No se encontraron registros para los filtros seleccionados.");
    } else {
      reporte.filas.forEach((fila, index) => {
        if (doc.y > 690) {
          doc.addPage();
        }

        const primeraCol = reporte.columnas[0];
        const segundaCol = reporte.columnas[1];
        const encabezadoItem = `${index + 1}. ${primeraCol ? String(fila[primeraCol.key]) : ""} - ${
          segundaCol ? String(fila[segundaCol.key]) : ""
        }`;

        doc.fontSize(10).fillColor("#1b396a").text(encabezadoItem);

        const detalles = reporte.columnas
          .slice(2)
          .map((col) => `${col.header}: ${String(fila[col.key] ?? "—")}`)
          .join("  |  ");

        doc.fontSize(9).fillColor("#374151").text(detalles);
        doc.moveDown(0.5);
        doc
          .moveTo(40, doc.y)
          .lineTo(570, doc.y)
          .strokeColor("#e5e7eb")
          .stroke();
        doc.moveDown(0.5);
      });
    }

    doc.end();
  } catch (error) {
    console.error("Error al exportar reporte:", error);
    if (!res.headersSent) {
      res
        .status(500)
        .json({ mensaje: "Error interno al exportar el reporte." });
    }
  }
};
