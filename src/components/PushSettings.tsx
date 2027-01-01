import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { isPushSupported } from '../lib/push';
import { usePush } from '../push/PushProvider';
import { colors, spacing, typography } from '../theme';
import { SwitchRow } from './SwitchRow';

/** Turns notifications on or off for this phone. Takes effect right away. */
export function PushSettings() {
  const { isOn, isPending, problem, turnOff, turnOn } = usePush();

  if (!isPushSupported) return null;

  return (
    <View>
      <SwitchRow
        description="Messages, loans and circle requests. Takes effect right away."
        disabled={isPending}
        label="Notifications on this phone"
        onValueChange={(value) => void (value ? turnOn() : turnOff())}
        value={isOn}
      />
      {problem === 'failed' ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {
            "Couldn't change notifications. Check your connection and try again."
          }
        </Text>
      ) : null}
      {problem === 'blocked' ? (
        <View style={styles.blocked}>
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {
              "Your phone is blocking notifications from Meutch. Allow them in your phone's settings, then turn this on. You'll still get emails."
            }
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openSettings()}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkLabel}>Open phone settings</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  blocked: {
    gap: spacing[4],
  },
  error: {
    color: colors.errorText,
    paddingTop: spacing[8],
    ...typography.itemMeta,
  },
  link: {
    justifyContent: 'center',
    minHeight: 44,
  },
  linkLabel: {
    color: colors.primaryDark,
    ...typography.body,
  },
  pressed: {
    opacity: 0.5,
  },
});
