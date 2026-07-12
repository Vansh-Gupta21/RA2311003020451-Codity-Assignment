import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

let dbPath = './dev.db';
if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('file:')) {
  dbPath = process.env.DATABASE_URL.replace('file:', '');
}

const adapter = new PrismaBetterSqlite3({ url: dbPath });
export const prisma = new PrismaClient({ adapter });
