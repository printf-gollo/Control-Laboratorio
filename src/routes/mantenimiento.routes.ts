import { Router } from "express";
import { body, param, query } from "express-validator";
import {
  listarMantenimientos,
  registrarMantenimiento,
  cerrarMantenimiento,
} from "../controllers/mantenimiento.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";
import { validarCampos } from "../middlewares/validarCampos.middleware";
import { ROLES } from "../config/constants";

const router = Router();

router.use(verificarToken, permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR));

router.get(
  "/",
  [
    query("id_mantenimiento")
      .if(query("id_mantenimiento").notEmpty())
      .isInt({ min: 1 })
      .withMessage("El ID de mantenimiento debe ser numérico."),
    validarCampos,
  ],
  listarMantenimientos,
);

router.post(
  "/",
  [
    body("id_equipo")
      .isInt({ min: 1 })
      .withMessage("Selecciona un equipo valido"),
    body("cantidad")
      .optional()
      .isInt({ min: 1 })
      .withMessage(
        "La cantidad de unidades a mantenimiento debe ser al menos 1.",
      ),
    body("descripcion")
      .trim()
      .notEmpty()
      .withMessage("La descripcion del mantenimiento es obligatoria"),
    validarCampos,
  ],
  registrarMantenimiento,
);

router.patch(
  "/:id/cerrar",
  [
    param("id").isInt({ min: 1 }).withMessage("ID de mantenimiento inválido."),
    validarCampos,
  ],
  cerrarMantenimiento,
);

export default router;
