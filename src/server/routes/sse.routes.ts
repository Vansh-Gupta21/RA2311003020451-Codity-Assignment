import { prisma } from '../../shared/db';
import { Router, Request, Response } from 'express';
import { v4 as uuid } from 'uuid';
import { sseManager } from '../services/sseManager';

const router = Router();

router.get('/', (req: Request, res: Response) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    'X-Accel-Buffering': 'no',
  });

  const clientId = uuid();
  sseManager.addClient(clientId, res);

  // Send initial connection event
  res.write(`event: connected\ndata: ${JSON.stringify({ type: 'connected', clientId })}\n\n`);

  req.on('close', () => {
    sseManager.removeClient(clientId);
  });
});

export default router;
