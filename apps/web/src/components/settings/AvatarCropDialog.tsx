import { Button, Dialog } from "@oryven/ui";
import { ZoomIn, ZoomOut } from "lucide-react";
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

export interface AvatarCropDialogProps {
  open: boolean;
  file: File | null;
  uploading?: boolean;
  onClose: () => void;
  onConfirm: (croppedBlob: Blob) => Promise<void> | void;
}

const VIEWPORT_SIZE = 256;
const OUTPUT_SIZE = 512;

export function AvatarCropDialog({
  open,
  file,
  uploading = false,
  onClose,
  onConfirm,
}: AvatarCropDialogProps) {
  const { t } = useI18n();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!file || !open) {
      setImageUrl(null);
      setImgSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      return;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file, open]);

  const getBaseScale = useCallback(() => {
    if (!imgSize) return 1;
    return Math.max(VIEWPORT_SIZE / imgSize.w, VIEWPORT_SIZE / imgSize.h);
  }, [imgSize]);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, nextZoom: number) => {
      if (!imgSize) return { x: 0, y: 0 };
      const scale = getBaseScale() * nextZoom;
      const maxX = Math.max(0, (imgSize.w * scale - VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (imgSize.h * scale - VIEWPORT_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [imgSize, getBaseScale],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !imgSize) return;

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const scale = getBaseScale() * zoom;
    const ratio = OUTPUT_SIZE / VIEWPORT_SIZE;
    const drawW = imgSize.w * scale * ratio;
    const drawH = imgSize.h * scale * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) {
            resolve(b);
          } else {
            canvas.toBlob((fallback) => resolve(fallback), "image/png");
          }
        },
        "image/webp",
        0.9,
      );
    });
    if (blob) {
      await onConfirm(blob);
    }
  };

  const scale = getBaseScale() * zoom;

  return (
    <Dialog
      open={open && Boolean(imageUrl)}
      onClose={() => {
        if (!uploading) onClose();
      }}
      title={t("settings.avatarCropTitle")}
      description={t("settings.avatarCropDesc")}
    >
      <div className="flex flex-col items-center gap-4">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
          className="relative touch-none select-none overflow-hidden rounded-full border-2 border-accent/60 bg-canvas shadow-inner cursor-grab active:cursor-grabbing"
        >
          {imageUrl && (
            <img
              ref={imgRef}
              src={imageUrl}
              alt={t("settings.avatarPreviewAlt")}
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                setImgSize({ w: target.naturalWidth, h: target.naturalHeight });
              }}
              style={{
                width: imgSize ? `${imgSize.w * scale}px` : "100%",
                height: imgSize ? `${imgSize.h * scale}px` : "100%",
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                left: "50%",
                top: "50%",
              }}
              className="pointer-events-none absolute max-w-none"
            />
          )}
        </div>

        <div className="flex w-full max-w-[260px] items-center gap-2.5">
          <ZoomOut className="h-4 w-4 shrink-0 text-ink-muted" />
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            aria-label={t("settings.avatarZoomLabel")}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-accent"
          />
          <ZoomIn className="h-4 w-4 shrink-0 text-ink-muted" />
        </div>

        <div className="flex w-full justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" disabled={uploading} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            disabled={uploading || !imgSize}
            onClick={() => void handleConfirm()}
          >
            {uploading ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
