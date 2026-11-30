import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// PrismaTransaction typed as any since Prisma 7 changed internals
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PrismaTransaction = any;

declare global {
  // eslint-disable-next-line no-var
  var _prismaClient: PrismaClient | undefined;
}

function getPrismaClient(): PrismaClient {
  if (global._prismaClient) return global._prismaClient;
  
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL is not set. Add it to your environment variables in Vercel dashboard.'
    );
  }
  
  const adapter = new PrismaPg({ connectionString });
  const client = new PrismaClient({ adapter, log: ['error'] });
  
  if (process.env.NODE_ENV !== 'production') {
    global._prismaClient = client;
  }
  
  return client;
}

// Export as a getter so the client is not created at module load time
// This prevents the "DATABASE_URL is not set" error during Next.js build
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    const value = (client as unknown as Record<string | symbol, unknown>)[prop];
    if (typeof value === 'function') {
      return (...args: unknown[]) => (value as Function).apply(client, args);
    }
    return value;
  }
});
