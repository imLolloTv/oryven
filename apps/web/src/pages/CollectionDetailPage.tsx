import { OryvenApiError } from "@oryven/api-client";
import type { CollectionDetailResponse } from "@oryven/shared";
import {
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  ContextMenu,
  Dialog,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Compass,
  Copy,
  ExternalLink,
  Film,
  Lock,
  Pencil,
  Trash2,
  Tv,
  UserPlus,
  Users,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatReleaseYear, mediaDetailPath, normalizeDisplayMediaType } from "../lib/media.ts";

export function CollectionDetailPage() {
  const { collectionId } = useParams<{ collectionId: string }>();
  const navigate = useNavigate();
  const { markSessionExpired } = useAuth();
  const { t } = useI18n();
  const { notify } = useToast();

  const [detail, setDetail] = useState<CollectionDetailResponse | null>(null);
  useDocumentTitle(detail?.collection.name);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editVisibility, setEditVisibility] = useState<"private" | "friends" | "community">(
    "private",
  );
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingCollection, setDeletingCollection] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);
  const [collaborators, setCollaborators] = useState<
    Array<{
      userId: string;
      username: string;
      displayName: string | null;
      avatarUrl: string | null;
      role: "editor" | "viewer";
    }>
  >([]);
  const [collabUsername, setCollabUsername] = useState("");
  const [collabRole, setCollabRole] = useState<"editor" | "viewer">("editor");
  const [addingCollab, setAddingCollab] = useState(false);

  const loadCollaborators = useCallback(async () => {
    if (!collectionId) return;
    try {
      const res = await fetch(
        `/api/v1/collections/${encodeURIComponent(collectionId)}/collaborators`,
        { credentials: "include" },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          items: Array<{
            userId: string;
            username: string;
            displayName: string | null;
            avatarUrl: string | null;
            role: "editor" | "viewer";
          }>;
        };
        setCollaborators(data.items);
      }
    } catch {
      // ignore optional collaborators in minimal mocks
    }
  }, [collectionId]);

  const loadCollection = useCallback(
    async (silent = false) => {
      if (!collectionId) {
        setError(t("collections.missingIdError"));
        setLoading(false);
        return;
      }
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const response = await apiClient.getCollection(collectionId);
        setDetail(response);
        setEditName(response.collection.name);
        setEditDescription(response.collection.description ?? "");
        const vis = response.collection.visibility;
        setEditVisibility(vis === "community" || vis === "friends" ? vis : "private");
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setError(err instanceof Error ? err.message : t("collections.loadCollectionFailed"));
      } finally {
        setLoading(false);
      }
    },
    [collectionId, markSessionExpired, t],
  );

  useEffect(() => {
    void loadCollection();
    void loadCollaborators();
  }, [loadCollection, loadCollaborators]);

  const handleAddCollaborator = async (event: FormEvent) => {
    event.preventDefault();
    if (!collectionId || !collabUsername.trim()) return;
    setAddingCollab(true);
    try {
      const res = await fetch(
        `/api/v1/collections/${encodeURIComponent(collectionId)}/collaborators`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username: collabUsername.trim().replace(/^@/, ""),
            role: collabRole,
          }),
        },
      );
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        notify(json.error?.message ?? t("collections.collaboratorAddFailed"), "error");
        return;
      }
      setCollabUsername("");
      notify(t("collections.collaboratorAddedToast"), "success");
      await loadCollaborators();
    } finally {
      setAddingCollab(false);
    }
  };

  const handleRemoveCollaborator = async (userId: string) => {
    if (!collectionId) return;
    const res = await fetch(
      `/api/v1/collections/${encodeURIComponent(collectionId)}/collaborators/${encodeURIComponent(userId)}`,
      { method: "DELETE", credentials: "include" },
    );
    if (res.ok) {
      notify(t("collections.collaboratorRemovedToast"), "info");
      await loadCollaborators();
    }
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!collectionId || !editName.trim()) return;
    setSavingEdit(true);
    try {
      await apiClient.updateCollection(collectionId, {
        name: editName.trim(),
        description: editDescription.trim() ? editDescription.trim() : null,
        visibility: editVisibility,
      });
      setEditOpen(false);
      notify(t("collections.updatedToast"), "success");
      await loadCollection();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : t("collections.updateFailed"), "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteCollection = async () => {
    if (!collectionId) return;
    setDeletingCollection(true);
    try {
      await apiClient.deleteCollection(collectionId);
      notify(t("collections.deletedToast"), "info");
      navigate("/collections", { replace: true });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : t("collections.deleteFailed"), "error");
    } finally {
      setDeletingCollection(false);
    }
  };

  const handleMoveItem = async (index: number, delta: -1 | 1) => {
    if (!collectionId || !detail) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= detail.items.length) return;

    const nextIds = detail.items.map((item) => item.id);
    const moved = nextIds[index];
    const target = nextIds[targetIndex];
    if (!moved || !target) return;
    nextIds[index] = target;
    nextIds[targetIndex] = moved;

    setReordering(true);
    try {
      const updated = await apiClient.reorderCollectionItems(collectionId, { itemIds: nextIds });
      setDetail(updated);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : t("collections.reorderFailed"), "error");
    } finally {
      setReordering(false);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!collectionId) return;
    setRemovingItemId(itemId);
    try {
      await apiClient.removeCollectionItem(collectionId, itemId);
      notify(t("collections.itemRemovedToast"), "info");
      await loadCollection();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : t("collections.itemRemoveFailed"), "error");
    } finally {
      setRemovingItemId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (!detail) {
    return (
      <Card className="border-state-crimson/35 bg-state-crimson/10">
        <CardContent className="space-y-3 pt-5">
          <div className="flex items-center gap-2 text-sm text-state-crimson-pale">
            <AlertCircle className="h-4 w-4 text-state-crimson-soft" />
            <span>{error ?? t("collections.notFound")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void loadCollection()}>
              {t("common.retry")}
            </Button>
            <Link to="/collections" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {t("collections.backToCollections")}
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const { collection, items } = detail;
  const isOwner = !collection.collaboratorRole || collection.collaboratorRole === "owner";
  const canEdit = isOwner || collection.collaboratorRole === "editor";
  const visibilityLabel =
    collection.visibility === "community"
      ? t("community.title")
      : collection.visibility === "friends"
        ? t("profile.friends")
        : t("common.private");

  const handleLeaveCollection = async () => {
    if (!collectionId) return;
    const res = await fetch(
      `/api/v1/collections/${encodeURIComponent(collectionId)}/collaborators/self`,
      { method: "DELETE", credentials: "include" },
    );
    if (res.ok) {
      notify(t("collections.leftCollectionToast"), "info");
      navigate("/collections", { replace: true });
    }
  };

  return (
    <div className="space-y-7">
      <header className="space-y-4 border-b border-ink/[0.09] pb-5">
        <Breadcrumb
          items={[
            {
              label: t("collections.title"),
              renderLink: (label) => (
                <Link to="/collections" className="text-ink-secondary hover:text-ink">
                  {label}
                </Link>
              ),
            },
            { label: collection.name },
          ]}
        />

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                {collection.name}
              </h1>
              <Badge variant="neutral">
                <Lock className="h-3 w-3" />
                {visibilityLabel}
              </Badge>
            </div>
            {collection.description && (
              <p className="max-w-2xl text-sm text-ink-secondary">{collection.description}</p>
            )}
            <p className="text-xs text-ink-muted tabular-nums">
              {collection.itemCount === 1
                ? t("detail.titleCountOne", { count: collection.itemCount })
                : t("detail.titleCountMany", { count: collection.itemCount })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
                <Pencil className="h-3.5 w-3.5" />
                {t("collections.editDetailsBtn")}
              </Button>
            )}
            {isOwner && (
              <Button
                variant="danger"
                size="sm"
                disabled={deletingCollection}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingCollection ? t("common.deleting") : t("common.delete")}
              </Button>
            )}
            {!isOwner && collaborators.length > 0 && (
              <Button variant="secondary" size="sm" onClick={() => void handleLeaveCollection()}>
                {t("collections.leaveCollectionBtn")}
              </Button>
            )}
          </div>
        </div>
      </header>

      {items.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title={t("collections.emptyCollectionTitle")}
          description={t("collections.emptyCollectionDesc")}
          action={
            <Link to="/discover" className={buttonVariants({ size: "sm" })}>
              <Compass className="h-4 w-4" />
              {t("profile.exploreDiscover")}
            </Link>
          }
        />
      ) : (
        <ol className="space-y-3" aria-label={t("collections.orderedItemsAria")}>
          {items.map((item, index) => {
            const detailPath = mediaDetailPath(item.mediaItem.id, item.mediaItem.mediaType);
            const year = formatReleaseYear(item.mediaItem.releaseDate);
            return (
              <li key={item.id}>
                <ContextMenu
                  title={item.mediaItem.title}
                  items={[
                    {
                      id: "open",
                      label: t("common.openDetails"),
                      icon: <ExternalLink className="h-3.5 w-3.5" />,
                      onSelect: () => navigate(detailPath),
                    },
                    {
                      id: "copy-link",
                      label: t("common.copyLink"),
                      icon: <Copy className="h-3.5 w-3.5" />,
                      onSelect: () => {
                        void navigator.clipboard?.writeText(
                          `${window.location.origin}${detailPath}`,
                        );
                        notify(t("common.linkCopied"), "info");
                      },
                    },
                    ...(canEdit
                      ? [
                          {
                            id: "remove",
                            label: t("common.remove"),
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            danger: true,
                            onSelect: () => void handleRemoveItem(item.id),
                          },
                        ]
                      : []),
                  ]}
                >
                  <div className="flex flex-col justify-between gap-4 rounded-xl border border-ink/[0.08] bg-surface p-3.5 sm:flex-row sm:items-center sm:p-4">
                    <div className="flex items-center gap-3.5">
                      <span className="w-7 shrink-0 text-center text-xs font-semibold text-ink-muted tabular-nums">
                        #{index + 1}
                      </span>
                      <Link
                        to={detailPath}
                        className="w-12 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                      >
                        <MediaPoster
                          src={item.mediaItem.posterUrl}
                          alt={item.mediaItem.title}
                          mediaType={normalizeDisplayMediaType(item.mediaItem.mediaType)}
                          size="compact"
                        />
                      </Link>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={detailPath}
                            className="text-sm font-semibold text-ink hover:text-accent-hover sm:text-base"
                          >
                            {item.mediaItem.title}
                          </Link>
                          <Badge
                            variant={item.mediaItem.mediaType === "tv_show" ? "info" : "neutral"}
                          >
                            {item.mediaItem.mediaType === "tv_show" ? (
                              <>
                                <Tv className="h-3 w-3" />
                                {t("detail.tvSeriesBadge")}
                              </>
                            ) : (
                              <>
                                <Film className="h-3 w-3" />
                                {t("common.movie")}
                              </>
                            )}
                          </Badge>
                          {year && (
                            <span className="text-xs text-ink-muted tabular-nums">{year}</span>
                          )}
                        </div>
                        {item.notes && <p className="text-xs text-ink-secondary">{item.notes}</p>}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={reordering || index === 0}
                        aria-label={t("collections.moveItemUpAria", {
                          title: item.mediaItem.title,
                        })}
                        onClick={() => void handleMoveItem(index, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={reordering || index === items.length - 1}
                        aria-label={t("collections.moveItemDownAria", {
                          title: item.mediaItem.title,
                        })}
                        onClick={() => void handleMoveItem(index, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={removingItemId === item.id}
                        aria-label={t("collections.removeItemAria", {
                          title: item.mediaItem.title,
                        })}
                        onClick={() => void handleRemoveItem(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t("common.remove")}
                      </Button>
                    </div>
                  </div>
                </ContextMenu>
              </li>
            );
          })}
        </ol>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-ink" />
            {t("collections.collaborators")}
          </CardTitle>
          <CardDescription>{t("collections.collaboratorsDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => void handleAddCollaborator(e)}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <Input
              value={collabUsername}
              onChange={(e) => setCollabUsername(e.target.value)}
              placeholder={`@${t("auth.usernamePlaceholder")}`}
              aria-label={t("collections.collaboratorUsernameAria")}
              maxLength={64}
            />
            <Select
              aria-label={t("collections.collaboratorRoleAria")}
              value={collabRole}
              onChange={(e) => setCollabRole(e.target.value as "editor" | "viewer")}
              className="sm:w-36"
            >
              <option value="editor">{t("collections.roleEditor")}</option>
              <option value="viewer">{t("collections.roleViewer")}</option>
            </Select>
            <Button type="submit" disabled={addingCollab || !collabUsername.trim()}>
              <UserPlus className="h-4 w-4" />
              {addingCollab ? t("common.adding") : t("common.add")}
            </Button>
          </form>

          {collaborators.length > 0 && (
            <ul className="space-y-2">
              {collaborators.map((collab) => (
                <li
                  key={collab.userId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      src={collab.avatarUrl}
                      name={collab.displayName ?? collab.username}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">
                        {collab.displayName ?? collab.username}
                      </div>
                      <div className="truncate text-ink-secondary">@{collab.username}</div>
                    </div>
                    <Badge variant="neutral">
                      {collab.role === "editor"
                        ? t("collections.roleEditor")
                        : collab.role === "viewer"
                          ? t("collections.roleViewer")
                          : collab.role === "owner"
                            ? t("collections.roleOwner")
                            : collab.role}
                    </Badge>
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void handleRemoveCollaborator(collab.userId)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("common.remove")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={t("collections.editCollection")}
        description={t("collections.editCollectionDesc")}
      >
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="edit-coll-name" className="block text-xs font-medium text-ink-subtle">
              {t("collections.nameLabel")}
            </label>
            <Input
              id="edit-coll-name"
              required
              maxLength={128}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-coll-desc" className="block text-xs font-medium text-ink-subtle">
              {t("collections.descriptionLabel")}
            </label>
            <Textarea
              id="edit-coll-desc"
              rows={3}
              maxLength={2000}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-coll-vis" className="block text-xs font-medium text-ink-subtle">
              {t("reviewsSection.visibilityLabel")}
            </label>
            <Select
              id="edit-coll-vis"
              value={editVisibility}
              onChange={(e) =>
                setEditVisibility(e.target.value as "private" | "friends" | "community")
              }
            >
              <option value="private">{t("common.private")}</option>
              <option value="friends">{t("profile.friends")}</option>
              <option value="community">{t("community.title")}</option>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setEditOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={savingEdit || !editName.trim()}>
              {savingEdit ? t("common.saving") : t("collections.saveChangesBtn")}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          await handleDeleteCollection();
        }}
        title={t("collections.deleteConfirmTitle", { name: collection.name })}
        description={t("collections.deleteConfirmDesc")}
        confirmLabel={t("collections.deleteCollectionBtn")}
        cancelLabel={t("common.cancel")}
        busy={deletingCollection}
      />
    </div>
  );
}
