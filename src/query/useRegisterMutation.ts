import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { apiFetch } from '../lib/api';
import {
  register,
  type RegisterPayload,
  type RegistrationResult,
} from '../lib/registration';

// Runs while signed out, so it uses the bare apiFetch, not the session's.
export function useRegisterMutation(): UseMutationResult<
  RegistrationResult,
  Error,
  RegisterPayload
> {
  return useMutation({
    mutationFn: (payload: RegisterPayload) => register(apiFetch, payload),
  });
}
