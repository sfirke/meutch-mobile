import DateTimePicker from '@react-native-community/datetimepicker';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { ApiError } from '../../lib/api';
import * as dates from '../../lib/dates';
import type { RequestSummary, RequestWriteInput } from '../../lib/requests';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  defaultProfileFixture,
  mockApiFetch,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import {
  REQUEST_EXPIRY_HELP,
  REQUEST_PUBLIC_LOCATION_HINT,
  RequestForm,
  requestToFormValues,
  type RequestFormProps,
} from '../RequestForm';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

// Local noon on a fixed day, so "today" and its bounds are stable.
const NOW = new Date(2026, 5, 15, 12, 0, 0);
// Today + 30 days; the picker allows 2026-06-15 through 2026-12-15.
const DEFAULT_EXPIRY = '2026-07-15';

const WITH_LOCATION = { ...defaultProfileFixture, has_location: true };

const SAVED: RequestWriteInput = {
  title: 'Extension ladder',
  description: 'For gutter cleaning',
  expires_at: '2026-08-01',
  seeking: 'loan',
  visibility: 'circles',
};

function renderForm(
  props?: Partial<RequestFormProps>,
  profile: typeof defaultProfileFixture = WITH_LOCATION,
) {
  const apiFetch = mockApiFetch({ '/me/profile': { user: profile } });
  mockSession({ authenticatedApiFetch: apiFetch });

  const allProps: RequestFormProps = {
    onSubmit: jest.fn(),
    pending: false,
    error: null,
    submitLabel: 'Post request',
    ...props,
  };
  const result = renderWithProviders(<RequestForm {...allProps} />);

  return { ...result, props: allProps };
}

function tab(group: string, name: string) {
  return within(screen.getByLabelText(group)).getByRole('tab', { name });
}

function selectTab(group: string, name: string) {
  fireEvent.press(tab(group, name));
}

function submitButton() {
  return screen.getByTestId('request-submit');
}

async function profileLoaded(hasLocation: boolean) {
  if (hasLocation) {
    // Nothing visible changes; let the profile query resolve.
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
  } else {
    await screen.findByTestId('request-location-hint');
  }
}

function ErrorHarness(props: Omit<RequestFormProps, 'error'>) {
  const [error, setError] = useState<unknown>(null);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          setError(
            new ApiError({ code: 'CONFLICT', message: 'x', status: 409 }),
          )
        }
      >
        <Text>Fail</Text>
      </Pressable>
      <RequestForm {...props} error={error} />
    </>
  );
}

