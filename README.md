# Control-Laboratorio — Sistema de Gestión y Préstamo de Equipos (UAA)

Aplicación web full-stack para el control de inventario, solicitudes de préstamo, seguimiento de mantenimientos preventivos/correctivos y generación de reportes administrativos (PDF y Excel) en los laboratorios de la **Universidad Autónoma de Aguascalientes (UAA)**.

> **Enlace de despliegue en producción:** _Pendiente de publicar tras el release `v1.0.0` (Render / Railway)_

---

## Características principales y control por roles

El sistema implementa autenticación mediante **ID universitario de 6 dígitos** (o correo institucional) con contraseñas cifradas (`bcrypt`) y sesiones basadas en **JSON Web Tokens (JWT)**:

- **Alumno:** Consulta el catálogo filtrable de equipos disponibles por categoría o laboratorio, solicita préstamos con fechas de inicio y límite, y revisa el historial y estado de sus solicitudes.
- **Encargado de Laboratorio:** Gestiona el inventario de equipos (altas, edición y bajas lógicas), aprueba o rechaza solicitudes de préstamo, registra entregas físicas y devoluciones (totales, parciales o con reporte de daño), y administra órdenes de mantenimiento.
- **Administrador:** Cuenta con acceso total a la gestión de usuarios (creación, cambio de rol y activación/desactivación de cuentas), supervisión de operaciones y exportación de reportes estadísticos en formato **Excel (`.xlsx`)** y **PDF (`.pdf`)**.

---

## Stack tecnológico y seguridad

- **Backend:** Node.js 22, TypeScript, Express 5, `mysql2` (consultas parametrizadas y transacciones ACID con `FOR UPDATE`).
- **Frontend:** HTML5, CSS3 y JavaScript modular servido estáticamente desde `public/`.
- **Base de datos:** MySQL 8.0 (`prestamos_db`).
- **Seguridad:** Cabeceras HTTP reforzadas con `helmet`, limitación de peticiones con `express-rate-limit`, validación de entradas con `express-validator` y aislamiento de credenciales mediante `.env` (excluido en `.gitignore`).
- **Calidad, Contenedores y CI/CD:** Vitest + Supertest (`@vitest/coverage-v8`), Docker, Docker Compose y GitHub Actions.

---

## Estructura del proyecto

```text
proyecto_web/
├── .github/workflows/ci.yml   # Pipeline CI/CD en GitHub Actions
├── database/schema.sql        # Estructura DDL de tablas y catálogos iniciales
├── public/                    # Vistas HTML, hojas de estilo y lógica cliente JS
├── src/
│   ├── controllers/           # Lógica de negocio (auth, equipos, préstamos, mantenimiento, reportes, usuarios)
│   ├── middlewares/           # Verificación JWT y autorización por roles
│   ├── routes/                # Definición de rutas REST (/api/*)
│   ├── app.ts                 # Configuración de Express, seguridad y middlewares
│   ├── db.ts                  # Pool de conexiones MySQL2
│   └── index.ts               # Punto de entrada del servidor HTTP
├── test/                      # Suites de pruebas automatizadas (integración y E2E)
├── .env.example               # Plantilla de variables de entorno requeridas
├── Dockerfile                 # Imagen de producción de la aplicación Node.js
└── docker-compose.yml         # Orquestación de contenedores (app + MySQL 8.0)
```

---

## Variables de entorno

Copia el archivo `.env.example` a `.env` en la raíz del proyecto y ajusta los valores según tu entorno:

| Variable         | Descripción                              | Valor de ejemplo       |
| :--------------- | :--------------------------------------- | :--------------------- |
| `PORT`           | Puerto donde escucha el servidor Express | `3000`                 |
| `DB_HOST`        | Host del servidor MySQL                  | `127.0.0.1`            |
| `DB_PORT`        | Puerto de MySQL                          | `3306`                 |
| `DB_USER`        | Usuario de base de datos                 | `root`                 |
| `DB_PASSWORD`    | Contraseña de base de datos              | `root`                 |
| `DB_NAME`        | Nombre de la base de datos               | `prestamos_db`         |
| `JWT_SECRET`     | Clave secreta para firmar tokens JWT     | `clave_secreta_segura` |
| `JWT_EXPIRES_IN` | Tiempo de expiración de sesión           | `2h`                   |

---

## Instalación y ejecución

### Opción A: Ejecución con Docker Compose (Recomendada)

Levanta automáticamente la base de datos MySQL 8.0 (cargando `database/schema.sql`) y la aplicación compilada:

```bash
docker compose up --build -d
```

La aplicación quedará disponible en `http://localhost:3000`. Para detener los contenedores:

```bash
docker compose down
```

### Opción B: Ejecución local manual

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
4. **Iniciar en modo desarrollo o producción:**

   ```bash
   # Desarrollo con recarga automática
   npm run dev

   # Compilar y ejecutar versión de producción
   npm run build
   npm start
   ```

---

## Pruebas automatizadas y cobertura

El proyecto cuenta con **27 pruebas automatizadas** distribuidas en 5 suites (`sistema`, `equipos`, `prestamos`, `mantenimiento-usuarios-reportes` y `edge-cases`), ejecutadas automáticamente en cada `push` y `pull_request` mediante GitHub Actions:

```bash
# Ejecutar suite de pruebas
npm test

# Ejecutar pruebas con reporte de cobertura (umbral mínimo >= 90%)
npm run test:coverage
```

**Métricas actuales de cobertura (`v8`):**

- **Sentencias (Statements):** 92.47%
- **Ramas (Branches):** 90.55%
- **Funciones (Functions):** 100%
- **Líneas (Lines):** 92.52%

---

## Metodología de ramas (Gitflow)

- `main`: Código estable de producción (`v1.0.0`).
- `develop`: Rama de integración donde convergen todas las funcionalidades validadas por CI.
- `feature/*`: Ramas aisladas para cada módulo, suite de pruebas, infraestructura Docker y documentación.

---

## Autor

**Gregorio Israel Amador** (`printf-gollo`)  
Ingeniería en Sistemas Computacionales — Universidad Autónoma de Aguascalientes (UAA)
