export const ROLES = {
  ADMINISTRADOR: "Administrador",
  ENCARGADO: "Encargado",
  ALUMNO: "Alumno",
} as const;

export type RolUsuario = (typeof ROLES)[keyof typeof ROLES];

export const ROLES_LISTA: RolUsuario[] = [
  ROLES.ALUMNO,
  ROLES.ENCARGADO,
  ROLES.ADMINISTRADOR,
];

export const ESTADOS_EQUIPO = {
  DISPONIBLE: "Disponible",
  PRESTADO: "Prestado",
  MANTENIMIENTO: "En mantenimiento",
  BAJA: "Baja",
} as const;

export const ESTADOS_EQUIPO_LISTA = Object.values(ESTADOS_EQUIPO);

export const MAX_DIAS_PRESTAMO = 15;

export const TIPOS_REPORTE_VALIDOS = [
  "mas-prestados",
  "vencidos",
  "inventario",
  "por-encargado",
  "mantenimientos-todos",
  "mantenimientos-activos",
  "mantenimientos-cerrados",
] as const;

export type TipoReporte = (typeof TIPOS_REPORTE_VALIDOS)[number];
