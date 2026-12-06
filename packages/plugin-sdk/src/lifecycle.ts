import type { EventEnvelope } from "./events.ts";
import type { PluginManifest } from "./manifest.ts";

export const PLUGIN_SDK_VERSION = "0.1.0" as const;

export type PluginLifecycleState =
  | "discovered"
  | "installed"
  | "configured"
  | "initialized"
  | "active"
  | "deactivated"
  | "failed";

export interface PluginLogger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface PluginJobContext {
  jobId: string;
  idempotencyKey: string;
  signal: AbortSignal;
}

export interface OryvenPluginContext<TConfig = Record<string, unknown>> {
  readonly pluginId: string;
  readonly sdkVersion: string;
  readonly config: Readonly<TConfig>;
  readonly logger: PluginLogger;
  getSecret(key: string): Promise<string | null>;
}

export interface OryvenPluginDefinition<TConfig = Record<string, unknown>> {
  manifest: PluginManifest;
  onInitialize?(ctx: OryvenPluginContext<TConfig>): Promise<void>;
  onActivate?(ctx: OryvenPluginContext<TConfig>): Promise<void>;
  onDeactivate?(ctx: OryvenPluginContext<TConfig>): Promise<void>;
  onEvent?(event: EventEnvelope, ctx: OryvenPluginContext<TConfig>): Promise<void>;
  jobs?: Record<
    string,
    (ctx: OryvenPluginContext<TConfig>, job: PluginJobContext) => Promise<void>
  >;
}

/**
 * Authoring helper for Oryven plugins. Provides static type inference for plugin contracts.
 */
export function definePlugin<TConfig = Record<string, unknown>>(
  definition: OryvenPluginDefinition<TConfig>,
): OryvenPluginDefinition<TConfig> {
  return definition;
}
