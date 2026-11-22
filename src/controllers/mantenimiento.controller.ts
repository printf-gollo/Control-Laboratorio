import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db";

// GET /api/mantenimiento - Listar historial y mantenimientos activos
export const listarMantenimientos = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { activos } = req.query;
  const filtro = activos === "true" ? "WHERE m.fecha_fin IS NULL" : "";

  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT m.id_mantenimiento, m.id_equipo, e.nombre AS equipo_nombre, e.numero_serie,
              m.id_responsable, u.nombre AS responsable_nombre,
              m.fecha_inicio, m.fecha_fin, m.descripcion
       FROM MANTENIMIENTO m
       INNER JOIN EQUIPO e ON m.id_equipo = e.id_equipo
       INNER JOIN USUARIO u ON m.id_responsable = u.id_usuario
       ${filtro}
       ORDER BY m.id_mantenimiento DESC`,
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar mantenimientos:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al obtener mantenimientos." });
  }
};

// POST /api/mantenimiento - Registrar nuevo mantenimiento (RF09 / CU09)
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

  const { id_equipo, descripcion } = req.body;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [eqRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id_equipo, nombre, estado FROM EQUIPO WHERE id_equipo = ? FOR UPDATE",
      [id_equipo],
    );

    const equipo = eqRows[0];
    if (!equipo) {
      await connection.rollback();
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    if (equipo.estado === "Prestado") {
      await connection.rollback();
      res
        .status(400)
        .json({
          mensaje:
            "No se puede enviar a mantenimiento un equipo que está prestado.",
        });
      return;
    }

    if (equipo.estado === "En mantenimiento") {
      await connection.rollback();
      res
        .status(400)
        .json({ mensaje: "El equipo ya se encuentra en mantenimiento." });
      return;
    }

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO MANTENIMIENTO (id_equipo, id_responsable, fecha_inicio, descripcion)
       VALUES (?, ?, CURDATE(), ?)`,
      [id_equipo, req.user?.id_usuario || 1, descripcion.trim()],
    );

    await connection.execute(
      "UPDATE EQUIPO SET estado = 'En mantenimiento' WHERE id_equipo = ?",
      [id_equipo],
    );

    await connection.commit();
    res.status(201).json({
      mensaje:
        "Mantenimiento registrado. El equipo quedó bloqueado para préstamos.",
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

// PATCH /api/mantenimiento/:id/cerrar - Cerrar mantenimiento y liberar equipo (RF09 / CU09)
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
      "SELECT id_mantenimiento, id_equipo, fecha_fin, descripcion FROM MANTENIMIENTO WHERE id_mantenimiento = ? FOR UPDATE",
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

    await connection.execute(
      "UPDATE EQUIPO SET estado = 'Disponible' WHERE id_equipo = ?",
      [mant.id_equipo],
    );

    await connection.commit();
    res.json({
      mensaje: "Mantenimiento cerrado. El equipo vuelve a estar Disponible.",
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
