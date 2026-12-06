import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import app from "../src/app";
import { pool } from "../src/db";

let tokenEncargado = "";
let tokenAlumno = "";
let idCategoria = 1;
let idLaboratorio = 1;
let idEq1 = 0;
let idEq2 = 0;
let idPrestamoBloqueo = 0;

beforeAll(async () => {
  const hash = await bcrypt.hash("ClaveSegura123", 10);

  await pool.execute(
    `INSERT INTO USUARIO (id_usuario, nombre, correo, password_hash, id_rol, activo)
     SELECT ?, ?, ?, ?, id_rol, 1 FROM ROL WHERE nombre = ?
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), activo = 1`,
    [950001, "Encargado Equipos", "eq.encargado@edu.uaa.mx", hash, "Encargado"],
  );

  await pool.execute(
    `INSERT INTO USUARIO (id_usuario, nombre, correo, password_hash, id_rol, activo)
     SELECT ?, ?, ?, ?, id_rol, 1 FROM ROL WHERE nombre = ?
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), activo = 1`,
    [950002, "Alumno Equipos", "eq.alumno@edu.uaa.mx", hash, "Alumno"],
  );

  const resEnc = await request(app)
    .post("/api/auth/login")
    .send({ correo: "eq.encargado@edu.uaa.mx", password: "ClaveSegura123" });
  tokenEncargado = resEnc.body.token;

  const resAlu = await request(app)
    .post("/api/auth/login")
    .send({ correo: "950002", password: "ClaveSegura123" });
  tokenAlumno = resAlu.body.token;

  const cats = await request(app)
    .get("/api/equipos/categorias")
    .set("Authorization", `Bearer ${tokenAlumno}`);
  if (cats.body[0]?.id_categoria) idCategoria = cats.body[0].id_categoria;

  const labs = await request(app)
    .get("/api/equipos/laboratorios")
    .set("Authorization", `Bearer ${tokenAlumno}`);
  if (labs.body[0]?.id_laboratorio) idLaboratorio = labs.body[0].id_laboratorio;
});

afterAll(async () => {
  if (idPrestamoBloqueo > 0) {
    await pool.execute("DELETE FROM DETALLE_PRESTAMO WHERE id_prestamo = ?", [
      idPrestamoBloqueo,
    ]);
    await pool.execute("DELETE FROM PRESTAMO WHERE id_prestamo = ?", [
      idPrestamoBloqueo,
    ]);
  }
  const idsEq = [idEq1, idEq2].filter((id) => id > 0);
  if (idsEq.length > 0) {
    const ph = idsEq.map(() => "?").join(",");
    await pool.execute(
      `DELETE FROM MANTENIMIENTO WHERE id_equipo IN (${ph})`,
      idsEq,
    );
    await pool.execute(`DELETE FROM EQUIPO WHERE id_equipo IN (${ph})`, idsEq);
  }
  await pool.execute(
    "DELETE FROM USUARIO WHERE id_usuario IN (950001, 950002)",
  );
});

