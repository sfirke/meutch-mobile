import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

export type DisableOverlayProps = {
  disabled: boolean;
  children: ReactNode;
};

// SegmentedControl has no disabled prop, so block touches and dim it.
export function DisableOverlay({ disabled, children }: DisableOverlayProps) {
  return (
    <View
      accessibilityState={disabled ? { disabled: true } : undefined}
      pointerEvents={disabled ? 'none' : 'auto'}
      style={disabled ? styles.disabled : undefined}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  disabled: {
    opacity: 0.5,
  },
});
