import {
  ApiError,
  buildJsonRequestInit,
  buildMultipartRequestInit,
  createApiFetch,
  isApiError,
  isUnconfirmedWriteError,
  readApiError,
  readJsonOrThrow,
  RequestTimeoutError,
  UnreadableResponseError,
} from '../api';
import { SessionExpiredError, SessionRequiredError } from '../session';

function fetchThatHangsUntilAborted() {
  return jest.fn(
    (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  );
}

describe('createApiFetch', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('rejects with RequestTimeoutError when the server never answers', async () => {
    const fetchImpl = fetchThatHangsUntilAborted();
    const request = createApiFetch(fetchImpl as unknown as typeof fetch, 1000);

    const pending = request('/feed');
    jest.advanceTimersByTime(1000);

    await expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  test('timeoutMs on the request overrides the default', async () => {
    const fetchImpl = fetchThatHangsUntilAborted();
    const request = createApiFetch(fetchImpl as unknown as typeof fetch, 1000);

    const pending = request('/upload', { timeoutMs: 5000 });
    const settled = jest.fn();
    pending.catch(settled);
    jest.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();

    jest.advanceTimersByTime(4000);
    await expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  test('does not forward timeoutMs to fetch', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('{}'));
    const request = createApiFetch(fetchImpl as unknown as typeof fetch);

    await request('/upload', { method: 'POST', timeoutMs: 5000 });

    const forwarded = fetchImpl.mock.calls[0][1];
    expect(forwarded).not.toHaveProperty('timeoutMs');
    expect(forwarded.method).toBe('POST');
  });

  test('passes a caller abort through as an abort, not a timeout', async () => {
    const fetchImpl = fetchThatHangsUntilAborted();
    const request = createApiFetch(fetchImpl as unknown as typeof fetch, 1000);
    const controller = new AbortController();

    const pending = request('/feed', { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  test('clears the timer once the response arrives', async () => {
    const response = { ok: true, status: 200 } as Response;
    const fetchImpl = jest.fn(async () => response);
    const request = createApiFetch(fetchImpl as unknown as typeof fetch, 1000);

    await expect(request('/feed')).resolves.toBe(response);
    expect(jest.getTimerCount()).toBe(0);
  });
});

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
    clone: jest.fn(() => createMockResponse(body, status)),
  } as unknown as Response;
}

describe('readApiError', () => {
  test('round-trips code, message, status and details for a 422', async () => {
    const response = createMockResponse(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid input.',
          details: { body: ['Too long.'] },
        },
      },
      422,
    );

    const error = await readApiError(response);

    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Invalid input.');
    expect(error.status).toBe(422);
    expect(error.details).toEqual({ body: ['Too long.'] });
  });

  test('yields null details when the body omits details', async () => {
    const response = createMockResponse({
      error: { code: 'NOT_FOUND', message: 'Missing.' },
    });

    const error = await readApiError(response);

    expect(error.details).toBeNull();
  });

  test('yields null details when the body sends details: null', async () => {
    const response = createMockResponse({
      error: { code: 'NOT_FOUND', message: 'Missing.', details: null },
    });

    const error = await readApiError(response);

    expect(error.details).toBeNull();
  });

  test('yields null details when details is an array', async () => {
    const response = createMockResponse({
      error: { code: 'NOT_FOUND', message: 'Missing.', details: ['x'] },
    });

    const error = await readApiError(response);

    expect(error.details).toBeNull();
  });

  test('falls back to a status-based message for a non-JSON body', async () => {
    const response = {
      ok: false,
      status: 500,
      json: jest.fn(async () => {
        throw new Error('not json');
      }),
      clone: jest.fn(() => response),
    } as unknown as Response;

    const error = await readApiError(response);

    expect(error.code).toBe('API_ERROR');
    expect(error.message).toBe('Request failed with status 500.');
    expect(error.details).toBeNull();
  });
});

describe('readJsonOrThrow', () => {
  test('returns the parsed body on a 2xx response', async () => {
    const response = createMockResponse({ ok: true });

    await expect(readJsonOrThrow(response)).resolves.toEqual({ ok: true });
  });

  test('throws an ApiError on a non-2xx response', async () => {
    const response = createMockResponse(
      { error: { code: 'FORBIDDEN', message: 'No access.' } },
      403,
    );

    const error = await readJsonOrThrow(response).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('FORBIDDEN');
  });
});

describe('ApiError', () => {
  test('defaults details to null when not provided', () => {
    const error = new ApiError({
      code: 'NOT_FOUND',
      message: 'Missing.',
      status: 404,
    });

    expect(error.details).toBeNull();
  });
});

describe('request init builders', () => {
  test('buildMultipartRequestInit sets the body and Accept only', () => {
    const formData = new FormData();
    const result = buildMultipartRequestInit(formData, {
      method: 'POST',
      timeoutMs: 90_000,
      headers: { 'X-Test': '1' },
    });

    expect(result.body).toBe(formData);
    expect(result.method).toBe('POST');
    expect(result.timeoutMs).toBe(90_000);
    expect(result.headers).toEqual({
      'X-Test': '1',
      Accept: 'application/json',
    });
    expect(result.headers).not.toHaveProperty('Content-Type');
  });

  test('buildJsonRequestInit passes timeoutMs through', () => {
    expect(buildJsonRequestInit({ a: 1 }, { timeoutMs: 5000 }).timeoutMs).toBe(
      5000,
    );
  });
});

describe('isUnconfirmedWriteError', () => {
  it('treats timeouts, dropped connections and unreadable replies as unconfirmed', () => {
    expect(isUnconfirmedWriteError(new RequestTimeoutError())).toBe(true);
    expect(
      isUnconfirmedWriteError(new TypeError('Network request failed')),
    ).toBe(true);
    expect(isUnconfirmedWriteError(new UnreadableResponseError(null))).toBe(
      true,
    );
    expect(isUnconfirmedWriteError(new Error('Invalid request payload.'))).toBe(
      true,
    );
  });

  it('treats a 5xx as unconfirmed and a 4xx as a refusal', () => {
    expect(
      isUnconfirmedWriteError(
        new ApiError({ code: 'INTERNAL', message: 'x', status: 502 }),
      ),
    ).toBe(true);
    expect(
      isUnconfirmedWriteError(
        new ApiError({ code: 'VALIDATION_ERROR', message: 'x', status: 422 }),
      ),
    ).toBe(false);
    expect(
      isUnconfirmedWriteError(
        new ApiError({ code: 'BAD_REQUEST', message: 'x', status: 400 }),
      ),
    ).toBe(false);
  });

  it.each(['API_READ_ONLY', 'API_DISABLED'])(
    'treats %s maintenance as a refusal',
    (code) => {
      expect(
        isUnconfirmedWriteError(
          new ApiError({ code, message: 'x', status: 503 }),
        ),
      ).toBe(false);
    },
  );

  it('treats session errors as never sent', () => {
    expect(isUnconfirmedWriteError(new SessionExpiredError())).toBe(false);
    expect(isUnconfirmedWriteError(new SessionRequiredError())).toBe(false);
  });
});

describe('a reply cut off partway through its body', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const cutOff = (ok: boolean, status: number) =>
    ({ ok, status, json: () => new Promise(() => {}) }) as unknown as Response;

  it('times out a successful reply', async () => {
    const result = expect(
      readJsonOrThrow(cutOff(true, 200)),
    ).rejects.toBeInstanceOf(RequestTimeoutError);

    await jest.advanceTimersByTimeAsync(20_000);
    await result;
  });

  it('falls back to the status of an error reply', async () => {
    const result = expect(
      readJsonOrThrow(cutOff(false, 502)),
    ).rejects.toMatchObject({ code: 'API_ERROR', status: 502 });

    await jest.advanceTimersByTimeAsync(20_000);
    await result;
  });
});
