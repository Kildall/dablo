import { JSX } from "solid-js";

import { useLingui } from "@lingui-solid/solid/macro";
import { API } from "stoat.js";

/**
 * Translate any error
 */
export function useError() {
  const { t } = useLingui();

  return (error: unknown): string | JSX.Element => {
    // Handle native Error objects from fetch failures
    if (error instanceof Error) {
      if ("type" in error) {
        // Already has type property, continue to switch blocks below
      } else if (error.message) {
        try {
          error = JSON.parse(error.message);
        } catch {
          return t`Could not connect to the server. Please check your connection and try again.`;
        }
      } else {
        return t`Could not connect to the server. Please check your connection and try again.`;
      }
    }

    // Parse raw JSON strings thrown by stoat-api
    if (typeof error === "string") {
      try {
        error = JSON.parse(error);
      } catch {
        return t`Could not connect to the server. Please check your connection and try again.`;
      }
    }

    // handle Revolt API errors
    if (
      (error as { type?: never } | undefined)?.type &&
      typeof (error as { type: never }).type === "string"
    ) {
      const err = error as API.Error;

      switch (err.type) {
        case "AlreadyFriends":
          return t`Already friends with this user.`;
        case "AlreadyInGroup":
          return t`You're already part of this group.`;
        case "AlreadyInServer":
          return t`You're already part of this server.`;
        case "AlreadyOnboarded":
          return t`Your user has already been created? Try logging in again or refreshing the app.`;
        case "AlreadyPinned":
          return t`This message is already pinned.`;
        case "AlreadySentRequest":
          return t`You've already sent a request to this user.`;
        case "Banned":
          return t`You are banned from this server.`;
        case "Blocked":
          return t`You have this user blocked.`;
        case "BlockedByOther":
          return t`This user has blocked you.`;
        case "BotIsPrivate":
          return t`This bot is private and can only be added by the creator.`;
        case "CannotEditMessage":
          return t`Cannot edit this message.`;
        case "CannotGiveMissingPermissions":
          return t`You cannot give yourself missing permissions.`;
        case "CannotJoinCall":
          return t`You cannot join this call.`;
        case "CannotRemoveYourself":
          return t`You cannot remove yourself.`;
        case "CannotReportYourself":
          return t`You cannot report yourself.`;
        case "CannotTimeoutYourself":
          return t`You cannot timeout yourself.`;
        case "DatabaseError":
          return t`Database error, please contact support. (${err.location})`;
        case "DiscriminatorChangeRatelimited":
          return t`Your discriminator change has been ratelimited, please try again later.`;
        case "DuplicateNonce":
          return t`This has already been sent.`;
        case "EmptyMessage":
          return t`This message is empty and has not been sent.`;
        case "FailedValidation":
          switch (err.error) {
            case "CaptchaFailed":
              return t`Captcha verification failed. Please try again.`;
            case "BlockedByShield":
              return t`This request was blocked for security reasons. Please try again later.`;
            case "Blacklisted":
              return t`This email address is not allowed. Please use a different email.`;
            case "InvalidEmail":
              return t`Please enter a valid email address.`;
            case "ShortPassword":
              return t`Your password is too short. Please use at least 8 characters.`;
            case "CompromisedPassword":
              return t`This password has appeared in a data breach. Please choose a different password.`;
            case "PasswordCheckFailed":
              return t`There was a problem verifying your password. Please try a different password.`;
            case "EmailFailed":
              return t`We couldn't send the verification email. Please try again later.`;
            case "AccountCreationFailed":
              return t`Could not create your account. Please try again later.`;
            default:
              return t`The information you provided is not valid. Please check your input and try again.`;
          }
        case "FeatureDisabled":
          return t`This feature is currently disabled.`;
        case "FileTypeNotAllowed":
          return t`This file type is not allowed.`;
        case "GroupTooLarge":
          return t`This group is too large, you can have up to ${err.max} users.`;
        case "ImageProcessingFailed":
          return t`Failed to process the image you provided.`;
        case "InternalError":
          return t`An internal error occurred. (${err.location})`;
        case "InvalidCredentials":
          return t`Provided email or password is wrong.`;
        case "InvalidSession":
          return t`Please log in again.`;
        case "InvalidUsername":
          return t`This username is not allowed.`;
        case "MissingPermission":
        case "MissingUserPermission":
          return t`You do not have permission to do this.`;
        case "NoEffect":
          return t`That action had no effect.`;
        case "NotElevated":
          return t`Your role ranking is too low to take this action.`;
        case "NotFound":
          return t`Could not find what you requested.`;
        case "ReachedMaximumBots":
          return t`You've reached your personal bot limit.`;
        case "UsernameTaken":
          return t`This username is already taken.`;

        // unreachable errors (in theory)
        case "FileTooLarge":
        case "FileTooSmall":
        case "InvalidFlagValue":
        case "InvalidOperation":
        case "InvalidProperty":
        case "InvalidRole":
        case "IsBot":
        case "IsNotBot":
        case "LabelMe":
        case "NoEmbedData":
        case "NotAuthenticated":
        case "NotFriends":
        case "NotInGroup":
        case "NotOwner":
        case "NotPinned":
        case "NotPrivileged":
        case "PayloadTooLarge":
        case "ProxyError":
        case "TooManyAttachments": // todo: maybe handle these:
        case "TooManyChannels":
        case "TooManyEmbeds":
        case "TooManyEmoji":
        case "TooManyPendingFriendRequests":
        case "TooManyReplies":
        case "TooManyRoles":
        case "TooManyServers": // ... to here
        case "UnknownAttachment":
        case "UnknownChannel":
        case "UnknownMessage":
        case "UnknownServer":
        case "UnknownUser":
        case "VosoUnavailable":
          return t`Something went wrong! Try again later.`;
      }

      // Authifier-specific errors (not in API.Error union)
      switch ((error as { type: string }).type) {
        case "UnverifiedAccount":
          return (
            <>
              {t`Your email address has not been verified.`}{" "}
              <a href="/login/resend">{t`Resend verification`}</a>
            </>
          );
        case "LockedOut":
          return t`Too many failed attempts. Please wait a few minutes and try again.`;
        case "CompromisedPassword":
          return t`This password has appeared in a data breach. Please choose a different password.`;
        case "ShortPassword":
          return t`Your password is too short. Please use at least 8 characters.`;
        case "InvalidInvite":
          return t`This invite code is invalid or has expired.`;
        case "MissingInvite":
          return t`An invite code is required to create an account.`;
        case "CaptchaFailed":
          return t`Captcha verification failed. Please try again.`;
        case "BlockedByShield":
          return t`This request was blocked for security reasons. Please try again later.`;
        case "Blacklisted":
          return t`This email address is not allowed. Please use a different email.`;
        case "DisallowedContactSupport":
          return t`This email address is not allowed. Please use a different email.`;
        case "IncorrectData":
          return t`The information you provided is not valid. Please check your input and try again.`;
        case "TotpAlreadyEnabled":
          return t`Two-factor authentication is already enabled on this account.`;
        case "DisallowedMFAMethod":
          return t`This authentication method is not allowed.`;
        case "InvalidToken":
          return t`Your verification token is invalid or has expired.`;
        case "EmailFailed":
          return t`We couldn't send the verification email. Please try again later.`;
        case "OperationFailed":
          return t`Something went wrong on our end. Please try again later.`;
      }
    }

    // pass-through pre-localised errors with new Error({ message: <> })
    if (
      (error as { message?: never } | undefined)?.message &&
      typeof (error as { message: never }).message === "string"
    ) {
      const message = (error as { message: string }).message.trim();
      if (message) return message;
    }

    return t`Something went wrong! Try again later.`;
  };
}
