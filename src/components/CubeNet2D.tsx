import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { applyScramble, FACE_COLORS, type FaceKey } from '../lib/cubeEngine';

interface CubeNet2DProps {
  scramble: string;
  stickerSize?: number;
}

export function CubeNet2D({ scramble, stickerSize = 8 }: CubeNet2DProps) {
  const cube = useMemo(() => applyScramble(scramble), [scramble]);
  const faceWidth = stickerSize * 3 + 4;

  const renderFace = (faceKey: FaceKey) => (
    <View style={[styles.face, { width: faceWidth }]}>
      {cube[faceKey].map((colorKey, idx) => (
        <View
          key={idx}
          style={[
            styles.sticker,
            {
              width: stickerSize,
              height: stickerSize,
              backgroundColor: FACE_COLORS[colorKey],
            },
          ]}
        />
      ))}
    </View>
  );

  const empty = <View style={{ width: faceWidth, height: faceWidth }} />;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {empty}
        {renderFace('U')}
        {empty}
        {empty}
      </View>
      <View style={styles.row}>
        {renderFace('L')}
        {renderFace('F')}
        {renderFace('R')}
        {renderFace('B')}
      </View>
      <View style={styles.row}>
        {empty}
        {renderFace('D')}
        {empty}
        {empty}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 3,
  },
  face: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 1.5,
  },
  sticker: {
    borderRadius: 1.5,
    borderWidth: 0.5,
    borderColor: 'rgba(17,18,20,0.16)',
  },
});
