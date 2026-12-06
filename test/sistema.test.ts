import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import app from "../src/app";
import { pool } from "../src/db";

let tokenAdmin = "";
let tokenEncargado = "";
let tokenAlumno = "";
let idEquipoPrueba = 0;
let idPrestamoE2E = 0;
let idPrestamoRechazado = 0;
let idMantenimientoPrueba = 0;

beforeAll(async () => {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "secreto_pruebas_vitest_uaa_2026";
  const hash = await bcrypt.hash("ClaveSegura123", 10);

  const cuentas = [
    {
      id: 910001,
      nombre: "Test Admin",
      correo: "test.admin@edu.uaa.mx",
      rol: "Administrador",
    },
    {
      id: 920001,
      nombre: "Test Encargado",
      correo: "test.encargado@edu.uaa.mx",
      rol: "Encargado",
    },
    {
      id: 930001,
      nombre: "Test Alumno",
      correo: "test.alumno@edu.uaa.mx",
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
});

afterAll(async () => {
  const idsPrestamos = [idPrestamoE2E, idPrestamoRechazado].filter(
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
  if (idMantenimientoPrueba > 0) {
    await pool.execute("DELETE FROM MANTENIMIENTO WHERE id_mantenimiento = ?", [
      idMantenimientoPrueba,
    ]);
  }
  if (idEquipoPrueba > 0) {
    await pool.execute("DELETE FROM MANTENIMIENTO WHERE id_equipo = ?", [
      idEquipoPrueba,
    ]);
    await pool.execute("DELETE FROM EQUIPO WHERE id_equipo = ?", [
      idEquipoPrueba,
    ]);
  }
  await pool.execute(
    "DELETE FROM USUARIO WHERE id_usuario IN (910001, 920001, 930001, 940001)",
  );
  await pool.end();
});

describe("1. Seguridad, Autenticacion y Usuarios", () => {
  it("rechaza acceso sin token o con token invalido (401)", async () => {
    const sinToken = await request(app).get("/api/equipos");
    expect(sinToken.status).toBe(401);

    const tokenMalo = await request(app)
      .get("/api/equipos")
      .set("Authorization", "Bearer token_falso_123");
    expect(tokenMalo.status).toBe(401);
  });

  it("rechaza login con credenciales incorrectas o vacias (400 / 401)", async () => {
    const vacio = await request(app).post("/api/auth/login").send({});
    expect(vacio.status).toBe(400);

    const claveMala = await request(app)
      .post("/api/auth/login")
      .send({ correo: "930001", password: "PasswordIncorrecta" });
    expect(claveMala.status).toBe(401);
  });

  it("autentica correctamente a Administrador, Encargado y Alumno por ID de 6 digitos", async () => {
    const resAdmin = await request(app)
      .post("/api/auth/login")
      .send({ correo: "910001", password: "ClaveSegura123" });
    expect(resAdmin.status).toBe(200);
    tokenAdmin = resAdmin.body.token;

    const resEnc = await request(app)
      .post("/api/auth/login")
      .send({ correo: "920001", password: "ClaveSegura123" });
    expect(resEnc.status).toBe(200);
    tokenEncargado = resEnc.body.token;

    const resAlu = await request(app)
      .post("/api/auth/login")
      .send({ correo: "930001", password: "ClaveSegura123" });
    expect(resAlu.status).toBe(200);
    tokenAlumno = resAlu.body.token;
  });

  it("impide que un Alumno acceda al panel de usuarios (403)", async () => {
    const res = await request(app)
      .get("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(res.status).toBe(403);
  });

  it("valida ID de 6 digitos, duplicados de ID/correo y gestiona ciclo completo de usuario", async () => {
    const resInvalido = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "1234",
        nombre: "ID Invalido",
        correo: "invalido@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(resInvalido.status).toBe(400);

    const resCrear = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "940001",
        nombre: "Usuario Nuevo Prueba",
        correo: "nuevo.prueba@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(resCrear.status).toBe(201);

    const resDupId = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "940001",
        nombre: "Otro Usuario",
        correo: "otro.correo@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(resDupId.status).toBe(409);

    const resDupCorreo = await request(app)
      .post("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({
        id_usuario: "940002",
        nombre: "Otro Usuario Correo",
        correo: "NUEVO.PRUEBA@edu.uaa.mx",
        password: "ClaveSegura123",
        rol: "Alumno",
      });
    expect(resDupCorreo.status).toBe(409);

    const resListar = await request(app)
      .get("/api/usuarios")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(resListar.status).toBe(200);

    const resRol = await request(app)
      .patch("/api/usuarios/940001/rol")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ rol: "Encargado" });
    expect(resRol.status).toBe(200);

    const resDesactivar = await request(app)
      .patch("/api/usuarios/940001/estado")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ activo: false });
    expect(resDesactivar.status).toBe(200);

    const resLoginDesactivado = await request(app)
      .post("/api/auth/login")
      .send({ correo: "940001", password: "ClaveSegura123" });
    expect(resLoginDesactivado.status).toBe(403);
  });
});

