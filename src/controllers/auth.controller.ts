import { Request, Response } from "express";
import { RowDataPacket } from "mysql2";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "../db";
import { getJwtSecret, getJwtExpiresIn } from "../config/env";
import { RolUsuario } from "../config/constants";

interface UsuarioAuthRow extends RowDataPacket {
  id_usuario: number;
  nombre: string;
  correo: string;
  password_hash: string;
  activo?: number;
  rol: RolUsuario;
}

export const login = async (req: Request, res: Response): Promise<void> => {
  const identificador = String(req.body.correo).trim();
  const { password } = req.body as { password: string };
  const esIdNumerico = /^\d{6}$/.test(identificador);

  try {
    const [rows] = await pool.execute<UsuarioAuthRow[]>(
      `SELECT u.id_usuario, u.nombre, u.correo, u.password_hash, u.activo, r.nombre AS rol
       FROM USUARIO u
       INNER JOIN ROL r ON u.id_rol = r.id_rol
       WHERE ${esIdNumerico ? "u.id_usuario = ?" : "u.correo = ?"}`,
      [esIdNumerico ? Number(identificador) : identificador],
    );

    const usuario = rows[0];
    if (!usuario) {
      res.status(401).json({ mensaje: "Credenciales incorrectas." });
      return;
    }

    if (usuario.activo === 0) {
      res.status(403).json({
        mensaje:
          "Tu cuenta se encuentra desactivada. Contacta al administrador.",
      });
      return;
    }

    const passwordValida = await bcrypt.compare(
      password,
      usuario.password_hash,
    );
    if (!passwordValida) {
      res.status(401).json({ mensaje: "Credenciales incorrectas." });
      return;
    }

    const token = jwt.sign(
      {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
      },
      getJwtSecret(),
      { expiresIn: getJwtExpiresIn() },
    );

    res.json({
      mensaje: "Inicio de sesion exitoso.",
      token,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
      },
    });
  } catch (error) {
    console.error("Error en login:", error);
    res.status(500).json({ mensaje: "Error interno al iniciar sesion." });
  }
};
