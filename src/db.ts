import mysql from "mysql2/promise";
import { env } from "./config/env";

export const pool = mysql.createPool({
  host: env.db.host,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  port: env.db.port,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

export const testDatabaseConnection = async () => {
  try {
    const connection = await pool.getConnection();
    console.log(`Conexion exitosa a la base de datos ${env.db.database}!`);
    connection.release();
  } catch (error) {
    console.error("Error al conectar con la base de datos:", error);
  }
};
