import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import { isApiError } from '../lib/api';
import type { CircleDetail, CircleType } from '../lib/circles';
import {
  CIRCLE_DESCRIPTION_MAX_LENGTH,
  CIRCLE_NAME_MAX_LENGTH,
  type CirclePhotoChange,
  type CircleWriteInput,
} from '../lib/circleWrites';
import { readDeviceCoordinates } from '../lib/deviceLocation';
import { UPLOAD_ERROR_OVERRIDES } from '../lib/errorCopy';
import {
  ADDRESS_FIELD_LABELS,
  ADDRESS_FIELDS,
  type AddressField,
  type AddressInput,
} from '../lib/location';
import { buildGeneralMessage, readValidationErrors } from '../lib/validation';
import { colors, radii, spacing, typography } from '../theme';
import { CirclePhotoPicker } from './CirclePhotoPicker';
import { FieldError } from './FieldError';
import { FormTextField } from './FormTextField';
import { SelectList, type SelectListOption } from './SelectList';

const FORM_FIELDS = [
  'name',
  'description',
  'circle_type',
  'location_method',
  'latitude',
  'longitude',
  'image',
  ...ADDRESS_FIELDS,
] as const;

type FormField = (typeof FORM_FIELDS)[number];

const DESCRIPTION_COUNTER_THRESHOLD = 450;

type LocationChoice = 'keep' | 'device' | 'address';

const EMPTY_ADDRESS: AddressInput = {
  street: '',
  city: '',
  state: '',
  zip_code: '',
  country: '',
};

const ADDRESS_INPUT_PROPS: Record<AddressField, TextInputProps> = {
  street: { autoComplete: 'street-address' },
  city: { autoComplete: 'postal-address-locality' },
  state: { autoComplete: 'postal-address-region' },
  zip_code: { autoComplete: 'postal-code' },
  country: { autoComplete: 'country' },
};

const DEVICE_ERRORS = {
  denied:
    "Meutch doesn't have permission to use your location. Allow it in your device settings, or enter an address.",
  unavailable:
    "We couldn't get your current location. Check that location services are on, or enter an address.",
};

const REGIONAL_TYPE_HINT = 'Regional circles stay open.';

const TYPE_OPTIONS: { value: CircleType; label: string; hint: string }[] = [
  { value: 'open', label: 'Open', hint: 'Anyone can find it and join.' },
  {
    value: 'closed',
    label: 'Closed',
    hint: 'Anyone can find it, and an admin approves each new member.',
  },
  {
    value: 'secret',
    label: 'Secret',
    hint: "Hidden from search. Joining needs the circle's ID and an admin's approval.",
  },
];

function describeSavedLocation(
  circle: CircleDetail | undefined,
): string | null {
  if (!circle || circle.has_location === null) return null;

  return circle.has_location
    ? 'This circle has a location.'
    : 'No location set yet. A location helps members nearby find this circle.';
}

type Values = {
  name: string;
  description: string;
  circleType: CircleType;
};

function valuesOf(circle: CircleDetail | undefined): Values {
  return {
    name: circle?.name ?? '',
    description: circle?.description ?? '',
    circleType: circle?.circle_type ?? 'open',
  };
}

export type CircleFormProps = {
  /** The circle being edited; omit to create one. */
  circle?: CircleDetail;
  pending: boolean;
  error: unknown;
  /** Shown above the save button, e.g. after a partial save. */
  notice?: string | null;
  submitLabel: string;
  onClearError: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSubmit: (input: CircleWriteInput) => void;
};

