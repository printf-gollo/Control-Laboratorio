import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import path from "path";
import authRoutes from "./routes/auth.routes";
import usuariosRoutes from "./routes/usuarios.routes";
import equiposRoutes from "./routes/equipos.routes";
import prestamosRoutes from "./routes/prestamos.routes";
import mantenimientoRoutes from "./routes/mantenimiento.routes";
import reportesRoutes from "./routes/reportes.routes";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares de seguridad y parseo de JSON
app.use(helmet());
app.use(cors());
app.use(express.json());

// Servir archivos estáticos del frontend (public/index.html, css, js)
app.use(express.static(path.join(__dirname, "../public")));

// Rutas de la API REST
app.use("/api/auth", authRoutes);
app.use("/api/usuarios", usuariosRoutes);
app.use("/api/equipos", equiposRoutes);
app.use("/api/prestamos", prestamosRoutes);
app.use("/api/mantenimiento", mantenimientoRoutes);
app.use("/api/reportes", reportesRoutes);

// Iniciar servidor (siempre al final)
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
