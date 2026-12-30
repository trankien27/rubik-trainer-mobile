import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Calendar, Dumbbell, Swords, Timer, Trophy } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeContext';

export type TabKey = 'timer' | 'practice' | 'daily' | 'solo' | 'rank';

interface BottomDockProps {
  activeTab: TabKey;
  dailyIncomplete: boolean;
  soloBadgeCount?: number;
  onSelect: (tab: TabKey) => void;
}

const TABS: Array<{ key: TabKey; label: string; Icon: typeof Timer }> = [
  { key: 'timer', label: 'Bấm giờ', Icon: Timer },
  { key: 'practice', label: 'Luyện tập', Icon: Dumbbell },
  { key: 'daily', label: 'Daily', Icon: Calendar },
  { key: 'solo', label: 'Solo', Icon: Swords },
  { key: 'rank', label: 'BXH', Icon: Trophy },
];

export function BottomDock({
  activeTab,
  dailyIncomplete,
  soloBadgeCount = 0,
  onSelect,
}: BottomDockProps) {
  const t = useTheme();
  return (
    <View
      style={[
        styles.dock,
        { backgroundColor: t.surface, borderColor: t.border },
      ]}
    >
      {TABS.map(({ key, label, Icon }) => {
        const active = activeTab === key;
        return (
          <Pressable
            key={key}
            style={[styles.item, active && { backgroundColor: t.blueSoft }]}
            onPress={() => onSelect(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            {key === 'daily' && dailyIncomplete ? (
              <View style={[styles.dot, { backgroundColor: t.orange }]} />
            ) : null}
            {key === 'solo' && soloBadgeCount > 0 ? (
              <View style={[styles.dot, { backgroundColor: t.red }]} />
            ) : null}
            <Icon size={19} color={active ? t.blue : t.muted} strokeWidth={2.2} />
            <Text
              style={[styles.label, { color: active ? t.blue : t.muted }]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginBottom: 8,
    marginTop: 4,
    borderWidth: 1,
    borderRadius: 22,
    padding: 5,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  item: {
    flex: 1,
    minHeight: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    position: 'relative',
  },
  label: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dot: {
    position: 'absolute',
    top: 6,
    right: '26%',
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
