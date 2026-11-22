import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db";

const ESTADOS_VALIDOS = [
  "Disponible",
  "Prestado",
  "En mantenimiento",
  "Baja",
] as const;

interface EquipoRow extends RowDataPacket {
  id_equipo: number;
  nombre: string;
  numero_serie: string | null;
  estado: string;
  id_categoria: number;
  categoria_nombre: string;
  id_laboratorio: number;
  laboratorio_nombre: string;
  laboratorio_ubicacion: string | null;
}

// GET /api/equipos/categorias - Obtener categorías para filtros y formularios
export const listarCategorias = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_categoria, nombre, descripcion FROM CATEGORIA ORDER BY nombre ASC",
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar categorías:", error);
    res.status(500).json({ mensaje: "Error interno al obtener categorías." });
  }
};

// GET /api/equipos/laboratorios - Obtener laboratorios para filtros y formularios
export const listarLaboratorios = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_laboratorio, nombre, ubicacion FROM LABORATORIO ORDER BY nombre ASC",
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar laboratorios:", error);
    res.status(500).json({ mensaje: "Error interno al obtener laboratorios." });
  }
};

// GET /api/equipos - Consultar catálogo y disponibilidad con filtros (RF04 / CU04 / HU03)
export const listarEquipos = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { nombre, id_categoria, id_laboratorio, estado } = req.query;

  const condiciones: string[] = [];
  const parametros: (string | number)[] = [];

  if (typeof nombre === "string" && nombre.trim() !== "") {
    condiciones.push("(e.nombre LIKE ? OR e.numero_serie LIKE ?)");
    const termino = `%${nombre.trim()}%`;
    parametros.push(termino, termino);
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
    condiciones.push("e.estado = ?");
    parametros.push(estado.trim());
  }

  const whereClause =
    condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

  try {
    const [rows] = await pool.execute<EquipoRow[]>(
      `SELECT e.id_equipo, e.nombre, e.numero_serie, e.estado,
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

// GET /api/equipos/:id - Obtener detalle de un equipo
export const obtenerEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  try {
    const [rows] = await pool.execute<EquipoRow[]>(
      `SELECT e.id_equipo, e.nombre, e.numero_serie, e.estado,
              e.id_categoria, c.nombre AS categoria_nombre,
              e.id_laboratorio, l.nombre AS laboratorio_nombre, l.ubicacion AS laboratorio_ubicacion
       FROM EQUIPO e
       INNER JOIN CATEGORIA c ON e.id_categoria = c.id_categoria
       INNER JOIN LABORATORIO l ON e.id_laboratorio = l.id_laboratorio
       WHERE e.id_equipo = ?`,
      [id],
    );

    const equipo = rows[0];
    if (!equipo) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    res.json(equipo);
  } catch (error) {
    console.error("Error al obtener equipo:", error);
    res.status(500).json({ mensaje: "Error interno al obtener el equipo." });
  }
};

// POST /api/equipos - Registrar nuevo equipo (RF03 / CU03 / HU02)
export const crearEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({
        mensaje: "Datos del equipo inválidos.",
        errores: errores.array(),
      });
    return;
  }

  const { nombre, numero_serie, id_categoria, id_laboratorio } = req.body;
  const serieLimpia =
    typeof numero_serie === "string" && numero_serie.trim() !== ""
      ? numero_serie.trim()
      : null;

  try {
    // 1. Verificar unicidad de numero_serie si se proporcionó (HU02)
    if (serieLimpia) {
      const [duplicados] = await pool.execute<RowDataPacket[]>(
        "SELECT id_equipo FROM EQUIPO WHERE numero_serie = ?",
        [serieLimpia],
      );
      if (duplicados.length > 0) {
        res
          .status(409)
          .json({
            mensaje: "Ya existe un equipo registrado con ese número de serie.",
          });
        return;
      }
    }

    // 2. Validar existencia de categoría y laboratorio
    const [cats] = await pool.execute<RowDataPacket[]>(
      "SELECT id_categoria FROM CATEGORIA WHERE id_categoria = ?",
      [id_categoria],
    );
    if (cats.length === 0) {
      res.status(400).json({ mensaje: "La categoría seleccionada no existe." });
      return;
    }

    const [labs] = await pool.execute<RowDataPacket[]>(
      "SELECT id_laboratorio FROM LABORATORIO WHERE id_laboratorio = ?",
      [id_laboratorio],
    );
    if (labs.length === 0) {
      res
        .status(400)
        .json({ mensaje: "El laboratorio seleccionado no existe." });
      return;
    }

    // 3. Insertar equipo con estado 'Disponible' (HU02)
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO EQUIPO (nombre, numero_serie, estado, id_categoria, id_laboratorio)
       VALUES (?, ?, 'Disponible', ?, ?)`,
      [nombre.trim(), serieLimpia, id_categoria, id_laboratorio],
    );

    res.status(201).json({
      mensaje: "Equipo registrado correctamente como Disponible.",
      id_equipo: result.insertId,
    });
  } catch (error) {
    console.error("Error al crear equipo:", error);
    res.status(500).json({ mensaje: "Error interno al registrar el equipo." });
  }
};

