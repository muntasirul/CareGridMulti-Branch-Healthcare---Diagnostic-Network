'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getAccessToken, WS_BASE_URL } from '@/lib/api';
import { useAuth } from './auth-provider';

export type SocketStatus = 'connected' | 'connecting' | 'disconnected';

interface SocketContextValue {
  socket: Socket | null;
  status: SocketStatus;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  status: 'disconnected',
});

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<SocketStatus>('disconnected');
  const [socketInstance, setSocketInstance] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    const s = io(WS_BASE_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
      auth: token ? { token } : {},
      reconnection: true,
      reconnectionDelay: 1200,
    });

    socketRef.current = s;
    setSocketInstance(s);
    setStatus('connecting');

    s.on('connect', () => {
      setStatus('connected');
      if (user?.branchId && user.role !== 'PATIENT') {
        s.emit('join:branch', { branchId: user.branchId });
      }
    });
    s.on('disconnect', () => setStatus('disconnected'));
    s.on('reconnect_attempt', () => setStatus('connecting'));

    return () => {
      s.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
      setStatus('disconnected');
    };
  }, [user?.id, user?.branchId, user?.role]);

  return (
    <SocketContext.Provider value={{ socket: socketInstance, status }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}

export function useSocketEvent(event: string, handler: (payload: any) => void) {
  const { socket } = useSocket();
  const savedHandler = useRef(handler);
  savedHandler.current = handler;

  useEffect(() => {
    if (!socket) return;
    const listener = (payload: any) => savedHandler.current(payload);
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [socket, event]);
}
