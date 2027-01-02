import { Stack, useRouter } from 'expo-router';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { colors } from '../theme';
import { connectionScreenLayout } from './ConnectionBanner';
import { Icon } from './Icon';
import { RequireSession } from './RequireSession';

function HeaderBackButton() {
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      // Opened from a link, so there is nothing behind it.
      router.replace('/');
    }
  };

  return (
    <Pressable
      accessibilityLabel="Back"
      accessibilityRole="button"
      onPress={goBack}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      testID="header-back"
    >
      <Icon color={colors.primaryDark} name="back" size={18} />
    </Pressable>
  );
}

/**
 * The stack for screens outside the tab group: it needs a session, and its
 * first screen gets a back button. iOS only draws one when the previous screen
 * is in the same stack, and here that screen is usually a tab.
 */
export function DetailStack() {
  return (
    <RequireSession>
      <Stack
        screenLayout={connectionScreenLayout}
        screenOptions={({ navigation, route }) => ({
          // Later screens get iOS's own button; this makes it look the same.
          headerBackButtonDisplayMode: 'minimal',
          headerLeft:
            Platform.OS === 'ios' &&
            navigation.getState().routes[0]?.key === route.key
              ? () => <HeaderBackButton />
              : undefined,
        })}
      />
    </RequireSession>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  pressed: {
    opacity: 0.5,
  },
});
