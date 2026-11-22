import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.routes";
import usuariosRoutes from "./routes/usuarios.routes";
import equiposRoutes from "./routes/equipos.routes";
import prestamosRoutes from "./routes/prestamos.routes";
import mantenimientoRoutes from "./routes/mantenimiento.routes";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());
app.use(cors());
app.use(express.json());

// Rutas de la API
app.use("/api/auth", authRoutes);
app.use("/api/usuarios", usuariosRoutes);
app.use("/api/equipos", equiposRoutes);
app.use("/api/prestamos", prestamosRoutes);
app.use("/api/mantenimiento", mantenimientoRoutes);

app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});

// Seguridad y parseo de JSON
app.use(helmet());
app.use(cors());
app.use(express.json());
