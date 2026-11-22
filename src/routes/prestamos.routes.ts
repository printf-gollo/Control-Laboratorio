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

// Consultar préstamos (Solicitante ve su historial CU10; Encargado/Admin ven todos)
router.get("/", listarPrestamos);

// Solicitar préstamo (CU05 - Solicitante)
router.post(
  "/",
  permitirRoles("Solicitante", "Administrador"),
  [
    body("fecha_inicio")
      .notEmpty()
      .withMessage("La fecha de inicio es obligatoria"),
    body("fecha_limite")
      .notEmpty()
      .withMessage("La fecha límite de devolución es obligatoria"),
    body("equipos")
      .isArray({ min: 1 })
      .withMessage("Debes incluir al menos un equipo"),
  ],
  solicitarPrestamo,
);

// Gestión operativa del préstamo (CU06, CU07, CU08 - Encargado y Administrador)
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
