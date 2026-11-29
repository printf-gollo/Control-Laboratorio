import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import app from "../src/app";
import { pool } from "../src/db";

let tokenAdmin = "";
let tokenEncargado = "";
let tokenAlumno = "";
let idEqMant = 0;
let idEqBajaMant = 0;
let idMant1 = 0;
let idMant2 = 0;
let idPrestamoVencidoRep = 0;

beforeAll(async () => {
  const hash = await bcrypt.hash("ClaveSegura123", 10);

  const cuentas = [
    {
      id: 970001,
      nombre: "Admin MUR",
      correo: "mur.admin@edu.uaa.mx",
      rol: "Administrador",
    },
    {
      id: 970002,
      nombre: "Encargado MUR",
      correo: "mur.encargado@edu.uaa.mx",
      rol: "Encargado",
    },
    {
      id: 970003,
      nombre: "Alumno MUR",
      correo: "mur.alumno@edu.uaa.mx",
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
      .send({ correo: "970001", password: "ClaveSegura123" })
  ).body.token;
  tokenEncargado = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "970002", password: "ClaveSegura123" })
  ).body.token;
  tokenAlumno = (
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "970003", password: "ClaveSegura123" })
  ).body.token;

  const r1 = await request(app)
    .post("/api/equipos")
    .set("Authorization", `Bearer ${tokenEncargado}`)
    .send({
      nombre: "Analizador Espectro MUR",
      numero_serie: "MUR-ESP-01",
      cantidad_total: 2,
      id_categoria: 1,
      id_laboratorio: 1,
    });
  idEqMant = r1.body.id_equipo;

  const r2 = await request(app)
    .post("/api/equipos")
    .set("Authorization", `Bearer ${tokenEncargado}`)
    .send({
      nombre: "Equipo Dado de Baja MUR",
      cantidad_total: 1,
      id_categoria: 1,
      id_laboratorio: 1,
    });
  idEqBajaMant = r2.body.id_equipo;
  await request(app)
    .patch(`/api/equipos/${idEqBajaMant}/baja`)
    .set("Authorization", `Bearer ${tokenEncargado}`);
});

afterAll(async () => {
  if (idPrestamoVencidoRep > 0) {
    await pool.execute("DELETE FROM DETALLE_PRESTAMO WHERE id_prestamo = ?", [
      idPrestamoVencidoRep,
    ]);
    await pool.execute("DELETE FROM PRESTAMO WHERE id_prestamo = ?", [
      idPrestamoVencidoRep,
    ]);
  }
  const idsMant = [idMant1, idMant2].filter((id) => id > 0);
  if (idsMant.length > 0) {
    const ph = idsMant.map(() => "?").join(",");
    await pool.execute(
      `DELETE FROM MANTENIMIENTO WHERE id_mantenimiento IN (${ph})`,
      idsMant,
    );
  }
  const idsEq = [idEqMant, idEqBajaMant].filter((id) => id > 0);
  if (idsEq.length > 0) {
    const ph = idsEq.map(() => "?").join(",");
    await pool.execute(
      `DELETE FROM MANTENIMIENTO WHERE id_equipo IN (${ph})`,
      idsEq,
    );
    await pool.execute(`DELETE FROM EQUIPO WHERE id_equipo IN (${ph})`, idsEq);
  }
  await pool.execute(
    "DELETE FROM USUARIO WHERE id_usuario IN (970001, 970002, 970003, 970004)",
  );
});

