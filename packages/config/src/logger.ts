import type { LogLevel } from "./env.ts";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|authorization|cookie|set[-_]?cookie|api[-_]?key|database[-_]?url|verifier|credential|setup[-_]?token)/i;

const REDACTED_VALUE = "[REDACTED]";

function redactValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED_VALUE;
      } else {
        out[key] = redactValue(entryValue, seen);
      }
    }
    return out;
  }
  return value;
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  context?: Record<string, unknown>;
}

export interface Logger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

export interface CreateLoggerOptions {
  service: string;
  level?: LogLevel;
  bindings?: Record<string, unknown>;
  sink?: (line: string, level: LogLevel) => void;
}

/**
 * Creates a structured JSON logger with automatic sensitive-key redaction.
 */
export function createLogger(options: CreateLoggerOptions): Logger {
  const minLevel = options.level ?? "info";
  const baseBindings = options.bindings ?? {};
  const sink =
    options.sink ??
    ((line: string, level: LogLevel) => {
      if (level === "error" || level === "warn") {
        console.error(line);
      } else {
        console.log(line);
      }
    });

  function write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[minLevel]) {
      return;
    }

    const mergedContext =
      Object.keys(baseBindings).length > 0 || (context && Object.keys(context).length > 0)
        ? (redactValue({ ...baseBindings, ...context }) as Record<string, unknown>)
        : undefined;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: options.service,
      message,
      ...(mergedContext ? { context: mergedContext } : {}),
    };

    sink(JSON.stringify(entry), level);
  }

  return {
    debug: (message, context) => write("debug", message, context),
    info: (message, context) => write("info", message, context),
    warn: (message, context) => write("warn", message, context),
    error: (message, context) => write("error", message, context),
    child: (bindings) =>
      createLogger({
        service: options.service,
        level: minLevel,
        bindings: { ...baseBindings, ...bindings },
        sink,
      }),
  };
}
