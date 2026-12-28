import { useCallback, useEffect, useRef, useState } from 'react';

export type CollabAction =
  | { type: 'tag_change'; activity_id: string; tag: string | null }
  | { type: 'upvote'; activity_id: string }
  | { type: 'select_activity'; slot_id: string; activity_id: string }
  | { type: 'select_rest'; slot_id: string; restaurant_id: string }
  | { type: 'reorder_slots'; day: number; new_order: string[] }
  | { type: 'reorder_rests'; destination: string; new_order: string[] }
  | { type: 'restaurant_tag'; restaurant_id: string; tag: string | null }
  | { type: 'restaurant_upvote'; restaurant_id: string }
  | { type: 'cursor'; label: string };

export type CollabMessage = CollabAction & { from_client?: string };

interface UseCollaborationOptions {
  tripId: string | number;
  clientId: string;
  onMessage: (msg: CollabMessage) => void;
}

interface UseCollaborationResult {
  sendUpdate: (action: CollabAction) => void;
  onlineCount: number;
  isConnected: boolean;
  connectionStatus: 'connecting' | 'connected' | 'disconnected' | 'error';
}

const WS_URL = typeof window !== 'undefined'
  ? `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`
  : 'ws://localhost:8000/ws';

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000]; // exponential backoff

export function useCollaboration({
  tripId,
  clientId,
  onMessage,
}: UseCollaborationOptions): UseCollaborationResult {
  const [onlineCount, setOnlineCount] = useState(1);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected' | 'error'>('connecting');
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttempt = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMounted = useRef(true);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const connect = useCallback(() => {
    if (!isMounted.current) return;
    setConnectionStatus('connecting');

    const url = `${WS_URL}/${tripId}?client_id=${encodeURIComponent(clientId)}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!isMounted.current) { ws.close(); return; }
      reconnectAttempt.current = 0;
      setConnectionStatus('connected');
    };

    ws.onmessage = (event) => {
      if (!isMounted.current) return;
      try {
        const msg = JSON.parse(event.data) as Record<string, unknown>;

        // Handle system messages
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
          return;
        }
        if (msg.type === 'welcome' || msg.type === 'presence') {
          if (typeof msg.online_count === 'number') {
            setOnlineCount(msg.online_count);
          }
          return;
        }

        // Relay collaboration event to the handler
        onMessageRef.current(msg as CollabMessage);
      } catch {
        // ignore malformed messages
      }
    };

    ws.onerror = () => {
      setConnectionStatus('error');
    };

    ws.onclose = () => {
      if (!isMounted.current) return;
      setConnectionStatus('disconnected');
      // Exponential backoff reconnect
      const delay = RECONNECT_DELAYS[Math.min(reconnectAttempt.current, RECONNECT_DELAYS.length - 1)];
      reconnectAttempt.current += 1;
      reconnectTimer.current = setTimeout(connect, delay);
    };
  }, [tripId, clientId]);

  useEffect(() => {
    isMounted.current = true;
    connect();
    return () => {
      isMounted.current = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.onclose = null; // prevent reconnect on intentional close
        wsRef.current.close();
      }
    };
  }, [connect]);

  const sendUpdate = useCallback((action: CollabAction) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(action));
    }
  }, []);

  return {
    sendUpdate,
    onlineCount,
    isConnected: connectionStatus === 'connected',
    connectionStatus,
  };
}
