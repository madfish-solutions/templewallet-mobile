import { createUseStyles } from 'src/styles/create-use-styles.ts';

export const useManageAccountActionsBottomSheetStyles = createUseStyles(({ colors, typography }) => ({
  deleteTitle: {
    ...typography.body17Semibold,
    color: colors.destructive
  }
}));
