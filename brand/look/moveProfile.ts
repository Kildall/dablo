// Dablo brand layer (brand/look/moveProfile.ts). The rule look/move-profile-module
// copies this file into the client unchanged; brand/test/look.test.mjs tests it.

/**
 * Move a stored theme to Dablo's look, once per profile: Inter becomes
 * IBM Plex Sans and round avatars (50) become soft squares (32). Other choices
 * stay. The result carries `dabloLookMoved`, and a theme that already carries
 * it is returned unchanged, so switching back to Inter or circles is kept.
 * @param stored Theme as read from storage
 * @returns Theme to validate and keep
 */
export function moveProfile<T>(stored: T): T {
  if (!stored || typeof stored !== "object") return stored;

  const theme = stored as Record<string, unknown>;
  if (theme.dabloLookMoved) return stored;

  const moved: Record<string, unknown> = { ...theme, dabloLookMoved: true };
  if (moved.interfaceFont === "Inter") {
    moved.interfaceFont = "IBM Plex Sans Variable";
  }
  if (moved.avatarRadius === 50) {
    moved.avatarRadius = 32;
  }

  return moved as T;
}
