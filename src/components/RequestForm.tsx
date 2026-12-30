import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import { todayUtcCalendarDate } from '../lib/dates';
import {
  REQUEST_DESCRIPTION_MAX,
  REQUEST_FIELDS,
  REQUEST_TITLE_MAX,
  requestCalendarDate,
  requestExpiryBounds,
  toRequestPayload,
  type RequestSeeking,
  type RequestSummary,
  type RequestVisibility,
  type RequestWriteInput,
} from '../lib/requests';
import { buildGeneralMessage, readValidationErrors } from '../lib/validation';
import { useProfileQuery } from '../query/useProfileQuery';
import { colors, radii, spacing, typography } from '../theme';
import { DateField } from './DateField';
import { DisableOverlay } from './DisableOverlay';
import { FieldError } from './FieldError';
import { FormTextField } from './FormTextField';
import { SegmentedControl } from './SegmentedControl';

const DESCRIPTION_COUNTER_THRESHOLD = 900;

export const REQUEST_PUBLIC_LOCATION_HINT =
  'Public requests need a location on your profile so nearby members can find them. Add one from your profile.';

export const REQUEST_EXPIRY_HELP =
  'Your request will be automatically hidden after this date. Maximum 6 months from today.';

export type RequestFormValues = RequestWriteInput;

export type RequestFormProps = {
  /** Edit prefills; create omits. */
  initialValues?: RequestWriteInput;
  onSubmit: (input: RequestWriteInput) => void;
  pending: boolean;
  error: unknown;
  /** Called when the user edits after an error. */
  onClearError?: () => void;
  submitLabel: string;
  onDirtyChange?: (dirty: boolean) => void;
  /** Keeps submit disabled, e.g. while an earlier post is unconfirmed. */
  submitDisabled?: boolean;
};

// One word each so three segments fit on one line; the question above
// ("Do you want to borrow it or keep it?") carries the meaning. The web form's
// longer labels and SEEKING_LABELS' badge copy wrap here.
const SEEKING_OPTIONS: { value: RequestSeeking; label: string }[] = [
  { value: 'either', label: 'Either' },
  { value: 'loan', label: 'Loan' },
  { value: 'giveaway', label: 'Giveaway' },
];

// Matches the help text below and the web form's choices.
const VISIBILITY_OPTIONS: { value: RequestVisibility; label: string }[] = [
  { value: 'circles', label: 'My circles' },
  { value: 'public', label: 'Public' },
];

/** Edit prefill: a missing seeking or visibility takes the server's default. */
export function requestToFormValues(
  request: RequestSummary,
): RequestWriteInput {
  return {
    title: request.title,
    description: request.description,
    expires_at:
      requestCalendarDate(request) ??
      requestExpiryBounds(todayUtcCalendarDate()).defaultValue,
    seeking: request.seeking ?? 'either',
    visibility: request.visibility ?? 'public',
  };
}

type FormState = {
  title: string;
  description: string;
  expiresAt: string;
  seeking: RequestSeeking;
  /** Null until chosen on a new form, so the default can follow the profile. */
  visibility: RequestVisibility | null;
};

function toFormState(
  defaultExpiry: string,
  values?: RequestWriteInput,
): FormState {
  return {
    title: values?.title ?? '',
    description: values?.description ?? '',
    expiresAt: values?.expires_at ?? defaultExpiry,
    seeking: values?.seeking ?? 'either',
    visibility: values?.visibility ?? null,
  };
}

function toInput(
  form: FormState,
  defaultVisibility: RequestVisibility,
): RequestWriteInput {
  return {
    title: form.title,
    description: form.description,
    expires_at: form.expiresAt,
    seeking: form.seeking,
    visibility: form.visibility ?? defaultVisibility,
  };
}

function isSameInput(a: RequestWriteInput, b: RequestWriteInput): boolean {
  const left = toRequestPayload(a);
  const right = toRequestPayload(b);

  return (
    left.title === right.title &&
    left.description === right.description &&
    left.expires_at === right.expires_at &&
    left.seeking === right.seeking &&
    left.visibility === right.visibility
  );
}

