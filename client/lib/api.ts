import axios from "axios";

export const api = axios.create({ baseURL: "" });

const TOKEN_KEY = "sk_token";
const PIN_KEY = "sk_pin";
const PIN_NAME = "sk_pin_name";
const PIN_ROLE = "sk_pin_role";
const PIN_USER = "sk_pin_user";

export type PinSession = { token: string; name: string; role: string; userId: string };

const pinListeners = new Set<() => void>();
let pinCache: PinSession | null = null;

function emitPin() {
  pinListeners.forEach((listener) => listener());
}

function readPinSession(): PinSession | null {
  if (typeof sessionStorage === "undefined") return null;
  const token = sessionStorage.getItem(PIN_KEY);
  if (!token) return null;
  return {
    token,
    name: sessionStorage.getItem(PIN_NAME) || "",
    role: sessionStorage.getItem(PIN_ROLE) || "",
    userId: sessionStorage.getItem(PIN_USER) || "",
  };
}

function samePin(left: PinSession | null, right: PinSession | null) {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.token === right.token && left.name === right.name && left.role === right.role && left.userId === right.userId;
}

function cachedPin() {
  const next = readPinSession();
  if (samePin(pinCache, next)) return pinCache;
  pinCache = next;
  return pinCache;
}

export const pinStorage = {
  read(): string | null {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage.getItem(PIN_KEY);
  },
  name(): string | null {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage.getItem(PIN_NAME);
  },
  role(): string | null {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage.getItem(PIN_ROLE);
  },
  snapshot(): PinSession | null {
    return cachedPin();
  },
  subscribe(listener: () => void) {
    pinListeners.add(listener);
    return () => pinListeners.delete(listener);
  },
  write(token: string, name: string, role = "", userId = "") {
    sessionStorage.setItem(PIN_KEY, token);
    sessionStorage.setItem(PIN_NAME, name);
    sessionStorage.setItem(PIN_ROLE, role);
    sessionStorage.setItem(PIN_USER, userId);
    pinCache = { token, name, role, userId };
    emitPin();
  },
  clear() {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.removeItem(PIN_KEY);
    sessionStorage.removeItem(PIN_NAME);
    sessionStorage.removeItem(PIN_ROLE);
    sessionStorage.removeItem(PIN_USER);
    pinCache = null;
    emitPin();
  },
};

api.interceptors.request.use((config) => {
  if (typeof localStorage !== "undefined") {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  if (typeof sessionStorage !== "undefined") {
    const pin = sessionStorage.getItem(PIN_KEY);
    if (pin) config.headers["X-Station-Pin"] = pin;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 423 && error.response.data?.code === "console_locked") {
      consoleLock.arm();
    }
    return Promise.reject(error);
  },
);

export function holdConsole() {
  consoleLock.arm();
  void api.post("/api/auth/console/lock").catch(() => undefined);
}

export function formatAxiosError(error: unknown, fallback = "Something went wrong. Try again."): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.error;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}

const LOCK_KEY = "sk_console_lock";
const lockListeners = new Set<() => void>();
let lockCache = false;

function readLockFlag() {
  if (typeof localStorage === "undefined") return false;
  return localStorage.getItem(LOCK_KEY) === "1";
}

function emitLock() {
  lockListeners.forEach((listener) => listener());
}

function syncLock(next: boolean) {
  if (lockCache === next) return;
  lockCache = next;
  emitLock();
}

if (typeof window !== "undefined") {
  lockCache = readLockFlag();
  window.addEventListener("storage", (event) => {
    if (event.key && event.key !== LOCK_KEY) return;
    syncLock(readLockFlag());
  });
  window.addEventListener("pageshow", () => syncLock(readLockFlag()));
}

export const consoleLock = {
  snapshot() {
    return lockCache;
  },
  subscribe(listener: () => void) {
    lockListeners.add(listener);
    return () => lockListeners.delete(listener);
  },
  arm() {
    if (typeof localStorage !== "undefined") localStorage.setItem(LOCK_KEY, "1");
    syncLock(true);
  },
  clear() {
    if (typeof localStorage !== "undefined") localStorage.removeItem(LOCK_KEY);
    syncLock(false);
  },
};

export const tokenStorage = {
  key: TOKEN_KEY,
  read(): string | null {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(TOKEN_KEY);
  },
  write(token: string) {
    localStorage.setItem(TOKEN_KEY, token);
  },
  clear() {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(TOKEN_KEY);
  },
};
