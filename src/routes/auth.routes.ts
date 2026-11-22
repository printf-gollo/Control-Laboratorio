import { Router } from "express";
import { body } from "express-validator";
import { login, obtenerPerfil } from "../controllers/auth.controller";
import { verificarToken } from "../middlewares/auth.middleware";

const router = Router();

router.post(
  "/login",
  [
    body("correo").isEmail().normalizeEmail().withMessage("Correo inválido"),
    body("password").notEmpty().withMessage("La contraseña es requerida"),
  ],
  login,
);

router.get("/me", verificarToken, obtenerPerfil);

export default router;
