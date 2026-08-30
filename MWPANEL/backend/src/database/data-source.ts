import { DataSource } from 'typeorm';
import { config } from 'dotenv';

config();

export const databaseConfig = {
  type: 'postgres' as const,
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  username: process.env.DB_USER || 'mwpanel',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'mwpanel',
  // Resolve relative to this file in both ts-node (src/database) and the Nest
  // production build (dist/src/database). Hard-coded dist paths previously
  // pointed at a directory that does not exist and silently discovered zero
  // migrations.
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: process.env.NODE_ENV === 'development',
};

export const AppDataSource = new DataSource(databaseConfig);
