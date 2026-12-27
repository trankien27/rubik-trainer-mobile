import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen, Calendar, Swords, Timer, Trophy } from 'lucide-react-native';
import { SP } from '../theme/stackmatPure';

export type TabKey = 'timer' | 'daily' | 'solo' | 'handbook' | 'rank';

interface BottomDockProps {
  activeTab: TabKey;
  dailyIncomplete: boolean;
  onSelect: (tab: TabKey) => void;
}

const TABS: Array<{ key: TabKey; label: string; Icon: typeof Timer }> = [
  { key: 'timer', label: 'Bấm giờ', Icon: Timer },
  { key: 'daily', label: 'Daily', Icon: Calendar },
  { key: 'solo', label: 'Solo 1v1', Icon: Swords },
  { key: 'handbook', label: 'CFOP', Icon: BookOpen },
  { key: 'rank', label: 'Xếp hạng', Icon: Trophy },
];

export function BottomDock({ activeTab, dailyIncomplete, onSelect }: BottomDockProps) {
  return (
    <View style={styles.dock}>
      {TABS.map(({ key, label, Icon }) => {
        const active = activeTab === key;
        return (
          <Pressable
            key={key}
            style={[styles.item, active && styles.itemActive]}
            onPress={() => onSelect(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            {key === 'daily' && dailyIncomplete ? <View style={styles.dot} /> : null}
            <Icon size={19} color={active ? SP.blue : SP.muted} strokeWidth={2.2} />
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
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
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 22,
    padding: 5,
    shadowColor: '#000',
    shadowOpacity: 0.06,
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
  itemActive: {
    backgroundColor: SP.blueSoft,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: SP.muted,
  },
  labelActive: {
    color: SP.blue,
  },
  dot: {
    position: 'absolute',
    top: 6,
    right: '26%',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: SP.orange,
  },
});
