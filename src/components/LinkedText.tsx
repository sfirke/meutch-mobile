import { router, type Href } from 'expo-router';
import { Text, type TextProps } from 'react-native';

import { splitLinks } from '../lib/linkify';
import { openExternalUrl } from '../lib/openExternalUrl';
import { getScreenForWebUrl } from '../lib/webLinks';
import { colors } from '../theme';

export type LinkedTextProps = TextProps & {
  text: string;
  linkColor?: string;
};

function openLink(url: string) {
  const screen = getScreenForWebUrl(url);

  if (screen) {
    router.push(screen as Href);
  } else {
    openExternalUrl(url);
  }
}

// Text whose http(s) and www. urls are tappable. Links to a Meutch item,
// request or circle open its screen; the rest open outside the app.
export function LinkedText({
  text,
  linkColor = colors.primaryDark,
  ...textProps
}: LinkedTextProps) {
  const segments = splitLinks(text);

  if (!segments.some((segment) => segment.kind === 'link')) {
    return <Text {...textProps}>{text}</Text>;
  }

  return (
    <Text {...textProps}>
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          segment.text
        ) : (
          <Text
            accessibilityRole="link"
            key={index}
            onPress={() => openLink(segment.href)}
            style={{ color: linkColor, textDecorationLine: 'underline' }}
          >
            {segment.text}
          </Text>
        ),
      )}
    </Text>
  );
}
