import { useQueryClient } from '@tanstack/react-query';
import { Redirect, Stack, type Href } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { hasCirclesQueryOptions } from '../../src/query/useHasCirclesQuery';
import { takePendingLink } from '../../src/session/pendingLink';
import { useSession } from '../../src/session/SessionProvider';
import { colors } from '../../src/theme';

const FEED_HREF: Href = '/';
const DISCOVER_HREF: Href = '/circles?view=discover';

export default function AuthLayout() {
  const { authenticatedApiFetch, status, user } = useSession();
  const queryClient = useQueryClient();
  // The root navigator renders nothing while a stored session is restored, so
  // a restored member reaches this layout already signed in (a deep link to
  // an auth screen). Only a status that turns signed-in while this layout is
  // on screen is a fresh sign-in.
  const [mountedSignedIn] = useState(() => status === 'signed-in');
  const isFreshSignIn = status === 'signed-in' && !mountedSignedIn;
  const [landing, setLanding] = useState<Href | null>(null);
  // The session's fetch is a new function each render; reading it from an
  // effect event keeps the check from restarting on every render.
  const checkHasCircles = useEffectEvent(() =>
    // fetchQuery seeds the cache, so Discover and Browse do not ask again.
    // No retries: a member waiting on a spinner is better sent to the Feed.
    queryClient.fetchQuery({
      ...hasCirclesQueryOptions(authenticatedApiFetch),
      retry: false,
    }),
  );

  const findLanding = useEffectEvent(async (): Promise<Href> => {
    // A link opened while signed out wins over the usual landing.
    const pendingLink = takePendingLink(user?.id);

    if (pendingLink) {
      return pendingLink as Href;
    }

    return (await checkHasCircles()) ? FEED_HREF : DISCOVER_HREF;
  });

  useEffect(() => {
    if (!isFreshSignIn) {
      return undefined;
    }

    let isActive = true;

    findLanding().then(
      (href) => {
        if (isActive) {
          setLanding(href);
        }
      },
      () => {
        if (isActive) {
          setLanding(FEED_HREF);
        }
      },
    );

    return () => {
      isActive = false;
    };
  }, [isFreshSignIn]);

  if (status === 'restoring') {
    return null;
  }

  // 'signing-in' deliberately stays put so the form can show its busy state and
  // then the error message if the credentials are rejected.
  if (status === 'signed-in') {
    if (!isFreshSignIn) {
      return <Redirect href={FEED_HREF} />;
    }

    if (landing === null) {
      return (
        <View accessibilityLabel="Signing in" style={styles.center}>
          <ActivityIndicator color={colors.primaryDark} size="large" />
        </View>
      );
    }

    return <Redirect href={landing} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: 'center',
  },
});
