import { Router } from "express";
import { body } from "express-validator";
import {
  listarCategorias,
  listarLaboratorios,
  listarEquipos,
  obtenerEquipo,
  crearEquipo,
  actualizarEquipo,
  darDeBajaEquipo,
} from "../controllers/equipos.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";

const router = Router();

// Todas las consultas requieren sesion iniciada
router.use(verificarToken);

// Catalogos auxiliares y consulta general (CU04 - Todos los roles)
router.get("/categorias", listarCategorias);
router.get("/laboratorios", listarLaboratorios);
router.get("/", listarEquipos);
router.get("/:id", obtenerEquipo);

// Operaciones de gestion de inventario (CU03 - Solo Administrador y Encargado)
router.post(
  "/",
  permitirRoles("Administrador", "Encargado"),
  [
    body("nombre")
      .trim()
      .notEmpty()
      .withMessage("El nombre del equipo es obligatorio"),
    body("id_categoria")
      .isInt({ min: 1 })
      .withMessage("Selecciona una categoria valida"),
    body("id_laboratorio")
      .isInt({ min: 1 })
      .withMessage("Selecciona un laboratorio valido"),
  ],
  crearEquipo,
);

router.put(
  "/:id",
  permitirRoles("Administrador", "Encargado"),
  [
    body("nombre")
      .trim()
      .notEmpty()
      .withMessage("El nombre del equipo es obligatorio"),
    body("id_categoria")
      .isInt({ min: 1 })
      .withMessage("Selecciona una categoria valida"),
    body("id_laboratorio")
      .isInt({ min: 1 })
      .withMessage("Selecciona un laboratorio valido"),
  ],
  actualizarEquipo,
);

router.patch(
  "/:id/baja",
  permitirRoles("Administrador", "Encargado"),
  darDeBajaEquipo,
);

export default router;
