import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { useState } from 'react';

import { ApiError } from '../../lib/api';
import { readFieldError } from '../../lib/errorCopy';
import { ADDRESS_FIELDS } from '../../lib/location';
import {
  LocationMethodFields,
  emptyAddress,
  type LocationFieldErrors,
  type LocationFieldsValue,
  type LocationMethod,
} from '../LocationMethodFields';

const ALL_METHODS: readonly LocationMethod[] = [
  'coordinates',
  'address',
  'skip',
];

const ADDRESS = {
  street: '1 Example Street',
  city: 'Springfield',
  state: 'Example State',
  zip_code: '00000',
  country: 'USA',
};

type HarnessProps = {
  initial: LocationFieldsValue;
  onChange: jest.Mock;
  methods?: readonly LocationMethod[];
  errors?: LocationFieldErrors;
};

function Harness({ initial, onChange, methods, errors }: HarnessProps) {
  const [value, setValue] = useState(initial);

  return (
    <LocationMethodFields
      defaultCountry="USA"
      errors={errors}
      methods={methods}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
      value={value}
    />
  );
}

function renderFields(props: Partial<HarnessProps> = {}) {
  const onChange = props.onChange ?? jest.fn();

  render(
    <Harness
      initial={props.initial ?? { location_method: 'skip' }}
      methods={'methods' in props ? props.methods : ALL_METHODS}
      onChange={onChange}
      errors={props.errors}
    />,
  );

  return onChange;
}

