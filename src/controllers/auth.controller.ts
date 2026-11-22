import { Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { RowDataPacket } from "mysql2";
import { validationResult } from "express-validator";
import { pool } from "../db"; // Ajusta a "import pool from '../db'" si usaste export default

interface UsuarioDB extends RowDataPacket {
  id_usuario: number;
  nombre: string;
  correo: string;
  password_hash: string;
  id_rol: number;
  rol_nombre: "Administrador" | "Encargado" | "Solicitante";
  estado: string;
  intentos_fallidos: number;
  bloqueado_hasta: Date | null;
}

export const login = async (req: Request, res: Response): Promise<void> => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    res.status(400).json({
      mensaje: "Datos de inicio de sesión inválidos.",
      errores: errores.array(),
    });
    return;
  }

  const { correo, password } = req.body;

  try {
    // 1. Buscar usuario y unir con ROL mediante consulta parametrizada
    const [rows] = await pool.execute<UsuarioDB[]>(
      `SELECT u.id_usuario, u.nombre, u.correo, u.password_hash, u.id_rol, 
              r.nombre AS rol_nombre, u.estado, u.intentos_fallidos, u.bloqueado_hasta
       FROM USUARIO u
       INNER JOIN ROL r ON u.id_rol = r.id_rol
       WHERE u.correo = ?`,
      [correo],
    );

    const usuario = rows[0];

    // Si no existe el correo, devolvemos mensaje genérico (HU01)
    if (!usuario) {
      res.status(401).json({ mensaje: "Credenciales inválidas." });
      return;
    }

    // 2. Verificar baja lógica (HU09)
    if (usuario.estado !== "Activo") {
      res.status(403).json({
        mensaje:
          "Tu cuenta se encuentra desactivada. Contacta al administrador.",
      });
      return;
    }

    // 3. Verificar si la cuenta está bloqueada temporalmente (HU01)
    if (
      usuario.bloqueado_hasta &&
      new Date(usuario.bloqueado_hasta) > new Date()
    ) {
      res.status(429).json({
        mensaje:
          "Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta en 15 minutos.",
      });
      return;
    }

    // 4. Comparar contraseña contra el hash guardado
    const passwordValida = await bcrypt.compare(
      password,
      usuario.password_hash,
    );

    if (!passwordValida) {
      const nuevosIntentos = usuario.intentos_fallidos + 1;

      if (nuevosIntentos >= 5) {
        await pool.execute(
          `UPDATE USUARIO 
           SET intentos_fallidos = 0, bloqueado_hasta = DATE_ADD(NOW(), INTERVAL 15 MINUTE) 
           WHERE id_usuario = ?`,
          [usuario.id_usuario],
        );
        res.status(429).json({
          mensaje:
            "Has excedido el límite de 5 intentos. Cuenta bloqueada por 15 minutos.",
        });
        return;
      }

      await pool.execute(
        "UPDATE USUARIO SET intentos_fallidos = ? WHERE id_usuario = ?",
        [nuevosIntentos, usuario.id_usuario],
      );

      res.status(401).json({ mensaje: "Credenciales inválidas." });
      return;
    }

    // 5. Login exitoso: limpiar intentos fallidos y generar JWT
    await pool.execute(
      "UPDATE USUARIO SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = ?",
      [usuario.id_usuario],
    );

    const payload = {
      id_usuario: usuario.id_usuario,
      nombre: usuario.nombre,
      id_rol: usuario.id_rol,
      rol: usuario.rol_nombre,
    };

    const secret =
      process.env.JWT_SECRET || "clave_super_secreta_uaa_laboratorio_2026";
    const signOptions: jwt.SignOptions = {
      expiresIn: (process.env.JWT_EXPIRES_IN || "2h") as NonNullable<
        jwt.SignOptions["expiresIn"]
      >,
    };

    const token = jwt.sign(payload, secret, signOptions);

    res.json({
      mensaje: "Inicio de sesión exitoso",
      token,
      usuario: payload,
    });
  } catch (error) {
    console.error("Error en login:", error);
    res.status(500).json({ mensaje: "Error interno del servidor." });
  }
};

export const obtenerPerfil = (req: Request, res: Response): void => {
  res.json({ usuario: req.user });
};
