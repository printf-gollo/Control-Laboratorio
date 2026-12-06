import { Router } from "express";
import { body } from "express-validator";
import {
  listarUsuarios,
  crearUsuario,
  cambiarRolUsuario,
  cambiarEstadoUsuario,
  eliminarUsuario,
} from "../controllers/usuarios.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";

const router = Router();

router.use(verificarToken, permitirRoles("Administrador"));

router.get("/", listarUsuarios);

router.post(
  "/",
  [
    body("id_usuario")
      .trim()
      .matches(/^[1-9]\d{5}$/)
      .withMessage("El ID debe contener exactamente 6 digitos numericos"),
    body("nombre").trim().notEmpty().withMessage("El nombre es obligatorio"),
    body("correo").trim().isEmail().withMessage("Correo electronico invalido"),
    body("password")
      .isLength({ min: 6 })
      .withMessage("La contraseña debe tener al menos 6 caracteres"),
    body("rol")
      .isIn(["Alumno", "Encargado", "Administrador"])
      .withMessage("Rol invalido"),
  ],
  crearUsuario,
);

router.patch("/:id/rol", cambiarRolUsuario);
router.patch("/:id/estado", cambiarEstadoUsuario);
router.delete("/:id", eliminarUsuario);

export default router;
