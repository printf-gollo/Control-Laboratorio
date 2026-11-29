-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
--
-- Host: localhost    Database: prestamos_db
-- ------------------------------------------------------
-- Server version	8.0.46

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `ALERTA_SEGURIDAD`
--

DROP TABLE IF EXISTS `ALERTA_SEGURIDAD`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ALERTA_SEGURIDAD` (
  `id_alerta` int NOT NULL AUTO_INCREMENT,
  `tipo_alerta` varchar(100) NOT NULL,
  `descripcion` text NOT NULL,
  `ip_origen` varchar(45) DEFAULT NULL,
  `fecha_alerta` datetime DEFAULT CURRENT_TIMESTAMP,
  `id_usuario` int DEFAULT NULL,
  PRIMARY KEY (`id_alerta`),
  KEY `id_usuario` (`id_usuario`),
  CONSTRAINT `ALERTA_SEGURIDAD_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `USUARIO` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `CATEGORIA`
--

DROP TABLE IF EXISTS `CATEGORIA`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `CATEGORIA` (
  `id_categoria` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descripcion` text,
  PRIMARY KEY (`id_categoria`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `DETALLE_PRESTAMO`
--

DROP TABLE IF EXISTS `DETALLE_PRESTAMO`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `DETALLE_PRESTAMO` (
  `id_detalle` int NOT NULL AUTO_INCREMENT,
  `id_prestamo` int NOT NULL,
  `id_equipo` int NOT NULL,
  `cantidad` int NOT NULL DEFAULT '1',
  `fecha_devolucion` datetime DEFAULT NULL,
  `estado_equipo_entregado` varchar(50) DEFAULT NULL,
  `condicion_devolucion` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id_detalle`),
  KEY `id_prestamo` (`id_prestamo`),
  KEY `id_equipo` (`id_equipo`),
  CONSTRAINT `DETALLE_PRESTAMO_ibfk_1` FOREIGN KEY (`id_prestamo`) REFERENCES `PRESTAMO` (`id_prestamo`),
  CONSTRAINT `DETALLE_PRESTAMO_ibfk_2` FOREIGN KEY (`id_equipo`) REFERENCES `EQUIPO` (`id_equipo`)
) ENGINE=InnoDB AUTO_INCREMENT=43 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `EQUIPO`
--

DROP TABLE IF EXISTS `EQUIPO`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `EQUIPO` (
  `id_equipo` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `numero_serie` varchar(100) DEFAULT NULL,
  `cantidad_total` int NOT NULL DEFAULT '1',
  `cantidad_disponible` int NOT NULL DEFAULT '1',
  `estado` varchar(50) DEFAULT 'Disponible',
  `id_categoria` int NOT NULL,
  `id_laboratorio` int NOT NULL,
  PRIMARY KEY (`id_equipo`),
  UNIQUE KEY `numero_serie` (`numero_serie`),
  KEY `id_categoria` (`id_categoria`),
  KEY `id_laboratorio` (`id_laboratorio`),
  CONSTRAINT `EQUIPO_ibfk_1` FOREIGN KEY (`id_categoria`) REFERENCES `CATEGORIA` (`id_categoria`),
  CONSTRAINT `EQUIPO_ibfk_2` FOREIGN KEY (`id_laboratorio`) REFERENCES `LABORATORIO` (`id_laboratorio`)
) ENGINE=InnoDB AUTO_INCREMENT=63 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `LABORATORIO`
--

