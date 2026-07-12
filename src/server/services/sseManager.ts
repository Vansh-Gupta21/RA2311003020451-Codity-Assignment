import { prisma } from '../../shared/db';
import { Response } from 'express';
import { v4 as uuid } from 'uuid';
import { logger } from '../../shared/logger';
import { SSEEventType } from '../../shared/types';

interface SSEClient {
  id: string;
  res: Response;
}

class SSEManager {
  private clients: Map<string, SSEClient> = new Map();

  addClient(id: string, res: Response): void {
    this.clients.set(id, { id, res });
    logger.debug(`SSE client connected: ${id}. Total: ${this.clients.size}`);
  }

  removeClient(id: string): void {
    this.clients.delete(id);
    logger.debug(`SSE client disconnected: ${id}. Total: ${this.clients.size}`);
  }

  broadcast(type: SSEEventType, payload: Record<string, unknown>): void {
    const message = `event: ${type}\ndata: ${JSON.stringify({ type, payload, ts: Date.now() })}\n\n`;
    let dead: string[] = [];
    this.clients.forEach((client) => {
      try {
        client.res.write(message);
      } catch {
        dead.push(client.id);
      }
    });
    dead.forEach(id => this.removeClient(id));
  }

  get clientCount(): number {
    return this.clients.size;
  }

  /** Send a keepalive comment every 20s to prevent proxy timeouts */
  startKeepalive(): void {
    setInterval(() => {
      this.clients.forEach((client) => {
        try {
          client.res.write(': keepalive\n\n');
        } catch {
          // client gone
        }
      });
    }, 20_000);
  }
}

// Singleton
export const sseManager = new SSEManager();
export { uuid };