function lastValue(onChange: jest.Mock): unknown {
  return onChange.mock.calls.at(-1)?.[0];
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('<LocationMethodFields />', () => {
  test('offers each method and reports the chosen one', () => {
    const onChange = renderFields();

    expect(screen.getByTestId('location-skip-note')).toBeOnTheScreen();
    expect(screen.queryByTestId('field-street')).not.toBeOnTheScreen();
    // Short labels, so all three fit on one line in the sign-up card on a
    // 390px-wide screen ("Current location" wrapped).
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    for (const label of ['Locate me', 'Address', 'Skip']) {
      expect(screen.getByRole('tab', { name: label })).toBeOnTheScreen();
    }

    fireEvent.press(screen.getByRole('tab', { name: 'Locate me' }));

    expect(lastValue(onChange)).toEqual({
      location_method: 'coordinates',
      latitude: null,
      longitude: null,
    });
    expect(
      screen.getByRole('button', { name: 'Use my current location' }),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByRole('tab', { name: 'Address' }));

    expect(lastValue(onChange)).toEqual({
      location_method: 'address',
      ...emptyAddress('USA'),
    });
    expect(screen.getByTestId('field-country').props.value).toBe('USA');

    fireEvent.press(screen.getByRole('tab', { name: 'Skip' }));

    expect(lastValue(onChange)).toEqual({ location_method: 'skip' });
    expect(screen.queryByTestId('field-street')).not.toBeOnTheScreen();
  });

  test('reports the typed address and keeps it across method changes', () => {
    const onChange = renderFields({
      initial: { location_method: 'address', ...emptyAddress('USA') },
    });

    for (const field of ADDRESS_FIELDS) {
      fireEvent.changeText(
        screen.getByTestId(`field-${field}`),
        ADDRESS[field],
      );
    }

    expect(lastValue(onChange)).toEqual({
      location_method: 'address',
      ...ADDRESS,
    });

    fireEvent.press(screen.getByRole('tab', { name: 'Skip' }));
    fireEvent.press(screen.getByRole('tab', { name: 'Address' }));

    expect(lastValue(onChange)).toEqual({
      location_method: 'address',
      ...ADDRESS,
    });
    expect(screen.getByTestId('field-street').props.value).toBe(ADDRESS.street);
  });

  test('fills the coordinates from the device without saving', async () => {
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 12.5, longitude: -45.25 },
    } as Location.LocationObject);
    const onChange = renderFields({
      initial: {
        location_method: 'coordinates',
        latitude: null,
        longitude: null,
      },
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Use my current location' }),
    );

    expect(
      await screen.findByTestId('location-device-located'),
    ).toBeOnTheScreen();
    expect(lastValue(onChange)).toEqual({
      location_method: 'coordinates',
      latitude: 12.5,
      longitude: -45.25,
    });

    fireEvent.press(screen.getByRole('tab', { name: 'Skip' }));
    fireEvent.press(screen.getByRole('tab', { name: 'Locate me' }));

    expect(lastValue(onChange)).toEqual({
      location_method: 'coordinates',
      latitude: 12.5,
      longitude: -45.25,
    });
  });

  test('explains a denied permission and reports no coordinates', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({
        granted: false,
      } as Location.LocationPermissionResponse);
    const onChange = renderFields({
      initial: {
        location_method: 'coordinates',
        latitude: null,
        longitude: null,
      },
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Use my current location' }),
    );

    expect(
      await screen.findByTestId('location-device-error'),
    ).toHaveTextContent(
      "Meutch doesn't have permission to use your location. Allow it in your device settings, or enter an address below.",
    );
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastValue(onChange)).toEqual({
      location_method: 'coordinates',
      latitude: null,
      longitude: null,
    });
    expect(screen.queryByTestId('location-device-located')).toBeNull();
  });

  test('explains when the device cannot be located', async () => {
    jest
      .mocked(Location.getCurrentPositionAsync)
      .mockRejectedValueOnce(new Error('Location services are off'));
    renderFields({
      initial: {
        location_method: 'coordinates',
        latitude: null,
        longitude: null,
      },
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Use my current location' }),
    );

    expect(
      await screen.findByTestId('location-device-error'),
    ).toHaveTextContent(
      "We couldn't get your current location. Check that location services are on, or enter an address below.",
    );
  });

  test('keeps the found point when updating the location fails', async () => {
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 12.5, longitude: -45.25 },
    } as Location.LocationObject);
    const onChange = renderFields({
      initial: {
        location_method: 'coordinates',
        latitude: null,
        longitude: null,
      },
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Use my current location' }),
    );
    expect(
      await screen.findByTestId('location-device-located'),
    ).toBeOnTheScreen();

    jest
      .mocked(Location.getCurrentPositionAsync)
      .mockRejectedValueOnce(new Error('Location services are off'));
    fireEvent.press(
      screen.getByRole('button', { name: 'Update my current location' }),
    );

    expect(
      await screen.findByTestId('location-device-error'),
    ).toHaveTextContent(
      "We couldn't get your current location. Check that location services are on, or enter an address below.",
    );
    expect(lastValue(onChange)).toEqual({
      location_method: 'coordinates',
      latitude: 12.5,
      longitude: -45.25,
    });
    expect(screen.getByTestId('location-device-located')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Update my current location' }),
    ).toBeOnTheScreen();
  });

  test('shows 422 field errors on the matching address fields', () => {
    const error = new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'Invalid input.',
      status: 422,
      details: {
        zip_code: ['Enter a valid postal code.'],
        city: 'City is required.',
      },
    });
    const errors = Object.fromEntries(
      ADDRESS_FIELDS.map((field) => [field, readFieldError(error, field)]),
    );

    renderFields({
      errors,
      initial: { location_method: 'address', ...ADDRESS },
    });

    expect(screen.getByTestId('field-error-zip_code')).toHaveTextContent(
      'Enter a valid postal code.',
    );
    expect(screen.getByTestId('field-error-city')).toHaveTextContent(
      'City is required.',
    );
    expect(screen.queryByTestId('field-error-street')).not.toBeOnTheScreen();
  });

  test('shows a coordinate error under the device button', () => {
    renderFields({
      errors: { latitude: 'Latitude is out of range.' },
      initial: {
        location_method: 'coordinates',
        latitude: 100,
        longitude: 0,
      },
    });

    expect(screen.getByTestId('field-error-latitude')).toHaveTextContent(
      'Latitude is out of range.',
    );
  });

  test('without methods, shows the device button and address together', () => {
    const onChange = renderFields({
      methods: undefined,
      initial: { location_method: 'address', ...emptyAddress() },
    });

    expect(screen.queryByRole('tab')).not.toBeOnTheScreen();
    expect(screen.queryByText('Skip')).not.toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Use my current location' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Or enter an address')).toBeOnTheScreen();

    fireEvent.changeText(screen.getByTestId('field-city'), 'Springfield');

    expect(lastValue(onChange)).toEqual({
      location_method: 'address',
      ...emptyAddress(),
      city: 'Springfield',
    });
  });
});
