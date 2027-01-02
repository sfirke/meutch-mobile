import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { act, renderRouter } from 'expo-router/testing-library';
import { router, type Href } from 'expo-router';

import { redirectSystemPath } from '../../app/+native-intent';
import type { ApiFetch } from '../lib/api';
import type { useSession } from '../session/SessionProvider';
import MockFontAwesome6 from '../test-utils/mockFontAwesome6';
import { emptyApiFetch, jsonResponse } from '../test-utils/renderWithProviders';

jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(() => Promise.resolve()),
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
}));

// A session whose value tests can change after render, so a sign-in can be
// played out as the status moving from signed-out to signed-in.
jest.mock('../session/SessionProvider', () => {
  const { useSyncExternalStore } =
    jest.requireActual<typeof import('react')>('react');
  const listeners = new Set<() => void>();
  const store: { value: unknown } = { value: null };

  return {
    SessionProvider: ({ children }: { children: unknown }) => children,
    useSession: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => store.value,
      ),
    mockSetSession: (value: unknown) => {
      store.value = value;
      listeners.forEach((listener) => listener());
    },
  };
});

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

type SessionValue = ReturnType<typeof useSession>;

const { mockSetSession } = jest.requireMock<{
  mockSetSession: (value: SessionValue) => void;
}>('../session/SessionProvider');

const HAS_CIRCLES_PATH = '/circles?membership=mine&per_page=1';

const member: SessionValue['user'] = {
  email: 'member@example.com',
  email_confirmed: true,
  first_name: 'Morgan',
  full_name: 'Morgan Member',
  id: '0f2f0d1a-6e8b-4f0f-9c2f-1b9d2a3c4d5e',
  last_name: 'Member',
  profile_image_url: null,
};

type ProbeAnswer = 'none' | 'some' | 'fails';

// Empty pages everywhere, with the circles probe answered as asked.
function buildApi(probe: ProbeAnswer) {
  const empty = emptyApiFetch();

  return jest.fn(async (path: string) => {
    if (path === HAS_CIRCLES_PATH) {
      if (probe === 'fails') {
        throw new TypeError('Network request failed');
      }

      return jsonResponse({
        circles: [],
        pagination: {
          page: 1,
          per_page: 1,
          total: probe === 'some' ? 2 : 0,
          pages: probe === 'some' ? 2 : 0,
          has_next: probe === 'some',
          has_prev: false,
        },
      });
    }

    if (path.startsWith('/circles/recommendations')) {
      return jsonResponse({ recommendations: [] });
    }

    return empty(path);
  }) as jest.MockedFunction<ApiFetch>;
}

function sessionValue(
  status: SessionValue['status'],
  authenticatedApiFetch: ApiFetch,
  user = member,
): SessionValue {
  return {
    authenticatedApiFetch,
    discardSession: jest.fn(),
    errorCode: null,
    errorMessage: null,
    notice: null,
    refreshUser: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    status,
    user: status === 'signed-in' || status === 'signing-out' ? user : null,
  };
}

function probeCalls(api: jest.MockedFunction<ApiFetch>): number {
  return api.mock.calls.filter(([path]) => path === HAS_CIRCLES_PATH).length;
}

async function signInFresh(probe: ProbeAnswer) {
  const api = buildApi(probe);

  mockSetSession(sessionValue('signed-out', api));

  const result = renderRouter('app', { initialUrl: '/sign-in' });

  expect(await screen.findByText('Borrow more, buy less.')).toBeTruthy();

  act(() => {
    mockSetSession(sessionValue('signing-in', api));
  });
  act(() => {
    mockSetSession(sessionValue('signed-in', api));
  });

  return { api, ...result };
}

function discoverTab() {
  return screen.getByRole('tab', { name: 'Discover' });
}

