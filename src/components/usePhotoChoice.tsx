import { useState, type ReactNode } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  pickFromLibrary,
  takePhoto,
  type PickResult,
} from '../lib/photoPicker';
import { colors, radii, spacing, typography } from '../theme';
import { OptionSheet, type OptionSheetOption } from './OptionSheet';

export type PhotoChange = { kind: 'new'; uri: string } | { kind: 'remove' };

type Source = 'camera' | 'library';
type SheetValue = Source | 'remove' | 'none';

// iOS can't present the picker while the sheet's modal is still dismissing.
const PICKER_DELAY_MS = Platform.OS === 'ios' ? 350 : 0;

const SOURCE_OPTIONS: OptionSheetOption<SheetValue>[] = [
  { value: 'camera', label: 'Take photo' },
  { value: 'library', label: 'Choose from library' },
];
const REMOVE_OPTION: OptionSheetOption<SheetValue> = {
  value: 'remove',
  label: 'Remove photo',
};

export type UsePhotoChoiceOptions = {
  /** Whether a photo is already saved on the server. */
  hasSaved: boolean;
  /** `null` means unchanged. */
  change: PhotoChange | null;
  onChange: (change: PhotoChange | null) => void;
  sheetTitle: string;
  testIDPrefix: string;
};

/**
 * One photo from the camera or library, or removal of the saved one. Render
 * `elements` once; it holds the source sheet and the permission notice.
 */
export function usePhotoChoice({
  hasSaved,
  change,
  onChange,
  sheetTitle,
  testIDPrefix,
}: UsePhotoChoiceOptions): {
  busy: boolean;
  open: () => void;
  elements: ReactNode;
} {
  const [sheetVisible, setSheetVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState<Source | null>(null);

  const canRemove =
    change?.kind === 'new' || (hasSaved && change?.kind !== 'remove');
  const options = canRemove
    ? [...SOURCE_OPTIONS, REMOVE_OPTION]
    : SOURCE_OPTIONS;

  const pick = async (source: Source) => {
    setDenied(null);
    setBusy(true);
    try {
      const result: PickResult =
        source === 'camera' ? await takePhoto() : await pickFromLibrary(1);

      if (result.kind === 'denied') {
        setDenied(result.source);
      } else if (result.kind === 'picked' && result.photos.length > 0) {
        onChange({ kind: 'new', uri: result.photos[0].uri });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelect = (value: SheetValue) => {
    if (value === 'none') return;
    if (value === 'remove') {
      setDenied(null);
      // Dropping a pending photo with nothing saved leaves things as they are.
      onChange(hasSaved ? { kind: 'remove' } : null);
      return;
    }
    setTimeout(() => {
      void pick(value);
    }, PICKER_DELAY_MS);
  };

  const elements = (
    <>
      {denied ? (
        <View
          style={styles.denied}
          testID={`${testIDPrefix}-permission-denied`}
        >
          <Text style={styles.deniedText}>
            {denied === 'camera'
              ? 'Meutch needs camera access to take photos.'
              : 'Meutch needs photo library access to choose a photo.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void Linking.openSettings();
            }}
            testID={`${testIDPrefix}-open-settings`}
          >
            <Text style={styles.settingsLink}>Open settings</Text>
          </Pressable>
        </View>
      ) : null}

      <OptionSheet<SheetValue>
        onClose={() => setSheetVisible(false)}
        onSelect={handleSelect}
        options={options}
        title={sheetTitle}
        value="none"
        visible={sheetVisible}
      />
    </>
  );

  return { busy, open: () => setSheetVisible(true), elements };
}

const styles = StyleSheet.create({
  denied: {
    alignSelf: 'stretch',
    backgroundColor: colors.errorSurface,
    borderRadius: radii.sm,
    gap: spacing[4],
    padding: spacing[12],
  },
  deniedText: {
    color: colors.errorText,
    ...typography.meta,
  },
  settingsLink: {
    ...typography.meta,
    color: colors.primaryDark,
    fontWeight: '700',
  },
});
