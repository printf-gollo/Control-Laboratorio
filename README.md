# Control-Laboratorio — Sistema de Gestion y Prestamo de Equipos (UAA)

Aplicacion web full-stack para el control de inventario, solicitudes de prestamo, seguimiento de mantenimientos preventivos/correctivos y generacion de reportes administrativos (PDF y Excel) en los laboratorios de la **Universidad Autonoma de Aguascalientes (UAA)**.

> **Enlace de despliegue en produccion:** _Pendiente de publicar tras el release `v1.0.0` (Render / Railway)_

---

## Caracteristicas principales y control por roles

El sistema implementa autenticacion mediante **ID universitario de 6 digitos** (o correo institucional) con contraseñas cifradas (`bcrypt`) y sesiones basadas en **JSON Web Tokens (JWT)**:

- **Alumno:** Consulta el catalogo filtrable de equipos disponibles por categoria o laboratorio, solicita prestamos con fechas de inicio y limite, y revisa el historial y estado de sus solicitudes.
- **Encargado de Laboratorio:** Gestiona el inventario de equipos (altas, edicion y bajas logicas), aprueba o rechaza solicitudes de prestamo, registra entregas fisicas y devoluciones (totales, parciales o con reporte de daño), y administra ordenes de mantenimiento.
- **Administrador:** Cuenta con acceso total a la gestion de usuarios (creacion, cambio de rol y activacion/desactivacion de cuentas), supervision de operaciones y exportacion de reportes estadisticos en formato **Excel (`.xlsx`)** y **PDF (`.pdf`)**.

---

## Stack tecnologico y seguridad

- **Backend:** Node.js 22, TypeScript, Express 5, `mysql2` (consultas parametrizadas y transacciones ACID con `FOR UPDATE`).
- **Frontend:** HTML5, CSS3 y JavaScript modular servido estaticamente desde `public/`.
- **Base de datos:** MySQL 8.0 (`prestamos_db`).
- **Seguridad:** Cabeceras HTTP reforzadas con `helmet`, limitacion de peticiones con `express-rate-limit`, validacion de entradas con `express-validator` y aislamiento de credenciales mediante `.env` (excluido en `.gitignore`).
- **Calidad, Contenedores y CI/CD:** Vitest + Supertest (`@vitest/coverage-v8`), Docker, Docker Compose y GitHub Actions.

---

## Estructura del proyecto

```text
proyecto_web/
├── .github/workflows/ci.yml   # Pipeline CI/CD en GitHub Actions
├── database/schema.sql        # Estructura DDL de tablas y catalogos iniciales
├── public/                    # Vistas HTML, hojas de estilo y logica cliente JS
├── src/
│   ├── controllers/           # Logica de negocio (auth, equipos, prestamos, mantenimiento, reportes, usuarios)
│   ├── middlewares/           # Verificacion JWT y autorizacion por roles
│   ├── routes/                # Definicion de rutas REST (/api/*)
│   ├── app.ts                 # Configuracion de Express, seguridad y middlewares
│   ├── db.ts                  # Pool de conexiones MySQL2
│   └── index.ts               # Punto de entrada del servidor HTTP
├── test/                      # Suites de pruebas automatizadas (integracion y E2E)
├── .env.example               # Plantilla de variables de entorno requeridas
├── Dockerfile                 # Imagen de produccion de la aplicacion Node.js
└── docker-compose.yml         # Orquestacion de contenedores (app + MySQL 8.0)
```

---

## Variables de entorno

Copia el archivo `.env.example` a `.env` en la raiz del proyecto y ajusta los valores segun tu entorno:

| Variable         | Descripcion                              | Valor de ejemplo       |
| :--------------- | :--------------------------------------- | :--------------------- |
| `PORT`           | Puerto donde escucha el servidor Express | `3000`                 |
| `DB_HOST`        | Host del servidor MySQL                  | `127.0.0.1`            |
| `DB_PORT`        | Puerto de MySQL                          | `3306`                 |
| `DB_USER`        | Usuario de base de datos                 | `root`                 |
| `DB_PASSWORD`    | Contraseña de base de datos              | `root`                 |
| `DB_NAME`        | Nombre de la base de datos               | `prestamos_db`         |
| `JWT_SECRET`     | Clave secreta para firmar tokens JWT     | `clave_secreta_segura` |
| `JWT_EXPIRES_IN` | Tiempo de expiracion de sesion           | `2h`                   |

---

## Instalacion y ejecucion

### Opcion A: Ejecucion con Docker Compose (Recomendada)

Levanta automaticamente la base de datos MySQL 8.0 (cargando `database/schema.sql`) y la aplicacion compilada:

```bash
docker compose up --build -d
```

La aplicacion quedara disponible en `http://localhost:3000`. Para detener los contenedores:

```bash
docker compose down
```

### Opcion B: Ejecucion local manual

1. **Instalar dependencias:**
   ```bash
   npm install
   ```
2. **Configurar variables de entorno:**
   ```bash
   cp .env.example .env
   ```
3. **Crear la base de datos e importar el esquema:**
   ```bash
   mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS prestamos_db;"
   mysql -u root -p prestamos_db < database/schema.sql
   ```
4. **Iniciar en modo desarrollo o produccion:**

   ```bash
   # Desarrollo con recarga automatica
   npm run dev

   # Compilar y ejecutar version de produccion
   npm run build
   npm start
   ```

---

## Pruebas automatizadas y cobertura

El proyecto cuenta con **27 pruebas automatizadas** distribuidas en 5 suites (`sistema`, `equipos`, `prestamos`, `mantenimiento-usuarios-reportes` y `edge-cases`), ejecutadas automaticamente en cada `push` y `pull_request` mediante GitHub Actions:

```bash
# Ejecutar suite de pruebas
npm test

# Ejecutar pruebas con reporte de cobertura (umbral minimo >= 90%)
npm run test:coverage
```

**Metricas actuales de cobertura (`v8`):**

- **Sentencias (Statements):** 92.47%
- **Ramas (Branches):** 90.55%
- **Funciones (Functions):** 100%
- **Lineas (Lines):** 92.52%

---

## Metodologia de ramas (Gitflow)

- `main`: Codigo estable de produccion (`v1.0.0`).
- `develop`: Rama de integracion donde convergen todas las funcionalidades validadas por CI.
- `feature/*`: Ramas aisladas para cada modulo, suite de pruebas, infraestructura Docker y documentacion.

---

## Autor

**Ivan Sanchez Chaires**
**Yael Alan Martinez Orozco**
**Gregorio Israel Amador**  
Ingenieria en Sistemas Computacionales — Universidad Autonoma de Aguascalientes (UAA)
