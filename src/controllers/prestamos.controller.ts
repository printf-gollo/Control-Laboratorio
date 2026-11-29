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
  alumno_nombre: string;
  id_encargado: number | null;
  encargado_nombre: string | null;
  dias_retraso: number;
}

interface DetalleRow extends RowDataPacket {
  id_detalle: number;
  id_prestamo: number;
  id_equipo: number;
  cantidad: number;
  equipo_nombre: string;
  numero_serie: string | null;
  fecha_devolucion: Date | null;
  estado_equipo_entregado: string | null;
  condicion_devolucion: string | null;
}

const sincronizarPrestamosVencidos = async (): Promise<void> => {
  await pool.execute(
    `UPDATE PRESTAMO 
     SET estado = 'Vencido' 
     WHERE estado = 'Activo' AND fecha_limite < NOW()`,
  );
};

// POST /api/prestamos - Solicitar prestamo con soporte de multiples unidades por equipo
export const solicitarPrestamo = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({
        mensaje: "Datos de solicitud invalidos.",
        errores: errores.array(),
      });
    return;
  }

  if (!req.user) {
    res.status(401).json({ mensaje: "Usuario no autenticado." });
    return;
  }

  const idAlumno = req.user.id_usuario;
  const { fecha_inicio, fecha_limite, equipos, observaciones } = req.body as {
    fecha_inicio: string;
    fecha_limite: string;
    equipos: Array<number | { id_equipo: number; cantidad?: number }>;
    observaciones?: string;
  };

  const inicio = new Date(fecha_inicio);
  const limite = new Date(fecha_limite);

  if (Number.isNaN(inicio.getTime()) || Number.isNaN(limite.getTime())) {
    res.status(400).json({ mensaje: "Formato de fechas invalido." });
    return;
  }

  if (limite <= inicio) {
    res
      .status(400)
      .json({
        mensaje:
          "La fecha de devolucion debe ser posterior a la fecha de inicio.",
      });
    return;
  }

  const diffDias =
    (limite.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDias > 15) {
    res
      .status(400)
      .json({
        mensaje: "El prestamo no puede exceder el maximo permitido de 15 dias.",
      });
    return;
  }

  const mapaItems = new Map<number, number>();
  for (const item of equipos) {
    const idEq =
      typeof item === "number" ? Number(item) : Number(item?.id_equipo);
    const cant = typeof item === "number" ? 1 : Number(item?.cantidad ?? 1);

    if (
      !Number.isInteger(idEq) ||
      idEq <= 0 ||
      !Number.isInteger(cant) ||
      cant < 1
    ) {
      res
        .status(400)
        .json({
          mensaje:
            "Cada equipo seleccionado debe tener un ID y cantidad validos (minimo 1).",
        });
      return;
    }
    mapaItems.set(idEq, (mapaItems.get(idEq) || 0) + cant);
  }

  if (mapaItems.size === 0) {
    res
      .status(400)
      .json({ mensaje: "Debes seleccionar al menos un equipo valido." });
    return;
  }

  const connection = await pool.getConnection();

  try {
    await sincronizarPrestamosVencidos();

    const [vencidos] = await connection.execute<RowDataPacket[]>(
      "SELECT id_prestamo FROM PRESTAMO WHERE id_usuario = ? AND estado = 'Vencido'",
      [idAlumno],
    );
    if (vencidos.length > 0) {
      res.status(403).json({
        mensaje:
          "No puedes solicitar nuevos prestamos mientras tengas prestamos vencidos sin devolver.",
      });
      return;
    }

    await connection.beginTransaction();

    for (const [idEquipo, cantidadSolicitada] of mapaItems.entries()) {
      const [eqRows] = await connection.execute<RowDataPacket[]>(
        "SELECT id_equipo, nombre, estado, cantidad_total, cantidad_disponible FROM EQUIPO WHERE id_equipo = ? FOR UPDATE",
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

      if (equipo.estado === "Baja") {
        await connection.rollback();
        res
          .status(400)
          .json({ mensaje: `El equipo "${equipo.nombre}" esta dado de baja.` });
        return;
      }

      const [mantRows] = await connection.execute<RowDataPacket[]>(
        "SELECT COALESCE(SUM(cantidad), 0) AS en_mant FROM MANTENIMIENTO WHERE id_equipo = ? AND fecha_fin IS NULL",
        [idEquipo],
      );
      const enMantenimiento = Number(mantRows[0]?.en_mant || 0);

      const [traslapeRows] = await connection.execute<RowDataPacket[]>(
        `SELECT COALESCE(SUM(dp.cantidad), 0) AS reservadas
         FROM DETALLE_PRESTAMO dp
         INNER JOIN PRESTAMO p ON dp.id_prestamo = p.id_prestamo
         WHERE dp.id_equipo = ?
           AND dp.fecha_devolucion IS NULL
           AND p.estado IN ('Solicitado', 'Aprobado', 'Activo', 'Vencido')
           AND COALESCE(p.fecha_inicio, p.fecha_prestamo) < ?
           AND p.fecha_limite > ?`,
        [idEquipo, limite, inicio],
      );
      const reservadas = Number(traslapeRows[0]?.reservadas || 0);

      const disponiblesEnRango = Math.max(
        0,
        Number(equipo.cantidad_total) - enMantenimiento - reservadas,
      );

      if (disponiblesEnRango < cantidadSolicitada) {
        await connection.rollback();
        res.status(409).json({
          mensaje: `Solo hay ${disponiblesEnRango} unidad(es) disponible(s) de "${equipo.nombre}" para las fechas seleccionadas (solicitaste ${cantidadSolicitada}).`,
        });
        return;
      }
    }

    const [prestamoResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO PRESTAMO (fecha_prestamo, fecha_inicio, fecha_limite, estado, observaciones, id_usuario)
       VALUES (NOW(), ?, ?, 'Solicitado', ?, ?)`,
      [inicio, limite, observaciones?.trim() || null, idAlumno],
    );

    const idPrestamo = prestamoResult.insertId;

    for (const [idEquipo, cantidadSolicitada] of mapaItems.entries()) {
      await connection.execute(
        "INSERT INTO DETALLE_PRESTAMO (id_prestamo, id_equipo, cantidad) VALUES (?, ?, ?)",
        [idPrestamo, idEquipo, cantidadSolicitada],
      );
    }

    await connection.commit();

    res.status(201).json({
      mensaje: "Solicitud de prestamo enviada correctamente.",
      id_prestamo: idPrestamo,
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al solicitar prestamo:", error);
    res
      .status(500)
      .json({
        mensaje: "Error interno al registrar la solicitud de prestamo.",
      });
  } finally {
    connection.release();
  }
};

// GET /api/prestamos - Listar prestamos
export const listarPrestamos = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ mensaje: "Usuario no autenticado." });
    return;
  }

  const { estado, id_equipo, id_usuario, id_prestamo, fecha, mis_gestionados } =
    req.query;

  try {
    await sincronizarPrestamosVencidos();

    const condiciones: string[] = [];
    const parametros: (string | number)[] = [];

    if (req.user.rol === "Alumno") {
      condiciones.push("p.id_usuario = ?");
      parametros.push(req.user.id_usuario);
    } else if (mis_gestionados === "true") {
      condiciones.push("p.id_encargado = ?");
      parametros.push(req.user.id_usuario);
    } else if (typeof id_usuario === "string" && id_usuario.trim() !== "") {
      if (!/^[1-9]\d{5}$/.test(id_usuario.trim())) {
        res
          .status(400)
          .json({
            mensaje:
              "El ID del alumno debe contener exactamente 6 digitos numericos.",
          });
        return;
      }
      condiciones.push("p.id_usuario = ?");
      parametros.push(Number(id_usuario.trim()));
    }

    if (typeof id_prestamo === "string" && id_prestamo.trim() !== "") {
      const folioId = Number(id_prestamo);
      if (!Number.isInteger(folioId) || folioId <= 0) {
        res
          .status(400)
          .json({ mensaje: "El folio del prestamo debe ser numerico." });
        return;
      }
      condiciones.push("p.id_prestamo = ?");
      parametros.push(folioId);
    }

    if (typeof fecha === "string" && fecha.trim() !== "") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha.trim())) {
        res
          .status(400)
          .json({ mensaje: "Formato de fecha invalido. Usa YYYY-MM-DD." });
        return;
      }
      condiciones.push(
        "(DATE(COALESCE(p.fecha_inicio, p.fecha_prestamo)) = ? OR DATE(p.fecha_prestamo) = ?)",
      );
      parametros.push(fecha.trim(), fecha.trim());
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
              u.nombre AS alumno_nombre,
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

    const idsPrestamos = prestamos.map((p) => p.id_prestamo);
    const placeholders = idsPrestamos.map(() => "?").join(",");

    const [detalles] = await pool.execute<DetalleRow[]>(
      `SELECT dp.id_detalle, dp.id_prestamo, dp.id_equipo, dp.cantidad,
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
    console.error("Error al listar prestamos:", error);
    res.status(500).json({ mensaje: "Error interno al obtener prestamos." });
  }
};

// PATCH /api/prestamos/:id/responder - Aprobar o rechazar solicitud
export const responderSolicitud = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idPrestamo = Number(req.params.id);
  if (!Number.isInteger(idPrestamo)) {
    res.status(400).json({ mensaje: "ID de prestamo invalido." });
    return;
  }

  const { decision, observaciones } = req.body as {
    decision?: string;
    observaciones?: string;
  };

  if (decision !== "Aprobado" && decision !== "Rechazado") {
    res
      .status(400)
      .json({ mensaje: "La decision debe ser 'Aprobado' o 'Rechazado'." });
    return;
  }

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
      res.status(404).json({ mensaje: "Solicitud de prestamo no encontrada." });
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

// PATCH /api/prestamos/:id/entregar - Registrar entrega fisica descontando unidades
export const registrarEntrega = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idPrestamo = Number(req.params.id);
  if (!Number.isInteger(idPrestamo)) {
    res.status(400).json({ mensaje: "ID de prestamo invalido." });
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
      res.status(404).json({ mensaje: "Prestamo no encontrado." });
      return;
    }

    if (prestamo.estado !== "Aprobado") {
      await connection.rollback();
      res.status(400).json({
        mensaje: `El prestamo debe estar en estado 'Aprobado' para entregarse (Estado actual: ${prestamo.estado}).`,
      });
      return;
    }

    const [detalles] = await connection.execute<RowDataPacket[]>(
      `SELECT dp.id_detalle, dp.id_equipo, dp.cantidad,
              e.nombre, e.estado, e.cantidad_disponible
       FROM DETALLE_PRESTAMO dp
       INNER JOIN EQUIPO e ON dp.id_equipo = e.id_equipo
       WHERE dp.id_prestamo = ? FOR UPDATE`,
      [idPrestamo],
    );

    for (const det of detalles) {
      const cantEntregar = Number(det.cantidad) || 1;
      const dispActual = Number(det.cantidad_disponible);

      if (det.estado === "Baja" || dispActual < cantEntregar) {
        await connection.rollback();
        res.status(400).json({
          mensaje: `El equipo "${det.nombre}" no tiene suficientes unidades disponibles para entrega (disponibles: ${dispActual}, requeridas: ${cantEntregar}).`,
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

      const nuevaDisponible = dispActual - cantEntregar;
      const nuevoEstadoEquipo =
        nuevaDisponible === 0 ? "Prestado" : "Disponible";

      await connection.execute(
        "UPDATE EQUIPO SET cantidad_disponible = ?, estado = ? WHERE id_equipo = ?",
        [nuevaDisponible, nuevoEstadoEquipo, det.id_equipo],
      );
    }

    await connection.execute(
      "UPDATE PRESTAMO SET estado = 'Activo', id_encargado = ? WHERE id_prestamo = ?",
      [req.user?.id_usuario || null, idPrestamo],
    );

    await connection.commit();
    res.json({ mensaje: "Entrega registrada. El prestamo ahora esta Activo." });
  } catch (error) {
    await connection.rollback();
    console.error("Error al registrar entrega:", error);
    res.status(500).json({ mensaje: "Error interno al registrar la entrega." });
  } finally {
    connection.release();
  }
};

// PATCH /api/prestamos/:id/devolver - Registrar devolucion
export const registrarDevolucion = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const idPrestamo = Number(req.params.id);
  if (!Number.isInteger(idPrestamo)) {
    res.status(400).json({ mensaje: "ID de prestamo invalido." });
    return;
  }

  const { devoluciones } = req.body as {
    devoluciones?: {
      id_equipo: number;
      condicion_devolucion: string;
      abrir_mantenimiento?: boolean;
      cantidad_danada?: number;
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
      res.status(404).json({ mensaje: "Prestamo no encontrado." });
      return;
    }

    if (prestamo.estado !== "Activo" && prestamo.estado !== "Vencido") {
      await connection.rollback();
      res.status(400).json({
        mensaje: `Solo se pueden devolver prestamos Activos o Vencidos (Estado actual: ${prestamo.estado}).`,
      });
      return;
    }

    const [pendientes] = await connection.execute<RowDataPacket[]>(
      "SELECT id_detalle, id_equipo, cantidad FROM DETALLE_PRESTAMO WHERE id_prestamo = ? AND fecha_devolucion IS NULL FOR UPDATE",
      [idPrestamo],
    );

    if (pendientes.length === 0) {
      await connection.rollback();
      res
        .status(400)
        .json({
          mensaje: "Todos los equipos de este prestamo ya fueron devueltos.",
        });
      return;
    }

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
            "Ninguno de los equipos indicados esta pendiente en este prestamo.",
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

      const cantPrestada = Number(item.cantidad) || 1;
      const cantDanada = estaDanado
        ? Math.min(
            cantPrestada,
            Math.max(1, Number(infoDev?.cantidad_danada ?? cantPrestada)),
          )
        : 0;
      const cantBuena = cantPrestada - cantDanada;

      await connection.execute(
        `UPDATE DETALLE_PRESTAMO 
         SET fecha_devolucion = NOW(), condicion_devolucion = ? 
         WHERE id_detalle = ?`,
        [condicionEntrada, item.id_detalle],
      );

      const [eqRows] = await connection.execute<RowDataPacket[]>(
        "SELECT cantidad_total, cantidad_disponible, estado FROM EQUIPO WHERE id_equipo = ? FOR UPDATE",
        [item.id_equipo],
      );
      const eqActual = eqRows[0];
      if (!eqActual) {
        await connection.rollback();
        res
          .status(404)
          .json({ mensaje: `Equipo con ID ${item.id_equipo} no encontrado.` });
        return;
      }

      const nuevaDisponible = Math.min(
        Number(eqActual.cantidad_total),
        Number(eqActual.cantidad_disponible) + cantBuena,
      );

      if (cantDanada > 0) {
        const descFalla =
          infoDev?.descripcion_falla?.trim() ||
          `Equipo devuelto dañado en el prestamo #${idPrestamo} (${cantDanada} unidad(es)).`;

        await connection.execute(
          `INSERT INTO MANTENIMIENTO (id_equipo, id_responsable, cantidad, fecha_inicio, descripcion)
           VALUES (?, ?, ?, CURDATE(), ?)`,
          [
            item.id_equipo,
            req.user?.id_usuario || 100001,
            cantDanada,
            descFalla,
          ],
        );
      }

      const nuevoEstadoEquipo =
        eqActual.estado === "Baja"
          ? "Baja"
          : nuevaDisponible > 0
            ? "Disponible"
            : cantDanada > 0
              ? "En mantenimiento"
              : "Prestado";

      await connection.execute(
        "UPDATE EQUIPO SET cantidad_disponible = ?, estado = ? WHERE id_equipo = ?",
        [nuevaDisponible, nuevoEstadoEquipo, item.id_equipo],
      );
    }

    const [restantes] = await connection.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM DETALLE_PRESTAMO WHERE id_prestamo = ? AND fecha_devolucion IS NULL",
      [idPrestamo],
    );

    const sinDevolver = restantes[0]?.total ?? 0;
    if (sinDevolver === 0) {
      await connection.execute(
        "UPDATE PRESTAMO SET estado = 'Devuelto', id_encargado = COALESCE(?, id_encargado) WHERE id_prestamo = ?",
        [req.user?.id_usuario || null, idPrestamo],
      );
    }

    await connection.commit();
    res.json({
      mensaje:
        sinDevolver === 0
          ? "Devolucion registrada y prestamo cerrado como Devuelto."
          : "Devolucion parcial registrada correctamente.",
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al registrar devolucion:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al registrar la devolucion." });
  } finally {
    connection.release();
  }
};
