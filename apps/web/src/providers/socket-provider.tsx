'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getAccessToken, WS_BASE_URL } from '@/lib/api';
import { useAuth } from './auth-provider';

export type SocketStatus = 'connected' | 'connecting' | 'disconnected';
export type SyncTransport = 'websocket' | 'live-poll';

type EventHandler = (payload: any) => void;

interface SocketContextValue {
  socket: Socket | null;
  status: SocketStatus;
  transport: SyncTransport;
  subscribe: (event: string, handler: EventHandler) => () => void;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  status: 'disconnected',
  transport: 'websocket',
  subscribe: () => () => {},
});

// Safe events that silently refresh live portal & kiosk state during serverless HTTP live-sync
const POLL_REFRESH_EVENTS = new Set([
  'queue.updated',
  'notification.created',
  'diagnostic.updated',
]);

function isServerlessHost(url: string): boolean {
  return /\.vercel\.app(?:\/|$)/i.test(url);
}

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [transport, setTransport] = useState<SyncTransport>('websocket');
  const [socketInstance, setSocketInstance] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const listenersRef = useRef<Map<string, Set<EventHandler>>>(new Map());

  const subscribe = React.useCallback((event: string, handler: EventHandler) => {
    let set = listenersRef.current.get(event);
    if (!set) {
      set = new Set();
      listenersRef.current.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }, []);

  const emitLocal = React.useCallback((event: string, payload: any) => {
    const handlers = listenersRef.current.get(event);
    if (!handlers) return;
    handlers.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // ignore listener error
      }
    });
  }, []);

  useEffect(() => {
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let fallbackActive = false;

    const triggerPollSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      for (const ev of POLL_REFRESH_EVENTS) {
        emitLocal(ev, { silent: true, source: 'live-poll' });
      }
    };

    const handleOnline = () => {
      if (fallbackActive) {
        setStatus('connected');
        triggerPollSync();
      }
    };
    const handleOffline = () => {
      if (fallbackActive) setStatus('disconnected');
    };
    const handleFocus = () => {
      if (fallbackActive) triggerPollSync();
    };

    const activateLivePoll = () => {
      if (fallbackActive) return;
      fallbackActive = true;
      if (socketRef.current) {
        socketRef.current.removeAllListeners();
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocketInstance(null);
      }
      setTransport('live-poll');
      setStatus(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'disconnected'
          : 'connected',
      );
      pollTimer = setInterval(triggerPollSync, 8000);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      window.addEventListener('focus', handleFocus);
    };

    // Serverless hosts (Vercel Functions) do not maintain persistent Socket.IO sockets;
    // switch directly into clean, zero-error Live HTTP Sync without noisy handshake retries.
    if (isServerlessHost(WS_BASE_URL)) {
      activateLivePoll();
      return () => {
        if (pollTimer) clearInterval(pollTimer);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('focus', handleFocus);
      };
    }

    const token = getAccessToken();
    const s = io(WS_BASE_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
      auth: token ? { token } : {},
      reconnection: true,
      reconnectionAttempts: 2,
      reconnectionDelay: 1200,
    });

    socketRef.current = s;
    setSocketInstance(s);
    setTransport('websocket');
    setStatus('connecting');

    let failures = 0;

    s.on('connect', () => {
      failures = 0;
      setStatus('connected');
      if (user?.branchId && user.role !== 'PATIENT') {
        s.emit('join:branch', { branchId: user.branchId });
      }
    });

    s.on('disconnect', () => {
      if (!fallbackActive) setStatus('disconnected');
    });

    s.on('reconnect_attempt', () => {
      if (!fallbackActive) setStatus('connecting');
    });

    s.on('connect_error', () => {
      failures += 1;
      if (failures >= 2) {
        activateLivePoll();
      }
    });

    s.onAny((event: string, payload: any) => {
      emitLocal(event, payload);
    });

    return () => {
      if (pollTimer) clearInterval(pollTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      s.removeAllListeners();
      s.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
    };
  }, [user?.id, user?.branchId, user?.role, emitLocal]);

  return (
    <SocketContext.Provider
      value={{ socket: socketInstance, status, transport, subscribe }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}

export function useSocketEvent(event: string, handler: (payload: any) => void) {
  const { subscribe } = useSocket();
  const savedHandler = useRef(handler);
  savedHandler.current = handler;

  useEffect(() => {
    return subscribe(event, (payload: any) => savedHandler.current(payload));
  }, [subscribe, event]);
}
