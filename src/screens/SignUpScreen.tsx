import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { FieldError } from '../components/FieldError';
import { FormTextField } from '../components/FormTextField';
import { Icon } from '../components/Icon';
import {
  emptyAddress,
  LocationMethodFields,
  type LocationFieldErrors,
  type LocationFieldsValue,
  type LocationMethod,
} from '../components/LocationMethodFields';
import { buildWebUrl } from '../config/env';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import { RECOVERY_ERROR_OVERRIDES } from '../lib/accountRecovery';
import { describeError } from '../lib/errorCopy';
import { ADDRESS_FIELDS } from '../lib/location';
import { openExternalUrl } from '../lib/openExternalUrl';
import {
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  readRegistrationEmailStatus,
  type RegistrationLocation,
  type RegistrationResult,
} from '../lib/registration';
import { buildGeneralMessage, readValidationErrors } from '../lib/validation';
import { useRegisterMutation } from '../query/useRegisterMutation';
import { useResendConfirmationMutation } from '../query/useResendConfirmationMutation';
import { colors, radii, shadows, spacing, typography } from '../theme';

const LOCATION_METHODS: readonly LocationMethod[] = [
  'coordinates',
  'address',
  'skip',
];

const DEFAULT_COUNTRY = 'USA';

// The web sign-up form's `age_confirm` label and error, word for word.
export const AGE_CONFIRM_LABEL = 'I confirm I am at least 13 years old';
const AGE_CONFIRM_REQUIRED = 'You must be at least 13 years old to use Meutch.';

const TERMS_PATH = '/terms';

const PERSON_FIELDS = [
  'first_name',
  'last_name',
  'email',
  'password',
  'age_confirm',
] as const;

const LOCATION_FIELDS = [
  ...ADDRESS_FIELDS,
  'latitude',
  'longitude',
  'location_method',
] as const;

const SERVER_FIELDS = [...PERSON_FIELDS, ...LOCATION_FIELDS] as const;

type ServerField = (typeof SERVER_FIELDS)[number];

type ClientErrors = Partial<Record<ServerField, string>>;

const INITIAL_LOCATION: LocationFieldsValue = {
  location_method: 'coordinates',
  latitude: null,
  longitude: null,
};

const CLIENT_ERROR_SUMMARY = 'Check the highlighted fields above.';
const UNLOCATED_ERROR =
  'Use your current location, or choose another option above.';

export const LOCATION_LATER_HINTS = {
  skip: "You haven't set a location yet. Add one any time from Profile so items can show how far away they are.",
  geocodingFailed:
    "We couldn't find that address on the map, so your account has no location yet. You can set one any time from Profile.",
};

function toRegistrationLocation(
  value: LocationFieldsValue,
): RegistrationLocation | null {
  if (value.location_method === 'coordinates') {
    return value.latitude === null || value.longitude === null
      ? null
      : {
          location_method: 'coordinates',
          latitude: value.latitude,
          longitude: value.longitude,
        };
  }

  return value;
}

function isLocationDirty(value: LocationFieldsValue): boolean {
  if (value.location_method === 'coordinates') {
    return value.latitude !== null;
  }

  if (value.location_method === 'skip') {
    return true;
  }

  const initial = emptyAddress(DEFAULT_COUNTRY);

  return ADDRESS_FIELDS.some(
    (field) => value[field].trim() !== initial[field].trim(),
  );
}

type CheckEmailProps = {
  result: RegistrationResult;
  onSignIn: () => void;
};

function ResendConfirmation({
  email,
  tone,
}: {
  email: string;
  tone: 'neutral' | 'warning';
}) {
  const resend = useResendConfirmationMutation();
  const textStyle = tone === 'warning' ? styles.errorMessage : styles.copy;

  return (
    <>
      {resend.isSuccess ? (
        <Text style={textStyle} testID="sign-up-resend-sent">
          {resend.data.message}
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: resend.isPending }}
          disabled={resend.isPending}
          onPress={() => resend.mutate(email)}
          style={({ pressed }) => [
            tone === 'warning' ? styles.warningButton : styles.secondaryButton,
            (resend.isPending || pressed) && styles.pressed,
          ]}
        >
          <Text
            style={
              tone === 'warning'
                ? styles.warningButtonText
                : styles.secondaryButtonText
            }
          >
            {resend.isPending ? 'Sending...' : 'Resend confirmation email'}
          </Text>
        </Pressable>
      )}
      {resend.isError ? (
        <Text style={styles.errorMessage} testID="sign-up-resend-error">
          {describeError(resend.error, RECOVERY_ERROR_OVERRIDES).message}
        </Text>
      ) : null}
    </>
  );
}

