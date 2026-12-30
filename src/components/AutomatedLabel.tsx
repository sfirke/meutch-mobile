import { StyleSheet, Text } from 'react-native';

import { colors, typography } from '../theme';

/** Goes beside the name of an account that isn't a person. */
export function AutomatedLabel() {
  return <Text style={styles.label}>Automated message</Text>;
}

const styles = StyleSheet.create({
  label: {
    color: colors.secondary,
    ...typography.itemMeta,
    fontSize: 12,
  },
});
