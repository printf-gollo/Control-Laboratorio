import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { pool } from "./db";

dotenv.config();

async function crearAdminInicial() {
  const hash = await bcrypt.hash("Admin1234*", 10);

  await pool.execute(
    `INSERT IGNORE INTO USUARIO (nombre, correo, matricula, password_hash, id_rol, estado, fecha_registro)
     VALUES (?, ?, ?, ?, 1, 'Activo', CURDATE())`,
    ["Gregorio Amador", "admin@uaa.edu.mx", "ISC001", hash],
  );

  console.log("Administrador inicial listo: admin@uaa.edu.mx / Admin1234*");
  process.exit(0);
}

crearAdminInicial();