describe("1. Cobertura completa de Mantenimiento y Auth", () => {
  it("rechaza login con usuario inexistente (401)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ correo: "999998", password: "ClaveSegura123" });
    expect(res.status).toBe(401);
  });

  it("valida errores al registrar mantenimiento (400 y 404)", async () => {
    const bodyVacio = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(bodyVacio.status).toBe(400);

    const cantCero = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        id_equipo: idEqMant,
        cantidad: 0,
        descripcion: "Falla de prueba",
      });
    expect(cantCero.status).toBe(400);

    const noExiste = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ id_equipo: 999999, cantidad: 1, descripcion: "Falla de prueba" });
    expect(noExiste.status).toBe(404);

    const enBaja = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        id_equipo: idEqBajaMant,
        cantidad: 1,
        descripcion: "Equipo en baja",
      });
    expect(enBaja.status).toBe(400);

    const excedeStock = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        id_equipo: idEqMant,
        cantidad: 10,
        descripcion: "Mas de las disponibles",
      });
    expect(excedeStock.status).toBe(400);
  });

  it("registra, filtra y cierra mantenimientos agotando y reintegrando stock", async () => {
    // 1ra unidad (cantidad por defecto = 1, queda 1 disponible -> sigue Disponible)
    const m1 = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ id_equipo: idEqMant, descripcion: "Revision de fuente" });
    expect(m1.status).toBe(201);
    idMant1 = m1.body.id_mantenimiento;

    // 2da unidad (agota stock -> pasa a En mantenimiento)
    const m2 = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        id_equipo: idEqMant,
        cantidad: 1,
        descripcion: "Cambio de fusible",
      });
    expect(m2.status).toBe(201);
    idMant2 = m2.body.id_mantenimiento;

    // Filtros en GET /api/mantenimiento
    const todos = await request(app)
      .get("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(todos.status).toBe(200);

    const porId = await request(app)
      .get(`/api/mantenimiento?id_mantenimiento=${idMant1}`)
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(porId.status).toBe(200);

    const porNombre = await request(app)
      .get("/api/mantenimiento?nombre_equipo=Analizador")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(porNombre.status).toBe(200);

    const idFiltroMal = await request(app)
      .get("/api/mantenimiento?id_mantenimiento=abc")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(idFiltroMal.status).toBe(400);

    // Errores al cerrar
    const cerrarIdMal = await request(app)
      .patch("/api/mantenimiento/abc/cerrar")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(cerrarIdMal.status).toBe(400);

    const cerrar404 = await request(app)
      .patch("/api/mantenimiento/999999/cerrar")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(cerrar404.status).toBe(404);

    // Cierre sin notas_cierre y cierre con notas_cierre
    const cerrar1 = await request(app)
      .patch(`/api/mantenimiento/${idMant1}/cerrar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(cerrar1.status).toBe(200);

    const cerrarRepetido = await request(app)
      .patch(`/api/mantenimiento/${idMant1}/cerrar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({});
    expect(cerrarRepetido.status).toBe(400);

    const cerrar2 = await request(app)
      .patch(`/api/mantenimiento/${idMant2}/cerrar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ notas_cierre: "Fusible reemplazado" });
    expect(cerrar2.status).toBe(200);
  });
});

describe("2. Cobertura completa de Usuarios", () => {
  it("valida campos, ID con cero inicial, duplicados y errores 400/404/409", async () => {
    const bodyVacio = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({});
    expect(bodyVacio.status).toBe(400);

    const idCeroInicial = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "012345",
        nombre: "Cero Inicial",
        correo: "cero@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(idCeroInicial.status).toBe(400);

    const idDuplicado = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "970001",
        nombre: "ID Duplicado",
        correo: "nuevo.unico@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(idDuplicado.status).toBe(409);

    const correoDuplicado = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "970004",
        nombre: "Correo Duplicado",
        correo: "mur.alumno@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(correoDuplicado.status).toBe(409);

    // Validaciones en cambiarRolUsuario
    const rolIdMal = await request(app)
      .patch("/api/usuarios/abc/rol")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ rol: "Alumno" });
    expect(rolIdMal.status).toBe(400);

    const rolInvalido = await request(app)
      .patch("/api/usuarios/970003/rol")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ rol: "SuperUsuario" });
    expect(rolInvalido.status).toBe(400);

    const rol404 = await request(app)
      .patch("/api/usuarios/999999/rol")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ rol: "Encargado" });
    expect(rol404.status).toBe(404);

    // Validaciones en cambiarEstadoUsuario
    const estadoIdMal = await request(app)
      .patch("/api/usuarios/abc/estado")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ activo: true });
    expect(estadoIdMal.status).toBe(400);

    const estadoTipoMal = await request(app)
      .patch("/api/usuarios/970003/estado")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ activo: "si" });
    expect(estadoTipoMal.status).toBe(400);

    const estado404 = await request(app)
      .patch("/api/usuarios/999999/estado")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ activo: true });
    expect(estado404.status).toBe(404);
  });
});

describe("3. Cobertura completa de Reportes y Exportaciones", () => {
  it("valida parametros por defecto, tipos invalidos, fechas invalidas y filtros por rango", async () => {
    // Insertar un prestamo vencido para que el reporte 'vencidos' procese filas reales
    const [ins] = await pool.execute<any>(
      `INSERT INTO PRESTAMO (fecha_prestamo, fecha_inicio, fecha_limite, estado, id_usuario, id_encargado)
       VALUES (DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 'Vencido', 970003, 970002)`,
    );
    idPrestamoVencidoRep = ins.insertId;
    await pool.execute(
      "INSERT INTO DETALLE_PRESTAMO (id_prestamo, id_equipo, cantidad) VALUES (?, ?, 1)",
      [idPrestamoVencidoRep, idEqMant],
    );

    const defaultDatos = await request(app)
      .get("/api/reportes/datos")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(defaultDatos.status).toBe(200);

    const tipoInvalido = await request(app)
      .get("/api/reportes/datos?tipo=inexistente")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(tipoInvalido.status).toBe(400);

    const fechaInvalida = await request(app)
      .get("/api/reportes/datos?tipo=inventario&fecha_inicio=29-11-2026")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(fechaInvalida.status).toBe(400);

    const tipos = [
      "inventario",
      "mas-prestados",
      "vencidos",
      "por-encargado",
      "mantenimientos-todos",
      "mantenimientos-activos",
      "mantenimientos-cerrados",
    ];

    for (const tipo of tipos) {
      const conRango = await request(app)
        .get(
          `/api/reportes/datos?tipo=${tipo}&fecha_inicio=2025-01-01&fecha_fin=2027-12-31`,
        )
        .set("Authorization", `Bearer ${tokenAdmin}`);
      expect(conRango.status).toBe(200);
    }

    // Exportar validaciones y variantes
    const expTipoMal = await request(app)
      .get("/api/reportes/exportar?tipo=inexistente")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(expTipoMal.status).toBe(400);

    const expFechaMal = await request(app)
      .get("/api/reportes/exportar?tipo=inventario&fecha_fin=mal-formato")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(expFechaMal.status).toBe(400);

    const expDefault = await request(app)
      .get("/api/reportes/exportar")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(expDefault.status).toBe(200);

    const expPdfConRango = await request(app)
      .get(
        "/api/reportes/exportar?tipo=vencidos&formato=pdf&fecha_inicio=2025-01-01&fecha_fin=2027-12-31",
      )
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(expPdfConRango.status).toBe(200);

    const expPdfVacio = await request(app)
      .get(
        "/api/reportes/exportar?tipo=vencidos&formato=pdf&fecha_inicio=1999-01-01&fecha_fin=1999-01-02",
      )
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(expPdfVacio.status).toBe(200);
  });
});