function requestSummary(overrides?: Partial<RequestSummary>): RequestSummary {
  return {
    id: 'b2222222-2222-4222-8222-222222222222',
    title: 'Melon baller',
    description: null,
    seeking: 'giveaway',
    visibility: 'public',
    status: 'open',
    expires_at: '2026-07-01T23:59:59+00:00',
    fulfilled_at: null,
    created_at: '2026-06-01T12:00:00+00:00',
    user: {
      id: 'a1111111-1111-4111-8111-111111111111',
      first_name: 'Sam',
      last_name: 'Sample',
      full_name: 'Sam Sample',
      profile_image_url: null,
      profile_viewable: false,
    },
    distance: null,
    ...overrides,
  } as RequestSummary;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('requestToFormValues', () => {
  test('copies the saved values', () => {
    expect(
      requestToFormValues(
        requestSummary({ description: 'Small one', seeking: 'loan' }),
      ),
    ).toEqual({
      title: 'Melon baller',
      description: 'Small one',
      expires_at: '2026-07-01',
      seeking: 'loan',
      visibility: 'public',
    });
  });

  test('maps null seeking and visibility to the defaults', () => {
    expect(
      requestToFormValues(requestSummary({ seeking: null, visibility: null })),
    ).toEqual(
      expect.objectContaining({ seeking: 'either', visibility: 'public' }),
    );
  });

  test('falls back to the default expiry for an unparseable date', () => {
    expect(
      requestToFormValues(requestSummary({ expires_at: 'soon' })).expires_at,
    ).toBe(DEFAULT_EXPIRY);
  });
});

describe('RequestForm', () => {
  test('a new form defaults to today + 30, either, and public', async () => {
    const { props } = renderForm();
    await profileLoaded(true);

    expect(screen.getByLabelText('What are you looking for?')).toHaveProp(
      'value',
      '',
    );
    expect(
      screen.getByText(
        "A short description of what you're looking for (max 100 characters)",
      ),
    ).toBeTruthy();
    expect(screen.getByText(REQUEST_EXPIRY_HELP)).toBeTruthy();
    expect(screen.getByTestId('date-field-expires_at')).toHaveTextContent(
      /Jul 15, 2026/,
    );
    expect(
      tab('Do you want to borrow it or keep it?', 'Either'),
    ).toBeSelected();
    expect(tab('Who can see this?', 'Public')).toBeSelected();
    expect(screen.queryByTestId('request-location-hint')).toBeNull();

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladder',
    );
    fireEvent.press(submitButton());
    expect(props.onSubmit).toHaveBeenCalledWith({
      title: 'Ladder',
      description: '',
      expires_at: DEFAULT_EXPIRY,
      seeking: 'either',
      visibility: 'public',
    });
  });

  test('without a location a new form defaults to circles and locks Public', async () => {
    const onDirtyChange = jest.fn();
    const { props } = renderForm({ onDirtyChange }, defaultProfileFixture);
    await profileLoaded(false);

    expect(screen.getByText(REQUEST_PUBLIC_LOCATION_HINT)).toBeTruthy();
    expect(tab('Who can see this?', 'My circles')).toBeSelected();
    expect(tab('Who can see this?', 'Public')).toBeDisabled();
    // The profile-driven default is not an edit.
    expect(onDirtyChange).not.toHaveBeenCalled();

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladder',
    );
    fireEvent.press(submitButton());
    expect(props.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ visibility: 'circles' }),
    );
  });

  test('an edit keeps a saved public visibility without a location', async () => {
    const { props } = renderForm(
      { initialValues: { ...SAVED, visibility: 'public' } },
      defaultProfileFixture,
    );
    await profileLoaded(false);

    // Switching to circles stays possible.
    expect(tab('Who can see this?', 'My circles')).toBeEnabled();

    expect(tab('Who can see this?', 'Public')).toBeSelected();
    fireEvent.press(submitButton());
    expect(props.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ visibility: 'public' }),
    );
  });

  test('prefills from requestToFormValues and submits them unchanged', async () => {
    const initialValues = requestToFormValues(
      requestSummary({
        description: 'Any size',
        seeking: null,
        visibility: null,
      }),
    );
    const { props } = renderForm({ initialValues, submitLabel: 'Save' });
    await profileLoaded(true);

    expect(screen.getByLabelText('What are you looking for?')).toHaveProp(
      'value',
      'Melon baller',
    );
    expect(screen.getByLabelText('More details (optional)')).toHaveProp(
      'value',
      'Any size',
    );
    expect(screen.getByTestId('date-field-expires_at')).toHaveTextContent(
      /Jul 1, 2026/,
    );
    expect(
      tab('Do you want to borrow it or keep it?', 'Either'),
    ).toBeSelected();
    expect(tab('Who can see this?', 'Public')).toBeSelected();

    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(props.onSubmit).toHaveBeenCalledWith({
      title: 'Melon baller',
      description: 'Any size',
      expires_at: '2026-07-01',
      seeking: 'either',
      visibility: 'public',
    });
  });

  test('submits the edited raw values', async () => {
    const { props } = renderForm({ initialValues: SAVED });
    await profileLoaded(true);

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      '  Tall ladder ',
    );
    fireEvent.changeText(screen.getByLabelText('More details (optional)'), ' ');
    selectTab('Do you want to borrow it or keep it?', 'Giveaway');
    selectTab('Who can see this?', 'Public');
    fireEvent.press(submitButton());

    expect(props.onSubmit).toHaveBeenCalledWith({
      title: '  Tall ladder ',
      description: ' ',
      expires_at: '2026-08-01',
      seeking: 'giveaway',
      visibility: 'public',
    });
  });

  test('shows the description counter only past 900 characters', async () => {
    renderForm();
    await profileLoaded(true);

    fireEvent.changeText(
      screen.getByLabelText('More details (optional)'),
      'a'.repeat(900),
    );
    expect(screen.queryByTestId('request-description-counter')).toBeNull();

    fireEvent.changeText(
      screen.getByLabelText('More details (optional)'),
      'a'.repeat(901),
    );
    expect(screen.getByTestId('request-description-counter')).toHaveTextContent(
      '901/1000',
    );
  });

  test('reports dirty when edited and clean when reverted', async () => {
    const onDirtyChange = jest.fn();
    renderForm({ initialValues: SAVED, onDirtyChange });
    await profileLoaded(true);

    expect(onDirtyChange).not.toHaveBeenCalled();

    // Surrounding whitespace is trimmed before sending, so it isn't an edit.
    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Extension ladder ',
    );
    expect(onDirtyChange).not.toHaveBeenCalled();

    selectTab('Do you want to borrow it or keep it?', 'Giveaway');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    selectTab('Do you want to borrow it or keep it?', 'Loan');
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
  });

  test('a new form is dirty once the title is typed', async () => {
    const onDirtyChange = jest.fn();
    renderForm({ onDirtyChange });
    await profileLoaded(true);

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladder',
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  test('renders 422 errors beside their fields with no general message', async () => {
    renderForm({
      initialValues: SAVED,
      error: new ApiError({
        code: 'VALIDATION_ERROR',
        message: 'Invalid input.',
        status: 422,
        details: {
          title: ['Title is too long.'],
          description: ['Description is too long.'],
          expires_at: ['Pick a date within 6 months.'],
          seeking: ['Not a valid choice.'],
          visibility: ['Not a valid visibility.'],
        },
      }),
    });
    await profileLoaded(true);

    expect(screen.getByTestId('field-error-title')).toHaveTextContent(
      'Title is too long.',
    );
    expect(screen.getByTestId('field-error-description')).toHaveTextContent(
      'Description is too long.',
    );
    expect(screen.getByTestId('field-error-expires_at')).toHaveTextContent(
      'Pick a date within 6 months.',
    );
    expect(screen.getByTestId('field-error-seeking')).toHaveTextContent(
      'Not a valid choice.',
    );
    expect(screen.getByTestId('field-error-visibility')).toHaveTextContent(
      'Not a valid visibility.',
    );
    expect(screen.queryByTestId('request-form-error')).toBeNull();
  });

  test('shows the location 400 as the general message', async () => {
    renderForm({
      initialValues: { ...SAVED, visibility: 'public' },
      error: new ApiError({
        code: 'BAD_REQUEST',
        message: 'You must set your location before posting a public request.',
        status: 400,
      }),
    });
    await profileLoaded(true);

    expect(screen.getByTestId('request-form-error')).toHaveTextContent(
      'You must set your location before posting a public request.',
    );
  });

  test('editing after an error calls onClearError', async () => {
    const onClearError = jest.fn();
    mockSession({
      authenticatedApiFetch: mockApiFetch({
        '/me/profile': { user: WITH_LOCATION },
      }),
    });
    renderWithProviders(
      <ErrorHarness
        onClearError={onClearError}
        onSubmit={jest.fn()}
        pending={false}
        submitLabel="Post request"
      />,
    );
    await profileLoaded(true);

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladder',
    );
    expect(onClearError).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'Fail' }));
    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladders',
    );
    expect(onClearError).toHaveBeenCalledTimes(1);
  });

  test('disables submit for a blank title', async () => {
    renderForm();
    await profileLoaded(true);

    expect(submitButton()).toBeDisabled();

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      '   ',
    );
    expect(submitButton()).toBeDisabled();

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladder',
    );
    expect(submitButton()).toBeEnabled();
  });

  test('pending shows Saving... and disables the inputs', async () => {
    const { props } = renderForm({ initialValues: SAVED, pending: true });
    await profileLoaded(true);

    const button = screen.getByRole('button', { name: 'Saving...' });
    expect(button).toBeDisabled();
    fireEvent.press(button);
    expect(props.onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByLabelText('What are you looking for?').props.editable,
    ).toBe(false);
    expect(
      screen.getByLabelText('More details (optional)').props.editable,
    ).toBe(false);
  });

  test('the date picker is bounded by today and six months out', async () => {
    renderForm();
    await profileLoaded(true);

    fireEvent.press(screen.getByTestId('date-field-expires_at'));
    const picker = screen.UNSAFE_getByType(DateTimePicker);

    expect(picker.props.minimumDate).toEqual(new Date(2026, 5, 15));
    expect(picker.props.maximumDate).toEqual(new Date(2026, 11, 15));
  });

  test("bounds and the default follow the UTC date, not the device's", async () => {
    // Late evening west of Greenwich: the server's day has already moved on.
    const utcToday = jest
      .spyOn(dates, 'todayUtcCalendarDate')
      .mockReturnValue('2026-06-16');
    renderForm();
    await profileLoaded(true);

    expect(screen.getByTestId('date-field-expires_at')).toHaveTextContent(
      /Jul 16, 2026/,
    );
    fireEvent.press(screen.getByTestId('date-field-expires_at'));
    const picker = screen.UNSAFE_getByType(DateTimePicker);

    expect(picker.props.minimumDate).toEqual(new Date(2026, 5, 16));
    expect(picker.props.maximumDate).toEqual(new Date(2026, 11, 16));
    utcToday.mockRestore();
  });

  test('submitDisabled keeps submit disabled with a valid title', async () => {
    const { props } = renderForm({ submitDisabled: true });
    await profileLoaded(true);

    fireEvent.changeText(
      screen.getByLabelText('What are you looking for?'),
      'Ladder',
    );
    expect(submitButton()).toBeDisabled();
    fireEvent.press(submitButton());
    expect(props.onSubmit).not.toHaveBeenCalled();
  });
});
