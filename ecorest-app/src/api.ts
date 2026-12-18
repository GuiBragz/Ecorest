import * as SecureStore from 'expo-secure-store';
import type { Database } from './data';

export type Account = { id: string; name: string; email: string };
export type AuthResponse = { token: string; user: Account };
export type RestaurantProfile = {
  name: string; email: string; restaurantName: string; phone: string;
  operationType: 'Restaurante' | 'Hotel / Pousada' | 'Bar / Cafeteria' | 'Cozinha industrial' | 'Outros';
};

// Endereço histórico da API, desativada em dezembro de 2026.
// Para utilizar ou redistribuir o aplicativo, configure EXPO_PUBLIC_API_URL
// com seu próprio backend HTTPS e gere uma nova compilação Android.
// EXPO_PUBLIC_* é incorporado ao aplicativo e não deve conter segredos.
const DEFAULT_API_URL = 'https://api.ecorest.guibraga.com.br';
const API_URL = ((process.env.EXPO_PUBLIC_API_URL || '').trim() || DEFAULT_API_URL).replace(/\/+$/, '');
const TOKEN_KEY = 'ecorest-auth-session-v2';
let memoryToken: string | null = null;

// A sessão é persistida no armazenamento seguro do dispositivo e espelhada
// em memória para evitar leituras repetidas durante as requisições.
export const loadToken = async (): Promise<string | null> => {
  memoryToken = await SecureStore.getItemAsync(TOKEN_KEY);
  return memoryToken;
};
export const storeToken = async (token: string) => {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  memoryToken = token;
};
export const clearToken = async () => {
  memoryToken = null;
  await SecureStore.deleteItemAsync(TOKEN_KEY);
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Cliente HTTP compartilhado: valida o esquema da URL, aplica timeout de 15 segundos,
// injeta o token quando necessário e normaliza erros de rede e da API.
export const request = async <T>(path: string, method = 'GET', body?: object, authenticated = true): Promise<T> => {
  if (!API_URL || !/^https:\/\//.test(API_URL) && !/^http:\/\/localhost(:\d+)?$/.test(API_URL)) {
    throw new ApiError(0, 'Endereço da API inválido. A conexão deve utilizar HTTPS.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authenticated && memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, json.error || 'Não foi possível concluir a operação.');
    return json as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error).name === 'AbortError') throw new ApiError(0, 'A conexão demorou demais. Confira sua internet.');
    throw new ApiError(0, 'Não foi possível conectar ao servidor. Confira a internet e o endereço da API.');
  } finally {
    clearTimeout(timeout);
  }
};

export const api = {
  register: (name: string, email: string, password: string) => request<AuthResponse>('/api/auth/register', 'POST', { name, email, password }, false),
  login: (email: string, password: string) => request<AuthResponse>('/api/auth/login', 'POST', { email, password }, false),
  me: () => request<{ user: Account }>('/api/auth/me'),
  logout: () => request('/api/auth/logout', 'POST'),
  requestReset: (email: string) => request<{ message: string }>('/api/auth/request-reset', 'POST', { email }, false),
  reset: (email: string, code: string, newPassword: string) => request<{ message: string }>('/api/auth/reset-password', 'POST', { email, code, newPassword }, false),
  state: () => request<Database>('/api/state'),
  profile: () => request<{ profile: RestaurantProfile }>('/api/profile'),
  updateProfile: (profile: Omit<RestaurantProfile, 'email'>) => request<{ profile: RestaurantProfile }>('/api/profile', 'PATCH', profile),
  saveProduct: (id: string | null, data: object) => id ? request(`/api/products/${id}`, 'PATCH', data) : request('/api/products', 'POST', data),
  deleteProduct: (id: string) => request(`/api/products/${id}`, 'DELETE'),
  movement: (productId: string, kind: 'entrada' | 'consumo', quantity: number) => request('/api/movements', 'POST', { productId, kind, quantity }),
  waste: (productId: string, reason: string, quantity: number) => request<{ cost: number; unit: string }>('/api/wastes', 'POST', { productId, reason, quantity }),
  demo: () => request<Database>('/api/state/demo', 'POST'),
  clear: () => request<Database>('/api/state/clear', 'POST'),
};
