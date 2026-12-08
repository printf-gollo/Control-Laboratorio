import { Router } from "express";
import { body, param, query } from "express-validator";
import {
  listarEquipos,
  obtenerEquipoPorId,
  crearEquipo,
  actualizarEquipo,
  darDeBajaEquipo,
  eliminarEquipo,
  listarCategorias,
  listarLaboratorios,
} from "../controllers/equipos.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";
import { validarCampos } from "../middlewares/validarCampos.middleware";
import { ESTADOS_EQUIPO_LISTA, ROLES } from "../config/constants";

const router = Router();

router.use(verificarToken);

router.get("/categorias", listarCategorias);
router.get("/laboratorios", listarLaboratorios);

router.get(
  "/",
  [
    query("id_equipo")
      .if(query("id_equipo").notEmpty())
      .isInt({ min: 1 })
      .withMessage("El ID del equipo debe ser numérico."),
    query("id_categoria")
      .if(query("id_categoria").notEmpty())
      .isInt({ min: 1 })
      .withMessage("El parámetro id_categoria debe ser numérico."),
    query("id_laboratorio")
      .if(query("id_laboratorio").notEmpty())
      .isInt({ min: 1 })
      .withMessage("El parámetro id_laboratorio debe ser numérico."),
    validarCampos,
  ],
  listarEquipos,
);

router.get(
  "/:id",
  [
    param("id").isInt({ min: 1 }).withMessage("ID de equipo inválido."),
    validarCampos,
  ],
  obtenerEquipoPorId,
);

router.post(
  "/",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    body("nombre")
      .trim()
      .notEmpty()
      .withMessage("El nombre del equipo es obligatorio"),
    body("cantidad_total")
      .optional()
      .isInt({ min: 1 })
      .withMessage("La cantidad total debe ser al menos 1"),
    body("id_categoria").isInt({ min: 1 }).withMessage("Categoría inválida"),
    body("id_laboratorio")
      .isInt({ min: 1 })
      .withMessage("Laboratorio inválido"),
    validarCampos,
  ],
  crearEquipo,
);

router.put(
  "/:id",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    param("id").isInt({ min: 1 }).withMessage("ID de equipo inválido."),
    body("nombre")
      .trim()
      .notEmpty()
      .withMessage("El nombre del equipo es obligatorio"),
    body("cantidad_total")
      .optional()
      .isInt({ min: 1 })
      .withMessage("La cantidad total debe ser al menos 1"),
    body("cantidad_disponible")
      .optional()
      .isInt({ min: 0 })
      .withMessage("La cantidad disponible no puede ser negativa"),
    body("estado")
      .optional()
      .isIn(ESTADOS_EQUIPO_LISTA)
      .withMessage("Estado de equipo inválido"),
    body("id_categoria").isInt({ min: 1 }).withMessage("Categoría inválida"),
    body("id_laboratorio")
      .isInt({ min: 1 })
      .withMessage("Laboratorio inválido"),
    validarCampos,
  ],
  actualizarEquipo,
);

router.patch(
  "/:id/baja",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    param("id").isInt({ min: 1 }).withMessage("ID de equipo inválido."),
    validarCampos,
  ],
  darDeBajaEquipo,
);

router.delete(
  "/:id",
  permitirRoles(ROLES.ENCARGADO, ROLES.ADMINISTRADOR),
  [
    param("id").isInt({ min: 1 }).withMessage("ID de equipo inválido."),
    validarCampos,
  ],
  eliminarEquipo,
);

export default router;
