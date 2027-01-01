import { useEffect, type ReactElement } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { useConnectionStatus } from '../query/connection';
import { useSession } from '../session/SessionProvider';
import { colors, spacing, typography } from '../theme';

const MESSAGES = {
  online: null,
  offline: "You're offline. Information may be out of date.",
  unreachable: "Can't reach Meutch. Information may be out of date.",
} as const;

export function ConnectionBanner() {
  const message = MESSAGES[useConnectionStatus()];

  return message ? (
    <View style={styles.banner} testID="connection-banner">
      <Text style={styles.text}>{message}</Text>
    </View>
  ) : null;
}

/**
 * Reads the banner out when it appears. Render it once, above the navigators:
 * every open screen has a banner, and each would announce itself.
 */
export function ConnectionAnnouncer() {
  const { status } = useSession();
  const message = MESSAGES[useConnectionStatus()];
  const isSignedIn = status === 'signed-in';

  useEffect(() => {
    if (isSignedIn && message) {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [isSignedIn, message]);

  return null;
}

/** A navigator's `screenLayout`: puts the banner between header and screen. */
export function connectionScreenLayout({
  children,
}: {
  children: ReactElement;
}) {
  return (
    <View style={styles.screen}>
      <ConnectionBanner />
      <View style={styles.screen}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.errorSurface,
    borderBottomColor: colors.warning,
    borderBottomWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[8],
  },
  screen: {
    flex: 1,
  },
  text: {
    color: colors.errorText,
    textAlign: 'center',
    ...typography.meta,
  },
});
