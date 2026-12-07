import { OryvenApiError } from "@oryven/api-client";
import type { CollectionSummary } from "@oryven/shared";
import {
  Badge,
  Button,
  ContextMenu,
  Dialog,
  EmptyState,
  Input,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import { AlertCircle, Compass, Copy, ExternalLink, FolderHeart, Lock, Plus } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatDisplayDate } from "../lib/media.ts";

export function CollectionsPage() {
  const { markSessionExpired } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState<CollectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const loadCollections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listCollections();
      setItems(response.items);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load collections.");
    } finally {
      setLoading(false);
    }
  }, [markSessionExpired]);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const created = await apiClient.createCollection({
        name: name.trim(),
        description: description.trim() ? description.trim() : null,
      });
      setName("");
      setDescription("");
      setCreateOpen(false);
      notify(`Created private collection "${created.name}".`, "success");
      await loadCollections();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to create collection.", "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
            Collections
          </h1>
          <p className="text-sm text-[#9c9caa]">
            Private ordered lists for films and TV series curated by you.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New collection
        </Button>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-4 text-sm text-[#f7d4d4] sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadCollections()}>
            Retry
          </Button>
        </div>
      )}

      {loading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {["c1", "c2", "c3"].map((key) => (
            <Skeleton key={key} className="h-48 w-full rounded-2xl" />
          ))}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          icon={<FolderHeart className="h-5 w-5" />}
          title="No collections yet"
          description="Group movies and TV shows into your own private lists—ranked marathons, seasonal watches, or director retrospectives."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Create collection
              </Button>
              <Link to="/discover">
                <Button variant="secondary" size="sm">
                  <Compass className="h-4 w-4" />
                  Browse Discover
                </Button>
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
                  label: "Open collection",
                  icon: <ExternalLink className="h-3.5 w-3.5" />,
                  onSelect: () => navigate(`/collections/${collection.id}`),
                },
                {
                  id: "copy",
                  label: "Copy link",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onSelect: () => {
                    void navigator.clipboard.writeText(
                      `${window.location.origin}/collections/${collection.id}`,
                    );
                    notify("Collection link copied.", "success");
                  },
                },
              ]}
            >
              <Link
                to={`/collections/${collection.id}`}
                className="group flex h-full flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#12121a] p-4 transition-all hover:border-white/[0.15] hover:bg-[#161621] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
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
                      <h2 className="truncate text-base font-semibold text-[#f4f4f6] group-hover:text-white">
                        {collection.name}
                      </h2>
                      <Badge variant="neutral">
                        <Lock className="h-2.5 w-2.5" />
                        Private
                      </Badge>
                    </div>
                    {collection.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[#9c9caa]">
                        {collection.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-[#9c9caa]">
                  <span>
                    {collection.itemCount} {collection.itemCount === 1 ? "title" : "titles"}
                  </span>
                  <span>Updated {formatDisplayDate(collection.updatedAt)}</span>
                </div>
              </Link>
            </ContextMenu>
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create private collection"
        description="Collections stay private to your account in Milestone 3."
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="collection-name" className="block text-xs font-medium text-[#d4d4dc]">
              Name
            </label>
            <Input
              id="collection-name"
              required
              maxLength={128}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Autumn Sci-Fi Rewatch"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="collection-description"
              className="block text-xs font-medium text-[#d4d4dc]"
            >
              Description (optional)
            </label>
            <Textarea
              id="collection-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What belongs in this list?"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating || !name.trim()}>
              {creating ? "Creating…" : "Create collection"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
