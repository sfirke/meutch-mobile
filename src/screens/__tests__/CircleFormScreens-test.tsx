import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { useLocalSearchParams } from 'expo-router';

import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { EditCircleScreen, NewCircleScreen } from '../CircleFormScreens';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
  dispatch: jest.fn(),
};

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ replace: mockReplace, back: mockBack }),
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: jest.fn(),
  useNavigation: () => mockNavigation,
}));

jest.mock('expo-router/react-navigation', () => ({
  usePreventRemove: jest.fn(),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const CIRCLE_ID = 'c1111111-1111-4111-8111-111111111111';

function circlePayload(overrides?: Record<string, unknown>) {
  return {
    id: CIRCLE_ID,
    name: 'Oak Street Tools',
    description: 'Neighborhood tool share.',
    circle_type: 'open',
    is_regional: false,
    regional_radius_miles: null,
    created_at: '2026-01-10T12:00:00+00:00',
    image_url: null,
    requires_join_approval: false,
    member_count: 3,
    is_member: true,
    is_admin: true,
    has_pending_join_request: false,
    pending_join_request_count: 0,
    has_location: true,
    can_view_members: true,
    is_last_member: false,
    pending_join_request: null,
    members: [],
    members_total: 0,
    members_page: 1,
    members_pages: 0,
    ...overrides,
  };
}

function mutationResponse(geocodingFailed = false) {
  return { circle: circlePayload(), geocoding_failed: geocodingFailed };
}

function findWrite(apiFetch: jest.Mock, method: string) {
  return apiFetch.mock.calls.find(
    ([, init]: [string, RequestInit?]) => init?.method === method,
  ) as [string, RequestInit] | undefined;
}

function submit() {
  fireEvent.press(screen.getByTestId('circle-form-submit'));
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('new circle screen', () => {
  function renderNew(routes?: Record<string, MockRoute>) {
    const apiFetch = mockApiFetch({
      'POST /circles': mutationResponse(),
      ...routes,
    });

    mockSession({ authenticatedApiFetch: apiFetch });
    renderWithProviders(<NewCircleScreen />);

    return apiFetch;
  }

  test('creates a circle and opens it', async () => {
    const apiFetch = renderNew();

    fireEvent.changeText(
      screen.getByTestId('field-name'),
      ' Oak Street Tools ',
    );
    fireEvent.changeText(screen.getByTestId('field-description'), 'Tools.');
    fireEvent.press(screen.getByTestId('select-closed'));
    expect(screen.getByText('Skip for now')).toBeOnTheScreen();
    submit();

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(`/circle/${CIRCLE_ID}`),
    );
    expect(getRequestBody(findWrite(apiFetch, 'POST')?.[1])).toEqual({
      name: 'Oak Street Tools',
      description: 'Tools.',
      circle_type: 'closed',
      location_method: 'skip',
    });
  });

  test('opens the circle with a notice when the address was not found', async () => {
    const apiFetch = renderNew({ 'POST /circles': mutationResponse(true) });

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Tools');
    fireEvent.press(screen.getByTestId('select-address'));
    fireEvent.changeText(screen.getByTestId('field-street'), '1 Oak St');
    fireEvent.changeText(screen.getByTestId('field-city'), 'Springfield');
    fireEvent.changeText(screen.getByTestId('field-state'), 'IL');
    fireEvent.changeText(screen.getByTestId('field-zip_code'), '62701');
    fireEvent.changeText(screen.getByTestId('field-country'), 'USA');
    submit();

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(
        `/circle/${CIRCLE_ID}?notice=geocoding-failed`,
      ),
    );
    expect(getRequestBody(findWrite(apiFetch, 'POST')?.[1])).toMatchObject({
      location_method: 'address',
      street: '1 Oak St',
      country: 'USA',
    });
  });

  test('a blank name blocks the submit', async () => {
    const apiFetch = renderNew();

    fireEvent.changeText(screen.getByTestId('field-name'), '   ');
    submit();

    expect(await screen.findByTestId('field-error-name')).toHaveTextContent(
      'Enter a name for the circle',
    );
    expect(findWrite(apiFetch, 'POST')).toBeUndefined();
  });

  test('flags missing address fields', async () => {
    const apiFetch = renderNew();

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Tools');
    fireEvent.press(screen.getByTestId('select-address'));
    fireEvent.changeText(screen.getByTestId('field-street'), '1 Oak St');
    submit();

    expect(await screen.findByTestId('field-error-city')).toHaveTextContent(
      'Enter the city',
    );
    expect(screen.queryByTestId('field-error-street')).toBeNull();
    expect(screen.getByTestId('field-error-country')).toBeOnTheScreen();
    expect(findWrite(apiFetch, 'POST')).toBeUndefined();
  });

  test('sends the device coordinates', async () => {
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 12.5, longitude: -45.25 },
    } as Location.LocationObject);
    const apiFetch = renderNew();

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Tools');
    fireEvent.press(screen.getByTestId('select-device'));
    submit();

    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(getRequestBody(findWrite(apiFetch, 'POST')?.[1])).toMatchObject({
      location_method: 'coordinates',
      latitude: 12.5,
      longitude: -45.25,
    });
  });

  test('explains a denied location permission without a request', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({
        granted: false,
      } as Location.LocationPermissionResponse);
    const apiFetch = renderNew();

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Tools');
    fireEvent.press(screen.getByTestId('select-device'));
    submit();

    expect(await screen.findByTestId('field-error-location')).toHaveTextContent(
      "Meutch doesn't have permission to use your location.",
      {
        exact: false,
      },
    );
    expect(findWrite(apiFetch, 'POST')).toBeUndefined();
  });

  test('shows 422 field errors', async () => {
    renderNew({
      'POST /circles': jsonResponse(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input.',
            details: { name: ['Too long.'], description: ['Way too long.'] },
          },
        },
        422,
      ),
    });

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Tools');
    submit();

    expect(await screen.findByTestId('field-error-name')).toHaveTextContent(
      'Too long.',
    );
    expect(screen.getByTestId('field-error-description')).toHaveTextContent(
      'Way too long.',
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('shows a name conflict under Name', async () => {
    renderNew({
      'POST /circles': jsonResponse(
        {
          error: {
            code: 'CONFLICT',
            message: 'A circle with this name already exists.',
          },
        },
        409,
      ),
    });

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Tools');
    submit();

    expect(await screen.findByTestId('field-error-name')).toHaveTextContent(
      'A circle with this name already exists.',
    );
    expect(screen.queryByTestId('circle-form-error')).toBeNull();
  });
});

