import { useEffect, useRef, useState } from "react";

const VIEW = 320;

export function PhotoCrop({
  file,
  onCancel,
  onUse,
}: {
  file: File;
  onCancel: () => void;
  onUse: (file: File) => void;
}) {
  const [url, setUrl] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const cover = natural.w && natural.h ? Math.max(VIEW / natural.w, VIEW / natural.h) : 1;
  const scale = cover * zoom;
  const dw = natural.w * scale;
  const dh = natural.h * scale;
  const maxX = Math.max(0, (dw - VIEW) / 2);
  const maxY = Math.max(0, (dh - VIEW) / 2);
  const x = Math.min(maxX, Math.max(-maxX, pan.x));
  const y = Math.min(maxY, Math.max(-maxY, pan.y));

  function finish(whole: boolean) {
    if (whole || !natural.w) {
      onUse(file);
      return;
    }
    const image = new Image();
    image.onload = () => {
      const side = Math.round(VIEW / scale);
      const sx = Math.max(0, Math.round(image.naturalWidth / 2 - side / 2 - x / scale));
      const sy = Math.max(0, Math.round(image.naturalHeight / 2 - side / 2 - y / scale));
      const canvas = document.createElement("canvas");
      const out = Math.min(1600, side);
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        onUse(file);
        return;
      }
      ctx.fillStyle = "#f3f2ec";
      ctx.fillRect(0, 0, out, out);
      ctx.drawImage(image, sx, sy, side, side, 0, 0, out, out);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            onUse(file);
            return;
          }
          const name = file.name.replace(/\.\w+$/, "") || "photo";
          onUse(new File([blob], `${name}-crop.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.92,
      );
    };
    image.src = url;
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-md bg-white p-5">
        <h2 className="text-lg font-medium">Crop the photograph</h2>
        <p className="mt-1 text-sm text-muted">Drag the picture. The slider decides how much of it stays in the frame.</p>
        <div
          className="relative mx-auto mt-4 overflow-hidden bg-[#f3f2ec]"
          style={{ width: VIEW, maxWidth: "100%", aspectRatio: "1 / 1" }}
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, px: x, py: y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            setPan({
              x: drag.current.px + event.clientX - drag.current.x,
              y: drag.current.py + event.clientY - drag.current.y,
            });
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
        >
          {url ? (
            <img
              src={url}
              alt=""
              draggable={false}
              onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
              className="absolute left-1/2 top-1/2 max-w-none select-none"
              style={{ width: dw || "100%", height: dh || "auto", transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
            />
          ) : null}
        </div>
        <label className="mt-4 block text-xs uppercase tracking-[0.14em] text-muted">
          How much of the photo
          <input
            className="mt-2 block w-full"
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className="min-h-11 bg-black px-4 text-[11px] uppercase tracking-[0.14em] text-white" onClick={() => finish(false)}>
            Use this crop
          </button>
          <button type="button" className="min-h-11 border border-black px-4 text-[11px] uppercase tracking-[0.14em]" onClick={() => finish(true)}>
            Use the whole photo
          </button>
          <button type="button" className="min-h-11 px-4 text-[11px] uppercase tracking-[0.14em]" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
