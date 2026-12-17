/** One source of truth for upload limits, shared by the admin form and the server (QA FE-09). */
export const MEDIA_LIMITS = {
  image: 4_000_000,
  video: 4_000_000,
  model: 4_000_000,
} as const;
export const MIN_IMAGE_EDGE = 400;
export type MediaKind = keyof typeof MEDIA_LIMITS;
export const ACCEPT = {
  image: "image/jpeg,image/png,image/webp",
  video: "video/mp4,video/webm",
  model: ".glb,model/gltf-binary",
} as const;
