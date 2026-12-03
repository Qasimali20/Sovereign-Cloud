// Preparing images for vision models in the browser: validate, then shrink large ones before upload.
// The model sees no more detail than about 1,600 px on the long side, so sending more only costs upload
// time and tokens.

export const MAX_IMAGES = 4; // the API's limit per request
const MAX_BYTES = 8 * 1024 * 1024; // the API's limit per image
const MAX_SIDE = 1600;
const SEND_AS_IS_BYTES = 2 * 1024 * 1024;
const ACCEPTED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export const ACCEPT_ATTRIBUTE = [...ACCEPTED].join(",");

export interface Attachment {
  id: string;
  name: string;
  url: string; // data URL: sent to the model and shown as the thumbnail
}

type Part = { type: string };

// Unique within the page. Not crypto.randomUUID(): browsers only provide it on HTTPS pages.
let nextId = 0;
const newId = () => `image-${Date.now().toString(36)}-${(nextId += 1)}`;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the image."));
    reader.readAsDataURL(blob);
  });
}

/** Turn a picked, pasted or dropped file into an attachment, or throw a message for the user. */
export async function prepareImage(file: File): Promise<Attachment> {
  const name = file.name || "pasted image";
  if (!ACCEPTED.has(file.type)) throw new Error(`${name} is not a PNG, JPEG, WebP or GIF image.`);
  const id = newId();
  // GIFs may be animated; send them as they are rather than flattening to the first frame.
  if (file.type === "image/gif") {
    if (file.size > MAX_BYTES) throw new Error(`${name} is larger than 8 MB.`);
    return { id, name, url: await readAsDataUrl(file) };
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= SEND_AS_IS_BYTES) return { id, name, url: await readAsDataUrl(file) };
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The browser could not process the image.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // PNG keeps transparency and sharp text (screenshots); photos compress far better as JPEG.
    const type = file.type === "image/png" && canvas.width * canvas.height <= 1_000_000 ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
    if (!blob) throw new Error("The browser could not process the image.");
    if (blob.size > MAX_BYTES) throw new Error(`${name} is still larger than 8 MB after resizing.`);
    return { id, name, url: await readAsDataUrl(blob) };
  } finally {
    bitmap.close();
  }
}

/**
 * Keep the newest images within the per-request limit. Older images are replaced by a short note, so a
 * long conversation still reads correctly to the model without being refused.
 */
export function withinImageBudget<T extends { content: string | Part[] }>(history: T[]): T[] {
  let budget = MAX_IMAGES;
  const newestFirst = [...history].reverse().map((message) => {
    if (typeof message.content === "string") return message;
    const parts = [...message.content].reverse().map((part): Part => {
      if (part.type !== "image_url") return part;
      if (budget > 0) {
        budget -= 1;
        return part;
      }
      return { type: "text", text: "[an earlier image, not resent]" } as Part;
    });
    return { ...message, content: parts.reverse() };
  });
  return newestFirst.reverse();
}