describe("2. Inventario y Equipos", () => {
  it("consulta categorias, laboratorios y registra/actualiza equipo", async () => {
    const resCats = await request(app)
      .get("/api/equipos/categorias")
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(resCats.status).toBe(200);

    const resLabs = await request(app)
      .get("/api/equipos/laboratorios")
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(resLabs.status).toBe(200);

    const resCrear = await request(app)
      .post("/api/equipos")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Espectrofotometro UV-Vis Prueba",
        numero_serie: "UV-2026-TEST",
        cantidad_total: 4,
        id_categoria: 1,
        id_laboratorio: 1,
      });
    expect(resCrear.status).toBe(201);
    idEquipoPrueba = resCrear.body.id_equipo;

    const resUno = await request(app)
      .get(`/api/equipos/${idEquipoPrueba}`)
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(resUno.status).toBe(200);

    const resEditar = await request(app)
      .put(`/api/equipos/${idEquipoPrueba}`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        nombre: "Espectrofotometro UV-Vis Actualizado",
        numero_serie: "UV-2026-TEST",
        cantidad_total: 5,
        id_categoria: 1,
        id_laboratorio: 1,
        estado: "Disponible",
      });
    expect(resEditar.status).toBe(200);
  });
});

describe("3. Flujo E2E: Prestamos, Mantenimientos y Reportes", () => {
  it("ejecuta solicitud, aprobacion, entrega y devolucion completa", async () => {
    const inicio = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const limite = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

    const resSolicitar = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: inicio,
        fecha_limite: limite,
        equipos: [{ id_equipo: idEquipoPrueba, cantidad: 2 }],
        observaciones: "Practica de quimica analitica",
      });
    expect(resSolicitar.status).toBe(201);
    idPrestamoE2E = resSolicitar.body.id_prestamo;

    const resListar = await request(app)
      .get("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`);
    expect(resListar.status).toBe(200);

    const resAprobar = await request(app)
      .patch(`/api/prestamos/${idPrestamoE2E}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Aprobado" });
    expect(resAprobar.status).toBe(200);

    const resEntregar = await request(app)
      .patch(`/api/prestamos/${idPrestamoE2E}/entregar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        condiciones: [
          { id_equipo: idEquipoPrueba, estado_equipo_entregado: "Bueno" },
        ],
      });
    expect(resEntregar.status).toBe(200);

    const resDevolver = await request(app)
      .patch(`/api/prestamos/${idPrestamoE2E}/devolver`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        devoluciones: [
          { id_equipo: idEquipoPrueba, condicion_devolucion: "Bueno" },
        ],
      });
    expect(resDevolver.status).toBe(200);
  });

  it("ejecuta flujo de rechazo con motivo obligatorio", async () => {
    const inicio = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const limite = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const resSol = await request(app)
      .post("/api/prestamos")
      .set("Authorization", `Bearer ${tokenAlumno}`)
      .send({
        fecha_inicio: inicio,
        fecha_limite: limite,
        equipos: [{ id_equipo: idEquipoPrueba, cantidad: 1 }],
      });
    expect(resSol.status).toBe(201);
    idPrestamoRechazado = resSol.body.id_prestamo;

    const resRechazarSinMotivo = await request(app)
      .patch(`/api/prestamos/${idPrestamoRechazado}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ decision: "Rechazado" });
    expect(resRechazarSinMotivo.status).toBe(400);

    const resRechazar = await request(app)
      .patch(`/api/prestamos/${idPrestamoRechazado}/responder`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        decision: "Rechazado",
        observaciones: "Equipo reservado para examen",
      });
    expect(resRechazar.status).toBe(200);
  });

  it("abre y cierra mantenimiento de equipo y da de baja al finalizar", async () => {
    const resAbrir = await request(app)
      .post("/api/mantenimiento")
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({
        id_equipo: idEquipoPrueba,
        cantidad: 1,
        descripcion: "Calibracion preventiva",
      });
    expect(resAbrir.status).toBe(201);
    idMantenimientoPrueba = resAbrir.body.id_mantenimiento;

    const resActivos = await request(app)
      .get("/api/mantenimiento?activos=true")
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(resActivos.status).toBe(200);

    const resCerrar = await request(app)
      .patch(`/api/mantenimiento/${idMantenimientoPrueba}/cerrar`)
      .set("Authorization", `Bearer ${tokenEncargado}`)
      .send({ notas_cierre: "Calibrado correctamente" });
    expect(resCerrar.status).toBe(200);

    const resBaja = await request(app)
      .patch(`/api/equipos/${idEquipoPrueba}/baja`)
      .set("Authorization", `Bearer ${tokenEncargado}`);
    expect(resBaja.status).toBe(200);
  });

  it("genera datos y exportaciones de reportes (Excel y PDF)", async () => {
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
      const resDatos = await request(app)
        .get(`/api/reportes/datos?tipo=${tipo}`)
        .set("Authorization", `Bearer ${tokenAdmin}`);
      expect(resDatos.status).toBe(200);
    }

    const resExcel = await request(app)
      .get("/api/reportes/exportar?tipo=inventario&formato=excel")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(resExcel.status).toBe(200);

    const resPdf = await request(app)
      .get("/api/reportes/exportar?tipo=por-encargado&formato=pdf")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(resPdf.status).toBe(200);
  });

  it("valida eliminacion de cuentas de usuario y restricciones de integridad", async () => {
    const delIdMal = await request(app)
      .delete("/api/usuarios/abc")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(delIdMal.status).toBe(400);

    const delPropio = await request(app)
      .delete("/api/usuarios/910001")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(delPropio.status).toBe(400);

    const del404 = await request(app)
      .delete("/api/usuarios/999999")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(del404.status).toBe(404);

    const delConHistorial = await request(app)
      .delete("/api/usuarios/930001")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(delConHistorial.status).toBe(400);

    const delOk = await request(app)
      .delete("/api/usuarios/940001")
      .set("Authorization", `Bearer ${tokenAdmin}`);
    expect(delOk.status).toBe(200);
  });
});
