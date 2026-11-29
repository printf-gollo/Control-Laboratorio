import "dotenv/config";
import express from "express";
import path from "path";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import authRoutes from "./routes/auth.routes";
import equiposRoutes from "./routes/equipos.routes";
import prestamosRoutes from "./routes/prestamos.routes";
import mantenimientoRoutes from "./routes/mantenimiento.routes";
import reportesRoutes from "./routes/reportes.routes";
import usuariosRoutes from "./routes/usuarios.routes";

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);

const limiterLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    mensaje: "Demasiados intentos de acceso. Intenta de nuevo en 15 minutos.",
  },
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

app.use("/api/auth/login", limiterLogin);
app.use("/api/auth", authRoutes);
app.use("/api/equipos", equiposRoutes);
app.use("/api/prestamos", prestamosRoutes);
app.use("/api/mantenimiento", mantenimientoRoutes);
app.use("/api/reportes", reportesRoutes);
app.use("/api/usuarios", usuariosRoutes);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

export default app;
