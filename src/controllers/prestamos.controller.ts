import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db";

interface PrestamoRow extends RowDataPacket {
  id_prestamo: number;
  fecha_prestamo: Date;
  fecha_inicio: Date | null;
  fecha_limite: Date;
  estado: string;
  observaciones: string | null;
  id_usuario: number;
  solicitante_nombre: string;
  solicitante_matricula: string | null;
  id_encargado: number | null;
  encargado_nombre: string | null;
  dias_retraso: number;
}

interface DetalleRow extends RowDataPacket {
  id_detalle: number;
  id_prestamo: number;
  id_equipo: number;
  equipo_nombre: string;
  numero_serie: string | null;
  fecha_devolucion: Date | null;
  estado_equipo_entregado: string | null;
  condicion_devolucion: string | null;
}

// Función interna para marcar automáticamente préstamos vencidos (RF08 / HU07)
const sincronizarPrestamosVencidos = async (): Promise<void> => {
  await pool.execute(
    `UPDATE PRESTAMO 
     SET estado = 'Vencido' 
     WHERE estado = 'Activo' AND fecha_limite < NOW()`,
  );
};

// POST /api/prestamos - Solicitar préstamo (RF05 / CU05 / HU04)
export const solicitarPrestamo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({
        mensaje: "Datos de solicitud inválidos.",
        errores: errores.array(),
      });
    return;
  }

  if (!req.user) {
    res.status(401).json({ mensaje: "Usuario no autenticado." });
    return;
  }

  const idSolicitante = req.user.id_usuario;
  const { fecha_inicio, fecha_limite, equipos, observaciones } = req.body as {
    fecha_inicio: string;
    fecha_limite: string;
    equipos: number[];
    observaciones?: string;
  };

  const inicio = new Date(fecha_inicio);
  const limite = new Date(fecha_limite);

  if (Number.isNaN(inicio.getTime()) || Number.isNaN(limite.getTime())) {
    res.status(400).json({ mensaje: "Formato de fechas inválido." });
    return;
  }

  // Validar que fecha_limite sea posterior a fecha_inicio (HU04)
  if (limite <= inicio) {
    res
      .status(400)
      .json({
        mensaje:
          "La fecha de devolución debe ser posterior a la fecha de inicio.",
      });
    return;
  }

  // Validar duración máxima permitida (15 días) (HU04)
  const diffDias =
    (limite.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDias > 15) {
    res
      .status(400)
      .json({
        mensaje: "El préstamo no puede exceder el máximo permitido de 15 días.",
      });
    return;
  }

  const idsEquiposUnicos = [...new Set(equipos.map(Number))];
  if (
    idsEquiposUnicos.length === 0 ||
    idsEquiposUnicos.some((id) => !Number.isInteger(id) || id <= 0)
  ) {
    res
      .status(400)
      .json({ mensaje: "Debes seleccionar al menos un equipo válido." });
    return;
  }

  const connection = await pool.getConnection();

  try {
    await sincronizarPrestamosVencidos();

    // 1. Verificar si el usuario tiene préstamos vencidos (HU04)
    const [vencidos] = await connection.execute<RowDataPacket[]>(
      "SELECT id_prestamo FROM PRESTAMO WHERE id_usuario = ? AND estado = 'Vencido'",
      [idSolicitante],
    );
    if (vencidos.length > 0) {
      res.status(403).json({
        mensaje:
          "No puedes solicitar nuevos préstamos mientras tengas préstamos vencidos sin devolver.",
      });
      return;
    }

    await connection.beginTransaction();

    // 2. Verificar disponibilidad y traslapes para cada equipo solicitado (HU03, HU04)
    for (const idEquipo of idsEquiposUnicos) {
      const [eqRows] = await connection.execute<RowDataPacket[]>(
        "SELECT id_equipo, nombre, estado FROM EQUIPO WHERE id_equipo = ? FOR UPDATE",
        [idEquipo],
      );

      const equipo = eqRows[0];
      if (!equipo) {
        await connection.rollback();
        res
          .status(404)
          .json({ mensaje: `El equipo con ID ${idEquipo} no existe.` });
        return;
      }

      if (equipo.estado !== "Disponible") {
        await connection.rollback();
        res.status(400).json({
          mensaje: `El equipo "${equipo.nombre}" no está disponible (Estado actual: ${equipo.estado}).`,
        });
        return;
      }

      // Comprobar que no esté reservado en el mismo rango de fechas (HU04)
      const [traslapes] = await connection.execute<RowDataPacket[]>(
        `SELECT p.id_prestamo
         FROM DETALLE_PRESTAMO dp
         INNER JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo
         WHERE dp.id_equipo = ?
           AND p.estado IN ('Solicitado', 'Aprobado', 'Activo')
           AND COALESCE(p.fecha_inicio, p.fecha_prestamo) < ?
           AND p.fecha_limite > ?`,
        [idEquipo, limite, inicio],
      );

      if (traslapes.length > 0) {
        await connection.rollback();
        res.status(409).json({
          mensaje: `El equipo "${equipo.nombre}" ya cuenta con una reserva en ese rango de fechas.`,
        });
        return;
      }
    }

    // 3. Insertar encabezado en PRESTAMO con estado 'Solicitado'
    const [prestamoResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO PRESTAMO (fecha_prestamo, fecha_inicio, fecha_limite, estado, observaciones, id_usuario)
       VALUES (NOW(), ?, ?, 'Solicitado', ?, ?)`,
      [inicio, limite, observaciones?.trim() || null, idSolicitante],
    );

    const idPrestamo = prestamoResult.insertId;

    // 4. Insertar cada equipo en DETALLE_PRESTAMO (relación N:M)
    for (const idEquipo of idsEquiposUnicos) {
      await connection.execute(
        "INSERT INTO DETALLE_PRESTAMO (id_prestamo, id_equipo) VALUES (?, ?)",
        [idPrestamo, idEquipo],
      );
    }

    await connection.commit();

    res.status(201).json({
      mensaje: "Solicitud de préstamo enviada correctamente.",
      id_prestamo: idPrestamo,
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al solicitar préstamo:", error);
    res
      .status(500)
      .json({
        mensaje: "Error interno al registrar la solicitud de préstamo.",
      });
  } finally {
    connection.release();
  }
};

// GET /api/prestamos - Listar préstamos (CU06, CU10, HU07)
export const listarPrestamos = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ mensaje: "Usuario no autenticado." });
    return;
  }

  const { estado, id_equipo } = req.query;

  try {
    await sincronizarPrestamosVencidos();

    const condiciones: string[] = [];
    const parametros: (string | number)[] = [];

    // Si es Solicitante, solo ve su propio historial (CU10)
    if (req.user.rol === "Solicitante") {
      condiciones.push("p.id_usuario = ?");
      parametros.push(req.user.id_usuario);
    }

    if (typeof estado === "string" && estado.trim() !== "") {
      condiciones.push("p.estado = ?");
      parametros.push(estado.trim());
    }

    if (typeof id_equipo === "string" && id_equipo.trim() !== "") {
      const equipoId = Number(id_equipo);
      if (Number.isInteger(equipoId)) {
        condiciones.push(
          "EXISTS (SELECT 1 FROM DETALLE_PRESTAMO dp2 WHERE dp2.id_prestamo = p.id_prestamo AND dp2.id_equipo = ?)",
        );
        parametros.push(equipoId);
      }
    }

    const whereClause =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    const [prestamos] = await pool.execute<PrestamoRow[]>(
      `SELECT p.id_prestamo, p.fecha_prestamo, p.fecha_inicio, p.fecha_limite,
              p.estado, p.observaciones, p.id_usuario,
              u.nombre AS solicitante_nombre, u.matricula AS solicitante_matricula,
              p.id_encargado, enc.nombre AS encargado_nombre,
              CASE 
                WHEN p.estado = 'Vencido' THEN GREATEST(1, DATEDIFF(NOW(), p.fecha_limite))
                ELSE 0 
              END AS dias_retraso
       FROM PRESTAMO p
       INNER JOIN USUARIO u ON p.id_usuario = u.id_usuario
       LEFT JOIN USUARIO enc ON p.id_encargado = enc.id_usuario
       ${whereClause}
       ORDER BY p.id_prestamo DESC`,
      parametros,
    );

    if (prestamos.length === 0) {
      res.json([]);
      return;
    }

    // Obtener los equipos asociados a cada préstamo
    const idsPrestamos = prestamos.map((p) => p.id_prestamo);
    const placeholders = idsPrestamos.map(() => "?").join(",");

    const [detalles] = await pool.execute<DetalleRow[]>(
      `SELECT dp.id_detalle, dp.id_prestamo, dp.id_equipo,
              e.nombre AS equipo_nombre, e.numero_serie,
              dp.fecha_devolucion, dp.estado_equipo_entregado, dp.condicion_devolucion
       FROM DETALLE_PRESTAMO dp
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       WHERE dp.id_prestamo IN (${placeholders})`,
      idsPrestamos,
    );

    const resultado = prestamos.map((p) => ({
      ...p,
      equipos: detalles.filter((d) => d.id_prestamo === p.id_prestamo),
    }));

    res.json(resultado);
  } catch (error) {
    console.error("Error al listar préstamos:", error);
    res.status(500).json({ mensaje: "Error interno al obtener préstamos." });
  }
};

// PATCH /api/prestamos/:id/responder - Aprobar o rechazar solicitud (RF06 / CU06 / HU05)
export const responderSolicitud = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idPrestamo = Number(req.params.id);
  if (!Number.isInteger(idPrestamo)) {
    res.status(400).json({ mensaje: "ID de préstamo inválido." });
    return;
  }

  const { decision, observaciones } = req.body as {
    decision?: string;
    observaciones?: string;
  };

  if (decision !== "Aprobado" && decision !== "Rechazado") {
    res
      .status(400)
      .json({ mensaje: "La decisión debe ser 'Aprobado' o 'Rechazado'." });
    return;
  }

  // Regla HU05: Al rechazar, el motivo es obligatorio
  if (
    decision === "Rechazado" &&
    (!observaciones || observaciones.trim() === "")
  ) {
    res
      .status(400)
      .json({
        mensaje: "Debes especificar el motivo al rechazar una solicitud.",
      });
    return;
  }

  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_prestamo, estado FROM PRESTAMO WHERE id_prestamo = ?",
      [idPrestamo],
    );

    const prestamo = rows[0];
    if (!prestamo) {
      res.status(404).json({ mensaje: "Solicitud de préstamo no encontrada." });
      return;
    }

    if (prestamo.estado !== "Solicitado") {
      res.status(400).json({
        mensaje: `Solo se pueden responder solicitudes pendientes (Estado actual: ${prestamo.estado}).`,
      });
      return;
    }

    await pool.execute(
      `UPDATE PRESTAMO 
       SET estado = ?, id_encargado = ?, observaciones = COALESCE(?, observaciones)
       WHERE id_prestamo = ?`,
      [
        decision,
        req.user?.id_usuario || null,
        observaciones?.trim() || null,
        idPrestamo,
      ],
    );

    res.json({ mensaje: `Solicitud marcada como ${decision}.` });
  } catch (error) {
    console.error("Error al responder solicitud:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al procesar la solicitud." });
  }
};

// PATCH /api/prestamos/:id/entregar - Registrar entrega física (RF07 / CU07 / HU06)
export const registrarEntrega = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idPrestamo = Number(req.params.id);
  if (!Number.isInteger(idPrestamo)) {
    res.status(400).json({ mensaje: "ID de préstamo inválido." });
    return;
  }

  const { condiciones } = req.body as {
    condiciones?: { id_equipo: number; estado_equipo_entregado: string }[];
  };

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [pRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id_prestamo, estado FROM PRESTAMO WHERE id_prestamo = ? FOR UPDATE",
      [idPrestamo],
    );

    const prestamo = pRows[0];
    if (!prestamo) {
      await connection.rollback();
      res.status(404).json({ mensaje: "Préstamo no encontrado." });
      return;
    }

    if (prestamo.estado !== "Aprobado") {
      await connection.rollback();
      res.status(400).json({
        mensaje: `El préstamo debe estar en estado 'Aprobado' para entregarse (Estado actual: ${prestamo.estado}).`,
      });
      return;
    }

    const [detalles] = await connection.execute<RowDataPacket[]>(
      `SELECT dp.id_detalle, dp.id_equipo, e.nombre, e.estado
       FROM DETALLE_PRESTAMO dp
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       WHERE dp.id_prestamo = ? FOR UPDATE`,
      [idPrestamo],
    );

    for (const det of detalles) {
      if (det.estado !== "Disponible") {
        await connection.rollback();
        res.status(400).json({
          mensaje: `El equipo "${det.nombre}" ya no está disponible para entrega.`,
        });
        return;
      }

      const condPersonalizada = condiciones?.find(
        (c) => Number(c.id_equipo) === det.id_equipo,
      );
      const condicionSalida =
        condPersonalizada?.estado_equipo_entregado?.trim() || "Bueno";

      await connection.execute(
        "UPDATE DETALLE_PRESTAMO SET estado_equipo_entregado = ? WHERE id_detalle = ?",
        [condicionSalida, det.id_detalle],
      );

      // Al entregar, el equipo pasa a 'Prestado' (HU06)
      await connection.execute(
        "UPDATE EQUIPO SET estado = 'Prestado' WHERE id_equipo = ?",
        [det.id_equipo],
      );
    }

    await connection.execute(
      "UPDATE PRESTAMO SET estado = 'Activo', id_encargado = ? WHERE id_prestamo = ?",
      [req.user?.id_usuario || null, idPrestamo],
    );

    await connection.commit();
    res.json({ mensaje: "Entrega registrada. El préstamo ahora está Activo." });
  } catch (error) {
    await connection.rollback();
    console.error("Error al registrar entrega:", error);
    res.status(500).json({ mensaje: "Error interno al registrar la entrega." });
  } finally {
    connection.release();
  }
};

// PATCH /api/prestamos/:id/devolver - Registrar devolución (RF07 / CU08 / HU06)
export const registrarDevolucion = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idPrestamo = Number(req.params.id);
  if (!Number.isInteger(idPrestamo)) {
    res.status(400).json({ mensaje: "ID de préstamo inválido." });
    return;
  }

  const { devoluciones } = req.body as {
    devoluciones?: {
      id_equipo: number;
      condicion_devolucion: string;
      abrir_mantenimiento?: boolean;
      descripcion_falla?: string;
    }[];
  };

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [pRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id_prestamo, estado FROM PRESTAMO WHERE id_prestamo = ? FOR UPDATE",
      [idPrestamo],
    );

    const prestamo = pRows[0];
    if (!prestamo) {
      await connection.rollback();
      res.status(404).json({ mensaje: "Préstamo no encontrado." });
      return;
    }

    if (prestamo.estado !== "Activo" && prestamo.estado !== "Vencido") {
      await connection.rollback();
      res.status(400).json({
        mensaje: `Solo se pueden devolver préstamos Activos o Vencidos (Estado actual: ${prestamo.estado}).`,
      });
      return;
    }

    const [pendientes] = await connection.execute<RowDataPacket[]>(
      "SELECT id_detalle, id_equipo FROM DETALLE_PRESTAMO WHERE id_prestamo = ? AND fecha_devolucion IS NULL FOR UPDATE",
      [idPrestamo],
    );

    if (pendientes.length === 0) {
      await connection.rollback();
      res
        .status(400)
        .json({
          mensaje: "Todos los equipos de este préstamo ya fueron devueltos.",
        });
      return;
    }

    // Si no se envía lista específica, se devuelven todos los pendientes del préstamo
    const itemsAProcesar =
      devoluciones && devoluciones.length > 0
        ? pendientes.filter((p) =>
            devoluciones.some((d) => Number(d.id_equipo) === p.id_equipo),
          )
        : pendientes;

    if (itemsAProcesar.length === 0) {
      await connection.rollback();
      res
        .status(400)
        .json({
          mensaje:
            "Ninguno de los equipos indicados está pendiente en este préstamo.",
        });
      return;
    }

    for (const item of itemsAProcesar) {
      const infoDev = devoluciones?.find(
        (d) => Number(d.id_equipo) === item.id_equipo,
      );
      const condicionEntrada = infoDev?.condicion_devolucion?.trim() || "Bueno";
      const estaDanado =
        infoDev?.abrir_mantenimiento === true ||
        condicionEntrada.toLowerCase() === "dañado";

      await connection.execute(
        `UPDATE DETALLE_PRESTAMO 
         SET fecha_devolucion = NOW(), condicion_devolucion = ? 
         WHERE id_detalle = ?`,
        [condicionEntrada, item.id_detalle],
      );

      if (estaDanado) {
        // Regla HU06: Si se devuelve dañado, pasa a 'En mantenimiento' y abre registro
        await connection.execute(
          "UPDATE EQUIPO SET estado = 'En mantenimiento' WHERE id_equipo = ?",
          [item.id_equipo],
        );

        const descFalla =
          infoDev?.descripcion_falla?.trim() ||
          `Equipo devuelto dañado en el préstamo #${idPrestamo} (${condicionEntrada}).`;

        await connection.execute(
          `INSERT INTO MANTENIMIENTO (id_equipo, id_responsable, fecha_inicio, descripcion)
           VALUES (?, ?, CURDATE(), ?)`,
          [item.id_equipo, req.user?.id_usuario || 1, descFalla],
        );
      } else {
        // Al devolver en buen estado, regresa a 'Disponible' (HU06)
        await connection.execute(
          "UPDATE EQUIPO SET estado = 'Disponible' WHERE id_equipo = ?",
          [item.id_equipo],
        );
      }
    }

    // Verificar si ya se devolvieron todos los equipos del préstamo
    const [restantes] = await connection.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM DETALLE_PRESTAMO WHERE id_prestamo = ? AND fecha_devolucion IS NULL",
      [idPrestamo],
    );

    const sinDevolver = restantes[0]?.total ?? 0;
    if (sinDevolver === 0) {
      await connection.execute(
        "UPDATE PRESTAMO SET estado = 'Devuelto' WHERE id_prestamo = ?",
        [idPrestamo],
      );
    }

    await connection.commit();
    res.json({
      mensaje:
        sinDevolver === 0
          ? "Devolución registrada y préstamo cerrado como Devuelto."
          : "Devolución parcial registrada correctamente.",
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al registrar devolución:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al registrar la devolución." });
  } finally {
    connection.release();
  }
};
