import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import app from "../src/app";
import { pool } from "../src/db";
import { permitirRoles } from "../src/middlewares/auth.middleware";

let tokenAdmin = "";
let tokenEncargado = "";
let tokenAlumno = "";
let idEqEdge = 0;
let idPrestamoEdge = 0;

beforeAll(async () => {
  const hash = await bcrypt.hash("ClaveSegura123", 10);

  const cuentas = [
    {
      id: 980001,
      nombre: "Admin Edge",
      correo: "edge.admin@edu.uaa.mx",
      rol: "Administrador",
    },
    {
      id: 980002,
      nombre: "Encargado Edge",
      correo: "edge.encargado@edu.uaa.mx",
      rol: "Encargado",
    },
    {
      id: 980003,
      nombre: "Alumno Edge",
      correo: "edge.alumno@edu.uaa.mx",
      rol: "Alumno",
    },
  ];

  for (const c of cuentas) {
    await pool.execute(
      `INSERT INTO USUARIO (id_usuario, nombre, correo, password_hash, id_rol, activo)
       SELECT ?, ?, ?, ?, id_rol, 1 FROM ROL WHERE nombre = ?
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), activo = 1`,
      [c.id, c.nombre, c.correo, hash, c.rol],
    );
  }

  tokenAdmin = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "980001", password: "ClaveSegura123" })
  ).body.token;
  tokenEncargado = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "980002", password: "ClaveSegura123" })
  ).body.token;
  tokenAlumno = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "980003", password: "ClaveSegura123" })
  ).body.token;

  const resEq = await request(app)
    .post("/api/equipos")
    .set("Authorization", `Bearer ${tokenEncargado}`)
    .send({
      nombre: "Generador Funciones Edge",
      cantidad_total: 2,
      id_categoria: 1,
      id_laboratorio: 1,
    });
  idEqEdge = resEq.body.id_equipo;
});

afterAll(async () => {
  vi.restoreAllMocks();
  if (idPrestamoEdge > 0) {
    await pool.execute("DELETE FROM DETALLE_PRESTAMO WHERE id_prestamo = ?", [
      idPrestamoEdge,
    ]);
    await pool.execute("DELETE FROM PRESTAMO WHERE id_prestamo = ?", [
      idPrestamoEdge,
    ]);
  }
  if (idEqEdge > 0) {
    await pool.execute("DELETE FROM MANTENIMIENTO WHERE id_equipo = ?", [
      idEqEdge,
    ]);
    await pool.execute("DELETE FROM EQUIPO WHERE id_equipo = ?", [idEqEdge]);
  }
  await pool.execute(
    "DELETE FROM USUARIO WHERE id_usuario IN (980001, 980002, 980003)",
  );
});

