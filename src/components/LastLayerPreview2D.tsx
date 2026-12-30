import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { computeLastLayerCase, LL_COLORS } from '../lib/lastLayerEngine';

interface LastLayerPreview2DProps {
  algorithm: string;
  size?: number;
}

/**
 * Pure React Native Top-Down 2D Last-Layer Diagram (U-face 3x3 + 12 side strips)
 * for instant ZBLL / COLL / OLL / PLL case recognition.
 */
export function LastLayerPreview2D({ algorithm, size = 72 }: LastLayerPreview2DProps) {
  const ll = useMemo(() => computeLastLayerCase(algorithm), [algorithm]);

  const cell = Math.floor(size * 0.21);
  const gap = Math.max(1.5, Math.round(size * 0.025));
  const strip = Math.max(6, Math.round(size * 0.1));
  const gridSize = cell * 3 + gap * 2;
  const pad = Math.max(2, Math.round(size * 0.03));

  return (
    <View style={[styles.root, { width: size, height: size }]}>
      {/* Top strip (B2, B1, B0) */}
      <View style={[styles.hStrip, { gap, width: gridSize }]}>
        {ll.top.map((face, i) => (
          <View
            key={`t-${i}`}
            style={[
              styles.sticker,
              {
                width: cell,
                height: strip,
                backgroundColor: LL_COLORS[face],
              },
            ]}
          />
        ))}
      </View>

      {/* Middle row: Left strip + 3x3 U face + Right strip */}
      <View style={[styles.midRow, { gap: pad }]}>
        <View style={[styles.vStrip, { gap, height: gridSize }]}>
          {ll.left.map((face, i) => (
            <View
              key={`l-${i}`}
              style={[
                styles.sticker,
                {
                  width: strip,
                  height: cell,
                  backgroundColor: LL_COLORS[face],
                },
              ]}
            />
          ))}
        </View>

        <View
          style={[
            styles.uBox,
            {
              width: gridSize + pad * 2,
              height: gridSize + pad * 2,
              padding: pad,
              gap,
            },
          ]}
        >
          {[0, 1, 2].map((row) => (
            <View key={`r-${row}`} style={{ flexDirection: 'row', gap }}>
              {[0, 1, 2].map((col) => {
                const face = ll.u[row * 3 + col];
                return (
                  <View
                    key={`u-${row}-${col}`}
                    style={[
                      styles.sticker,
                      {
                        width: cell,
                        height: cell,
                        backgroundColor: LL_COLORS[face],
                      },
                    ]}
                  />
                );
              })}
            </View>
          ))}
        </View>

        <View style={[styles.vStrip, { gap, height: gridSize }]}>
          {ll.right.map((face, i) => (
            <View
              key={`r-${i}`}
              style={[
                styles.sticker,
                {
                  width: strip,
                  height: cell,
                  backgroundColor: LL_COLORS[face],
                },
              ]}
            />
          ))}
        </View>
      </View>

      {/* Bottom strip (F0, F1, F2) */}
      <View style={[styles.hStrip, { gap, width: gridSize }]}>
        {ll.bottom.map((face, i) => (
          <View
            key={`b-${i}`}
            style={[
              styles.sticker,
              {
                width: cell,
                height: strip,
                backgroundColor: LL_COLORS[face],
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  hStrip: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vStrip: {
    justifyContent: 'center',
  },
  uBox: {
    backgroundColor: '#18181b',
    borderRadius: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sticker: {
    borderRadius: 2,
    borderWidth: 0.75,
    borderColor: '#18181b',
  },
});