export function RequestForm({
  initialValues,
  onSubmit,
  pending,
  error,
  onClearError,
  submitLabel,
  onDirtyChange,
  submitDisabled: submitDisabledProp = false,
}: RequestFormProps) {
  // UTC, not the device's date: the server validates expiry against its own
  // (UTC) date, and isRequestExpired compares in UTC too.
  const [bounds] = useState(() => requestExpiryBounds(todayUtcCalendarDate()));
  const [initialState] = useState(() =>
    toFormState(bounds.defaultValue, initialValues),
  );
  const [form, setForm] = useState(initialState);
  const paddingBottom = useScrollBottomPadding();
  const profile = useProfileQuery();

  const noLocation = profile.data?.has_location === false;
  // A new form defaults to public, or circles once the profile shows no
  // location. An edit always carries its saved visibility.
  const defaultVisibility: RequestVisibility = noLocation
    ? 'circles'
    : 'public';
  const input = toInput(form, defaultVisibility);
  const initial = toInput(initialState, defaultVisibility);
  const dirty = !isSameInput(input, initial);

  const reportedDirty = useRef(false);
  useEffect(() => {
    if (dirty !== reportedDirty.current) {
      reportedDirty.current = dirty;
      onDirtyChange?.(dirty);
    }
  }, [dirty, onDirtyChange]);

  const update = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    if (error) {
      onClearError?.();
    }
    setForm((current) => ({ ...current, [field]: value }));
  };

  const validation = readValidationErrors(error, REQUEST_FIELDS);
  const generalMessage = buildGeneralMessage(error, validation);
  const submitDisabled =
    submitDisabledProp || pending || input.title.trim() === '';
  // Without a location, circles is the only choice; an edit saved as public
  // can still switch to it.
  const visibilityDisabled =
    pending || (noLocation && input.visibility === 'circles');

  return (
    <KeyboardAwareScrollView
      bottomOffset={spacing[16]}
      contentContainerStyle={[styles.content, { paddingBottom }]}
      keyboardShouldPersistTaps="handled"
      testID="request-form"
    >
      <View style={styles.section}>
        <FormTextField
          editable={!pending}
          error={validation.fields.title}
          field="title"
          hint="A short description of what you're looking for (max 100 characters)"
          label="What are you looking for?"
          maxLength={REQUEST_TITLE_MAX}
          onChangeText={(value) => update('title', value)}
          placeholder="e.g., Melon baller, Small scrap of drywall"
          style={pending && styles.dim}
          value={form.title}
        />
      </View>

      <View style={styles.section}>
        <FormTextField
          editable={!pending}
          error={validation.fields.description}
          field="description"
          hint="Any additional context or details (max 1000 characters)"
          label="More details (optional)"
          maxLength={REQUEST_DESCRIPTION_MAX}
          multiline
          onChangeText={(value) => update('description', value)}
          placeholder="e.g., I need to patch a 6-inch circular hole in my drywall and don't want to buy a whole sheet"
          style={[styles.multiline, pending && styles.dim]}
          value={form.description}
        />
        {form.description.length > DESCRIPTION_COUNTER_THRESHOLD ? (
          <Text style={styles.counter} testID="request-description-counter">
            {form.description.length}/{REQUEST_DESCRIPTION_MAX}
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>
          Do you want to borrow it or keep it?
        </Text>
        <DisableOverlay disabled={pending}>
          <SegmentedControl
            accessibilityLabel="Do you want to borrow it or keep it?"
            onChange={(value) => update('seeking', value)}
            options={SEEKING_OPTIONS}
            value={form.seeking}
          />
        </DisableOverlay>
        <FieldError field="seeking" message={validation.fields.seeking} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Who can see this?</Text>
        <DisableOverlay disabled={visibilityDisabled}>
          <SegmentedControl
            accessibilityLabel="Who can see this?"
            onChange={(value) => update('visibility', value)}
            options={VISIBILITY_OPTIONS}
            value={input.visibility}
          />
        </DisableOverlay>
        <Text style={styles.note}>
          <Text style={styles.noteStrong}>My circles:</Text> Only visible to
          members of your circles.{' '}
          <Text style={styles.noteStrong}>Public:</Text> Visible to all users on
          the platform.
        </Text>
        {noLocation ? (
          <Text style={styles.note} testID="request-location-hint">
            {REQUEST_PUBLIC_LOCATION_HINT}
          </Text>
        ) : null}
        <FieldError field="visibility" message={validation.fields.visibility} />
      </View>

      <View style={styles.section}>
        <DateField
          disabled={pending}
          error={validation.fields.expires_at}
          field="expires_at"
          label="Request expires on"
          maximumDate={bounds.max}
          minimumDate={bounds.min}
          onChange={(value) => update('expiresAt', value)}
          value={form.expiresAt}
        />
        <Text style={styles.note}>{REQUEST_EXPIRY_HELP}</Text>
      </View>

      <View style={styles.section}>
        {generalMessage ? (
          <Text style={styles.errorText} testID="request-form-error">
            {generalMessage}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: submitDisabled }}
          disabled={submitDisabled}
          onPress={() => {
            if (!submitDisabled) {
              onSubmit(input);
            }
          }}
          style={({ pressed }) => [
            styles.submitButton,
            (submitDisabled || pressed) && styles.disabled,
          ]}
          testID="request-submit"
        >
          <Text style={styles.submitLabel}>
            {pending ? 'Saving...' : submitLabel}
          </Text>
        </Pressable>
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing[8],
    paddingHorizontal: spacing[16],
    paddingTop: spacing[16],
  },
  counter: {
    color: colors.secondary,
    textAlign: 'right',
    ...typography.itemMeta,
  },
  dim: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.5,
  },
  errorText: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  note: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  noteStrong: {
    fontWeight: '600',
  },
  section: {
    gap: spacing[8],
    paddingTop: spacing[12],
  },
  sectionLabel: {
    color: colors.secondary,
    ...typography.label,
  },
  submitButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  submitLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
});
