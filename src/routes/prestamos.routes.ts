import { Router } from "express";
import { body } from "express-validator";
import {
  solicitarPrestamo,
  listarPrestamos,
  responderSolicitud,
  registrarEntrega,
  registrarDevolucion,
} from "../controllers/prestamos.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";

const router = Router();

router.use(verificarToken);

router.get("/", listarPrestamos);

router.post(
  "/",
  permitirRoles("Alumno", "Encargado", "Administrador"),
  [
    body("fecha_inicio")
      .notEmpty()
      .withMessage("La fecha de inicio es obligatoria"),
    body("fecha_limite")
      .notEmpty()
      .withMessage("La fecha limite es obligatoria"),
    body("equipos")
      .isArray({ min: 1 })
      .withMessage("Debes seleccionar al menos un equipo"),
  ],
  solicitarPrestamo,
);

router.patch(
  "/:id/responder",
  permitirRoles("Encargado", "Administrador"),
  responderSolicitud,
);
router.patch(
  "/:id/entregar",
  permitirRoles("Encargado", "Administrador"),
  registrarEntrega,
);
router.patch(
  "/:id/devolver",
  permitirRoles("Encargado", "Administrador"),
  registrarDevolucion,
);

export default router;
