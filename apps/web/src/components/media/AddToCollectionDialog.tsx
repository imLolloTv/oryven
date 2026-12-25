import { OryvenApiError } from "@oryven/api-client";
import type { CollectionSummary } from "@oryven/shared";
import { Badge, Button, Dialog, Input, Skeleton, useToast } from "@oryven/ui";
import { Check, FolderMinus, FolderPlus, Lock, Plus } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

export interface AddToCollectionDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  mediaItemId?: string | null;
  ensureLocalMediaItemId: () => Promise<string>;
  onUnauthorized: () => void;
}

export function AddToCollectionDialog({
  open,
  onClose,
  title,
  mediaItemId = null,
  ensureLocalMediaItemId,
  onUnauthorized,
}: AddToCollectionDialogProps) {
  const { notify } = useToast();
  const { t } = useI18n();
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const resolvedMediaItemIdRef = useRef<string | null>(mediaItemId);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    resolvedMediaItemIdRef.current = mediaItemId;
  }, [mediaItemId]);

  const loadCollections = useCallback(
    async (targetMediaItemId?: string | null) => {
      const lookupId =
        targetMediaItemId !== undefined ? targetMediaItemId : resolvedMediaItemIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const response = await apiClient.listCollections(
          lookupId ? { mediaItemId: lookupId } : undefined,
        );
        setCollections(response.items);
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : t("detail.loadCollectionsFailed"));
      } finally {
        setLoading(false);
      }
    },
    [onUnauthorized, t],
  );

  useEffect(() => {
    if (open) {
      setAddedIds({});
      void loadCollections(mediaItemId);
    }
  }, [open, mediaItemId, loadCollections]);

  const handleAddToCollection = async (collection: CollectionSummary) => {
    setBusyId(collection.id);
    setError(null);
    try {
      const targetId = await ensureLocalMediaItemId();
      resolvedMediaItemIdRef.current = targetId;
      await apiClient.addCollectionItem(collection.id, { mediaItemId: targetId });
      setAddedIds((prev) => ({ ...prev, [collection.id]: true }));
      notify(t("detail.addedToCollectionToast", { name: collection.name }), "success");
      await loadCollections(targetId);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      if (err instanceof OryvenApiError && err.status === 409) {
        setAddedIds((prev) => ({ ...prev, [collection.id]: true }));
        notify(t("detail.alreadyInCollectionToast", { name: collection.name }), "info");
        await loadCollections();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.addToCollectionFailed");
      setError(message);
      notify(message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveFromCollection = async (collection: CollectionSummary) => {
    if (!collection.matchingItemId) return;
    setBusyId(collection.id);
    setError(null);
    try {
      await apiClient.removeCollectionItem(collection.id, collection.matchingItemId);
      setAddedIds((prev) => {
        const next = { ...prev };
        delete next[collection.id];
        return next;
      });
      notify(t("detail.removedFromCollectionToast", { name: collection.name }), "info");
      await loadCollections();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.removeFromCollectionFailed");
      setError(message);
      notify(message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateAndAdd = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    setCreating(true);
    setError(null);
    try {
      const targetId = await ensureLocalMediaItemId();
      resolvedMediaItemIdRef.current = targetId;
      const created = await apiClient.createCollection({ name: trimmed });
      await apiClient.addCollectionItem(created.id, { mediaItemId: targetId });
      setNewName("");
      setAddedIds((prev) => ({ ...prev, [created.id]: true }));
      notify(t("detail.createdCollectionAndAddedToast", { name: created.name }), "success");
      await loadCollections(targetId);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.createCollectionFailed");
      setError(message);
      notify(message, "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t("detail.addToCollection")} description={title}>
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-state-crimson/30 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleCreateAndAdd(e)} className="flex gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t("detail.newCollectionPlaceholder")}
            aria-label={t("detail.newCollectionPlaceholder")}
            maxLength={128}
          />
          <Button type="submit" disabled={creating || !newName.trim()} className="shrink-0">
            <Plus className="h-4 w-4" />
            {creating ? t("common.creating") : t("common.create")}
          </Button>
        </form>

        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : collections.length === 0 ? (
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 text-center text-xs text-ink-secondary">
            {t("detail.noPrivateCollections")}
          </div>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {collections.map((collection) => {
              const isAdded = Boolean(collection.containsMediaItem || addedIds[collection.id]);
              const canRemove = isAdded && Boolean(collection.matchingItemId);
              const isBusy = busyId === collection.id;
              return (
                <li
                  key={collection.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Lock className="h-3 w-3 shrink-0 text-ink-secondary" />
                      <Link
                        to={`/collections/${collection.id}`}
                        onClick={onClose}
                        className="truncate text-sm font-medium text-ink hover:text-accent-hover"
                      >
                        {collection.name}
                      </Link>
                      {isAdded && (
                        <Badge variant="success" className="gap-1 px-1.5 py-0 text-[10px]">
                          <Check className="h-2.5 w-2.5" />
                          {t("detail.inCollection")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink-secondary tabular-nums">
                      {collection.itemCount === 1
                        ? t("detail.titleCountOne", { count: collection.itemCount })
                        : t("detail.titleCountMany", { count: collection.itemCount })}
                    </p>
                  </div>

                  {canRemove ? (
                    <Button
                      type="button"
                      variant="subtle"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleRemoveFromCollection(collection)}
                    >
                      <FolderMinus className="h-3.5 w-3.5" />
                      {isBusy ? t("common.removing") : t("common.remove")}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant={isAdded ? "subtle" : "secondary"}
                      size="sm"
                      disabled={isBusy || isAdded}
                      onClick={() => void handleAddToCollection(collection)}
                    >
                      {isAdded ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-state-emerald" />
                          {t("detail.addedBtn")}
                        </>
                      ) : (
                        <>
                          <FolderPlus className="h-3.5 w-3.5" />
                          {isBusy ? t("common.adding") : t("common.add")}
                        </>
                      )}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