describe('edit circle screen', () => {
  function renderEdit(
    circle: Record<string, unknown> = {},
    routes?: Record<string, MockRoute>,
  ) {
    const apiFetch = mockApiFetch({
      [`GET /circles/${CIRCLE_ID}`]: { circle: circlePayload(circle) },
      [`PATCH /circles/${CIRCLE_ID}`]: mutationResponse(),
      ...routes,
    });

    jest.mocked(useLocalSearchParams).mockReturnValue({ id: CIRCLE_ID });
    mockSession({ authenticatedApiFetch: apiFetch });
    renderWithProviders(<EditCircleScreen />);

    return apiFetch;
  }

  test('prefills, enables Save once dirty, and goes back after saving', async () => {
    const apiFetch = renderEdit();

    expect(await screen.findByTestId('field-name')).toHaveProp(
      'value',
      'Oak Street Tools',
    );
    expect(screen.getByTestId('field-description')).toHaveProp(
      'value',
      'Neighborhood tool share.',
    );
    expect(screen.getByTestId('circle-form-submit')).toBeDisabled();

    fireEvent.changeText(screen.getByTestId('field-name'), 'Oak Street Shed');
    expect(screen.getByTestId('circle-form-submit')).toBeEnabled();
    submit();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const [path, init] = findWrite(apiFetch, 'PATCH') ?? [];

    expect(path).toBe(`/circles/${CIRCLE_ID}`);
    expect(getRequestBody(init)).toEqual({
      name: 'Oak Street Shed',
      description: 'Neighborhood tool share.',
      circle_type: 'open',
      location_method: 'skip',
    });
  });

  test('stays with a notice when the address was not found', async () => {
    renderEdit({}, { [`PATCH /circles/${CIRCLE_ID}`]: mutationResponse(true) });

    fireEvent.press(await screen.findByTestId('select-address'));
    fireEvent.changeText(screen.getByTestId('field-street'), '1 Oak St');
    fireEvent.changeText(screen.getByTestId('field-city'), 'Springfield');
    fireEvent.changeText(screen.getByTestId('field-state'), 'IL');
    fireEvent.changeText(screen.getByTestId('field-zip_code'), '62701');
    fireEvent.changeText(screen.getByTestId('field-country'), 'USA');
    submit();

    expect(await screen.findByTestId('circle-form-notice')).toHaveTextContent(
      "couldn't find that address",
      { exact: false },
    );
    expect(mockBack).not.toHaveBeenCalled();
  });

  test("tells a non-admin they can't edit the circle", async () => {
    renderEdit({ is_admin: false });

    expect(
      await screen.findByText("You can't edit this circle"),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('circle-form-submit')).toBeNull();
  });

  test('keeps a regional circle open', async () => {
    renderEdit({ is_regional: true, regional_radius_miles: 10 });

    expect(await screen.findByTestId('select-closed')).toBeDisabled();
    expect(screen.getByTestId('select-secret')).toBeDisabled();
    expect(screen.getByTestId('select-open')).toBeEnabled();
  });

  test.each([
    [true, 'This circle has a location.', 'Keep the current location'],
    [false, 'No location set yet.', 'Leave without a location'],
  ])(
    'describes the saved location when has_location is %p',
    async (hasLocation, line, keepLabel) => {
      renderEdit({ has_location: hasLocation });

      expect(
        await screen.findByTestId('circle-saved-location'),
      ).toHaveTextContent(line, { exact: false });
      expect(screen.getByText(keepLabel)).toBeOnTheScreen();
    },
  );

  test('omits the saved-location line when the server does not say', async () => {
    renderEdit({ has_location: undefined });

    await screen.findByTestId('field-name');
    expect(screen.queryByTestId('circle-saved-location')).toBeNull();
  });
});
