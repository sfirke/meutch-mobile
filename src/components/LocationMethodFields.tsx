import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TextInputProps } from 'react-native';

import { readDeviceCoordinates } from '../lib/deviceLocation';
import {
  ADDRESS_FIELD_LABELS,
  ADDRESS_FIELDS,
  type AddressField,
  type AddressInput,
  type Coordinates,
} from '../lib/location';
import { colors, radii, spacing, typography } from '../theme';
import { FieldError } from './FieldError';
import { FormTextField } from './FormTextField';
import { SegmentedControl } from './SegmentedControl';

export type LocationMethod = 'coordinates' | 'address' | 'skip';

/**
 * The chosen location, keyed with the backend's field names. `latitude` and
 * `longitude` stay null until the device has been located.
 */
export type LocationFieldsValue =
  | {
      location_method: 'coordinates';
      latitude: number | null;
      longitude: number | null;
    }
  | ({ location_method: 'address' } & AddressInput)
  | { location_method: 'skip' };

export type LocationFieldName =
  AddressField | 'latitude' | 'longitude' | 'location_method';

export type LocationFieldErrors = Partial<
  Record<LocationFieldName, string | null | undefined>
>;

export const DEVICE_LOCATION_ERRORS = {
  denied:
    "Meutch doesn't have permission to use your location. Allow it in your device settings, or enter an address below.",
  unavailable:
    "We couldn't get your current location. Check that location services are on, or enter an address below.",
};

export const ADDRESS_HINT =
  "Meutch uses the address once to find your point on the map and doesn't keep it.";

const METHOD_LABELS: Record<LocationMethod, string> = {
  coordinates: 'Locate me',
  address: 'Address',
  skip: 'Skip',
};

const SKIP_NOTE =
  'Items will not show a distance until you set a location. You can add one later.';

const INPUT_PROPS: Record<AddressField, TextInputProps> = {
  street: {
    autoComplete: 'street-address',
    textContentType: 'fullStreetAddress',
  },
  city: {
    autoComplete: 'postal-address-locality',
    textContentType: 'addressCity',
  },
  state: {
    autoComplete: 'postal-address-region',
    textContentType: 'addressState',
  },
  zip_code: { autoComplete: 'postal-code', textContentType: 'postalCode' },
  country: { autoComplete: 'country', textContentType: 'countryName' },
};

export function emptyAddress(country = ''): AddressInput {
  return { street: '', city: '', state: '', zip_code: '', country };
}

function readAddress(value: LocationFieldsValue): AddressInput | null {
  if (value.location_method !== 'address') {
    return null;
  }

  const { street, city, state, zip_code: zipCode, country } = value;

  return { street, city, state, zip_code: zipCode, country };
}

export type DeviceLocationState = {
  locating: boolean;
  error: string | null;
  clearError: () => void;
  /** Resolves to the coordinates, or null after setting `error`. */
  locate: () => Promise<Coordinates | null>;
};

/** Device-location status, shareable with a parent that also needs it. */
export function useDeviceLocation(): DeviceLocationState {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = async () => {
    setError(null);
    setLocating(true);

    const located = await readDeviceCoordinates();

    setLocating(false);

    if (located.kind === 'located') {
      return located.coordinates;
    }

    setError(DEVICE_LOCATION_ERRORS[located.kind]);

    return null;
  };

  return { locating, error, clearError: () => setError(null), locate };
}

export type LocationMethodFieldsProps = {
  value: LocationFieldsValue;
  onChange: (value: LocationFieldsValue) => void;
  /**
   * Methods offered in a picker, in order. Omit to show the device button and
   * the address fields together with no picker (as on the Location screen).
   */
  methods?: readonly LocationMethod[];
  /** Per-field copy, e.g. "Required" or a 422 message. */
  errors?: LocationFieldErrors;
  disabled?: boolean;
  /** Shows the finding label while the parent saves device coordinates. */
  devicePending?: boolean;
  /** Pass a parent-owned `useDeviceLocation()` to read or clear its state. */
  device?: DeviceLocationState;
  /** Called when the device button is pressed, before locating. */
  onLocateStart?: () => void;
  /** Rendered under the device button and its error. */
  deviceFooter?: ReactNode;
  /** Country prefilled when the address is first shown from another method. */
  defaultCountry?: string;
};