function CheckEmail({ result, onSignIn }: CheckEmailProps) {
  const { email } = result.user;
  const locationHint = result.geocoding_failed
    ? LOCATION_LATER_HINTS.geocodingFailed
    : result.location_method === 'skip'
      ? LOCATION_LATER_HINTS.skip
      : null;

  return (
    <View style={styles.card} testID="sign-up-check-email">
      <Text style={styles.title}>Check your email</Text>
      <Text style={styles.copy}>
        {result.email_confirmation_sent
          ? 'We sent a confirmation link to '
          : "Your account is ready, but we couldn't send the confirmation email to "}
        <Text style={styles.strong}>{email}</Text>
        {result.email_confirmation_sent ? '.' : '. Try sending it again below.'}
      </Text>
      <Text style={styles.copy}>
        The link opens the Meutch website in your browser. Once your email is
        confirmed, come back here to sign in.
      </Text>
      {locationHint ? (
        <View style={styles.noteCard} testID="sign-up-location-hint">
          <Icon color={colors.secondary} name="location" />
          <Text style={styles.noteText}>{locationHint}</Text>
        </View>
      ) : null}
      <ResendConfirmation email={email} tone="neutral" />
      <Pressable
        accessibilityRole="button"
        onPress={onSignIn}
        style={({ pressed }) => [
          styles.primaryButton,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.primaryButtonText}>Go to sign in</Text>
      </Pressable>
    </View>
  );
}

export function SignUpScreen() {
  const router = useRouter();
  const guard = useDiscardGuard();
  const paddingBottom = useScrollBottomPadding();
  const register = useRegisterMutation();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [location, setLocation] =
    useState<LocationFieldsValue>(INITIAL_LOCATION);
  const [clientErrors, setClientErrors] = useState<ClientErrors>({});

  const { data, error, isPending, isSuccess, variables } = register;
  const dirty =
    !isSuccess &&
    (firstName.trim() !== '' ||
      lastName.trim() !== '' ||
      email.trim() !== '' ||
      password !== '' ||
      ageConfirmed ||
      isLocationDirty(location));
  const { onDirtyChange } = guard;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const clearErrors = (field?: ServerField) => {
    if (field) {
      setClientErrors((current) => {
        if (!(field in current)) {
          return current;
        }

        const { [field]: _removed, ...rest } = current;

        return rest;
      });
    }

    if (error) {
      register.reset();
    }
  };

  const update =
    (setter: (value: string) => void, field: ServerField) =>
    (value: string) => {
      clearErrors(field);
      setter(value);
    };

  const handleLocationChange = (next: LocationFieldsValue) => {
    const previous = location;

    // A new method clears every location error; an address edit clears only
    // the fields that changed.
    setClientErrors((current) => {
      const rest = { ...current };

      for (const field of LOCATION_FIELDS) {
        const unchanged =
          next.location_method === 'address' &&
          previous.location_method === 'address' &&
          field in next &&
          next[field as keyof typeof next] ===
            previous[field as keyof typeof previous];

        if (!unchanged) {
          delete rest[field];
        }
      }

      return rest;
    });

    if (error) {
      register.reset();
    }

    setLocation(next);
  };

  const handleSubmit = () => {
    const errors: ClientErrors = {};

    if (firstName.trim() === '') errors.first_name = 'Enter your first name';
    if (lastName.trim() === '') errors.last_name = 'Enter your last name';
    if (email.trim() === '') errors.email = 'Enter your email';
    if (password === '') {
      errors.password = 'Choose a password';
    } else if (password.length < PASSWORD_MIN_LENGTH) {
      errors.password = `Use at least ${PASSWORD_MIN_LENGTH} characters`;
    }
    if (!ageConfirmed) errors.age_confirm = AGE_CONFIRM_REQUIRED;

    if (location.location_method === 'address') {
      for (const field of ADDRESS_FIELDS) {
        if (location[field].trim() === '') errors[field] = 'Required';
      }
    }

    const registrationLocation = toRegistrationLocation(location);

    if (!registrationLocation) {
      errors.latitude = UNLOCATED_ERROR;
    }

    register.reset();
    setClientErrors(errors);

    if (Object.keys(errors).length > 0 || !registrationLocation) {
      return;
    }

    register.mutate({
      email,
      first_name: firstName,
      last_name: lastName,
      password,
      age_confirm: true,
      ...registrationLocation,
    });
  };

  const submittedEmail = variables?.email.trim() ?? email.trim();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/sign-in');
    }
  };

  const goToSignIn = (prefill: string) => {
    guard.allowLeave();
    router.dismissTo({
      pathname: '/sign-in',
      params: prefill ? { email: prefill } : {},
    });
  };

  const emailStatus = readRegistrationEmailStatus(error);
  const validation = readValidationErrors(error, SERVER_FIELDS);
  const generalMessage = emailStatus
    ? null
    : buildGeneralMessage(error, validation, RECOVERY_ERROR_OVERRIDES);
  const generalTitle = generalMessage
    ? describeError(error, RECOVERY_ERROR_OVERRIDES).title
    : null;
  const hasClientErrors = Object.keys(clientErrors).length > 0;

  const fieldError = (field: ServerField): string | undefined =>
    clientErrors[field] ?? validation.fields[field];

  const locationErrors: LocationFieldErrors = Object.fromEntries(
    LOCATION_FIELDS.map((field) => [field, fieldError(field)]),
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <KeyboardAwareScrollView
        bottomOffset={spacing[16]}
        contentContainerStyle={[styles.content, { paddingBottom }]}
        keyboardShouldPersistTaps="handled"
        testID="sign-up-scroll"
      >
        {isSuccess ? (
          <CheckEmail
            onSignIn={() => goToSignIn(data.user.email)}
            result={data}
          />
        ) : (
          <>
            <View style={styles.hero}>
              <Text style={styles.eyebrow}>Meutch</Text>
              <Text style={styles.title}>Create your account</Text>
              <Text style={styles.copy}>
                Join to borrow, lend, and give things away with people near you.
              </Text>
            </View>

            <View style={styles.card}>
              <FormTextField
                autoComplete="given-name"
                editable={!isPending}
                error={fieldError('first_name')}
                field="first_name"
                label="First name"
                maxLength={NAME_MAX_LENGTH}
                onChangeText={update(setFirstName, 'first_name')}
                textContentType="givenName"
                value={firstName}
              />
              <FormTextField
                autoComplete="family-name"
                editable={!isPending}
                error={fieldError('last_name')}
                field="last_name"
                label="Last name"
                maxLength={NAME_MAX_LENGTH}
                onChangeText={update(setLastName, 'last_name')}
                textContentType="familyName"
                value={lastName}
              />
              <FormTextField
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                editable={!isPending}
                error={fieldError('email')}
                field="email"
                keyboardType="email-address"
                label="Email"
                onChangeText={update(setEmail, 'email')}
                textContentType="emailAddress"
                value={email}
              />
              <FormTextField
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                editable={!isPending}
                error={fieldError('password')}
                field="password"
                hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
                label="Password"
                maxLength={PASSWORD_MAX_LENGTH}
                onChangeText={update(setPassword, 'password')}
                secureTextEntry={!showPassword}
                textContentType="newPassword"
                value={password}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowPassword((current) => !current)}
                style={styles.inlineLink}
              >
                <Text style={styles.linkText}>
                  {showPassword ? 'Hide password' : 'Show password'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardLabel}>Your location</Text>
              <Text style={styles.note}>
                Meutch uses your location to show how far away items are. Other
                members only ever see approximate distances.
              </Text>
              <LocationMethodFields
                defaultCountry={DEFAULT_COUNTRY}
                disabled={isPending}
                errors={locationErrors}
                methods={LOCATION_METHODS}
                onChange={handleLocationChange}
                value={location}
              />
            </View>

            <View style={styles.card}>
              <Pressable
                accessibilityLabel={AGE_CONFIRM_LABEL}
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: ageConfirmed,
                  disabled: isPending,
                }}
                disabled={isPending}
                onPress={() => {
                  clearErrors('age_confirm');
                  setAgeConfirmed((current) => !current);
                }}
                style={styles.checkboxRow}
                testID="sign-up-age-confirm"
              >
                <View
                  style={[
                    styles.checkbox,
                    ageConfirmed && styles.checkboxChecked,
                    fieldError('age_confirm') ? styles.checkboxError : null,
                  ]}
                >
                  {ageConfirmed ? (
                    <Icon color={colors.onPrimaryText} name="check" size={12} />
                  ) : null}
                </View>
                <Text style={styles.checkboxLabel}>{AGE_CONFIRM_LABEL}</Text>
              </Pressable>
              <FieldError
                field="age_confirm"
                message={fieldError('age_confirm')}
              />
              <Pressable
                accessibilityRole="link"
                onPress={() => openExternalUrl(buildWebUrl(TERMS_PATH))}
                style={styles.termsLink}
              >
                <Text style={styles.note}>
                  Read our{' '}
                  <Text style={styles.linkInline}>Terms and conditions</Text>
                </Text>
              </Pressable>
            </View>

            {emailStatus === 'unconfirmed' ? (
              <View style={styles.errorCard} testID="sign-up-unconfirmed">
                <Text style={styles.errorLabel}>You already signed up</Text>
                <Text style={styles.errorMessage}>
                  An account with this email is waiting to be confirmed. Check
                  your inbox for the confirmation link, or we can send another
                  one.
                </Text>
                <ResendConfirmation email={submittedEmail} tone="warning" />
              </View>
            ) : null}

            {emailStatus === 'confirmed' ? (
              <View style={styles.errorCard} testID="sign-up-existing">
                <Text style={styles.errorLabel}>
                  You already have an account
                </Text>
                <Text style={styles.errorMessage}>
                  An account with this email already exists. Sign in instead, or
                  reset your password if you&apos;ve forgotten it.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => goToSignIn(submittedEmail)}
                  style={({ pressed }) => [
                    styles.warningButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.warningButtonText}>Sign in</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: '/forgot-password',
                      params: { email: submittedEmail },
                    })
                  }
                  style={styles.linkButton}
                >
                  <Text style={styles.linkText}>Forgot password?</Text>
                </Pressable>
              </View>
            ) : null}

            {generalMessage ? (
              <View style={styles.errorCard} testID="sign-up-error">
                <Text style={styles.errorLabel}>{generalTitle}</Text>
                <Text style={styles.errorMessage}>{generalMessage}</Text>
              </View>
            ) : null}

            {hasClientErrors ? (
              <Text style={styles.errorMessage} testID="sign-up-client-error">
                {CLIENT_ERROR_SUMMARY}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isPending }}
              disabled={isPending}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.primaryButton,
                (isPending || pressed) && styles.pressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {isPending ? 'Creating account...' : 'Create account'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={goBack}
              style={styles.linkButton}
            >
              <Text style={styles.linkText}>
                Already have an account? Sign in
              </Text>
            </Pressable>
          </>
        )}
      </KeyboardAwareScrollView>

      <ConfirmDialog
        {...guard.dialog}
        confirmLabel="Discard"
        destructive
        message="Your sign-up details haven't been sent."
        title="Discard sign up?"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[12],
    padding: spacing[18],
    ...shadows.card,
  },
  cardLabel: {
    color: colors.primaryDark,
    ...typography.label,
  },
  checkbox: {
    alignItems: 'center',
    borderColor: colors.secondary,
    borderRadius: radii.sm,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  checkboxChecked: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  checkboxError: {
    borderColor: colors.warning,
  },
  checkboxLabel: {
    color: colors.text,
    flex: 1,
    ...typography.body,
  },
  checkboxRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[12],
    paddingVertical: spacing[4],
  },
  content: {
    gap: spacing[18],
    paddingHorizontal: spacing[20],
    paddingTop: spacing[24],
  },
  copy: {
    color: colors.secondary,
    ...typography.body,
  },
  errorCard: {
    backgroundColor: colors.errorSurface,
    borderColor: colors.warning,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[8],
    padding: spacing[18],
  },
  errorLabel: {
    color: colors.errorLabel,
    ...typography.label,
  },
  errorMessage: {
    color: colors.errorText,
    ...typography.meta,
  },
  eyebrow: {
    color: colors.primaryDark,
    ...typography.eyebrow,
  },
  hero: {
    backgroundColor: colors.heroBackground,
    borderColor: colors.primary,
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: spacing[12],
    padding: spacing[24],
  },
  inlineLink: {
    alignSelf: 'flex-start',
    paddingVertical: spacing[4],
  },
  linkButton: {
    alignItems: 'center',
    paddingVertical: spacing[8],
  },
  linkInline: {
    color: colors.primaryDark,
    textDecorationLine: 'underline',
  },
  linkText: {
    color: colors.primaryDark,
    ...typography.label,
  },
  note: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  noteCard: {
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[8],
    padding: spacing[14],
  },
  noteText: {
    color: colors.text,
    flex: 1,
    ...typography.meta,
  },
  pressed: {
    opacity: 0.7,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[14],
  },
  primaryButtonText: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: colors.primaryDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  secondaryButtonText: {
    color: colors.primaryDark,
    ...typography.label,
  },
  strong: {
    color: colors.text,
    fontWeight: '600',
  },
  termsLink: {
    alignSelf: 'flex-start',
    paddingVertical: spacing[4],
  },
  title: {
    color: colors.text,
    ...typography.title,
  },
  warningButton: {
    alignItems: 'center',
    borderColor: colors.warning,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  warningButtonText: {
    color: colors.errorLabel,
    ...typography.label,
  },
});
