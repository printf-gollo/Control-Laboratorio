import { Router } from "express";
import { query } from "express-validator";
import {
  obtenerDatosReporte,
  exportarReporte,
} from "../controllers/reportes.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";
import { validarCampos } from "../middlewares/validarCampos.middleware";
import { ROLES, TIPOS_REPORTE_VALIDOS } from "../config/constants";

const router = Router();

router.use(verificarToken, permitirRoles(ROLES.ADMINISTRADOR, ROLES.ENCARGADO));

const validarFiltrosReporte = [
  query("tipo")
    .if(query("tipo").notEmpty())
    .isIn([...TIPOS_REPORTE_VALIDOS])
    .withMessage("Tipo de reporte invalido."),
  query("fecha_inicio")
    .if(query("fecha_inicio").notEmpty())
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("Formato de fecha invalido. Usa YYYY-MM-DD."),
  query("fecha_fin")
    .if(query("fecha_fin").notEmpty())
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("Formato de fecha invalido. Usa YYYY-MM-DD."),
  validarCampos,
];

router.get("/datos", validarFiltrosReporte, obtenerDatosReporte);
router.get("/exportar", validarFiltrosReporte, exportarReporte);

export default router;
