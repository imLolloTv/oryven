import { OryvenApiError } from "@oryven/api-client";
import type { CollectionSummary } from "@oryven/shared";
import {
  Badge,
  Button,
  buttonVariants,
  ContextMenu,
  Dialog,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import { AlertCircle, Compass, Copy, ExternalLink, FolderHeart, Lock, Plus } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatDisplayDate } from "../lib/media.ts";
import { useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

export function CollectionsPage() {
  const { markSessionExpired } = useAuth();
  const { t, formatApiError } = useI18n();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState<CollectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"private" | "friends" | "community">("private");
  const [creating, setCreating] = useState(false);

  const loadCollections = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const response = await apiClient.listCollections();
        setItems(response.items);
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setError(formatApiError(err, t("detail.loadCollectionsFailed")));
      } finally {
        setLoading(false);
      }
    },
    [markSessionExpired, t, formatApiError],
  );

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  useRealtimeRefresh(
    ["collections"],
    useCallback(() => {
      void loadCollections(true);
    }, [loadCollections]),
  );

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const created = await apiClient.createCollection({
        name: name.trim(),
        description: description.trim() ? description.trim() : null,
        visibility,
      });
      setName("");
      setDescription("");
      setVisibility("private");
      setCreateOpen(false);
      notify(t("collections.createdNamedToast", { name: created.name }), "success");
      await loadCollections(true);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(formatApiError(err, t("detail.createCollectionFailed")), "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 border-b border-ink/[0.09] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {t("collections.title")}
          </h1>
          <p className="text-sm text-ink-secondary">{t("collections.subtitle")}</p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("collections.newCollection")}
        </Button>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadCollections()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {["c1", "c2", "c3"].map((key) => (
            <Skeleton key={key} className="h-48 w-full rounded-xl" />
          ))}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          icon={<FolderHeart className="h-5 w-5" />}
          title={t("collections.emptyTitle")}
          description={t("collections.emptyDesc")}
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                {t("collections.createCollectionBtn")}
              </Button>
              <Link to="/discover" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <Compass className="h-4 w-4" />
                {t("collections.browseDiscover")}
              </Link>
            </div>
          }
        />
      )}

      {!loading && items.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((collection) => (
            <ContextMenu
              key={collection.id}
              title={collection.name}
              items={[
                {
                  id: "open",
                  label: t("collections.openCollection"),
                  icon: <ExternalLink className="h-3.5 w-3.5" />,
                  onSelect: () => navigate(`/collections/${collection.id}`),
                },
                {
                  id: "copy",
                  label: t("collections.copyLink"),
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onSelect: () => {
                    void navigator.clipboard.writeText(
                      `${window.location.origin}/collections/${collection.id}`,
                    );
                    notify(t("collections.linkCopied"), "success");
                  },
                },
              ]}
            >
              <Link
                to={`/collections/${collection.id}`}
                className="group flex h-full flex-col justify-between rounded-xl border border-ink/[0.09] bg-surface p-4 transition-colors hover:border-ink/[0.18] hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-2">
                    {[0, 1, 2, 3].map((slot) => {
                      const poster = collection.previewPosters[slot] ?? null;
                      return (
                        <div key={slot} className="overflow-hidden rounded-lg">
                          <MediaPoster src={poster} alt="" size="compact" />
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate text-base font-semibold text-ink group-hover:text-accent-hover">
                        {collection.name}
                      </h2>
                      <Badge variant="neutral">
                        <Lock className="h-2.5 w-2.5" />
                        {t("common.private")}
                      </Badge>
                    </div>
                    {collection.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                        {collection.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-ink/[0.08] pt-3 text-xs text-ink-secondary tabular-nums">
                  <span>{t("collections.itemsCount", { count: collection.itemCount })}</span>
                  <span>{formatDisplayDate(collection.updatedAt)}</span>
                </div>
              </Link>
            </ContextMenu>
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("collections.createModalTitle")}
        description={t("collections.createModalDesc")}
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="collection-name" className="block text-xs font-medium text-ink-subtle">
              {t("collections.nameLabel")}
            </label>
            <Input
              id="collection-name"
              required
              maxLength={128}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("collections.namePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="collection-description"
              className="block text-xs font-medium text-ink-subtle"
            >
              {t("collections.descriptionLabel")}
            </label>
            <Textarea
              id="collection-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("collections.descriptionPlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="collection-visibility"
              className="block text-xs font-medium text-ink-subtle"
            >
              {t("reviewsSection.visibilityLabel")}
            </label>
            <Select
              id="collection-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as "private" | "friends" | "community")}
            >
              <option value="private">{t("common.private")}</option>
              <option value="friends">{t("profile.friends")}</option>
              <option value="community">{t("community.title")}</option>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={creating || !name.trim()}>
              {creating ? t("common.saving") : t("collections.newCollection")}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
