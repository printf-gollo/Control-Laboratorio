import "dotenv/config";
import type { SignOptions } from "jsonwebtoken";

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (value === undefined) {
    throw new Error(`La variable de entorno ${name} no esta configurada.`);
  }
  return value;
};

export const env = {
  port: Number(requireEnv("PORT")),
  db: {
    host: requireEnv("DB_HOST"),
    port: Number(requireEnv("DB_PORT")),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
    database: requireEnv("DB_NAME"),
  },
};

export const getJwtSecret = (): string => {
  return requireEnv("JWT_SECRET");
};

export const getJwtExpiresIn = (): NonNullable<SignOptions["expiresIn"]> => {
  return requireEnv("JWT_EXPIRES_IN") as NonNullable<SignOptions["expiresIn"]>;
};