// PUT /api/equipos/:id - Actualizar información de un equipo (RF03 / CU03)
export const actualizarEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({ mensaje: "Datos inválidos.", errores: errores.array() });
    return;
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  const { nombre, numero_serie, estado, id_categoria, id_laboratorio } =
    req.body;
  const serieLimpia =
    typeof numero_serie === "string" && numero_serie.trim() !== ""
      ? numero_serie.trim()
      : null;

  if (estado && !ESTADOS_VALIDOS.includes(estado)) {
    res.status(400).json({
      mensaje: `Estado inválido. Valores permitidos: ${ESTADOS_VALIDOS.join(", ")}.`,
    });
    return;
  }

  try {
    if (serieLimpia) {
      const [duplicados] = await pool.execute<RowDataPacket[]>(
        "SELECT id_equipo FROM EQUIPO WHERE numero_serie = ? AND id_equipo != ?",
        [serieLimpia, id],
      );
      if (duplicados.length > 0) {
        res
          .status(409)
          .json({
            mensaje: "Otro equipo ya tiene registrado ese número de serie.",
          });
        return;
      }
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE EQUIPO
       SET nombre = ?, numero_serie = ?, estado = COALESCE(?, estado), id_categoria = ?, id_laboratorio = ?
       WHERE id_equipo = ?`,
      [
        nombre.trim(),
        serieLimpia,
        estado || null,
        id_categoria,
        id_laboratorio,
        id,
      ],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    res.json({ mensaje: "Equipo actualizado correctamente." });
  } catch (error) {
    console.error("Error al actualizar equipo:", error);
    res.status(500).json({ mensaje: "Error interno al actualizar el equipo." });
  }
};

// PATCH /api/equipos/:id/baja - Baja lógica del equipo (Integridad referencial / CU03)
export const darDeBajaEquipo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ mensaje: "ID de equipo inválido." });
    return;
  }

  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_equipo, estado FROM EQUIPO WHERE id_equipo = ?",
      [id],
    );

    const equipo = rows[0];
    if (!equipo) {
      res.status(404).json({ mensaje: "Equipo no encontrado." });
      return;
    }

    if (equipo.estado === "Prestado") {
      res.status(400).json({
        mensaje:
          "No se puede dar de baja un equipo que se encuentra actualmente prestado.",
      });
      return;
    }

    await pool.execute(
      "UPDATE EQUIPO SET estado = 'Baja' WHERE id_equipo = ?",
      [id],
    );

    res.json({ mensaje: "Equipo dado de baja correctamente." });
  } catch (error) {
    console.error("Error al dar de baja equipo:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al procesar la baja del equipo." });
  }
};
