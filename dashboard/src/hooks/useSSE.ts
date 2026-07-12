import { useEffect, useRef, useCallback } from 'react';

type SSEHandler = (data: any) => void;

export function useSSE(handlers: Record<string, SSEHandler>) {
  const esRef = useRef<EventSource | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const connect = useCallback(() => {
    if (esRef.current) esRef.current.close();

    const es = new EventSource('/api/v1/events');
    esRef.current = es;

    es.onopen = () => console.log('[SSE] Connected');
    es.onerror = () => {
      console.warn('[SSE] Connection error — reconnecting in 3s...');
      es.close();
      setTimeout(connect, 3000);
    };

    es.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        const h = handlersRef.current[msg.type];
        if (h) h(msg.payload);
      } catch {}
    };

    // Typed event listeners
    const eventTypes = ['job.updated', 'worker.heartbeat', 'metrics.update', 'queue.stats', 'connected'];
    eventTypes.forEach(type => {
      es.addEventListener(type, (e: MessageEvent) => {
        try {
          const msg = JSON.parse(e.data);
          const h = handlersRef.current[msg.type];
          if (h) h(msg.payload);
        } catch {}
      });
    });

    return es;
  }, []);

  useEffect(() => {
    connect();
    return () => esRef.current?.close();
  }, [connect]);
}
