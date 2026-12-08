import { Router } from "express";
import { body, param, query } from "express-validator";
import {
  solicitarPrestamo,
  listarPrestamos,
  responderSolicitud,
  registrarEntrega,
  registrarDevolucion,
} from "../controllers/prestamos.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";
import { validarCampos } from "../middlewares/validarCampos.middleware";
import { ROLES } from "../config/constants";

const router = Router();

router.use(verificarToken);

router.get(
  "/",
  [
    query("id_prestamo")
      .if(query("id_prestamo").notEmpty())
      .isInt({ min: 1 })
      .withMessage("El folio del prestamo debe ser numerico."),
    query("fecha")
      .if(query("fecha").notEmpty())
      .matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage("Formato de fecha invalido. Usa YYYY-MM-DD."),
    validarCampos,
  ],
  listarPrestamos,
);

router.post(
  "/",
  permitirRoles(ROLES.ALUMNO, ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    body("fecha_inicio")
      .isISO8601()
      .withMessage("La fecha de inicio es obligatoria y debe ser valida"),
    body("fecha_limite")
      .isISO8601()
      .withMessage("La fecha limite es obligatoria y debe ser valida"),
    body("equipos")
      .isArray({ min: 1 })
      .withMessage("Debes seleccionar al menos un equipo"),
    validarCampos,
  ],
  solicitarPrestamo,
);

router.patch(
  "/:id/responder",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    param("id").isInt({ min: 1 }).withMessage("ID de prestamo invalido."),
    body("decision")
      .isIn(["Aprobado", "Rechazado"])
      .withMessage("La decision debe ser 'Aprobado' o 'Rechazado'."),
    body("observaciones")
      .if(body("decision").equals("Rechazado"))
      .trim()
      .notEmpty()
      .withMessage("Debes especificar el motivo al rechazar una solicitud."),
    validarCampos,
  ],
  responderSolicitud,
);

router.patch(
  "/:id/entregar",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    param("id").isInt({ min: 1 }).withMessage("ID de prestamo invalido."),
    body("condiciones")
      .optional()
      .isArray()
      .withMessage("Las condiciones deben enviarse como una lista."),
    validarCampos,
  ],
  registrarEntrega,
);

router.patch(
  "/:id/devolver",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    param("id").isInt({ min: 1 }).withMessage("ID de prestamo invalido."),
    body("devoluciones")
      .optional()
      .isArray()
      .withMessage("Las devoluciones deben enviarse como una lista."),
    validarCampos,
  ],
  registrarDevolucion,
);

export default router;
