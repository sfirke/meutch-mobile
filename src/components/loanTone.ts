import type { LoanTone } from '../lib/loans';
import { colors } from '../theme';

/** For borders and icons. Text needs `loanToneTextColors` to be readable. */
export const loanToneColors: Record<LoanTone, string> = {
  warning: colors.warning,
  success: colors.success,
  neutral: colors.border,
};

export const loanToneTextColors: Record<LoanTone, string> = {
  warning: colors.errorLabel,
  success: colors.success,
  neutral: colors.secondary,
};
