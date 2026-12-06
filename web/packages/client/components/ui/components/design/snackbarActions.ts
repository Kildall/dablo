export type SnackbarActionFields = {
  action?: string;
  onAction?: () => void;
  secondaryAction?: string;
  onSecondaryAction?: () => void;
};

/**
 * Work out which action buttons a snackbar shows: none without `action`,
 * otherwise the primary first, then the secondary if one is given.
 */
export function resolveSnackbarActions(
  item: SnackbarActionFields,
): { label: string; run: () => void }[] {
  if (!item.action) return [];

  const actions = [{ label: item.action, run: () => item.onAction?.() }];
  if (item.secondaryAction) {
    actions.push({
      label: item.secondaryAction,
      run: () => item.onSecondaryAction?.(),
    });
  }
  return actions;
}