describe("Cobertura completa de Equipos, Health y Auth", () => {
  it("responde en /api/health y rechaza Bearer vacio (401)", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);

    const bearerVacio = await request(app)
      .get("/api/equipos")
      .set("Authorization", "Bearer ");
    expect(bearerVacio.status).toBe(401);
  });

  it("valida creacion de equipos, nombre/serie duplicados y serie nula", async () => {
    const badBody = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ nombre: "" });
    expect(badBody.status).toBe(400);

    const badCantidad = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Equipo Cantidad Cero",
        cantidad_total: 0,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(badCantidad.status).toBe(400);

    const ok1 = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Osciloscopio Digital Tektronix",
        numero_serie: "TEK-COV-001",
        cantidad_total: 2,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(ok1.status).toBe(201);
    idEq1 = ok1.body.id_equipo;

    const dupNombre = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "osciloscopio digital tektronix",
        numero_serie: "TEK-COV-999",
        cantidad_total: 1,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(dupNombre.status).toBe(409);

    const dupSerie = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Otro Osciloscopio",
        numero_serie: "TEK-COV-001",
        cantidad_total: 1,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(dupSerie.status).toBe(409);

    const sinSerie = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard sin serie",
        cantidad_total: 3,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(sinSerie.status).toBe(201);
    idEq2 = sinSerie.body.id_equipo;
  });

  it("ejercita todos los filtros de listado y busqueda por ID", async () => {
    const filtrosValidos = [
      `id_equipo=${idEq1}`,
      "nombre=Osciloscopio",
      "nombre=Osciloscopio%20Digital%20Tektronix&exacto=true",
      `id_categoria=${idCategoria}`,
      `id_laboratorio=${idLaboratorio}`,
      "estado=Disponible",
      "estado=Baja",
    ];

    for (const q of filtrosValidos) {
      const res = await request(app)
        .get(`/api/equipos?${q}`)
        .set("Authorization", `Bearer ${tokenAlumno}`);
      expect(res.status).toBe(200);
    }

    const filtrosInvalidos = [
      "id_equipo=abc",
      "id_categoria=abc",
      "id_laboratorio=abc",
    ];
    for (const q of filtrosInvalidos) {
      const res = await request(app)
        .get(`/api/equipos?${q}`)
        .set("Authorization", `Bearer ${tokenAlumno}`);
      expect(res.status).toBe(400);
    }

    const idInvalido = await request(app)
      .get("/api/equipos/abc")
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(idInvalido.status).toBe(400);

    const noExiste = await request(app)
      .get("/api/equipos/999999")
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(noExiste.status).toBe(404);
  });

  it("valida actualizaciones de equipo, duplicados, topes de disponibilidad y estados", async () => {
    const idMal = await request(app)
      .put("/api/equipos/abc")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Test",
        cantidad_total: 1,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(idMal.status).toBe(400);

    const notFound = await request(app)
      .put("/api/equipos/999999")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "No existe",
        cantidad_total: 1,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(notFound.status).toBe(404);

    const nombreAjeno = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Osciloscopio Digital Tektronix",
        cantidad_total: 2,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(nombreAjeno.status).toBe(409);

    const serieAjena = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        numero_serie: "TEK-COV-001",
        cantidad_total: 2,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(serieAjena.status).toBe(409);

    const totalCero = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        cantidad_total: 0,
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(totalCero.status).toBe(400);

    const topeDisp = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        cantidad_total: 2,
        cantidad_disponible: 10,
        estado: "Disponible",
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(topeDisp.status).toBe(200);

    const dispCero = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        cantidad_total: 2,
        cantidad_disponible: 0,
        estado: "Disponible",
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(dispCero.status).toBe(200);

    const estadoBaja = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        cantidad_total: 2,
        estado: "Baja",
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(estadoBaja.status).toBe(200);

    const sigueBaja = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        cantidad_total: 2,
        estado: "Baja",
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(sigueBaja.status).toBe(200);

    const reactivarDisp = await request(app)
      .put(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Protoboard",
        cantidad_total: 2,
        estado: "Disponible",
        id_categoria: idCategoria,
        id_laboratorio: idLaboratorio,
      });
    expect(reactivarDisp.status).toBe(200);

    const verReactivado = await request(app)
      .get(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(verReactivado.status).toBe(200);
    expect(verReactivado.body.estado).toBe("Disponible");
    expect(verReactivado.body.cantidad_disponible).toBe(2);
  });

  it("impide dar de baja o eliminar equipo con prestamo y permite eliminar equipo sin historial", async () => {
    const bajaIdMal = await request(app)
      .patch("/api/equipos/abc/baja")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(bajaIdMal.status).toBe(400);

    const baja404 = await request(app)
      .patch("/api/equipos/999999/baja")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(baja404.status).toBe(404);

    const inicio = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const limite = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const sol = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: inicio,
        fecha_limite: limite,
        equipos: [{ id_equipo: idEq1, cantidad: 1 }],
      });
    idPrestamoBloqueo = sol.body.id_prestamo;

    await request(app)
      .patch(`/api/prestamos/${idPrestamoBloqueo}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Aprobado" });

    const bajaBloqueada = await request(app)
      .patch(`/api/equipos/${idEq1}/baja`)
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(bajaBloqueada.status).toBe(400);

    const delIdMal = await request(app)
      .delete("/api/equipos/abc")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(delIdMal.status).toBe(400);

    const del404 = await request(app)
      .delete("/api/equipos/999999")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(del404.status).toBe(404);

    const delConHistorial = await request(app)
      .delete(`/api/equipos/${idEq1}`)
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(delConHistorial.status).toBe(400);

    const delOk = await request(app)
      .delete(`/api/equipos/${idEq2}`)
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(delOk.status).toBe(200);
  });
});
