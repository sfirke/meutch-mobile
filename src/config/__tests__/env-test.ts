describe('runtime config', () => {
  const originalEnv = process.env;

  function loadEnvModule(): typeof import('../env') {
    let envModule: typeof import('../env') | undefined;

    jest.isolateModules(() => {
      envModule = jest.requireActual('../env');
    });

    return envModule as typeof import('../env');
  }

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };

    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    delete process.env.EXPO_PUBLIC_ENV_NAME;
    delete process.env.EXPO_PUBLIC_LOCAL_API_BASE_URL;
    delete process.env.EXPO_PUBLIC_INTEGRATION_API_BASE_URL;
    delete process.env.EXPO_PUBLIC_PRODUCTION_API_BASE_URL;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('defaults to the local environment when none is provided', () => {
    const { buildApiUrl, runtimeConfig } = loadEnvModule();

    expect(runtimeConfig.environmentName).toBe('local');
    expect(buildApiUrl('/session')).toBe('http://10.0.2.2:5000/api/v1/session');
  });

  test('normalizes an explicit API base URL override', () => {
    process.env.EXPO_PUBLIC_ENV_NAME = 'integration';
    process.env.EXPO_PUBLIC_API_BASE_URL =
      'https://mobile-int-api.example.com/api/v1/';

    const { buildApiUrl, runtimeConfig } = loadEnvModule();

    expect(runtimeConfig.environmentName).toBe('integration');
    expect(runtimeConfig.apiBaseUrl).toBe(
      'https://mobile-int-api.example.com/api/v1',
    );
    expect(buildApiUrl('feed')).toBe(
      'https://mobile-int-api.example.com/api/v1/feed',
    );
  });
  describe('buildWebUrl', () => {
    test.each([
      ['local', 'http://10.0.2.2:5000/terms'],
      ['integration', 'https://staging.meutch.com/terms'],
      ['production', 'https://meutch.com/terms'],
    ])('maps the %s API base to its web origin', (name, expected) => {
      process.env.EXPO_PUBLIC_ENV_NAME = name;

      const { buildWebUrl } = loadEnvModule();

      expect(buildWebUrl('/terms')).toBe(expected);
    });

    test('follows a per-environment base URL setting', () => {
      process.env.EXPO_PUBLIC_ENV_NAME = 'local';
      process.env.EXPO_PUBLIC_LOCAL_API_BASE_URL =
        'http://192.168.1.20:5000/api/v1';

      const { buildWebUrl } = loadEnvModule();

      expect(buildWebUrl('/terms')).toBe('http://192.168.1.20:5000/terms');
    });

    test('handles a trailing slash on the override and a bare path', () => {
      process.env.EXPO_PUBLIC_API_BASE_URL =
        'https://mobile-int-api.example.com/api/v1/';

      const { buildWebUrl } = loadEnvModule();

      expect(buildWebUrl('terms')).toBe(
        'https://mobile-int-api.example.com/terms',
      );
      expect(buildWebUrl('/privacy')).toBe(
        'https://mobile-int-api.example.com/privacy',
      );
    });

    test('keeps a base URL without the API suffix as is', () => {
      process.env.EXPO_PUBLIC_API_BASE_URL = 'https://example.com/';

      const { buildWebUrl } = loadEnvModule();

      expect(buildWebUrl('/terms')).toBe('https://example.com/terms');
    });
  });
});
