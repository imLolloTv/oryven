import { z } from "zod";

/**
 * Versioned declarative UI schema for Oryven plugins (#139).
 * Plugins describe interfaces using typed Oryven design-system primitives instead of
 * arbitrary HTML/JS, guaranteeing visual consistency, theme/dark-mode inheritance,
 * accessibility, and zero XSS from plugin views.
 */
export const DECLARATIVE_UI_SCHEMA_VERSION = 1 as const;

export const pluginUiActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("route"),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("POST"),
    /** Relative path under /api/v1/p/<pluginId> (e.g. "/sync") */
    path: z
      .string()
      .min(1)
      .max(128)
      .regex(/^\/[A-Za-z0-9._/:=-]*$/)
      .refine((p) => !p.includes(".."), "Action route path must not contain '..'"),
    /** Optional keys from form/config state to send as JSON body */
    bodyKeys: z.array(z.string().min(1).max(64)).max(32).optional(),
    /** Optional confirmation prompt before executing */
    confirm: z.string().max(256).optional(),
    /** Optional success message shown as toast */
    successMessage: z.string().max(200).optional(),
    /** Refresh page dataSource after action succeeds */
    refreshData: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("saveConfig"),
    successMessage: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("copy"),
    /** Plain text or {{binding}} template to copy to clipboard */
    value: z.string().min(1).max(2048),
    successMessage: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("link"),
    href: z
      .string()
      .min(1)
      .max(2048)
      .refine(
        (u) => (u.startsWith("/") && !u.startsWith("//")) || u.startsWith("https://"),
        "Link href must be an internal relative path or https:// URL",
      ),
    external: z.boolean().default(false),
  }),
]);

export type PluginUiAction = z.infer<typeof pluginUiActionSchema>;

const safeBindKeySchema = z
  .string()
  .min(1)
  .max(96)
  .regex(/^(config|state)\.[A-Za-z0-9_.-]+$/, "Binding must start with 'config.' or 'state.'");

const safePluginAssetPathSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[A-Za-z0-9._/-]+$/)
  .refine((path) => !path.includes("..") && !path.startsWith("/"), "Asset path must be relative");

export const pluginUiNodeSchema: z.ZodType<PluginUiNode> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("page"),
      title: z.string().max(128).optional(),
      description: z.string().max(500).optional(),
      children: z.array(pluginUiNodeSchema).max(64),
    }),
    z.object({
      type: z.literal("card"),
      title: z.string().max(128).optional(),
      description: z.string().max(500).optional(),
      children: z.array(pluginUiNodeSchema).max(64),
    }),
    z.object({
      type: z.literal("section"),
      title: z.string().max(128).optional(),
      description: z.string().max(500).optional(),
      children: z.array(pluginUiNodeSchema).max(64),
    }),
    z.object({
      type: z.literal("stack"),
      direction: z.enum(["row", "column"]).default("column"),
      gap: z.enum(["xs", "sm", "md", "lg"]).default("md"),
      wrap: z.boolean().default(true),
      children: z.array(pluginUiNodeSchema).max(64),
    }),
    z.object({
      type: z.literal("grid"),
      columns: z.number().int().min(1).max(4).default(2),
      children: z.array(pluginUiNodeSchema).max(64),
    }),
    z.object({
      type: z.literal("heading"),
      level: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
      text: z.string().min(1).max(200),
    }),
    z.object({
      type: z.literal("text"),
      content: z.string().max(2000),
      muted: z.boolean().default(false),
    }),
    z.object({
      type: z.literal("badge"),
      label: z.string().min(1).max(64),
      variant: z.enum(["neutral", "accent", "success", "warning", "danger"]).default("neutral"),
    }),
    z.object({
      type: z.literal("alert"),
      title: z.string().max(128).optional(),
      message: z.string().min(1).max(1000),
      variant: z.enum(["info", "success", "warning", "error"]).default("info"),
    }),
    z.object({
      type: z.literal("code"),
      label: z.string().max(128).optional(),
      value: z.string().max(2048),
      copyable: z.boolean().default(true),
    }),
    z.object({
      type: z.literal("divider"),
    }),
    z.object({
      type: z.literal("empty"),
      title: z.string().min(1).max(128),
      description: z.string().max(500).optional(),
    }),
    z.object({
      type: z.literal("button"),
      label: z.string().min(1).max(64),
      variant: z.enum(["primary", "secondary", "ghost", "danger"]).default("primary"),
      /** Optional decorative icon bundled with the plugin (e.g. "ui/logo.svg"). */
      iconPath: safePluginAssetPathSchema.optional(),
      action: pluginUiActionSchema,
    }),
    z.object({
      type: z.literal("input"),
      label: z.string().min(1).max(128),
      bind: safeBindKeySchema,
      inputType: z.enum(["text", "url", "number", "password"]).default("text"),
      placeholder: z.string().max(200).optional(),
      description: z.string().max(300).optional(),
    }),
    z.object({
      type: z.literal("toggle"),
      label: z.string().min(1).max(128),
      bind: safeBindKeySchema,
      description: z.string().max(300).optional(),
    }),
    z.object({
      type: z.literal("select"),
      label: z.string().min(1).max(128),
      bind: safeBindKeySchema,
      options: z
        .array(
          z.object({
            label: z.string().min(1).max(128),
            value: z.string().max(128),
          }),
        )
        .min(1)
        .max(100),
      description: z.string().max(300).optional(),
    }),
    z.object({
      type: z.literal("keyValue"),
      items: z
        .array(
          z.object({
            label: z.string().min(1).max(128),
            value: z.string().max(500),
          }),
        )
        .max(50),
    }),
    z.object({
      type: z.literal("list"),
      /** Dot-path into loaded dataSource array (e.g. "data.items") */
      itemsBind: z
        .string()
        .min(1)
        .max(96)
        .regex(/^data\.[A-Za-z0-9_.-]+$/),
      titleKey: z.string().min(1).max(64).default("title"),
      subtitleKey: z.string().min(1).max(64).optional(),
      badgeKey: z.string().min(1).max(64).optional(),
      emptyText: z.string().max(256).optional(),
    }),
    z.object({
      type: z.literal("table"),
      itemsBind: z
        .string()
        .min(1)
        .max(96)
        .regex(/^data\.[A-Za-z0-9_.-]+$/),
      columns: z
        .array(
          z.object({
            key: z.string().min(1).max(64),
            label: z.string().min(1).max(64),
          }),
        )
        .min(1)
        .max(12),
      emptyText: z.string().max(256).optional(),
    }),
  ]),
);

