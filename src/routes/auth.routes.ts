import { Router } from "express";
import { body } from "express-validator";
import { login } from "../controllers/auth.controller";

const router = Router();

router.post(
  "/login",
  [
    body("correo").trim().notEmpty().withMessage("Ingresa tu correo o ID"),
    body("password").notEmpty().withMessage("La contraseña es obligatoria"),
  ],
  login,
);

export default router;
