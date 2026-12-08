import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/env";
import { RolUsuario } from "../config/constants";

export type { RolUsuario };

export interface UsuarioTokenPayload {
  id_usuario: number;
  nombre: string;
  correo: string;
  rol: RolUsuario;
}

declare global {
  namespace Express {
    interface Request {
      user?: UsuarioTokenPayload;
    }
  }
}

export const verificarToken = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res
      .status(401)
      .json({ mensaje: "Token de autenticacion no proporcionado." });
    return;
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    res.status(401).json({ mensaje: "Token invalido." });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as UsuarioTokenPayload;
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ mensaje: "Token invalido o expirado." });
  }
};

export const permitirRoles = (...rolesPermitidos: RolUsuario[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ mensaje: "Usuario no autenticado." });
      return;
    }

    if (!rolesPermitidos.includes(req.user.rol)) {
      res
        .status(403)
        .json({ mensaje: "No tienes permisos para realizar esta accion." });
      return;
    }

    next();
  };
};
