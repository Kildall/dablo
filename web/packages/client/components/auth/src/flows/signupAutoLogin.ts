/**
 * Whether to log a freshly created account straight in instead of sending it
 * to the "check your email" screen: when the server does not verify email at
 * all, or when it is invite-only and an invite code was used.
 */
export function shouldAutoLogin(input: {
  emailVerification: boolean;
  inviteOnly: boolean;
  invite: string | undefined;
}): boolean {
  return (
    !input.emailVerification || (input.inviteOnly && !!input.invite?.trim())
  );
}

/**
 * Whether a login attempt was abandoned by dismissing the MFA dialog
 * (what the client controller throws in that case)
 */
export function isCancelledLogin(error: unknown): boolean {
  return error === "Cancelled";
}

/**
 * Whether a login failed because the account is not verified yet; the API
 * client may reject with an object or with its JSON string
 */
export function isUnverifiedAccount(error: unknown): boolean {
  if (typeof error === "string") {
    try {
      error = JSON.parse(error);
    } catch {
      return false;
    }
  }

  return (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: unknown }).type === "UnverifiedAccount"
  );
}
