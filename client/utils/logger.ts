export const logger = {
  info(...args: unknown[]) {
    console.info("[starkeeper]", ...args);
  },
  warn(...args: unknown[]) {
    console.warn("[starkeeper]", ...args);
  },
  error(...args: unknown[]) {
    console.error("[starkeeper]", ...args);
  },
};
