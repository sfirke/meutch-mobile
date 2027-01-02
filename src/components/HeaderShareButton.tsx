import { Pressable, StyleSheet } from 'react-native';

import { openShareSheet, type ShareContent } from '../lib/share';
import { colors } from '../theme';
import { Icon } from './Icon';

type HeaderShareButtonProps = {
  content: ShareContent;
};

export function HeaderShareButton({ content }: HeaderShareButtonProps) {
  return (
    <Pressable
      accessibilityLabel="Share"
      accessibilityRole="button"
      onPress={() => {
        // The sheet reports its own problems.
        openShareSheet(content).catch(() => undefined);
      }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Icon color={colors.primaryDark} name="share" size={18} />
    </Pressable>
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
