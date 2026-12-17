import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button, controlClass, Field } from "@/components/ui";
import { PhotoCrop } from "@/components/photo-crop";
import { createLot, deleteLot, updateLot } from "@/lib/maison/api";
import {
  BRANDS,
  CATEGORIES,
  CERTS,
  CONDITIONS,
  GEMS,
  KARATS,
  LABS,
  METALS,
  NATURES,
  TREATMENTS,
  categoryById,
} from "@/lib/maison/catalog";
import { defaultWindow, usd } from "@/lib/maison/format";
import { ACCEPT, MEDIA_LIMITS, MIN_IMAGE_EDGE, type MediaKind } from "@/lib/maison/media-limits";
import type { AdminLot, LotPayload } from "@/lib/maison/types";

const MISSING_PHOTO = "/reference/missing-photo.svg";

const emptyWindow = defaultWindow();

function dollars(cents: number | null | undefined): string {
  if (cents == null) return "";
  return String(cents / 100);
}

export function LotForm({ lot }: { lot?: AdminLot }) {
  const navigate = useNavigate();
  const schedule = lot
    ? { startsAt: toInput(lot.startsAt), endsAt: toInput(lot.endsAt) }
    : emptyWindow;
  const [form, setForm] = useState<LotPayload>({
    title: lot?.title ?? "",
    titleEn: lot?.titleEn ?? "",
    category: lot?.category ?? "rings",
    subcategory: lot?.subcategory ?? "",
    summary: lot?.summary ?? "",
    description: lot?.description ?? "",
    metal: lot?.metal ?? "",
    karat: lot?.karat ?? "",
    metalWeightG: lot?.metalWeightG?.toString() ?? "",
    gemstone: lot?.gemstone ?? "",
    gemWeightCt: lot?.gemWeightCt?.toString() ?? "",
    gemNature: lot?.gemNature ?? "",
    treatment: lot?.treatment ?? "",
    laboratory: lot?.laboratory ?? "",
    certificateNo: lot?.certificateNo ?? "",
    certStatus: lot?.certStatus ?? "pending",
    brand: lot?.brand ?? "",
    condition: lot?.condition ?? "new",
    ringSize: lot?.ringSize ?? "",
    chainLength: lot?.chainLength ?? "",
    era: lot?.era ?? "",
    provenance: lot?.provenance ?? "",
    setPieces: lot?.setPieces ?? "",
    highJewelry: lot?.highJewelry ?? false,
    billboard: (lot?.billboardSlot ?? 0) > 0 || Boolean(lot?.billboard),
    billboardSlot: lot?.billboardSlot ?? (lot?.billboard ? 1 : 0),
    images: lot?.gallery?.length ? lot.gallery : [lot?.image ?? MISSING_PHOTO],
    imageKind: lot?.imageKind ?? "missing",
    authenticity: lot?.authenticity ?? "unverified",
    imageCredit: lot?.imageCredit ?? "",
    imageLicense: lot?.imageLicense ?? "",
    imageSourceUrl: lot?.imageSourceUrl ?? "",
    verificationNote: lot?.verificationNote ?? "",
    modelKind: lot?.modelKind ?? "illustrative",
    video: lot?.video ?? "",
    model: lot?.model ?? "",
    startingPrice: dollars(lot?.startingPrice) || "",
    minIncrement: dollars(lot?.minIncrement) || "50",
    reservePrice: dollars(lot?.reservePrice),
    estimateLow: dollars(lot?.estimateLow),
    estimateHigh: dollars(lot?.estimateHigh),
    buyerPremium: lot ? String(lot.buyerPremiumBps / 100) : "15",
    startsAt: schedule.startsAt,
    endsAt: schedule.endsAt,
    publish: lot ? lot.status === "published" : true,
  });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const category = categoryById(form.category) ?? CATEGORIES[0];
  const fields = useMemo(() => new Set(category.fields), [category]);
  const ended = Boolean(lot?.finalizedAt) || (lot ? lot.phase === "ended" || lot.phase === "sold" || lot.phase === "unsold" : false);
  const locked = (lot?.bidCount ?? 0) > 0 || ended;
  const [uploading, setUploading] = useState<MediaKind | null>(null);
  const [crop, setCrop] = useState<{ file: File; target: "main" | "more"; replace?: number } | null>(null);

  function set<K extends keyof LotPayload>(key: K, value: LotPayload[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      // datetime-local has no zone: convert on this device so the server gets an exact instant.
      const payload = { ...form, startsAt: toIso(form.startsAt), endsAt: toIso(form.endsAt) };
      const result = lot
        ? await updateLot({ data: { id: lot.id, lot: payload } })
        : await createLot({ data: payload });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const data = result.data as { id?: string; slug: string };
      if (!lot && data.id) {
        void navigate({ to: "/admin/lots/$id", params: { id: data.id } });
        return;
      }
      void navigate({ to: "/lots/$slug", params: { slug: data.slug } });
    } catch (err) {
      setPending(false);
      setError(err instanceof Error ? err.message : "The lot was not saved");
    }
  }

  async function upload(kind: MediaKind, file: File | undefined, exact = false): Promise<string | null> {
    if (!file) return null;
    if (file.size > MEDIA_LIMITS[kind]) {
      setError(`That file is larger than ${MEDIA_LIMITS[kind] / 1_000_000} MB.`);
      return null;
    }
    setError("");
    setUploading(kind);
    try {
      const params = new URLSearchParams({ kind, exact: exact ? "1" : "0" });
      if (form.imageCredit) params.set("credit", form.imageCredit);
      if (form.imageLicense) params.set("license", form.imageLicense);
      if (form.imageSourceUrl) params.set("source", form.imageSourceUrl);
      const res = await fetch(`/api/media?${params}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !body.ok || !body.url) {
        setError(body.error ?? `Upload failed (${res.status}).`);
        return null;
      }
      return body.url;
    } catch {
      setError("Upload failed — check the connection and try again.");
      return null;
    } finally {
      setUploading(null);
    }
  }

  async function onModel(file: File | undefined) {
    const url = await upload("model", file, form.modelKind === "exact_scan");
    if (url) set("model", url);
  }

  async function onVideo(file: File | undefined) {
    const url = await upload("video", file);
    if (url) set("video", url);
  }

  async function onMore(file: File | undefined) {
    if (!file) return;
    if (form.images.length >= 8) {
      setError("Eight photographs is the maximum.");
      return;
    }
    setCrop({ file, target: "more" });
  }

  function onFile(file: File | undefined) {
    if (file) setCrop({ file, target: "main" });
  }

  async function applyCrop(file: File) {
    const target = crop?.target ?? "main";
    const replace = crop?.replace;
    setCrop(null);
    const url = await upload("image", file);
    if (!url) return;
    if (typeof replace === "number") {
      const next = [...form.images];
      next[replace] = url;
      set("images", next);
      if (replace === 0 && form.imageKind === "missing") set("imageKind", "owner_photo");
      return;
    }
    if (target === "more") {
      set("images", [...form.images.filter((src) => src !== MISSING_PHOTO), url]);
      return;
    }
    set("images", [url, ...form.images.slice(1)]);
    if (form.imageKind === "missing") set("imageKind", "owner_photo");
  }

  async function recrop(src: string, index: number) {
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("missing");
      const blob = await response.blob();
      const file = new File([blob], `photo-${index + 1}.jpg`, { type: blob.type || "image/jpeg" });
      setCrop({ file, target: index === 0 ? "main" : "more", replace: index });
    } catch {
      setError("This photograph could not be opened for cropping. Upload it again, then crop.");
    }
  }

  return (
    <form className="grid gap-8" onSubmit={onSubmit}>
      <section className="grid gap-4 md:grid-cols-2">
        <Field label="Department">
          <select
            className={controlClass}
            value={form.category}
            onChange={(event) => {
              set("category", event.target.value);
              set("subcategory", "");
            }}
          >
            {CATEGORIES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fa}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Type">
          <select
            className={controlClass}
            value={form.subcategory}
            onChange={(event) => set("subcategory", event.target.value)}
          >
            <option value="">Choose</option>
            {category.subs.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fa}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title">
          <input className={controlClass} value={form.title} onChange={(e) => set("title", e.target.value)} required />
        </Field>
        <Field label="Catalogue line">
          <input className={controlClass} dir="ltr" value={form.titleEn} onChange={(e) => set("titleEn", e.target.value)} />
        </Field>
        <div className="md:col-span-2">
          <Field label="Summary">
            <input className={controlClass} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Description">
            <textarea
              className={`${controlClass} min-h-32 py-3`}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {fields.has("metal") ? (
          <Choice label="Metal" value={form.metal} options={METALS} onChange={(v) => set("metal", v)} />
        ) : null}
        {fields.has("karat") ? (
          <Choice label="Karat" value={form.karat} options={KARATS} onChange={(v) => set("karat", v)} />
        ) : null}
        {fields.has("metalWeight") ? (
          <Field label="Metal weight (grams)">
            <input className={controlClass} inputMode="decimal" value={form.metalWeightG} onChange={(e) => set("metalWeightG", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("ringSize") ? (
          <Field label="Ring size">
            <input className={controlClass} value={form.ringSize} onChange={(e) => set("ringSize", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("chainLength") ? (
          <Field label="Chain length">
            <input className={controlClass} value={form.chainLength} onChange={(e) => set("chainLength", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("gemstone") ? (
          <Choice label="Stone" value={form.gemstone} options={GEMS} onChange={(v) => set("gemstone", v)} />
        ) : null}
        {fields.has("gemWeight") ? (
          <Field label="Stone weight (carats)">
            <input className={controlClass} inputMode="decimal" value={form.gemWeightCt} onChange={(e) => set("gemWeightCt", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("gemNature") ? (
          <Choice label="Natural or laboratory" value={form.gemNature} options={NATURES} onChange={(v) => set("gemNature", v)} />
        ) : null}
        {fields.has("treatment") ? (
          <Choice label="Treatment" value={form.treatment} options={TREATMENTS} onChange={(v) => set("treatment", v)} />
        ) : null}
        {fields.has("laboratory") ? (
          <>
            <Choice label="Laboratory" value={form.laboratory} options={LABS} onChange={(v) => set("laboratory", v)} />
            <p className="-mt-2 text-xs text-muted">Required to publish: GIA, SSEF, Gübelin, GRS, IGI, HRD or AGS, plus the report number.</p>
          </>
        ) : null}
        {fields.has("certificateNo") ? (
          <Field label="Certificate number">
            <input className={controlClass} dir="ltr" value={form.certificateNo} onChange={(e) => set("certificateNo", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("brand") ? (
          <Choice label="Brand" value={form.brand} options={BRANDS} onChange={(v) => set("brand", v)} />
        ) : null}
        {fields.has("condition") ? (
          <Choice label="Condition" value={form.condition} options={CONDITIONS} onChange={(v) => set("condition", v)} />
        ) : null}
        {fields.has("era") ? (
          <Field label="Period">
            <input className={controlClass} value={form.era} onChange={(e) => set("era", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("provenance") ? (
          <Field label="Provenance">
            <input className={controlClass} value={form.provenance} onChange={(e) => set("provenance", e.target.value)} />
          </Field>
        ) : null}
        {fields.has("setPieces") ? (
          <Field label="Pieces in the set">
            <input className={controlClass} value={form.setPieces} onChange={(e) => set("setPieces", e.target.value)} />
          </Field>
        ) : null}
        <Choice label="Authenticity" value={form.certStatus} options={CERTS} onChange={(v) => set("certStatus", v)} />
      </section>

      <section className="grid gap-4">
        <p className="text-sm font-medium">Photographs and provenance</p>
        <p className="text-xs text-muted">
          Upload real photographs of this lot (JPEG, PNG or WebP, at least {MIN_IMAGE_EDGE}px on the short side,{" "}
          {MEDIA_LIMITS.image / 1_000_000} MB each). Files are checked on the server. If no photograph exists yet, keep the
          &ldquo;photo to come&rdquo; placeholder — never use a picture of a different piece as if it were this one.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="What the main image is">
            <select className={controlClass} value={form.imageKind ?? "missing"} onChange={(e) => set("imageKind", e.target.value)}>
              <option value="owner_photo">Photograph of this lot (consignor / house)</option>
              <option value="reference">Reference image — not this piece</option>
              <option value="ai_illustration">Illustration (AI-generated) — not a photograph</option>
              <option value="unknown_source">Source not yet documented</option>
              <option value="missing">No photograph yet (placeholder)</option>
            </select>
          </Field>
          <Field label="Authenticity">
            <select className={controlClass} value={form.authenticity ?? "unverified"} onChange={(e) => set("authenticity", e.target.value)}>
              <option value="unverified">Not verified by the house</option>
              <option value="documents_received">Documents received, verification pending</option>
              <option value="verified">Verified by the house (record who and how below)</option>
              <option value="reference_only">Reference listing, no claim</option>
            </select>
          </Field>
          <Field label="Image credit" hint="Photographer or owner, as it should appear on the page.">
            <input className={controlClass} value={form.imageCredit ?? ""} onChange={(e) => set("imageCredit", e.target.value)} maxLength={200} />
          </Field>
          <Field label="Licence / permission" hint="e.g. “Consignor’s own photo”, “CC BY-SA 4.0”.">
            <input className={controlClass} value={form.imageLicense ?? ""} onChange={(e) => set("imageLicense", e.target.value)} maxLength={120} />
          </Field>
          <Field label="YouTube film link" hint="Optional. A YouTube link and an uploaded file can both stay on the piece.">
            <input className={controlClass} dir="ltr" value={form.imageSourceUrl ?? ""} onChange={(e) => set("imageSourceUrl", e.target.value)} maxLength={500} placeholder="https://www.youtube.com/watch?v=" />
          </Field>
          {form.imageSourceUrl ? (
            <button type="button" className="min-h-11 text-left text-sm underline" onClick={() => set("imageSourceUrl", "")}>
              Remove the YouTube link
            </button>
          ) : null}
          <Field label="Verification note" hint="Required for “verified”: who examined which documents, and when.">
            <input className={controlClass} value={form.verificationNote ?? ""} onChange={(e) => set("verificationNote", e.target.value)} maxLength={600} />
          </Field>
        </div>
        <Field label="Upload the main photograph" hint={uploading === "image" ? "Uploading…" : "You can crop it before it is saved."}>
          <input
            className={controlClass}
            type="file"
            accept={ACCEPT.image}
            onChange={(event) => {
              onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </Field>
        {form.images[0] ? (
          <div className="flex flex-wrap gap-3">
            {form.images.map((src, index) => (
              <div key={`${index}-${src.slice(0, 24)}`} className="relative">
                <img src={src} alt={index === 0 ? "Main image" : `Extra image ${index}`} className="aspect-[4/5] w-full max-w-28 border border-line object-contain sm:w-28" />
                <button
                  type="button"
                  className="mt-1 mr-3 text-[11px] uppercase tracking-[0.14em]"
                  onClick={() => void recrop(src, index)}
                >
                  Crop
                </button>
                <button
                  type="button"
                  className="mt-1 text-[11px] uppercase tracking-[0.14em]"
                  onClick={() => {
                    if (index === 0) {
                      const rest = form.images.slice(1);
                      set("images", rest.length ? rest : [MISSING_PHOTO]);
                      if (!rest.length) set("imageKind", "missing");
                    } else {
                      set(
                        "images",
                        form.images.filter((_, item) => item !== index),
                      );
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <Field label="More photographs" hint="Up to seven extra views.">
          <input
            className={controlClass}
            type="file"
            accept={ACCEPT.image}
            onChange={(event) => {
              void onMore(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.highJewelry}
            onChange={(event) => set("highJewelry", event.target.checked)}
          />
          High jewelry
        </label>
        <Field label="Homepage billboard" hint="Four boards, from the top of the homepage to the bottom. One piece per board.">
          <select
            className={controlClass}
            value={String(form.billboardSlot ?? 0)}
            onChange={(event) => {
              const slot = Number(event.target.value);
              set("billboardSlot", slot);
              set("billboard", slot > 0);
            }}
          >
            <option value="0">Not on the homepage</option>
            <option value="1">Billboard 1 — top</option>
            <option value="2">Billboard 2</option>
            <option value="3">Billboard 3</option>
            <option value="4">Billboard 4 — bottom</option>
          </select>
        </Field>
        <Field label="Upload a video" hint={`Optional file, separate from YouTube. MP4 or WebM, ${MEDIA_LIMITS.video / 1_000_000} MB maximum.`}>
          <input className={controlClass} type="file" accept={ACCEPT.video} onChange={(event) => void onVideo(event.target.files?.[0])} />
        </Field>
        {form.video ? (
          <div>
            <video src={form.video} className="max-w-xs" controls />
            <button type="button" className="mt-2 block min-h-11 text-sm underline" onClick={() => set("video", "")}>
              Remove the video
            </button>
          </div>
        ) : null}
        <Field label="3D model type">
          <select className={controlClass} value={form.modelKind ?? "illustrative"} onChange={(e) => set("modelKind", e.target.value)}>
            <option value="illustrative">Illustrative model — generic shape, labelled as such</option>
            <option value="exact_scan">Exact scan / CAD of this very piece</option>
          </select>
        </Field>
        <Field label="3D model" hint={`Optional .glb, ${MEDIA_LIMITS.model / 1_000_000} MB maximum. Visitors can turn it; the photo stays the fallback.`}>
          <input className={controlClass} type="file" accept={ACCEPT.model} onChange={(event) => void onModel(event.target.files?.[0])} />
        </Field>
        {form.model ? (
          <p className="text-sm text-muted">
            A 3D model is attached.{" "}
            <button type="button" className="underline" onClick={() => set("model", "")}>
              Remove it
            </button>
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Field label="Opening bid (USD)" hint={locked ? "The opening bid is locked after the first bid." : undefined}>
          <input className={controlClass} inputMode="decimal" disabled={locked} value={form.startingPrice} onChange={(e) => set("startingPrice", e.target.value)} />
        </Field>
        <Field label="Minimum raise (USD)">
          <input className={controlClass} inputMode="decimal" disabled={locked} value={form.minIncrement} onChange={(e) => set("minIncrement", e.target.value)} />
        </Field>
        <Field label="Reserve (USD)" hint="Leave blank for no reserve. The amount stays private until the sale ends.">
          <input className={controlClass} inputMode="decimal" disabled={locked} value={form.reservePrice} onChange={(e) => set("reservePrice", e.target.value)} />
        </Field>
        <Field label="Buyer's premium (percent)" hint={locked ? "Locked after the first bid." : undefined}>
          <input className={controlClass} inputMode="decimal" disabled={locked} value={form.buyerPremium} onChange={(e) => set("buyerPremium", e.target.value)} />
        </Field>
        <Field label="Estimate from (USD)">
          <input className={controlClass} inputMode="decimal" value={form.estimateLow} onChange={(e) => set("estimateLow", e.target.value)} />
        </Field>
        <Field label="Estimate to (USD)">
          <input className={controlClass} inputMode="decimal" value={form.estimateHigh} onChange={(e) => set("estimateHigh", e.target.value)} />
        </Field>
        <Field label="Opens" hint="Local time on this device.">
          <input className={controlClass} type="datetime-local" disabled={locked} value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
        </Field>
        <Field label="Closes" hint={locked ? "Locked after the first bid (anti-snipe extensions are automatic)." : undefined}>
          <input className={controlClass} type="datetime-local" disabled={locked} value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
        </Field>
        <div className="md:col-span-2">
          <p className="text-sm font-medium text-ink">How long it runs</p>
          <p className="mt-1 text-xs text-muted">A few hours, or many. This sets the close from the opening time.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[2, 6, 12, 24, 48, 72, 168].map((hours) => (
              <button
                key={hours}
                type="button"
                className="min-h-11 border border-line px-3 text-sm"
                onClick={() => set("endsAt", addHours(form.startsAt, hours))}
              >
                {hours}h
              </button>
            ))}
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm md:col-span-2">
          <input type="checkbox" checked={form.publish} onChange={(event) => set("publish", event.target.checked)} />
          Publish for the public. Otherwise it stays a draft.
        </label>
      </section>

      {error ? <p className="text-sm text-wine">{error}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving" : lot ? "Save changes" : "Add lot"}
        </Button>
        {lot ? (
          <Button
            type="button"
            tone="ghost"
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Remove this piece from the house? A lot that already has bids cannot be erased.")) return;
              setPending(true);
              setError("");
              void deleteLot({ data: lot.id })
                .then((result) => {
                  setPending(false);
                  if (!result.ok) {
                    setError(result.error);
                    return;
                  }
                  void navigate({ to: "/admin" });
                })
                .catch((err: unknown) => {
                  setPending(false);
                  setError(err instanceof Error ? err.message : "The piece was not removed");
                });
            }}
          >
            Delete this piece
          </Button>
        ) : null}
        {form.startingPrice ? (
          <p className="self-center text-xs text-muted">
            Opening bid: {usd(Math.round(Number(form.startingPrice || 0) * 100))}
          </p>
        ) : null}
      </div>
      {crop ? <PhotoCrop file={crop.file} onCancel={() => setCrop(null)} onUse={(file) => void applyCrop(file)} /> : null}
    </form>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <select className={controlClass} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">—</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function toInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function addHours(local: string, hours: number) {
  const start = new Date(local);
  if (Number.isNaN(start.getTime())) return local;
  return toInput(new Date(start.getTime() + hours * 60 * 60 * 1000).toISOString());
}

function toIso(local: string): string {
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? local : d.toISOString();
}
