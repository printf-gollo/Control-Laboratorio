import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db";

// GET /api/mantenimiento - Buscar mantenimientos por ID o nombre de equipo
export const listarMantenimientos = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { activos, id_mantenimiento, nombre_equipo } = req.query;

  const condiciones: string[] = [];
  const parametros: (string | number)[] = [];

  if (activos === "true") {
    condiciones.push("m.fecha_fin IS NULL");
  }

  if (typeof id_mantenimiento === "string" && id_mantenimiento.trim() !== "") {
    const mantId = Number(id_mantenimiento);
    if (!Number.isInteger(mantId) || mantId <= 0) {
      res
        .status(400)
        .json({ mensaje: "El ID de mantenimiento debe ser numérico." });
      return;
    }
    condiciones.push("m.id_mantenimiento = ?");
    parametros.push(mantId);
  }

  if (typeof nombre_equipo === "string" && nombre_equipo.trim() !== "") {
    condiciones.push("e.nombre LIKE ?");
    parametros.push(`%${nombre_equipo.trim()}%`);
  }

  const whereClause =
    condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT m.id_mantenimiento, m.id_equipo, m.cantidad, e.nombre AS equipo_nombre, e.numero_serie,
              e.estado AS equipo_estado, e.cantidad_disponible, e.cantidad_total,
              m.id_responsable, u.nombre AS responsable_nombre,
              m.fecha_inicio, m.fecha_fin, m.descripcion
       FROM MANTENIMIENTO m
       INNER JOIN EQUIPO e ON m.id_equipo = e.id_equipo
       INNER JOIN USUARIO u ON m.id_responsable = u.id_usuario
       ${whereClause}
       ORDER BY m.id_mantenimiento DESC`,
      parametros,
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar mantenimientos:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al obtener mantenimientos." });
  }
};

// POST /api/mantenimiento - Registrar nuevo mantenimiento por unidades disponibles
export const registrarMantenimiento = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({
        mensaje: "Datos de mantenimiento inválidos.",
        errores: errores.array(),
      });
    return;
  }

  const { id_equipo, cantidad, descripcion } = req.body;
  const cantMant = cantidad !== undefined ? Number(cantidad) : 1;

  if (!Number.isInteger(cantMant) || cantMant < 1) {
    res
      .status(400)
      .json({
        mensaje: "La cantidad de unidades a mantenimiento debe ser al menos 1.",
      });
    return;
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [eqRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id_equipo, nombre, estado, cantidad_disponible FROM EQUIPO WHERE id_equipo = ? FOR UPDATE",
      [id_equipo],
    );

    const equipo = eqRows[0];
    if (!equipo) {
      await connection.rollback();
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    if (equipo.estado === "Baja") {
      await connection.rollback();
      res
        .status(400)
        .json({
          mensaje: "No se puede enviar a mantenimiento un equipo dado de baja.",
        });
      return;
    }

    const dispActual = Number(equipo.cantidad_disponible);
    if (dispActual < cantMant) {
      await connection.rollback();
      res.status(400).json({
        mensaje: `Solo hay ${dispActual} unidad(es) disponible(s) de "${equipo.nombre}" para enviar a mantenimiento.`,
      });
      return;
    }

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO MANTENIMIENTO (id_equipo, id_responsable, cantidad, fecha_inicio, descripcion)
       VALUES (?, ?, ?, CURDATE(), ?)`,
      [id_equipo, req.user?.id_usuario || 1, cantMant, descripcion.trim()],
    );

    const nuevaDisponible = dispActual - cantMant;
    const nuevoEstado =
      nuevaDisponible === 0 ? "En mantenimiento" : "Disponible";

    await connection.execute(
      "UPDATE EQUIPO SET cantidad_disponible = ?, estado = ? WHERE id_equipo = ?",
      [nuevaDisponible, nuevoEstado, id_equipo],
    );

    await connection.commit();
    res.status(201).json({
      mensaje: `Mantenimiento registrado (${cantMant} unidad(es)).`,
      id_mantenimiento: result.insertId,
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al registrar mantenimiento:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al registrar mantenimiento." });
  } finally {
    connection.release();
  }
};

// PATCH /api/mantenimiento/:id/cerrar - Cerrar mantenimiento y reintegrar unidades disponibles
export const cerrarMantenimiento = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idMant = Number(req.params.id);
  if (!Number.isInteger(idMant)) {
    res.status(400).json({ mensaje: "ID de mantenimiento inválido." });
    return;
  }

  const { notas_cierre } = req.body as { notas_cierre?: string };
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute<RowDataPacket[]>(
      "SELECT id_mantenimiento, id_equipo, cantidad, fecha_fin, descripcion FROM MANTENIMIENTO WHERE id_mantenimiento = ? FOR UPDATE",
      [idMant],
    );

    const mant = rows[0];
    if (!mant) {
      await connection.rollback();
      res
        .status(404)
        .json({ mensaje: "Registro de mantenimiento no encontrado." });
      return;
    }

    if (mant.fecha_fin !== null) {
      await connection.rollback();
      res
        .status(400)
        .json({ mensaje: "Este mantenimiento ya fue cerrado anteriormente." });
      return;
    }

    const nuevaDescripcion =
      notas_cierre && notas_cierre.trim() !== ""
        ? `${mant.descripcion} | Cierre: ${notas_cierre.trim()}`
        : mant.descripcion;

    await connection.execute(
      "UPDATE MANTENIMIENTO SET fecha_fin = CURDATE(), descripcion = ? WHERE id_mantenimiento = ?",
      [nuevaDescripcion, idMant],
    );

    const [eqRows] = await connection.execute<RowDataPacket[]>(
      "SELECT cantidad_total, cantidad_disponible, estado FROM EQUIPO WHERE id_equipo = ? FOR UPDATE",
      [mant.id_equipo],
    );
    const eq = eqRows[0];
    if (!eq) {
      await connection.rollback();
      res.status(404).json({ mensaje: "Equipo asociado no encontrado." });
      return;
    }

    const cantReintegrar = Number(mant.cantidad) || 1;
    const nuevaDisponible = Math.min(
      Number(eq.cantidad_total),
      Number(eq.cantidad_disponible) + cantReintegrar,
    );
    const nuevoEstado =
      eq.estado === "Baja"
        ? "Baja"
        : nuevaDisponible > 0
          ? "Disponible"
          : eq.estado;

    await connection.execute(
      "UPDATE EQUIPO SET cantidad_disponible = ?, estado = ? WHERE id_equipo = ?",
      [nuevaDisponible, nuevoEstado, mant.id_equipo],
    );

    await connection.commit();
    res.json({
      mensaje: "Mantenimiento cerrado y unidades reintegradas al inventario.",
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al cerrar mantenimiento:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al cerrar el mantenimiento." });
  } finally {
    connection.release();
  }
};
