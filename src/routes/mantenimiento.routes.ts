import { Router } from "express";
import { body } from "express-validator";
import {
  listarMantenimientos,
  registrarMantenimiento,
  cerrarMantenimiento,
} from "../controllers/mantenimiento.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";

const router = Router();

// Gestión de mantenimientos (CU09 - Encargado y Administrador)
router.use(verificarToken, permitirRoles("Encargado", "Administrador"));

router.get("/", listarMantenimientos);

router.post(
  "/",
  [
    body("id_equipo")
      .isInt({ min: 1 })
      .withMessage("Selecciona un equipo válido"),
    body("descripcion")
      .trim()
      .notEmpty()
      .withMessage("La descripción del mantenimiento es obligatoria"),
  ],
  registrarMantenimiento,
);

router.patch("/:id/cerrar", cerrarMantenimiento);

export default router;
