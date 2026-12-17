/** Desk administrators. These addresses stay active and cannot be suspended or rejected. */
export const PRINCIPAL_EMAIL = "goharon.team@gmail.com";
const DESK_ADMINS = [PRINCIPAL_EMAIL];

export function isPrincipalEmail(email: string | null | undefined): boolean {
  return DESK_ADMINS.includes(email?.trim().toLowerCase() ?? "");
}
