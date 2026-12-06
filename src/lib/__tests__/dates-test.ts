import {
  addCalendarDays,
  addCalendarMonths,
  calendarDateFromLocalDate,
  compareCalendarDates,
  formatCalendarDate,
  formatMonthYear,
  localDateFromCalendarDate,
  parseCalendarDate,
  todayCalendarDate,
  todayUtcCalendarDate,
} from '../dates';

/**
 * Reads a date's day-of-month in an explicit zone. Assigning `process.env.TZ`
 * mid-run does not reach V8's timezone cache under Jest, so a test that did
 * that silently asserted against whatever zone the machine happened to be in
 * and only failed on a UTC runner.
 */
function dayOfMonthIn(timeZone: string, date: Date): string {
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone }).format(
    date,
  );
}

describe('parseCalendarDate', () => {
  test('reads the parts as written', () => {
    expect(parseCalendarDate('2026-06-03')).toEqual({
      year: 2026,
      month: 6,
      day: 3,
    });
  });

  test.each([
    '',
    '2026-6-3',
    '2026-06-03T00:00:00Z',
    'yesterday',
    '2026-13-01',
    '2026-00-01',
    '2026-06-32',
    '2026-06-00',
  ])('returns null for %p', (value) => {
    expect(parseCalendarDate(value)).toBeNull();
  });
});

describe('formatCalendarDate', () => {
  test('formats a calendar date', () => {
    expect(formatCalendarDate('2026-06-03')).toBe('Jun 3, 2026');
  });

  test('drops the leading zero from the day', () => {
    expect(formatCalendarDate('2026-01-09')).toBe('Jan 9, 2026');
  });

  test('formats the last day of the year', () => {
    expect(formatCalendarDate('2025-12-31')).toBe('Dec 31, 2025');
  });

  test('returns null for a value that is not a calendar date', () => {
    expect(formatCalendarDate('2026-06-03T18:30:00Z')).toBeNull();
  });

  test('keeps the calendar day in a negative-offset timezone', () => {
    // The hazard this helper exists to avoid: the string parses as UTC
    // midnight, which is the previous day everywhere west of Greenwich.
    const parsedAsUtcMidnight = new Date('2026-06-03');

    expect(parsedAsUtcMidnight.toISOString()).toBe('2026-06-03T00:00:00.000Z');
    expect(dayOfMonthIn('America/Los_Angeles', parsedAsUtcMidnight)).toBe('2');

    expect(formatCalendarDate('2026-06-03')).toBe('Jun 3, 2026');
  });

  test('keeps the calendar day in a positive-offset timezone', () => {
    const parsedAsUtcMidnight = new Date('2026-06-03');

    expect(dayOfMonthIn('Pacific/Kiritimati', parsedAsUtcMidnight)).toBe('3');

    expect(formatCalendarDate('2026-06-03')).toBe('Jun 3, 2026');
  });
});

describe('formatMonthYear', () => {
  test('formats a datetime input', () => {
    expect(formatMonthYear('2026-01-15T09:00:00+00:00')).toBe('Jan 2026');
  });

  test('formats a date-only input', () => {
    expect(formatMonthYear('2026-01-15')).toBe('Jan 2026');
  });

  test('keeps the written month at a late-in-month timestamp', () => {
    // The regex reads the digits as written; it never builds a `Date`, so a
    // timestamp near midnight cannot roll into the next month here.
    expect(formatMonthYear('2026-01-31T23:30:00+00:00')).toBe('Jan 2026');
  });

  test('returns null for junk', () => {
    expect(formatMonthYear('not a date')).toBeNull();
  });

  test('returns null for an out-of-range month', () => {
    expect(formatMonthYear('2026-13-01')).toBeNull();
  });
});

describe('calendarDateFromLocalDate', () => {
  test('zero-pads the month and day', () => {
    expect(calendarDateFromLocalDate(new Date(2026, 0, 9))).toBe('2026-01-09');
  });

  test('reads the local day, not the UTC one', () => {
    // 23:30 local on Jun 3 is Jun 4 in UTC for anyone west of Greenwich.
    expect(calendarDateFromLocalDate(new Date(2026, 5, 3, 23, 30))).toBe(
      '2026-06-03',
    );
  });
});

