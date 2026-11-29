import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import app from "../src/app";
import { pool } from "../src/db";

let tokenEncargado = "";
let tokenAlumno = "";
let tokenAlumnoVencido = "";
let idEqA = 0;
let idEqB = 0;
let idEqBaja = 0;
let idPrestamoParcial = 0;
let idPrestamoVencido = 0;

beforeAll(async () => {
  const hash = await bcrypt.hash("ClaveSegura123", 10);

  const cuentas = [
    {
      id: 960001,
      nombre: "Encargado Prestamos",
      correo: "pr.encargado@edu.uaa.mx",
      rol: "Encargado",
    },
    {
      id: 960002,
      nombre: "Alumno Prestamos",
      correo: "pr.alumno@edu.uaa.mx",
      rol: "Alumno",
    },
    {
      id: 960003,
      nombre: "Alumno Vencido",
      correo: "pr.vencido@edu.uaa.mx",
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

  tokenEncargado = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "960001", password: "ClaveSegura123" })
  ).body.token;
  tokenAlumno = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "960002", password: "ClaveSegura123" })
  ).body.token;
  tokenAlumnoVencido = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "960003", password: "ClaveSegura123" })
  ).body.token;

  const r1 = await request(app)
    .post("/api/equipos")
    .set("Authorization", `Bearer ${tokenEncargado}`)
    .send({
      nombre: "Multimetro Fluke COV",
      cantidad_total: 2,
      id_categoria: 1,
      id_laboratorio: 1,
    });
  idEqA = r1.body.id_equipo;

  const r2 = await request(app)
    .post("/api/equipos")
    .set("Authorization", `Bearer ${tokenEncargado}`)
    .send({
      nombre: "Fuente DC COV",
      cantidad_total: 2,
      id_categoria: 1,
      id_laboratorio: 1,
    });
  idEqB = r2.body.id_equipo;

  const r3 = await request(app)
    .post("/api/equipos")
    .set("Authorization", `Bearer ${tokenEncargado}`)
    .send({
      nombre: "Equipo Baja COV",
      cantidad_total: 1,
      id_categoria: 1,
      id_laboratorio: 1,
    });
  idEqBaja = r3.body.id_equipo;
  await request(app)
    .patch(`/api/equipos/${idEqBaja}/baja`)
    .set("Authorization", `Bearer ${tokenEncargado}`);
});

afterAll(async () => {
  const idsPrestamos = [idPrestamoParcial, idPrestamoVencido].filter(
    (id) => id > 0,
  );
  if (idsPrestamos.length > 0) {
    const ph = idsPrestamos.map(() => "?").join(",");
    await pool.execute(
      `DELETE FROM DETALLE_PRESTAMO WHERE id_prestamo IN (${ph})`,
      idsPrestamos,
    );
    await pool.execute(
      `DELETE FROM PRESTAMO WHERE id_prestamo IN (${ph})`,
      idsPrestamos,
    );
  }
  const idsEq = [idEqA, idEqB, idEqBaja].filter((id) => id > 0);
  if (idsEq.length > 0) {
    const ph = idsEq.map(() => "?").join(",");
    await pool.execute(
      `DELETE FROM MANTENIMIENTO WHERE id_equipo IN (${ph})`,
      idsEq,
    );
    await pool.execute(`DELETE FROM EQUIPO WHERE id_equipo IN (${ph})`, idsEq);
  }
  await pool.execute(
    "DELETE FROM USUARIO WHERE id_usuario IN (960001, 960002, 960003)",
  );
});

