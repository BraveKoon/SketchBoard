import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../theme';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ label, onPress, variant = 'primary', big, disabled, style }: {
  label: string; onPress: () => void; variant?: Variant; big?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn, big && styles.big,
        variant === 'primary' && { backgroundColor: pressed ? colors.accentPress : colors.accent },
        variant === 'secondary' && { backgroundColor: pressed ? colors.sunken : colors.surface, borderWidth: 1.5, borderColor: colors.border },
        variant === 'ghost' && { backgroundColor: pressed ? colors.sunken : 'transparent' },
        variant === 'danger' && { backgroundColor: pressed ? '#F3D9D6' : colors.surface, borderWidth: 1.5, borderColor: colors.border },
        disabled && { opacity: 0.45 },
        style,
      ]}
    >
      <Text style={[styles.btnText, big && styles.bigText,
        variant === 'primary' && { color: '#fff' }, variant === 'danger' && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

/** Small round icon-like button used in the top bar (undo, redo, zoom…). */
export function IconButton({ label, glyph, onPress, disabled }: { label: string; glyph: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.icon, pressed && { backgroundColor: colors.sunken }, disabled && { opacity: 0.35 }]}
    >
      <Text style={styles.iconText}>{glyph}</Text>
    </Pressable>
  );
}

/** App mark drawn with plain Views (no image asset needed). */
export function LogoMark({ size = 72 }: { size?: number }) {
  const s = size / 72;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 46 * s, height: 33 * s, borderRadius: 7 * s, backgroundColor: '#fff' }} />
      <View style={{ position: 'absolute', left: 25 * s, top: 34 * s, width: 24 * s, height: 5 * s, borderRadius: 3 * s, backgroundColor: '#C9532F', transform: [{ rotate: '-18deg' }] }} />
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 48, paddingHorizontal: 18, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  big: { minHeight: 58, borderRadius: radius.md + 2 },
  btnText: { fontSize: 16, fontWeight: '700', color: colors.text },
  bigText: { fontSize: 18 },
  icon: { minWidth: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, fontWeight: '700', color: colors.text },
});