export function LocationMethodFields({
  value,
  onChange,
  methods,
  errors = {},
  disabled = false,
  devicePending = false,
  device: parentDevice,
  onLocateStart,
  deviceFooter,
  defaultCountry = '',
}: LocationMethodFieldsProps) {
  const ownDevice = useDeviceLocation();
  const device = parentDevice ?? ownDevice;
  const [addressDraft, setAddressDraft] = useState<AddressInput>(
    () => readAddress(value) ?? emptyAddress(defaultCountry),
  );
  const [lastCoordinates, setLastCoordinates] = useState<Coordinates | null>(
    () =>
      value.location_method === 'coordinates' &&
      value.latitude !== null &&
      value.longitude !== null
        ? { latitude: value.latitude, longitude: value.longitude }
        : null,
  );

  const address = readAddress(value) ?? addressDraft;
  const picker = methods !== undefined;
  const method = value.location_method;
  const showDevice = !picker || method === 'coordinates';
  const showAddress = !picker || method === 'address';
  const busy = disabled || device.locating;
  const located =
    picker &&
    value.location_method === 'coordinates' &&
    value.latitude !== null &&
    value.longitude !== null;

  const choose = (next: LocationMethod) => {
    const current = readAddress(value);

    if (current) {
      setAddressDraft(current);
    }

    device.clearError();

    if (next === 'address') {
      onChange({ location_method: 'address', ...(current ?? addressDraft) });
    } else if (next === 'coordinates') {
      onChange({
        location_method: 'coordinates',
        latitude: lastCoordinates?.latitude ?? null,
        longitude: lastCoordinates?.longitude ?? null,
      });
    } else {
      onChange({ location_method: 'skip' });
    }
  };

  const handleUseDevice = async () => {
    onLocateStart?.();

    const coordinates = await device.locate();

    if (coordinates) {
      setLastCoordinates(coordinates);
      onChange({ location_method: 'coordinates', ...coordinates });
    } else if (picker) {
      // A failed re-locate keeps the point found earlier; the error still shows.
      onChange({
        location_method: 'coordinates',
        latitude: lastCoordinates?.latitude ?? null,
        longitude: lastCoordinates?.longitude ?? null,
      });
    }
  };

  const handleChange = (field: AddressField, text: string) => {
    const next = { ...address, [field]: text };

    setAddressDraft(next);
    onChange({ location_method: 'address', ...next });
  };

  const coordinateError =
    errors.latitude ?? errors.longitude ?? errors.location_method ?? undefined;

  return (
    <>
      {picker ? (
        <View style={styles.picker}>
          <View
            accessibilityState={busy ? { disabled: true } : undefined}
            pointerEvents={busy ? 'none' : 'auto'}
            style={busy ? styles.disabled : undefined}
            testID="location-method-picker"
          >
            <SegmentedControl
              accessibilityLabel="Location method"
              onChange={choose}
              options={methods.map((option) => ({
                value: option,
                label: METHOD_LABELS[option],
              }))}
              value={method}
            />
          </View>
          {method === 'skip' ? (
            <Text style={styles.note} testID="location-skip-note">
              {SKIP_NOTE}
            </Text>
          ) : null}
        </View>
      ) : null}

      {showDevice ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => {
              void handleUseDevice();
            }}
            style={({ pressed }) => [
              styles.button,
              (busy || pressed) && styles.disabled,
            ]}
          >
            <Text style={styles.buttonLabel}>
              {device.locating || devicePending
                ? 'Finding your location...'
                : located
                  ? 'Update my current location'
                  : 'Use my current location'}
            </Text>
          </Pressable>
          {located ? (
            <Text style={styles.note} testID="location-device-located">
              We found your current location.
            </Text>
          ) : null}
          {device.error ? (
            <Text style={styles.errorText} testID="location-device-error">
              {device.error}
            </Text>
          ) : null}
          {picker ? (
            <FieldError field="latitude" message={coordinateError} />
          ) : null}
          {deviceFooter}
        </>
      ) : null}

      {showAddress ? (
        <View style={styles.section}>
          {picker ? null : (
            <Text style={styles.sectionLabel}>Or enter an address</Text>
          )}
          <Text style={styles.note}>{ADDRESS_HINT}</Text>
          {ADDRESS_FIELDS.map((field) => (
            <FormTextField
              autoCorrect={false}
              {...INPUT_PROPS[field]}
              editable={picker ? !disabled : undefined}
              error={errors[field] ?? undefined}
              field={field}
              key={field}
              label={ADDRESS_FIELD_LABELS[field]}
              onChangeText={(text) => handleChange(field, text)}
              value={address[field]}
            />
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  buttonLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  disabled: {
    opacity: 0.5,
  },
  errorText: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  note: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  picker: {
    gap: spacing[8],
  },
  section: {
    gap: spacing[8],
    paddingTop: spacing[12],
  },
  sectionLabel: {
    color: colors.secondary,
    ...typography.label,
  },
});