DROP TABLE IF EXISTS `LABORATORIO`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `LABORATORIO` (
  `id_laboratorio` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `ubicacion` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`id_laboratorio`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `MANTENIMIENTO`
--

DROP TABLE IF EXISTS `MANTENIMIENTO`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `MANTENIMIENTO` (
  `id_mantenimiento` int NOT NULL AUTO_INCREMENT,
  `id_equipo` int NOT NULL,
  `id_responsable` int NOT NULL,
  `cantidad` int NOT NULL DEFAULT '1',
  `fecha_inicio` date NOT NULL,
  `fecha_fin` date DEFAULT NULL,
  `descripcion` text NOT NULL,
  PRIMARY KEY (`id_mantenimiento`),
  KEY `fk_mant_equipo` (`id_equipo`),
  KEY `fk_mant_responsable` (`id_responsable`),
  CONSTRAINT `fk_mant_equipo` FOREIGN KEY (`id_equipo`) REFERENCES `EQUIPO` (`id_equipo`),
  CONSTRAINT `fk_mant_responsable` FOREIGN KEY (`id_responsable`) REFERENCES `USUARIO` (`id_usuario`)
) ENGINE=InnoDB AUTO_INCREMENT=30 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `PRESTAMO`
--

DROP TABLE IF EXISTS `PRESTAMO`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `PRESTAMO` (
  `id_prestamo` int NOT NULL AUTO_INCREMENT,
  `fecha_prestamo` datetime DEFAULT CURRENT_TIMESTAMP,
  `fecha_inicio` datetime DEFAULT NULL,
  `fecha_limite` datetime NOT NULL,
  `estado` varchar(50) DEFAULT 'Activo',
  `observaciones` text,
  `id_usuario` int NOT NULL,
  `id_encargado` int DEFAULT NULL,
  PRIMARY KEY (`id_prestamo`),
  KEY `id_usuario` (`id_usuario`),
  KEY `fk_prestamo_encargado` (`id_encargado`),
  CONSTRAINT `fk_prestamo_encargado` FOREIGN KEY (`id_encargado`) REFERENCES `USUARIO` (`id_usuario`),
  CONSTRAINT `PRESTAMO_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `USUARIO` (`id_usuario`)
) ENGINE=InnoDB AUTO_INCREMENT=40 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `ROL`
--

DROP TABLE IF EXISTS `ROL`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ROL` (
  `id_rol` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  PRIMARY KEY (`id_rol`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `SANCION`
--

DROP TABLE IF EXISTS `SANCION`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `SANCION` (
  `id_sancion` int NOT NULL AUTO_INCREMENT,
  `motivo` varchar(255) NOT NULL,
  `monto` decimal(10,2) DEFAULT '0.00',
  `estado` varchar(50) DEFAULT 'Pendiente',
  `id_usuario` int NOT NULL,
  `id_prestamo` int NOT NULL,
  PRIMARY KEY (`id_sancion`),
  KEY `id_usuario` (`id_usuario`),
  KEY `id_prestamo` (`id_prestamo`),
  CONSTRAINT `SANCION_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `USUARIO` (`id_usuario`),
  CONSTRAINT `SANCION_ibfk_2` FOREIGN KEY (`id_prestamo`) REFERENCES `PRESTAMO` (`id_prestamo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `USUARIO`
--

DROP TABLE IF EXISTS `USUARIO`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `USUARIO` (
  `id_usuario` int NOT NULL,
  `nombre` varchar(100) NOT NULL,
  `correo` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `id_rol` int NOT NULL,
  `intentos_fallidos` int NOT NULL DEFAULT '0',
  `bloqueado_hasta` datetime DEFAULT NULL,
  `estado` enum('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
  `fecha_registro` date DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `correo` (`correo`),
  KEY `id_rol` (`id_rol`),
  CONSTRAINT `USUARIO_ibfk_1` FOREIGN KEY (`id_rol`) REFERENCES `ROL` (`id_rol`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping routines for database 'prestamos_db'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-11-29 20:47:51

-- Datos iniciales de catalogos (sin credenciales reales)
INSERT IGNORE INTO ROL (id_rol, nombre) VALUES
(1, 'Administrador'),
(2, 'Encargado'),
(3, 'Alumno');

INSERT IGNORE INTO CATEGORIA (id_categoria, nombre, descripcion) VALUES
(1, 'Instrumentacion', 'Equipos de medicion y analisis electronico'),
(2, 'Computo', 'Equipos de computo y redes'),
(3, 'Herramientas', 'Herramientas de laboratorio y mantenimiento');

INSERT IGNORE INTO LABORATORIO (id_laboratorio, nombre, ubicacion) VALUES
(1, 'Laboratorio de Electronica', 'Edificio 55 - Planta Baja'),
(2, 'Laboratorio de Redes y Sistemas', 'Edificio 55 - Primer Piso');