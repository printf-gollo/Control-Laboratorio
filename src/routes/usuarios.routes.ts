import { Router } from "express";
import { body } from "express-validator";
import {
  listarUsuarios,
  crearUsuario,
  actualizarUsuario,
  cambiarEstadoUsuario,
} from "../controllers/usuarios.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";

const router = Router();

// Todas las rutas de usuarios exigen token valido + rol Administrador (CU02)
router.use(verificarToken, permitirRoles("Administrador"));

router.get("/", listarUsuarios);

router.post(
  "/",
  [
    body("nombre").trim().notEmpty().withMessage("El nombre es obligatorio"),
    body("correo").isEmail().normalizeEmail().withMessage("Correo invalido"),
    body("password")
      .isLength({ min: 6 })
      .withMessage("La contraseña debe tener al menos 6 caracteres"),
    body("id_rol").isInt({ min: 1, max: 3 }).withMessage("Rol invalido"),
  ],
  crearUsuario,
);

router.put(
  "/:id",
  [
    body("nombre").trim().notEmpty().withMessage("El nombre es obligatorio"),
    body("correo").isEmail().normalizeEmail().withMessage("Correo invalido"),
    body("id_rol").isInt({ min: 1, max: 3 }).withMessage("Rol invalido"),
  ],
  actualizarUsuario,
);

router.patch("/:id/estado", cambiarEstadoUsuario);

export default router;
