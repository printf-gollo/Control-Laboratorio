import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db";

interface EquipoRow extends RowDataPacket {
  id_equipo: number;
  nombre: string;
  numero_serie: string | null;
  cantidad_total: number;
  cantidad_disponible: number;
  estado: string;
  id_categoria: number;
  categoria_nombre: string;
  id_laboratorio: number;
  laboratorio_nombre: string;
  laboratorio_ubicacion: string | null;
}

// GET /api/equipos - Consultar catálogo e inventario con filtros o búsqueda exacta
export const listarEquipos = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { nombre, id_categoria, id_laboratorio, estado, id_equipo, exacto } =
    req.query;

  const condiciones: string[] = [];
  const parametros: (string | number)[] = [];

  if (typeof id_equipo === "string" && id_equipo.trim() !== "") {
    const eqId = Number(id_equipo);
    if (!Number.isInteger(eqId) || eqId <= 0) {
      res.status(400).json({ mensaje: "El ID del equipo debe ser numérico." });
      return;
    }
    condiciones.push("e.id_equipo = ?");
    parametros.push(eqId);
  }

  if (typeof nombre === "string" && nombre.trim() !== "") {
    if (exacto === "true") {
      condiciones.push("LOWER(e.nombre) = LOWER(?)");
      parametros.push(nombre.trim());
    } else {
      condiciones.push("(e.nombre LIKE ? OR e.numero_serie LIKE ?)");
      const termino = `%${nombre.trim()}%`;
      parametros.push(termino, termino);
    }
  }

  if (typeof id_categoria === "string" && id_categoria.trim() !== "") {
    const catId = Number(id_categoria);
    if (!Number.isInteger(catId)) {
      res
        .status(400)
        .json({ mensaje: "El parámetro id_categoria debe ser numérico." });
      return;
    }
    condiciones.push("e.id_categoria = ?");
    parametros.push(catId);
  }

  if (typeof id_laboratorio === "string" && id_laboratorio.trim() !== "") {
    const labId = Number(id_laboratorio);
    if (!Number.isInteger(labId)) {
      res
        .status(400)
        .json({ mensaje: "El parámetro id_laboratorio debe ser numérico." });
      return;
    }
    condiciones.push("e.id_laboratorio = ?");
    parametros.push(labId);
  }

  if (typeof estado === "string" && estado.trim() !== "") {
    if (estado.trim() === "Disponible") {
      condiciones.push("e.estado = 'Disponible' AND e.cantidad_disponible > 0");
    } else {
      condiciones.push("e.estado = ?");
      parametros.push(estado.trim());
    }
  }

  const whereClause =
    condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

  try {
    const [rows] = await pool.execute<EquipoRow[]>(
      `SELECT e.id_equipo, e.nombre, e.numero_serie, e.cantidad_total, e.cantidad_disponible, e.estado,
              e.id_categoria, c.nombre AS categoria_nombre,
              e.id_laboratorio, l.nombre AS laboratorio_nombre, l.ubicacion AS laboratorio_ubicacion
       FROM EQUIPO e
       INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
       INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
       ${whereClause}
       ORDER BY e.id_equipo DESC`,
      parametros,
    );

    res.json(rows);
  } catch (error) {
    console.error("Error al listar equipos:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al consultar el catálogo de equipos." });
  }
};

// GET /api/equipos/:id - Detalle de un equipo
export const obtenerEquipoPorId = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  try {
    const [rows] = await pool.execute<EquipoRow[]>(
      `SELECT e.id_equipo, e.nombre, e.numero_serie, e.cantidad_total, e.cantidad_disponible, e.estado,
              e.id_categoria, c.nombre AS categoria_nombre,
              e.id_laboratorio, l.nombre AS laboratorio_nombre, l.ubicacion AS laboratorio_ubicacion
       FROM EQUIPO e
       INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
       INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
       WHERE e.id_equipo = ?`,
      [id],
    );

    if (rows.length === 0) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    res.json(rows[0]);
  } catch (error) {
    console.error("Error al obtener equipo:", error);
    res.status(500).json({ mensaje: "Error interno al consultar el equipo." });
  }
};

