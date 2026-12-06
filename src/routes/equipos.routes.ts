import { Router } from "express";
import { body } from "express-validator";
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

const router = Router();

router.use(verificarToken);

router.get("/categorias", listarCategorias);
router.get("/laboratorios", listarLaboratorios);
router.get("/", listarEquipos);
router.get("/:id", obtenerEquipoPorId);

router.post(
  "/",
  permitirRoles("Encargado", "Administrador"),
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
  ],
  crearEquipo,
);

router.put(
  "/:id",
  permitirRoles("Encargado", "Administrador"),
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
  ],
  actualizarEquipo,
);

router.patch(
  "/:id/baja",
  permitirRoles("Encargado", "Administrador"),
  darDeBajaEquipo,
);

router.delete(
  "/:id",
  permitirRoles("Encargado", "Administrador"),
  eliminarEquipo,
);

export default router;