describe("Cobertura completa de Prestamos (Validaciones, Filtros, Entrega y Devolucion)", () => {
  it("valida fechas, duracion maxima, equipo en baja, inexistente y falta de stock", async () => {
    const hoy = Date.now();
    const en1Dia = new Date(hoy + 24 * 60 * 60 * 1000).toISOString();
    const en2Dias = new Date(hoy + 48 * 60 * 60 * 1000).toISOString();
    const en20Dias = new Date(hoy + 20 * 24 * 60 * 60 * 1000).toISOString();

    const fechaInvalida = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: "fecha-mala",
        fecha_limite: en2Dias,
        equipos: [idEqA],
      });
    expect(fechaInvalida.status).toBe(400);

    const ordenFechas = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({ fecha_inicio: en2Dias, fecha_limite: en1Dia, equipos: [idEqA] });
    expect(ordenFechas.status).toBe(400);

    const excede15Dias = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({ fecha_inicio: en1Dia, fecha_limite: en20Dias, equipos: [idEqA] });
    expect(excede15Dias.status).toBe(400);

    const itemInvalido = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: en1Dia,
        fecha_limite: en2Dias,
        equipos: [{ id_equipo: idEqA, cantidad: 0 }],
      });
    expect(itemInvalido.status).toBe(400);

    const eqNoExiste = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: en1Dia,
        fecha_limite: en2Dias,
        equipos: [{ id_equipo: 999999, cantidad: 1 }],
      });
    expect(eqNoExiste.status).toBe(404);

    const eqEnBaja = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: en1Dia,
        fecha_limite: en2Dias,
        equipos: [{ id_equipo: idEqBaja, cantidad: 1 }],
      });
    expect(eqEnBaja.status).toBe(400);

    const sinStock = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: en1Dia,
        fecha_limite: en2Dias,
        equipos: [{ id_equipo: idEqA, cantidad: 10 }],
      });
    expect(sinStock.status).toBe(409);
  });

  it("bloquea solicitudes cuando el alumno tiene prestamos vencidos (403)", async () => {
    const [ins] = await pool.execute<any>(
      `INSERT INTO PRESTAMO (fecha_prestamo, fecha_inicio, fecha_limite, estado, id_usuario)
       VALUES (DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 'Activo', 960003)`,
    );
    idPrestamoVencido = ins.insertId;

    const res = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumnoVencido}`)
      .send({
        fecha_inicio: new Date(Date.now() + 3600000).toISOString(),
        fecha_limite: new Date(Date.now() + 7200000).toISOString(),
        equipos: [{ id_equipo: idEqA, cantidad: 1 }],
      });
    expect(res.status).toBe(403);
  });

  it("ejecuta entrega completa, devolucion parcial y devolucion con daño + mantenimiento", async () => {
    const inicio = new Date(Date.now() + 3600000).toISOString();
    const limite = new Date(Date.now() + 86400000).toISOString();

    const crear = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: inicio,
        fecha_limite: limite,
        equipos: [
          { id_equipo: idEqA, cantidad: 2 },
          { id_equipo: idEqB, cantidad: 2 },
        ],
      });
    expect(crear.status).toBe(201);
    idPrestamoParcial = crear.body.id_prestamo;

    // Errores antes de aprobar
    const entregarSinAprobar = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/entregar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(entregarSinAprobar.status).toBe(400);

    const devolverSinEntregar = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(devolverSinEntregar.status).toBe(400);

    // Filtros en GET /api/prestamos
    const filtrosOk = [
      "mis_gestionados=true",
      "id_usuario=960002",
      `id_prestamo=${idPrestamoParcial}`,
      "id_prestamo=999999",
      "fecha=2026-12-01",
      `estado=Solicitado&id_equipo=${idEqA}`,
    ];
    for (const q of filtrosOk) {
      const r = await request(app)
        .get(`/api/prestamos?${q}`)
        .set("Authorization", `Bearer ${tokenEncargado}`);
      expect(r.status).toBe(200);
    }

    const filtrosBad = [
      "id_usuario=123",
      "id_prestamo=abc",
      "fecha=30-11-2026",
    ];
    for (const q of filtrosBad) {
      const r = await request(app)
        .get(`/api/prestamos?${q}`)
        .set("Authorization", `Bearer ${tokenEncargado}`);
      expect(r.status).toBe(400);
    }

    // Responder validaciones y aprobar
    const respBad = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Otra" });
    expect(respBad.status).toBe(400);

    const resp404 = await request(app)
      .patch("/api/prestamos/999999/responder")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Aprobado" });
    expect(resp404.status).toBe(404);

    await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Aprobado" });

    const respRepetida = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Aprobado" });
    expect(respRepetida.status).toBe(400);

    // Entregar
    const ent404 = await request(app)
      .patch("/api/prestamos/999999/entregar")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(ent404.status).toBe(404);

    const entOk = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/entregar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(entOk.status).toBe(200);

    // Devolucion parcial (solo idEqA)
    const devEquipoAjeno = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        devoluciones: [{ id_equipo: 999999, condicion_devolucion: "Bueno" }],
      });
    expect(devEquipoAjeno.status).toBe(400);

    const devParcial = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        devoluciones: [{ id_equipo: idEqA, condicion_devolucion: "Bueno" }],
      });
    expect(devParcial.status).toBe(200);

    // Devolucion final de idEqB con daño -> abre mantenimiento y cierra prestamo
    const devDanado = await request(app)
      .patch(`/api/prestamos/${idPrestamoParcial}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        devoluciones: [
          {
            id_equipo: idEqB,
            condicion_devolucion: "Dañado",
            abrir_mantenimiento: true,
            cantidad_danada: 2,
            descripcion_falla: "Pantalla rota en prueba E2E",
          },
        ],
      });
    expect(devDanado.status).toBe(200);
  });
});