describe("Casos borde de Prestamos, Equipos y manejo de errores 500", () => {
  it("cubre IDs no numericos, falta de stock al entregar, devolucion de vencido y sin pendientes", async () => {
    for (const accion of ["responder", "entregar", "devolver"]) {
      const resIdMal = await request(app)
        .patch(`/api/prestamos/abc/${accion}`)
        .set("Authorization", `Bearer ${tokenEncargado}`)
        .send({ decision: "Aprobado" });
      expect(resIdMal.status).toBe(400);
    }

    const inicio = new Date(Date.now() + 3600000).toISOString();
    const limite = new Date(Date.now() + 86400000).toISOString();

    const sol = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: inicio,
        fecha_limite: limite,
        equipos: [{ id_equipo: idEqEdge, cantidad: 2 }],
      });
    idPrestamoEdge = sol.body.id_prestamo;

    await request(app)
      .patch(`/api/prestamos/${idPrestamoEdge}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Aprobado" });

    // Simular que el stock bajo antes de la entrega fisica (400)
    await pool.execute(
      "UPDATE EQUIPO SET cantidad_disponible = 0 WHERE id_equipo = ?",
      [idEqEdge],
    );
    const entregaSinStock = await request(app)
      .patch(`/api/prestamos/${idPrestamoEdge}/entregar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(entregaSinStock.status).toBe(400);

    // Restaurar stock y completar entrega
    await pool.execute(
      "UPDATE EQUIPO SET cantidad_disponible = 2 WHERE id_equipo = ?",
      [idEqEdge],
    );
    const entregaOk = await request(app)
      .patch(`/api/prestamos/${idPrestamoEdge}/entregar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(entregaOk.status).toBe(200);

    // Marcar como Vencido y devolverlo (200)
    await pool.execute(
      "UPDATE PRESTAMO SET estado = 'Vencido' WHERE id_prestamo = ?",
      [idPrestamoEdge],
    );
    const devVencido = await request(app)
      .patch(`/api/prestamos/${idPrestamoEdge}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(devVencido.status).toBe(200);

    // Intentar devolver cuando todos los detalles ya tienen fecha_devolucion (400)
    await pool.execute(
      "UPDATE PRESTAMO SET estado = 'Activo' WHERE id_prestamo = ?",
      [idPrestamoEdge],
    );
    const devSinPendientes = await request(app)
      .patch(`/api/prestamos/${idPrestamoEdge}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(devSinPendientes.status).toBe(400);
  });

  it("cubre actualizacion de equipo sin enviar cantidad_total y en estado mantenimiento", async () => {
    const res = await request(app)
      .put(`/api/equipos/${idEqEdge}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Generador Funciones Edge Actualizado",
        estado: "En mantenimiento",
        id_categoria: 1,
        id_laboratorio: 1,
      });
    expect(res.status).toBe(200);
  });

  it("cubre respuestas 500 ante fallos inesperados de base de datos", async () => {
    const consultasGet = [
      { url: "/api/usuarios", token: tokenAdmin },
      { url: "/api/equipos", token: tokenAdmin },
      { url: "/api/equipos/categorias", token: tokenAdmin },
      { url: "/api/equipos/laboratorios", token: tokenAdmin },
      { url: `/api/equipos/${idEqEdge}`, token: tokenAdmin },
      { url: "/api/mantenimiento", token: tokenEncargado },
      { url: "/api/reportes/datos?tipo=inventario", token: tokenAdmin },
    ];

    for (const item of consultasGet) {
      const spy = vi
        .spyOn(pool, "execute")
        .mockRejectedValueOnce(new Error("Fallo simulado DB"));
      try {
        const res = await request(app)
          .get(item.url)
          .set("Authorization", `Bearer ${item.token}`);
        expect(res.status).toBe(500);
      } finally {
        spy.mockRestore();
      }
    }

    const spyAuth = vi
      .spyOn(pool, "execute")
      .mockRejectedValueOnce(new Error("Fallo simulado Auth"));
    try {
      const resLogin = await request(app)
        .post("/api/auth/login")
        .send({ correo: "980001", password: "ClaveSegura123" });
      expect(resLogin.status).toBe(500);
    } finally {
      spyAuth.mockRestore();
    }
  });

  it("cubre ramas restantes de middleware, JWT_SECRET vacio, defaults de equipos y filtros de prestamos", async () => {
    // 1. Header Bearer con doble espacio (token vacio) y permitirRoles sin req.user
    const resDobleEspacio = await request(app)
      .get("/api/equipos")
      .set("Authorization", "Bearer  token_despues_de_espacio");
    expect(resDobleEspacio.status).toBe(401);

    let statusMiddleware = 0;
    const mockRes: any = {
      status: (code: number) => {
        statusMiddleware = code;
        return { json: () => ({}) };
      },
    };
    permitirRoles("Administrador")({} as any, mockRes, () => {});
    expect(statusMiddleware).toBe(401);

    // 2. Login cuando falta JWT_SECRET en entorno
    const secretOriginal = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      const resSinSecret = await request(app)
        .post("/api/auth/login")
        .send({ correo: "980001", password: "ClaveSegura123" });
      expect(resSinSecret.status).toBe(500);
    } finally {
      process.env.JWT_SECRET = secretOriginal;
    }

    // 3. Crear equipo sin cantidad_total (default = 1) y actualizar sin enviar estado
    const resDefaultCant = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Equipo Cantidad Default",
        id_categoria: 1,
        id_laboratorio: 1,
      });
    expect(resDefaultCant.status).toBe(201);
    const idTemp = resDefaultCant.body.id_equipo;

    const resSinEstado = await request(app)
      .put(`/api/equipos/${idTemp}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Equipo Cantidad Default Editado",
        cantidad_total: 1,
        id_categoria: 1,
        id_laboratorio: 1,
      });
    expect(resSinEstado.status).toBe(200);
    await pool.execute("DELETE FROM EQUIPO WHERE id_equipo = ?", [idTemp]);

    // 4. Filtro id_equipo no numerico en GET /api/prestamos
    const resFiltroEq = await request(app)
      .get("/api/prestamos?id_equipo=no_numerico")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(resFiltroEq.status).toBe(200);
  });
});
