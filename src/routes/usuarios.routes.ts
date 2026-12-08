import { Router } from "express";
import { body, param } from "express-validator";
import {
  listarUsuarios,
  crearUsuario,
  cambiarRolUsuario,
  cambiarEstadoUsuario,
  eliminarUsuario,
} from "../controllers/usuarios.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";
import { validarCampos } from "../middlewares/validarCampos.middleware";
import { ROLES, ROLES_LISTA } from "../config/constants";

const router = Router();

router.use(verificarToken, permitirRoles(ROLES.ADMINISTRADOR));

router.get("/", listarUsuarios);

router.post(
  "/",
  [
    body("id_usuario")
      .trim()
      .matches(/^[1-9]\d{5}$/)
      .withMessage(
        "El ID universitario debe contener exactamente 6 digitos numericos (sin iniciar en 0).",
      ),
    body("nombre").trim().notEmpty().withMessage("El nombre es obligatorio"),
    body("correo").trim().isEmail().withMessage("Correo electronico invalido"),
    body("password")
      .isLength({ min: 6 })
      .withMessage("La contraseña debe tener al menos 6 caracteres"),
    body("rol").isIn(ROLES_LISTA).withMessage("Rol invalido"),
    validarCampos,
  ],
  crearUsuario,
);

router.patch(
  "/:id/rol",
  [
    param("id").isInt({ min: 1 }).withMessage("ID de usuario invalido."),
    body("rol").isIn(ROLES_LISTA).withMessage("Rol invalido."),
    validarCampos,
  ],
  cambiarRolUsuario,
);

router.patch(
  "/:id/estado",
  [
    param("id").isInt({ min: 1 }).withMessage("ID de usuario invalido."),
    body("activo")
      .isBoolean({ strict: true })
      .withMessage("Parametros invalidos."),
    validarCampos,
  ],
  cambiarEstadoUsuario,
);

router.delete(
  "/:id",
  [
    param("id").isInt({ min: 1 }).withMessage("ID de usuario invalido."),
    validarCampos,
  ],
  eliminarUsuario,
);

export default router;
