import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { AUTH_CHANGED_EVENT, getToken } from '../api';

const Ctx = createContext<Socket | null>(null);
export const useRealtimeSocket = () => useContext(Ctx);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [token, setCurrentToken] = useState<string | null>(() => getToken());

  useEffect(() => {
    const syncToken = () => setCurrentToken(getToken());
    window.addEventListener(AUTH_CHANGED_EVENT, syncToken);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, syncToken);
  }, []);

  useEffect(() => {
    if (!token) {
      setSocket(null);
      return; // sin sesion no conectamos
    }
    const s = io('/rt', {
      path: '/api/secretaria/socket.io',
      transports: ['websocket', 'polling'],
      auth: { token },
    });
    s.io.on('reconnect_attempt', () => { s.auth = { token: getToken() }; });
    setSocket(s);
    return () => { s.disconnect(); };
  }, [token]);

  return <Ctx.Provider value={socket}>{children}</Ctx.Provider>;
}
