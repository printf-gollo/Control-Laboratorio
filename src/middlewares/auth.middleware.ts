import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthPayload {
  id_usuario: number;
  nombre: string;
  id_rol: number;
  rol: "Administrador" | "Encargado" | "Solicitante";
}

// Extendemos el tipo Request de Express para adjuntar los datos del usuario autenticado
declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

// 1. Verifica que la peticion traiga un JWT valido en el header Authorization
export const verificarToken = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1]; // Formato: "Bearer <token>"

  if (!token) {
    res
      .status(401)
      .json({ mensaje: "Acceso denegado. Inicia sesion para continuar." });
    return;
  }

  try {
    const secret = process.env.JWT_SECRET as string;
    const decoded = jwt.verify(token, secret) as AuthPayload;
    req.user = decoded;
    next();
  } catch {
    res.status(403).json({ mensaje: "Tu sesion ha expirado o es invalida." });
  }
};

// 2. Verifica que el rol del usuario este dentro de los permitidos para esa ruta
export const permitirRoles = (...rolesPermitidos: AuthPayload["rol"][]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !rolesPermitidos.includes(req.user.rol)) {
      res
        .status(403)
        .json({ mensaje: "No tienes permisos para realizar esta accion." });
      return;
    }
    next();
  };
};