describe('localDateFromCalendarDate', () => {
  test('builds local midnight on the written day', () => {
    const date = localDateFromCalendarDate('2026-06-03');

    expect(date).not.toBeNull();
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(5);
    expect(date?.getDate()).toBe(3);
    expect(date?.getHours()).toBe(0);
  });

  test('returns null for junk', () => {
    expect(localDateFromCalendarDate('2026-6-3')).toBeNull();
  });
});

describe('todayCalendarDate', () => {
  test('formats the given instant as a local date', () => {
    expect(todayCalendarDate(new Date(2026, 9, 11, 8))).toBe('2026-10-11');
  });

  test('defaults to now', () => {
    expect(todayCalendarDate()).toBe(calendarDateFromLocalDate(new Date()));
  });
});

describe('todayUtcCalendarDate', () => {
  test('reads the UTC date, not the local one', () => {
    expect(todayUtcCalendarDate(new Date('2026-12-05T23:30:00-08:00'))).toBe(
      '2026-12-06',
    );
    expect(todayUtcCalendarDate(new Date('2026-12-06T00:30:00+09:00'))).toBe(
      '2026-12-05',
    );
  });

  test('defaults to now', () => {
    expect(todayUtcCalendarDate()).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe('addCalendarDays', () => {
  test('adds days within a month', () => {
    expect(addCalendarDays('2026-06-03', 7)).toBe('2026-06-10');
  });

  test('rolls over a month boundary', () => {
    expect(addCalendarDays('2026-06-28', 5)).toBe('2026-07-03');
  });

  test('rolls over a year boundary', () => {
    expect(addCalendarDays('2025-12-31', 1)).toBe('2026-01-01');
  });

  test('goes backwards with a negative count', () => {
    expect(addCalendarDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  test('lands on a leap day', () => {
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addCalendarDays('2028-02-29', 1)).toBe('2028-03-01');
  });

  test('zero days returns the same date', () => {
    expect(addCalendarDays('2026-01-09', 0)).toBe('2026-01-09');
  });

  test('throws on an unparseable input', () => {
    expect(() => addCalendarDays('yesterday', 1)).toThrow(
      'Not a calendar date: yesterday',
    );
  });
});

describe('compareCalendarDates', () => {
  test('orders earlier before later', () => {
    expect(compareCalendarDates('2026-06-03', '2026-06-10')).toBeLessThan(0);
    expect(compareCalendarDates('2026-06-10', '2026-06-03')).toBeGreaterThan(0);
  });

  test('treats equal dates as equal', () => {
    expect(compareCalendarDates('2026-06-03', '2026-06-03')).toBe(0);
  });

  test('orders across a year boundary', () => {
    expect(compareCalendarDates('2025-12-31', '2026-01-01')).toBeLessThan(0);
  });
});

describe('addCalendarMonths', () => {
  test('adds months within a year', () => {
    expect(addCalendarMonths('2026-06-03', 6)).toBe('2026-12-03');
  });

  test('clamps to the end of a shorter month, like relativedelta', () => {
    expect(addCalendarMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addCalendarMonths('2026-03-31', 1)).toBe('2026-04-30');
  });

  test('clamps to a leap day in a leap year', () => {
    expect(addCalendarMonths('2027-08-31', 6)).toBe('2028-02-29');
  });

  test('clamps from a leap day to Feb 28 a year later', () => {
    expect(addCalendarMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addCalendarMonths('2028-02-29', 6)).toBe('2028-08-29');
  });

  test('rolls over a year boundary', () => {
    expect(addCalendarMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addCalendarMonths('2026-11-30', 6)).toBe('2027-05-30');
  });

  test('goes backwards with a negative count', () => {
    expect(addCalendarMonths('2027-01-31', -2)).toBe('2026-11-30');
  });

  test('zero months returns the same date', () => {
    expect(addCalendarMonths('2026-01-09', 0)).toBe('2026-01-09');
  });

  test('throws on an unparseable input', () => {
    expect(() => addCalendarMonths('soon', 1)).toThrow(
      'Not a calendar date: soon',
    );
  });
});
