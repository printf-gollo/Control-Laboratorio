import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import bcrypt from "bcryptjs";
import { pool } from "../db";

// GET /api/usuarios
export const listarUsuarios = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT u.id_usuario, u.nombre, u.correo, u.activo, u.id_rol, r.nombre AS rol
       FROM USUARIO u
       INNER JOIN ROL r ON u.id_rol = r.id_rol
       ORDER BY u.id_usuario ASC`,
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar usuarios:", error);
    res.status(500).json({ mensaje: "Error interno al consultar usuarios." });
  }
};

// POST /api/usuarios
export const crearUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { id_usuario, nombre, correo, password, rol } = req.body as {
    id_usuario: string | number;
    nombre: string;
    correo: string;
    password: string;
    rol: string;
  };

  const idNumerico = Number(String(id_usuario).trim());
  const correoLimpio = correo.trim().toLowerCase();

  try {
    const [existeId] = await pool.execute<RowDataPacket[]>(
      "SELECT id_usuario FROM USUARIO WHERE id_usuario = ?",
      [idNumerico],
    );
    if (existeId.length > 0) {
      res.status(409).json({
        mensaje: "Ya existe un usuario registrado con ese ID de 6 digitos.",
      });
      return;
    }

    const [existeCorreo] = await pool.execute<RowDataPacket[]>(
      "SELECT id_usuario FROM USUARIO WHERE LOWER(correo) = LOWER(?)",
      [correoLimpio],
    );
    if (existeCorreo.length > 0) {
      res
        .status(409)
        .json({ mensaje: "Ese correo ya esta registrado en el sistema." });
      return;
    }

    const [rolRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_rol FROM ROL WHERE nombre = ? LIMIT 1",
      [rol],
    );
    const rolRow = rolRows[0];
    if (!rolRow) {
      res.status(400).json({ mensaje: "El rol seleccionado no es valido." });
      return;
    }

    const hash = await bcrypt.hash(password, 10);
    await pool.execute<ResultSetHeader>(
      `INSERT INTO USUARIO (id_usuario, nombre, correo, password_hash, id_rol, activo)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [idNumerico, nombre.trim(), correoLimpio, hash, rolRow.id_rol],
    );

    res.status(201).json({
      mensaje: "Usuario registrado correctamente.",
      id_usuario: idNumerico,
    });
  } catch (error) {
    console.error("Error al crear usuario:", error);
    res.status(500).json({ mensaje: "Error interno al registrar el usuario." });
  }
};

// PATCH /api/usuarios/:id/rol
export const cambiarRolUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  const { rol } = req.body as { rol: string };

  try {
    const [rolRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id_rol FROM ROL WHERE nombre = ? LIMIT 1",
      [rol],
    );
    const rolRow = rolRows[0];
    if (!rolRow) {
      res.status(400).json({ mensaje: "Rol no encontrado." });
      return;
    }

    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE USUARIO SET id_rol = ? WHERE id_usuario = ?",
      [rolRow.id_rol, id],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Usuario no encontrado." });
      return;
    }

    res.json({ mensaje: "Rol actualizado correctamente." });
  } catch (error) {
    console.error("Error al cambiar rol:", error);
    res.status(500).json({ mensaje: "Error interno al cambiar el rol." });
  }
};

// PATCH /api/usuarios/:id/estado
export const cambiarEstadoUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);
  const { activo } = req.body as { activo: boolean };

  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE USUARIO SET activo = ? WHERE id_usuario = ?",
      [activo ? 1 : 0, id],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Usuario no encontrado." });
      return;
    }

    res.json({
      mensaje: activo ? "Usuario activado." : "Usuario desactivado.",
    });
  } catch (error) {
    console.error("Error al cambiar estado de usuario:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al cambiar estado del usuario." });
  }
};

// DELETE /api/usuarios/:id
export const eliminarUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const id = Number(req.params.id);

  if (Number(req.user?.id_usuario) === id) {
    res
      .status(400)
      .json({ mensaje: "No puedes eliminar tu propia cuenta en sesion." });
    return;
  }

  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "DELETE FROM USUARIO WHERE id_usuario = ?",
      [id],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Usuario no encontrado." });
      return;
    }

    res.json({ mensaje: "Usuario eliminado correctamente." });
  } catch (error: unknown) {
    const err = error as { errno?: number; code?: string };
    if (err.errno === 1451 || err.code === "ER_ROW_IS_REFERENCED_2") {
      res.status(400).json({
        mensaje:
          "No se puede eliminar la cuenta porque tiene prestamos o registros asociados. Desactivala en su lugar.",
      });
      return;
    }
    console.error("Error al eliminar usuario:", error);
    res.status(500).json({ mensaje: "Error interno al eliminar el usuario." });
  }
};