export type PluginUiNode =
  | {
      type: "page";
      title?: string;
      description?: string;
      children: PluginUiNode[];
    }
  | {
      type: "card";
      title?: string;
      description?: string;
      children: PluginUiNode[];
    }
  | {
      type: "section";
      title?: string;
      description?: string;
      children: PluginUiNode[];
    }
  | {
      type: "stack";
      direction?: "row" | "column";
      gap?: "xs" | "sm" | "md" | "lg";
      wrap?: boolean;
      children: PluginUiNode[];
    }
  | {
      type: "grid";
      columns?: number;
      children: PluginUiNode[];
    }
  | {
      type: "heading";
      level?: 2 | 3 | 4;
      text: string;
    }
  | {
      type: "text";
      content: string;
      muted?: boolean;
    }
  | {
      type: "badge";
      label: string;
      variant?: "neutral" | "accent" | "success" | "warning" | "danger";
    }
  | {
      type: "alert";
      title?: string;
      message: string;
      variant?: "info" | "success" | "warning" | "error";
    }
  | {
      type: "code";
      label?: string;
      value: string;
      copyable?: boolean;
    }
  | {
      type: "divider";
    }
  | {
      type: "empty";
      title: string;
      description?: string;
    }
  | {
      type: "button";
      label: string;
      variant?: "primary" | "secondary" | "ghost" | "danger";
      iconPath?: string;
      action: PluginUiAction;
    }
  | {
      type: "input";
      label: string;
      bind: string;
      inputType?: "text" | "url" | "number" | "password";
      placeholder?: string;
      description?: string;
    }
  | {
      type: "toggle";
      label: string;
      bind: string;
      description?: string;
    }
  | {
      type: "select";
      label: string;
      bind: string;
      options: Array<{ label: string; value: string }>;
      description?: string;
    }
  | {
      type: "keyValue";
      items: Array<{ label: string; value: string }>;
    }
  | {
      type: "list";
      itemsBind: string;
      titleKey?: string;
      subtitleKey?: string;
      badgeKey?: string;
      emptyText?: string;
    }
  | {
      type: "table";
      itemsBind: string;
      columns: Array<{ key: string; label: string }>;
      emptyText?: string;
    };

export const declarativePluginUiSchema = z.object({
  schemaVersion: z.literal(DECLARATIVE_UI_SCHEMA_VERSION).default(DECLARATIVE_UI_SCHEMA_VERSION),
  /** Optional relative plugin route (under /api/v1/p/<pluginId>) fetched on mount to populate `data.*` bindings */
  dataSource: z
    .object({
      path: z
        .string()
        .min(1)
        .max(128)
        .regex(/^\/[A-Za-z0-9._/:=-]*$/)
        .refine((p) => !p.includes(".."), "dataSource.path must not contain '..'"),
    })
    .optional(),
  root: pluginUiNodeSchema,
});

export type DeclarativePluginUiDocument = z.infer<typeof declarativePluginUiSchema>;

export function validateDeclarativePluginUi(input: unknown): DeclarativePluginUiDocument {
  return declarativePluginUiSchema.parse(input);
}