// POST /api/equipos - Registrar nuevo equipo validando nombre y serie únicos
export const crearEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res.status(400).json({
      mensaje: "Datos de equipo inválidos.",
      errores: errores.array(),
    });
    return;
  }

  const { nombre, numero_serie, cantidad_total, id_categoria, id_laboratorio } =
    req.body;
  const nombreLimpio = String(nombre).trim();
  const serieLimpia =
    numero_serie && String(numero_serie).trim() !== ""
      ? String(numero_serie).trim()
      : null;
  const totalUnidades =
    cantidad_total !== undefined ? Number(cantidad_total) : 1;

  if (!Number.isInteger(totalUnidades) || totalUnidades < 1) {
    res
      .status(400)
      .json({ mensaje: "La cantidad total de unidades debe ser al menos 1." });
    return;
  }

  try {
    const [existeNombre] = await pool.execute<RowDataPacket[]>(
      "SELECT id_equipo FROM EQUIPO WHERE LOWER(nombre) = LOWER(?)",
      [nombreLimpio],
    );
    if (existeNombre.length > 0) {
      res.status(409).json({
        mensaje: "Ya existe un equipo registrado con ese nombre.",
      });
      return;
    }

    if (serieLimpia) {
      const [existeSerie] = await pool.execute<RowDataPacket[]>(
        "SELECT id_equipo FROM EQUIPO WHERE numero_serie = ?",
        [serieLimpia],
      );
      if (existeSerie.length > 0) {
        res.status(409).json({
          mensaje: "Ya existe un equipo registrado con ese número de serie.",
        });
        return;
      }
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO EQUIPO (nombre, numero_serie, cantidad_total, cantidad_disponible, estado, id_categoria, id_laboratorio)
       VALUES (?, ?, ?, ?, 'Disponible', ?, ?)`,
      [
        nombreLimpio,
        serieLimpia,
        totalUnidades,
        totalUnidades,
        id_categoria,
        id_laboratorio,
      ],
    );

    res.status(201).json({
      mensaje: "Equipo registrado correctamente.",
      id_equipo: result.insertId,
    });
  } catch (error) {
    console.error("Error al crear equipo:", error);
    res.status(500).json({ mensaje: "Error interno al registrar el equipo." });
  }
};

// PUT /api/equipos/:id - Actualizar equipo y sus unidades
export const actualizarEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res.status(400).json({
      mensaje: "Datos de actualización inválidos.",
      errores: errores.array(),
    });
    return;
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  const {
    nombre,
    numero_serie,
    cantidad_total,
    cantidad_disponible,
    estado,
    id_categoria,
    id_laboratorio,
  } = req.body;
  const nombreLimpio = String(nombre).trim();
  const serieLimpia =
    numero_serie && String(numero_serie).trim() !== ""
      ? String(numero_serie).trim()
      : null;

  try {
    const [actualRows] = await pool.execute<RowDataPacket[]>(
      "SELECT cantidad_total, cantidad_disponible, estado FROM EQUIPO WHERE id_equipo = ?",
      [id],
    );
    const actual = actualRows[0];
    if (!actual) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    const [existeNombre] = await pool.execute<RowDataPacket[]>(
      "SELECT id_equipo FROM EQUIPO WHERE LOWER(nombre) = LOWER(?) AND id_equipo != ?",
      [nombreLimpio, id],
    );
    if (existeNombre.length > 0) {
      res.status(409).json({
        mensaje: "Ya existe otro equipo registrado con ese nombre.",
      });
      return;
    }

    if (serieLimpia) {
      const [existeSerie] = await pool.execute<RowDataPacket[]>(
        "SELECT id_equipo FROM EQUIPO WHERE numero_serie = ? AND id_equipo != ?",
        [serieLimpia, id],
      );
      if (existeSerie.length > 0) {
        res
          .status(409)
          .json({ mensaje: "Ese número de serie ya pertenece a otro equipo." });
        return;
      }
    }

    const nuevoTotal =
      cantidad_total !== undefined
        ? Number(cantidad_total)
        : Number(actual.cantidad_total);
    if (!Number.isInteger(nuevoTotal) || nuevoTotal < 1) {
      res.status(400).json({
        mensaje: "La cantidad total debe ser un entero mayor o igual a 1.",
      });
      return;
    }

    let nuevoEstado = estado || actual.estado;
    const diferenciaTotal = nuevoTotal - Number(actual.cantidad_total);
    let nuevaDisponible =
      cantidad_disponible !== undefined
        ? Number(cantidad_disponible)
        : Math.max(0, Number(actual.cantidad_disponible) + diferenciaTotal);

    if (
      actual.estado === "Baja" &&
      nuevoEstado !== "Baja" &&
      cantidad_disponible === undefined
    ) {
      const [prestadasRows] = await pool.execute<RowDataPacket[]>(
        `SELECT COALESCE(SUM(dp.cantidad), 0) AS total
         FROM DETALLE_PRESTAMO dp
         INNER JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo
         WHERE dp.id_equipo = ? AND dp.fecha_devolucion IS NULL AND p.estado IN ('Aprobado', 'Activo', 'Vencido')`,
        [id],
      );
      const [mantRows] = await pool.execute<RowDataPacket[]>(
        `SELECT COALESCE(SUM(cantidad), 0) AS total
         FROM MANTENIMIENTO
         WHERE id_equipo = ? AND fecha_fin IS NULL`,
        [id],
      );
      const ocupadas =
        Number(prestadasRows[0]!.total) + Number(mantRows[0]!.total);
      nuevaDisponible = Math.max(0, nuevoTotal - ocupadas);
    }

    if (nuevaDisponible > nuevoTotal) {
      nuevaDisponible = nuevoTotal;
    }

    if (nuevoEstado === "Baja") {
      nuevaDisponible = 0;
    } else if (nuevaDisponible > 0 && nuevoEstado !== "En mantenimiento") {
      nuevoEstado = "Disponible";
    } else if (nuevaDisponible === 0 && nuevoEstado === "Disponible") {
      nuevoEstado = "Prestado";
    }

    await pool.execute(
      `UPDATE EQUIPO
       SET nombre = ?, numero_serie = ?, cantidad_total = ?, cantidad_disponible = ?,
           estado = ?, id_categoria = ?, id_laboratorio = ?
       WHERE id_equipo = ?`,
      [
        nombreLimpio,
        serieLimpia,
        nuevoTotal,
        nuevaDisponible,
        nuevoEstado,
        id_categoria,
        id_laboratorio,
        id,
      ],
    );

    res.json({ mensaje: "Equipo actualizado correctamente." });
  } catch (error) {
    console.error("Error al actualizar equipo:", error);
    res.status(500).json({ mensaje: "Error interno al actualizar el equipo." });
  }
};

// PATCH /api/equipos/:id/baja - Baja lógica del equipo
export const darDeBajaEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  try {
    const [activos] = await pool.execute<RowDataPacket[]>(
      `SELECT dp.id_detalle
       FROM DETALLE_PRESTAMO dp
       INNER JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo
       WHERE dp.id_equipo = ? AND dp.fecha_devolucion IS NULL AND p.estado IN ('Aprobado', 'Activo', 'Vencido')`,
      [id],
    );

    if (activos.length > 0) {
      res.status(400).json({
        mensaje:
          "No se puede dar de baja un equipo que tiene unidades prestadas o aprobadas actualmente.",
      });
      return;
    }

    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE EQUIPO SET estado = 'Baja', cantidad_disponible = 0 WHERE id_equipo = ?",
      [id],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    res.json({ mensaje: "Equipo dado de baja correctamente." });
  } catch (error) {
    console.error("Error al dar de baja equipo:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al dar de baja el equipo." });
  }
};

// DELETE /api/equipos/:id - Eliminar dispositivo del inventario
export const eliminarEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "DELETE FROM EQUIPO WHERE id_equipo = ?",
      [id],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    res.json({ mensaje: "Equipo eliminado correctamente." });
  } catch (error: unknown) {
    const err = error as { errno?: number; code?: string };
    if (err.errno === 1451 || err.code === "ER_ROW_IS_REFERENCED_2") {
      res.status(400).json({
        mensaje:
          "No se puede eliminar el equipo porque tiene préstamos o mantenimientos asociados. Dalo de baja en su lugar.",
      });
      return;
    }
    console.error("Error al eliminar equipo:", error);
    res.status(500).json({ mensaje: "Error interno al eliminar el equipo." });
  }
};

// GET /api/equipos/categorias
export const listarCategorias = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_categoria, nombre, descripcion FROM CATEGORIA ORDER BY nombre",
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar categorías:", error);
    res.status(500).json({ mensaje: "Error interno al obtener categorías." });
  }
};

// GET /api/equipos/laboratorios
export const listarLaboratorios = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_laboratorio, nombre, ubicacion FROM LABORATORIO ORDER BY nombre",
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar laboratorios:", error);
    res.status(500).json({ mensaje: "Error interno al obtener laboratorios." });
  }
};