export function CircleForm({
  circle,
  pending,
  error,
  notice,
  submitLabel,
  onClearError,
  onDirtyChange,
  onSubmit,
}: CircleFormProps) {
  const bottomPadding = useScrollBottomPadding();
  const [loaded, setLoaded] = useState(() => valuesOf(circle));
  const [prevCircle, setPrevCircle] = useState(circle);
  const [name, setName] = useState(loaded.name);
  const [description, setDescription] = useState(loaded.description);
  const [circleType, setCircleType] = useState<CircleType>(loaded.circleType);
  const [photo, setPhoto] = useState<CirclePhotoChange | null>(null);
  const [locationChoice, setLocationChoice] = useState<LocationChoice>('keep');
  const [address, setAddress] = useState<AddressInput>(EMPTY_ADDRESS);
  const [nameError, setNameError] = useState<string | null>(null);
  const [missing, setMissing] = useState<AddressField[]>([]);
  const [locating, setLocating] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const isDirty =
    name.trim() !== loaded.name ||
    description.trim() !== loaded.description.trim() ||
    circleType !== loaded.circleType ||
    photo !== null ||
    locationChoice !== 'keep';

  // A saved edit (e.g. one whose address failed) becomes the new baseline
  // (React's adjust-state-in-render pattern).
  if (circle !== prevCircle) {
    setPrevCircle(circle);
    const next = valuesOf(circle);
    setLoaded(next);
    setPhoto(null);

    if (!isDirty) {
      setName(next.name);
      setDescription(next.description);
      setCircleType(next.circleType);
    }
  }

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const clearErrors = () => {
    setNameError(null);
    setDeviceError(null);
    onClearError();
  };

  const busy = pending || locating;
  const isRegional = circle?.is_regional === true;
  const typeOptions: SelectListOption<CircleType>[] = TYPE_OPTIONS.map(
    (option) =>
      isRegional && option.value !== 'open'
        ? { ...option, disabled: true, hint: REGIONAL_TYPE_HINT }
        : option,
  );
  const locationOptions: SelectListOption<LocationChoice>[] = [
    {
      value: 'keep',
      label:
        circle === undefined
          ? 'Skip for now'
          : circle.has_location
            ? 'Keep the current location'
            : 'Leave without a location',
      hint: circle === undefined ? 'Admins can add one later.' : undefined,
    },
    { value: 'device', label: 'Use my current location' },
    { value: 'address', label: 'Enter an address' },
  ];

  const validation = readValidationErrors(error, FORM_FIELDS);
  const conflict =
    isApiError(error) && error.code === 'CONFLICT' ? error.message : null;
  const generalMessage = conflict
    ? null
    : buildGeneralMessage(
        error,
        validation,
        photo?.kind === 'new' ? UPLOAD_ERROR_OVERRIDES : undefined,
      );
  const locationError =
    validation.fields.location_method ??
    validation.fields.latitude ??
    validation.fields.longitude ??
    deviceError;

  const handleSave = async () => {
    const trimmedName = name.trim();

    clearErrors();
    const blankAddress =
      locationChoice === 'address'
        ? ADDRESS_FIELDS.filter((field) => address[field].trim() === '')
        : [];
    setMissing(blankAddress);

    if (trimmedName === '') {
      setNameError('Enter a name for the circle');
    }
    if (trimmedName === '' || blankAddress.length > 0) return;

    const base = {
      name: trimmedName,
      description,
      circle_type: circleType,
      photo,
    };

    if (locationChoice === 'device') {
      setLocating(true);
      const located = await readDeviceCoordinates();
      setLocating(false);

      if (located.kind !== 'located') {
        setDeviceError(DEVICE_ERRORS[located.kind]);
        return;
      }

      onSubmit({
        ...base,
        location: { method: 'coordinates', ...located.coordinates },
      });
      return;
    }

    onSubmit({
      ...base,
      location:
        locationChoice === 'address'
          ? { method: 'address', ...address }
          : { method: 'skip' },
    });
  };

  const savedLocation = describeSavedLocation(circle);
  const saveDisabled = busy || (circle !== undefined && !isDirty);

  return (
    <KeyboardAwareScrollView
      bottomOffset={spacing[16]}
      contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
      keyboardShouldPersistTaps="handled"
      testID="circle-form-scroll"
    >
      <CirclePhotoPicker
        change={photo}
        disabled={busy}
        onChange={(change) => {
          clearErrors();
          setPhoto(change);
        }}
        savedUrl={circle?.image_url ?? null}
      />
      <FieldError field="image" message={validation.fields.image} />

      <FormTextField
        editable={!busy}
        error={nameError ?? conflict ?? validation.fields.name}
        field="name"
        label="Name"
        maxLength={CIRCLE_NAME_MAX_LENGTH}
        onChangeText={(value) => {
          clearErrors();
          setName(value);
        }}
        value={name}
      />

      <FormTextField
        editable={!busy}
        error={validation.fields.description}
        field="description"
        hint={
          description.length > DESCRIPTION_COUNTER_THRESHOLD
            ? `${description.length}/${CIRCLE_DESCRIPTION_MAX_LENGTH}`
            : undefined
        }
        label="Description"
        maxLength={CIRCLE_DESCRIPTION_MAX_LENGTH}
        multiline
        onChangeText={(value) => {
          clearErrors();
          setDescription(value);
        }}
        placeholder="What is this circle for?"
        style={styles.multiline}
        value={description}
      />

      <View style={styles.group}>
        <Text style={styles.label}>Who can join</Text>
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <SelectList
            accessibilityLabel="Who can join"
            onChange={([value]) => {
              if (value) {
                clearErrors();
                setCircleType(value);
              }
            }}
            options={typeOptions}
            value={[circleType]}
          />
        </View>
        <FieldError
          field="circle_type"
          message={validation.fields.circle_type}
        />
      </View>

      <View style={styles.group}>
        <Text style={styles.label}>Location</Text>
        {savedLocation ? (
          <Text style={styles.note} testID="circle-saved-location">
            {savedLocation}
          </Text>
        ) : null}
        <Text style={styles.note}>
          Members only see roughly how far away the circle is.
        </Text>
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <SelectList
            accessibilityLabel="Location"
            onChange={([value]) => {
              if (value) {
                clearErrors();
                setMissing([]);
                setLocationChoice(value);
              }
            }}
            options={locationOptions}
            value={[locationChoice]}
          />
        </View>

        {locationChoice === 'address' ? (
          <View style={styles.address}>
            <Text style={styles.note}>
              {
                "Meutch uses the address once to find the circle's point on the map and doesn't keep it."
              }
            </Text>
            {ADDRESS_FIELDS.map((field) => (
              <FormTextField
                {...ADDRESS_INPUT_PROPS[field]}
                editable={!busy}
                error={
                  missing.includes(field)
                    ? `Enter the ${ADDRESS_FIELD_LABELS[field].toLowerCase()}`
                    : validation.fields[field as FormField]
                }
                field={field}
                key={field}
                label={ADDRESS_FIELD_LABELS[field]}
                onChangeText={(value) => {
                  clearErrors();
                  setMissing((current) => current.filter((f) => f !== field));
                  setAddress((current) => ({ ...current, [field]: value }));
                }}
                value={address[field]}
              />
            ))}
          </View>
        ) : null}
        <FieldError field="location" message={locationError ?? undefined} />
      </View>

      {generalMessage ? (
        <Text style={styles.errorText} testID="circle-form-error">
          {generalMessage}
        </Text>
      ) : null}
      {notice ? (
        <Text style={styles.notice} testID="circle-form-notice">
          {notice}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: saveDisabled, busy }}
        disabled={saveDisabled}
        onPress={() => {
          void handleSave();
        }}
        style={({ pressed }) => [
          styles.saveButton,
          (saveDisabled || pressed) && styles.disabled,
        ]}
        testID="circle-form-submit"
      >
        <Text style={styles.saveLabel}>
          {locating
            ? 'Finding your location...'
            : pending
              ? 'Saving...'
              : submitLabel}
        </Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  address: {
    gap: spacing[12],
    paddingTop: spacing[8],
  },
  content: {
    gap: spacing[16],
    paddingHorizontal: spacing[16],
    paddingTop: spacing[16],
  },
  disabled: {
    opacity: 0.5,
  },
  errorText: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  group: {
    gap: spacing[4],
  },
  label: {
    color: colors.secondary,
    ...typography.label,
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  note: {
    color: colors.secondary,
    ...typography.meta,
  },
  notice: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  saveLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
});
