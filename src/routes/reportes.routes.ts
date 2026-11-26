import { Router } from "express";
import {
  obtenerDatosReporte,
  exportarReporte,
} from "../controllers/reportes.controller";
import { verificarToken, permitirRoles } from "../middlewares/auth.middleware";

const router = Router();

router.use(verificarToken, permitirRoles("Administrador", "Encargado"));

router.get("/datos", obtenerDatosReporte);
router.get("/exportar", exportarReporte);

export default router;
