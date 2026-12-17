/** Same-origin media paths the app may store or render (QA M8). */
const ALLOWED = /^\/(maison\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)|media\/[A-Za-z0-9._-]+|media\/legacy\/[A-Za-z0-9._%-]+\/(image|gallery|video|model)\/\d{1,2}|reference\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|svg)|models\/[A-Za-z0-9._-]+\.glb)$/;

export function isAllowedMediaPath(value: string): boolean {
  return ALLOWED.test(value);
}

export const MISSING_PHOTO = "/reference/missing-photo.svg";
