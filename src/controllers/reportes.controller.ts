import { Request, Response } from "express";
import { RowDataPacket } from "mysql2";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { pool } from "../db";

const TIPOS_VALIDOS = [
  "mas-prestados",
  "vencidos",
  "inventario",
  "por-encargado",
  "mantenimientos-todos",
  "mantenimientos-activos",
  "mantenimientos-cerrados",
] as const;

type TipoReporte = (typeof TIPOS_VALIDOS)[number];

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
  await pool.execute(
    "UPDATE PRESTAMO SET estado = 'Vencido' WHERE estado = 'Activo' AND fecha_limite < NOW()",
  );

  if (tipo === "por-encargado") {
    const condiciones = ["p.id_encargado IS NOT NULL"];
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
      `SELECT CONCAT(enc.nombre, ' (ID: ', enc.id_usuario, ')') AS encargado,
              r.nombre AS rol,
              p.id_prestamo,
              CONCAT(alu.nombre, ' (ID: ', alu.id_usuario, ')') AS alumno,
              GROUP_CONCAT(CONCAT(e.nombre, ' (x', COALESCE(dp.cantidad, 1), ')') SEPARATOR ', ') AS equipos,
              COALESCE(p.fecha_inicio, p.fecha_prestamo) AS fecha_prestamo,
              p.estado
       FROM PRESTAMO p
       INNER JOIN USUARIO enc ON p.id_encargado = enc.id_usuario
       INNER JOIN ROL r ON enc.id_rol = r.id_rol
       INNER JOIN USUARIO alu ON p.id_usuario = alu.id_usuario
       INNER JOIN DETALLE_PRESTAMO dp ON p.id_prestamo = dp.id_prestamo
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       WHERE ${condiciones.join(" AND ")}
       GROUP BY enc.id_usuario, enc.nombre, r.nombre, p.id_prestamo, alu.id_usuario, alu.nombre,
                COALESCE(p.fecha_inicio, p.fecha_prestamo), p.estado
       ORDER BY enc.nombre ASC, p.id_prestamo DESC`,
      params,
    );

    return {
      titulo: "Reporte de Prestamos por Encargado / Administrador",
      columnas: [
        { header: "Encargado / Admin", key: "encargado", width: 32 },
        { header: "Rol", key: "rol", width: 16 },
        { header: "Folio", key: "id_prestamo", width: 10 },
        { header: "Alumno", key: "alumno", width: 30 },
        { header: "Equipos Prestados", key: "equipos", width: 36 },
        { header: "Fecha", key: "fecha_prestamo", width: 15 },
        { header: "Estado", key: "estado", width: 15 },
      ],
      filas: rows.map((r) => ({
        encargado: r.encargado,
        rol: r.rol,
        id_prestamo: `#${r.id_prestamo}`,
        alumno: r.alumno,
        equipos: r.equipos,
        fecha_prestamo: formatearFechaCorta(r.fecha_prestamo),
        estado: r.estado,
      })),
    };
  }

  if (
    tipo === "mantenimientos-todos" ||
    tipo === "mantenimientos-activos" ||
    tipo === "mantenimientos-cerrados"
  ) {
    const condiciones: string[] = [];
    const params: string[] = [];

    if (tipo === "mantenimientos-activos") {
      condiciones.push("m.fecha_fin IS NULL");
    } else if (tipo === "mantenimientos-cerrados") {
      condiciones.push("m.fecha_fin IS NOT NULL");
    }

    if (fechaInicio) {
      condiciones.push("m.fecha_inicio >= ?");
      params.push(fechaInicio);
    }
    if (fechaFin) {
      condiciones.push("m.fecha_inicio <= ?");
      params.push(fechaFin);
    }

    const whereClause =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    const titulosMant: Record<string, string> = {
      "mantenimientos-todos": "Reporte General de Mantenimientos",
      "mantenimientos-activos": "Reporte de Mantenimientos Activos (En Curso)",
      "mantenimientos-cerrados": "Reporte de Mantenimientos Cerrados",
    };

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT m.id_mantenimiento, e.nombre AS equipo, COALESCE(e.numero_serie, 'S/N') AS numero_serie,
              COALESCE(m.cantidad, 1) AS cantidad,
              CONCAT(u.nombre, ' (ID: ', u.id_usuario, ')') AS responsable,
              m.fecha_inicio, m.fecha_fin,
              CASE WHEN m.fecha_fin IS NULL THEN 'En mantenimiento' ELSE 'Cerrado' END AS estado_mant,
              m.descripcion
       FROM MANTENIMIENTO m
       INNER JOIN EQUIPO e ON m.id_equipo = e.id_equipo
       INNER JOIN USUARIO u ON m.id_responsable = u.id_usuario
       ${whereClause}
       ORDER BY m.id_mantenimiento DESC`,
      params,
    );

    return {
      titulo: titulosMant[tipo] || "Reporte de Mantenimientos",
      columnas: [
        { header: "ID Mant.", key: "id_mantenimiento", width: 12 },
        { header: "Equipo", key: "equipo", width: 28 },
        { header: "No. Serie", key: "numero_serie", width: 16 },
        { header: "Unidades", key: "cantidad", width: 12 },
        { header: "Responsable", key: "responsable", width: 30 },
        { header: "Inicio", key: "fecha_inicio", width: 14 },
        { header: "Fin", key: "fecha_fin", width: 14 },
        { header: "Estado", key: "estado_mant", width: 18 },
        { header: "Descripcion", key: "descripcion", width: 34 },
      ],
      filas: rows.map((r) => ({
        id_mantenimiento: `#${r.id_mantenimiento}`,
        equipo: r.equipo,
        numero_serie: r.numero_serie,
        cantidad: Number(r.cantidad),
        responsable: r.responsable,
        fecha_inicio: formatearFechaCorta(r.fecha_inicio),
        fecha_fin: formatearFechaCorta(r.fecha_fin),
        estado_mant: r.estado_mant,
        descripcion: r.descripcion,
      })),
    };
  }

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
              COALESCE(SUM(dp.cantidad), 0) AS unidades_prestadas,
              MAX(COALESCE(p.fecha_inicio, p.fecha_prestamo)) AS ultimo_prestamo
       FROM DETALLE_PRESTAMO dp
       INNER JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
       INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
       WHERE ${condiciones.join(" AND ")}
       GROUP BY e.id_equipo, e.nombre, e.numero_serie, c.nombre, l.nombre
       ORDER BY unidades_prestadas DESC, total_prestamos DESC, e.nombre ASC`,
      params,
    );

    return {
      titulo: "Reporte de Equipos Mas Prestados",
      columnas: [
        { header: "ID", key: "id_equipo", width: 10 },
        { header: "Equipo", key: "equipo", width: 32 },
        { header: "No. Serie", key: "numero_serie", width: 18 },
        { header: "Categoria", key: "categoria", width: 24 },
        { header: "Laboratorio", key: "laboratorio", width: 26 },
        { header: "Solicitudes", key: "total_prestamos", width: 14 },
        { header: "Unidades Prestadas", key: "unidades_prestadas", width: 18 },
        { header: "Ultimo Prestamo", key: "ultimo_prestamo", width: 18 },
      ],
      filas: rows.map((r) => ({
        id_equipo: r.id_equipo,
        equipo: r.equipo,
        numero_serie: r.numero_serie,
        categoria: r.categoria,
        laboratorio: r.laboratorio,
        total_prestamos: Number(r.total_prestamos),
        unidades_prestadas: Number(r.unidades_prestadas),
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
      `SELECT p.id_prestamo,
              CONCAT(u.nombre, ' (ID: ', u.id_usuario, ')') AS alumno,
              u.correo, p.fecha_limite,
              GREATEST(1, DATEDIFF(NOW(), p.fecha_limite)) AS dias_retraso,
              GROUP_CONCAT(CONCAT(e.nombre, ' (x', COALESCE(dp.cantidad, 1), ')') SEPARATOR ', ') AS equipos
       FROM PRESTAMO p
       INNER JOIN USUARIO u ON p.id_usuario = u.id_usuario
       INNER JOIN DETALLE_PRESTAMO dp ON p.id_prestamo = dp.id_prestamo
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       WHERE ${condiciones.join(" AND ")}
       GROUP BY p.id_prestamo, u.id_usuario, u.nombre, u.correo, p.fecha_limite
       ORDER BY dias_retraso DESC`,
      params,
    );

    return {
      titulo: "Reporte de Prestamos Vencidos",
      columnas: [
        { header: "Folio", key: "id_prestamo", width: 10 },
        { header: "Alumno", key: "alumno", width: 32 },
        { header: "Correo", key: "correo", width: 26 },
        { header: "Equipos", key: "equipos", width: 35 },
        { header: "Fecha Limite", key: "fecha_limite", width: 16 },
        { header: "Dias Retraso", key: "dias_retraso", width: 15 },
      ],
      filas: rows.map((r) => ({
        id_prestamo: `#${r.id_prestamo}`,
        alumno: r.alumno,
        correo: r.correo,
        equipos: r.equipos,
        fecha_limite: formatearFechaCorta(r.fecha_limite),
        dias_retraso: Number(r.dias_retraso),
      })),
    };
  }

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
            e.cantidad_disponible, e.cantidad_total,
            c.nombre AS categoria, l.nombre AS laboratorio, e.estado,
            COALESCE(SUM(dp.cantidad), 0) AS unidades_prestadas_periodo
     FROM EQUIPO e
     INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
     INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
     LEFT JOIN DETALLE_PRESTAMO dp ON e.id_equipo = dp.id_equipo
     LEFT JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo AND ${condicionesJoin.join(" AND ")}
     GROUP BY e.id_equipo, e.nombre, e.numero_serie, e.cantidad_disponible, e.cantidad_total, c.nombre, l.nombre, e.estado
     ORDER BY e.estado ASC, e.nombre ASC`,
    params,
  );

  return {
    titulo: "Reporte de Estado del Inventario",
    columnas: [
      { header: "ID", key: "id_equipo", width: 10 },
      { header: "Equipo", key: "equipo", width: 32 },
      { header: "No. Serie", key: "numero_serie", width: 18 },
      { header: "Disponibles / Total", key: "stock", width: 20 },
      { header: "Categoria", key: "categoria", width: 24 },
      { header: "Laboratorio", key: "laboratorio", width: 26 },
      { header: "Estado Actual", key: "estado", width: 18 },
      {
        header: "Unidades Prestadas",
        key: "unidades_prestadas_periodo",
        width: 20,
      },
    ],
    filas: rows.map((r) => ({
      id_equipo: r.id_equipo,
      equipo: r.equipo,
      numero_serie: r.numero_serie,
      stock: `${r.cantidad_disponible} / ${r.cantidad_total}`,
      categoria: r.categoria,
      laboratorio: r.laboratorio,
      estado: r.estado,
      unidades_prestadas_periodo: Number(r.unidades_prestadas_periodo),
    })),
  };
}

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

  if (!TIPOS_VALIDOS.includes(tipo)) {
    res.status(400).json({ mensaje: "Tipo de reporte invalido." });
    return;
  }

  if (!validarRangoFechas(fechaInicio, fechaFin)) {
    res
      .status(400)
      .json({ mensaje: "Formato de fecha invalido. Usa YYYY-MM-DD." });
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

  if (!TIPOS_VALIDOS.includes(tipo)) {
    res.status(400).json({ mensaje: "Tipo de reporte invalido." });
    return;
  }

  if (!validarRangoFechas(fechaInicio, fechaFin)) {
    res
      .status(400)
      .json({ mensaje: "Formato de fecha invalido. Usa YYYY-MM-DD." });
    return;
  }

  try {
    const reporte = await construirDatosReporte(tipo, fechaInicio, fechaFin);
    const rangoTexto =
      fechaInicio || fechaFin
        ? `Periodo: ${fechaInicio || "Inicio"} al ${fechaFin || "Actualidad"}`
        : "Periodo: Historico completo";

    if (formato === "excel") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Reporte");

      sheet.mergeCells(1, 1, 1, reporte.columnas.length);
      const titleCell = sheet.getCell("A1");
      titleCell.value = `Administrador de laboratorios UAA - ${reporte.titulo} (${rangoTexto})`;
      titleCell.font = { bold: true, size: 12, color: { argb: "FF1B396A" } };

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
      .text("Administrador de laboratorios - UAA", { align: "left" });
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