describe('landing after sign-in', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('a fresh sign-in with no circles lands on Discover', async () => {
    const { api, getPathname } = await signInFresh('none');

    expect(await screen.findByText('Have a circle ID?')).toBeTruthy();
    expect(getPathname()).toBe('/circles');
    expect(discoverTab()).toBeSelected();
    // The landing's answer seeds the cache, so Discover does not ask again.
    expect(probeCalls(api)).toBe(1);
  });

  test('a fresh sign-in with circles lands on the Feed', async () => {
    const { getPathname } = await signInFresh('some');

    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(getPathname()).toBe('/');
    expect(screen.queryByTestId('join-circle-prompt')).toBeNull();
  });

  test.each(['/', '/sign-in'])(
    'a link opened while signed out at %s opens after sign-in',
    async (initialUrl) => {
      const api = buildApi('some');

      mockSetSession(sessionValue('signed-out', api));
      const { getPathname, getSearchParams } = renderRouter('app', {
        initialUrl,
      });

      expect(await screen.findByText('Borrow more, buy less.')).toBeTruthy();
      act(() => {
        router.navigate(
          redirectSystemPath({ path: 'meutch://share/item/a.b' }) as Href,
        );
      });
      await waitFor(() => expect(getPathname()).toBe('/sign-in'));
      act(() => {
        mockSetSession(sessionValue('signed-in', api));
      });

      await waitFor(() => expect(getPathname()).toBe('/item/shared'));
      expect(getSearchParams()).toEqual({ share_token: 'a.b' });
    },
  );

  async function openLinkWhileSignedIn(api: ApiFetch) {
    mockSetSession(sessionValue('signed-in', api));
    const result = renderRouter('app');
    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    act(() => {
      router.navigate(
        redirectSystemPath({ path: 'meutch://share/item/a.b' }) as Href,
      );
    });
    await waitFor(() => expect(result.getPathname()).toBe('/item/shared'));

    return result;
  }

  async function endSession(api: ApiFetch) {
    act(() => {
      mockSetSession(sessionValue('signed-out', api));
    });
    expect(await screen.findByText('Borrow more, buy less.')).toBeTruthy();
  }

  test('a link opened before signing out is not reopened by the next sign-in', async () => {
    const api = buildApi('some');
    const { getPathname } = await openLinkWhileSignedIn(api);

    act(() => {
      mockSetSession(sessionValue('signing-out', api));
    });
    await endSession(api);
    act(() => {
      mockSetSession(sessionValue('signed-in', api));
    });

    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(getPathname()).toBe('/');
  });

  test('a link opened as the session expires opens after signing back in', async () => {
    const api = buildApi('some');
    const { getPathname, getSearchParams } = await openLinkWhileSignedIn(api);

    await endSession(api);
    act(() => {
      mockSetSession(sessionValue('signed-in', api));
    });

    await waitFor(() => expect(getPathname()).toBe('/item/shared'));
    expect(getSearchParams()).toEqual({ share_token: 'a.b' });
  });

  test('a link kept from an expired session does not open for another member', async () => {
    const api = buildApi('some');
    const { getPathname } = await openLinkWhileSignedIn(api);

    await endSession(api);
    act(() => {
      mockSetSession(
        sessionValue('signed-in', api, { ...member, id: 'another-member' }),
      );
    });

    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(getPathname()).toBe('/');
  });

  test('a failed circles check falls back to the Feed', async () => {
    const { getPathname } = await signInFresh('fails');

    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(getPathname()).toBe('/');
  });

  test('shows a spinner, not the form, while the check runs', async () => {
    const api = buildApi('none');
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slowApi = jest.fn(async (path: string, init?: RequestInit) => {
      if (path === HAS_CIRCLES_PATH) {
        await gate;
      }

      return api(path, init);
    }) as jest.MockedFunction<ApiFetch>;

    mockSetSession(sessionValue('signed-out', slowApi));
    const { getPathname } = renderRouter('app', { initialUrl: '/sign-in' });
    expect(await screen.findByText('Borrow more, buy less.')).toBeTruthy();

    act(() => {
      mockSetSession(sessionValue('signed-in', slowApi));
    });

    expect(await screen.findByLabelText('Signing in')).toBeTruthy();
    expect(screen.queryByText('Borrow more, buy less.')).toBeNull();

    await act(async () => {
      release();
    });

    await waitFor(() => expect(getPathname()).toBe('/circles'));
  });

  test('a restored session at a sign-in link still lands on the Feed', async () => {
    const api = buildApi('none');

    mockSetSession(sessionValue('signed-in', api));

    const { getPathname } = renderRouter('app', { initialUrl: '/sign-in' });

    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(getPathname()).toBe('/');
  });

  test('a restored session opens on the Feed', async () => {
    const api = buildApi('none');

    mockSetSession(sessionValue('signed-in', api));

    const { getPathname } = renderRouter('app');

    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(getPathname()).toBe('/');
  });
});

describe('opening Discover by link', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetSession(sessionValue('signed-in', buildApi('some')));
  });

  test('/circles?view=discover opens the Discover list', async () => {
    const { getPathname } = renderRouter('app', {
      initialUrl: '/circles?view=discover',
    });

    expect(await screen.findByText('Have a circle ID?')).toBeTruthy();
    expect(discoverTab()).toBeSelected();
    expect(getPathname()).toBe('/circles');
  });

  test('a link while the tab is mounted switches back to Discover', async () => {
    renderRouter('app', { initialUrl: '/circles' });

    const mine = await screen.findByRole('tab', { name: 'My circles' });
    expect(mine).toBeSelected();

    fireEvent.press(discoverTab());
    expect(await screen.findByText('Have a circle ID?')).toBeTruthy();
    fireEvent.press(screen.getByRole('tab', { name: 'My circles' }));
    expect(screen.getByRole('tab', { name: 'My circles' })).toBeSelected();

    act(() => {
      router.navigate('/circles?view=discover');
    });

    await waitFor(() => expect(discoverTab()).toBeSelected());

    // And again, after the member picks My circles once more.
    fireEvent.press(screen.getByRole('tab', { name: 'My circles' }));
    act(() => {
      router.navigate('/circles?view=discover');
    });

    await waitFor(() => expect(discoverTab()).toBeSelected());
  });
});
