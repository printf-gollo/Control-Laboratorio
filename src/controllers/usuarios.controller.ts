import { Request, Response } from "express";
import bcrypt from "bcrypt";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db";

// GET /api/usuarios - Listar todos los usuarios (sin exponer password_hash)
export const listarUsuarios = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT u.id_usuario, u.nombre, u.correo, u.matricula, u.id_rol, 
              r.nombre AS rol, u.estado, u.fecha_registro
       FROM USUARIO u
       INNER JOIN ROL r ON u.id_rol = r.id_rol
       ORDER BY u.id_usuario DESC`,
    );
    res.json(rows);
  } catch (error) {
    console.error("Error al listar usuarios:", error);
    res.status(500).json({ mensaje: "Error interno al obtener usuarios." });
  }
};

// POST /api/usuarios - Crear nuevo usuario (HU09)
export const crearUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({ mensaje: "Datos invalidos.", errores: errores.array() });
    return;
  }

  const { nombre, correo, matricula, password, id_rol } = req.body;

  try {
    // Verificar si el correo ya existe
    const [existentes] = await pool.execute<RowDataPacket[]>(
      "SELECT id_usuario FROM USUARIO WHERE correo = ?",
      [correo],
    );

    if (existentes.length > 0) {
      res
        .status(409)
        .json({ mensaje: "El correo electronico ya esta registrado." });
      return;
    }

    // Cifrar contraseña con 10 rondas de salt
    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO USUARIO (nombre, correo, matricula, password_hash, id_rol, estado, fecha_registro)
       VALUES (?, ?, ?, ?, ?, 'Activo', CURDATE())`,
      [nombre, correo, matricula || null, passwordHash, id_rol],
    );

    res.status(201).json({
      mensaje: "Usuario registrado correctamente.",
      id_usuario: result.insertId,
    });
  } catch (error) {
    console.error("Error al crear usuario:", error);
    res.status(500).json({ mensaje: "Error interno al registrar usuario." });
  }
};

// PUT /api/usuarios/:id - Editar usuario existente (HU09)
export const actualizarUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res
      .status(400)
      .json({ mensaje: "Datos invalidos.", errores: errores.array() });
    return;
  }

  const { id } = req.params;
  const { nombre, correo, matricula, id_rol, password } = req.body;

  try {
    // Verificar que no exista otro usuario con ese correo
    const [duplicados] = await pool.execute<RowDataPacket[]>(
      "SELECT id_usuario FROM USUARIO WHERE correo = ? AND id_usuario != ?",
      [correo, id],
    );

    if (duplicados.length > 0) {
      res
        .status(409)
        .json({ mensaje: "Otro usuario ya utiliza ese correo electronico." });
      return;
    }

    if (password && password.trim() !== "") {
      const passwordHash = await bcrypt.hash(password, 10);
      await pool.execute(
        `UPDATE USUARIO 
         SET nombre = ?, correo = ?, matricula = ?, id_rol = ?, password_hash = ?
         WHERE id_usuario = ?`,
        [nombre, correo, matricula || null, id_rol, passwordHash, id],
      );
    } else {
      await pool.execute(
        `UPDATE USUARIO 
         SET nombre = ?, correo = ?, matricula = ?, id_rol = ?
         WHERE id_usuario = ?`,
        [nombre, correo, matricula || null, id_rol, id],
      );
    }

    res.json({ mensaje: "Usuario actualizado correctamente." });
  } catch (error) {
    console.error("Error al actualizar usuario:", error);
    res.status(500).json({ mensaje: "Error interno al actualizar usuario." });
  }
};

// PATCH /api/usuarios/:id/estado - Baja logica / Reactivacion (HU09)
export const cambiarEstadoUsuario = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { id } = req.params;
  const { estado } = req.body; // 'Activo' o 'Inactivo'

  if (estado !== "Activo" && estado !== "Inactivo") {
    res
      .status(400)
      .json({ mensaje: "El estado debe ser 'Activo' o 'Inactivo'." });
    return;
  }

  // Evitar que el administrador se desactive a si mismo
  if (req.user && req.user.id_usuario === Number(id) && estado === "Inactivo") {
    res
      .status(400)
      .json({ mensaje: "No puedes desactivar tu propia cuenta en sesion." });
    return;
  }

  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE USUARIO SET estado = ? WHERE id_usuario = ?",
      [estado, id],
    );

    if (result.affectedRows === 0) {
      res.status(404).json({ mensaje: "Usuario no encontrado." });
      return;
    }

    res.json({ mensaje: `Usuario marcado como ${estado}.` });
  } catch (error) {
    console.error("Error al cambiar estado de usuario:", error);
    res
      .status(500)
      .json({ mensaje: "Error interno al cambiar estado del usuario." });
  }
};
