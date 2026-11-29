"use client";

import { useState } from "react";
import { FiUpload, FiX } from "react-icons/fi";
import { createClient } from "@/lib/supabase/client";

const MAX_SIDE = 1600;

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

export default function ImageUploadField({
  name,
  label,
}: {
  name: string;
  label: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function handleFile(file: File) {
    setUploading(true);
    setError("");
    try {
      if (file.size < 1024) {
        throw new Error(`file too small (${file.size} bytes)`);
      }
      // Decode the photo here and re-save it as a normal JPEG. This catches
      // empty/broken files (e.g. a gallery photo still stored only in the
      // cloud) and shrinks big phone photos so they upload quickly.
      let body: Blob = file;
      let ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      try {
        body = await toJpeg(file);
        ext = "jpg";
      } catch (convertErr) {
        // Some formats (e.g. iPhone HEIC in Chrome) can't be decoded here;
        // upload the original file as long as it isn't empty.
        console.warn("Couldn't convert photo, uploading original:", convertErr);
      }
      const supabase = createClient();
      const path = `custom-cakes/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("uploads")
        .upload(path, body, { contentType: body.type || file.type || "image/jpeg" });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("uploads").getPublicUrl(path);
      setUrl(data.publicUrl);
    } catch (err) {
      console.error("Image upload failed:", err);
      setError("Couldn't read that photo. Please save it to your phone first, or choose a different photo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <label className="text-xs text-ink/50 mb-1 block px-1">{label}</label>
      <input type="hidden" name={name} value={url ?? ""} />

      {url ? (
        <div className="relative w-32 h-32 rounded-xl overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element -- preview of the just-uploaded photo */}
          <img src={url} alt="Inspiration" className="w-full h-full object-cover" />
          <button
            type="button"
            onClick={() => setUrl(null)}
            className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-1"
            aria-label="Remove image"
          >
            <FiX size={12} />
          </button>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-1.5 w-32 h-32 rounded-xl border-2 border-dashed border-brown/25 text-ink/40 text-xs cursor-pointer hover:border-rose hover:text-rose transition-colors">
          <FiUpload />
          {uploading ? "Uploading..." : "Upload photo"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploading}
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
        </label>
      )}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
