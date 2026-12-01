"use client";

import { useEffect, useRef, useState } from "react";
import { FiCamera, FiX } from "react-icons/fi";
import { createClient } from "@/lib/supabase/client";

const MAX_PHOTOS = 6;
const MAX_SIDE = 1600;
const BUCKET = "cake-photos";

type Photo = { key: string; preview: string; path: string | null; status: "uploading" | "done" | "error" };

async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height) throw new Error("empty image");
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size < 1024) throw new Error("could not convert image");
    return blob;
  } finally {
    bitmap.close();
  }
}

/**
 * Reference photos for a custom cake request. Each photo is checked and
 * shrunk in the browser, then uploaded to a PRIVATE storage bucket that only
 * staff can open. The form submits the stored file paths (JSON) in `name`.
 */
export default function CakePhotosField({ name, label }: { name: string; label: string }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const previews = useRef<string[]>([]);

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  async function uploadOne(file: File, key: string) {
    const update = (patch: Partial<Photo>) => setPhotos((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    try {
      if (file.size < 1024) throw new Error(`file too small (${file.size} bytes)`);
      let body: Blob = file;
      let ext = "jpg";
      try {
        body = await toJpeg(file);
      } catch (convertErr) {
        // e.g. iPhone HEIC in Chrome: upload the original if it is a real file.
        console.warn("Couldn't convert photo, uploading original:", convertErr);
        ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      }
      const path = `requests/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      const { error: uploadError } = await createClient()
        .storage.from(BUCKET)
        .upload(path, body, { contentType: body.type || file.type || "image/jpeg", upsert: false });
      if (uploadError) throw uploadError;
      update({ path, status: "done" });
    } catch (err) {
      console.error("Photo upload failed:", err);
      update({ status: "error" });
      setError("A photo couldn't be read. Please save it to your phone first, or choose a different photo.");
    }
  }

  function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    const room = MAX_PHOTOS - photos.length;
    const chosen = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setError(`You can add up to ${MAX_PHOTOS} photos.`);
    const added = chosen.map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return { key: `${Date.now()}-${Math.random()}`, preview, path: null, status: "uploading" as const, file };
    });
    setPhotos((list) => [
      ...list,
      ...added.map((p) => ({ key: p.key, preview: p.preview, path: p.path, status: p.status })),
    ]);
    added.forEach((p) => uploadOne(p.file, p.key));
    if (inputRef.current) inputRef.current.value = "";
  }

  const paths = photos.filter((p) => p.status === "done" && p.path).map((p) => p.path);
  const uploading = photos.some((p) => p.status === "uploading");

  return (
    <div>
      <label className="text-xs text-ink/50 mb-1 block px-1">{label}</label>
      <input type="hidden" name={name} value={JSON.stringify(paths)} />
      {/* Lets the form block submitting while photos are still uploading. */}
      <input type="hidden" name={`${name}Uploading`} value={uploading ? "1" : ""} />

      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <div key={p.key} className="relative w-24 h-24 rounded-xl overflow-hidden bg-cream ring-1 ring-brown/10">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview (blob: URL) */}
            <img src={p.preview} alt="Your reference photo" className="w-full h-full object-cover" />
            {p.status === "uploading" && (
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-[11px] text-white">Uploading…</div>
            )}
            {p.status === "error" && (
              <div className="absolute inset-0 bg-red-700/70 flex items-center justify-center text-[11px] text-white px-1 text-center">
                Failed
              </div>
            )}
            <button
              type="button"
              onClick={() => setPhotos((list) => list.filter((x) => x.key !== p.key))}
              className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-1"
              aria-label="Remove photo"
            >
              <FiX size={12} />
            </button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <label className="flex flex-col items-center justify-center gap-1 w-24 h-24 rounded-xl border-2 border-dashed border-brown/25 text-ink/45 text-[11px] text-center cursor-pointer hover:border-rose hover:text-rose transition-colors">
            <FiCamera size={18} />
            {photos.length ? "Add more" : "Add photos"}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </label>
        )}
      </div>
      <p className="text-[11px] text-ink/45 mt-1 px-1">Up to {MAX_PHOTOS} photos. Only our team can see them.</p>
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
