import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { SP } from '../theme/stackmatPure';
import type { ReleaseInfo } from '../lib/appUpdater';

interface UpdateModalsProps {
  currentVersion: string;
  release: ReleaseInfo | null;
  showPromptModal: boolean;
  isDownloading: boolean;
  downloadProgress: number;
  showInstallModal: boolean;
  onDismissPrompt: () => void;
  onConfirmDownload: () => void;
  onDismissInstall: () => void;
  onConfirmInstall: () => void;
}

function parseReleaseNotes(raw: string): string[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    // Filter out auto-generated GitHub compare link noise
    .filter((line) => !line.toLowerCase().includes('full changelog'))
    .filter((line) => !/^#{1,3}\s+/.test(line))
    .map((line) =>
      line
        .replace(/^[-*•]\s+/, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/`(.*?)`/g, '$1')
        .trim()
    )
    .filter(Boolean);

  return lines.length > 0 ? lines : ['Cải thiện hiệu năng, độ ổn định và sửa lỗi.'];
}

export function UpdateModals({
  currentVersion,
  release,
  showPromptModal,
  isDownloading,
  downloadProgress,
  showInstallModal,
  onDismissPrompt,
  onConfirmDownload,
  onDismissInstall,
  onConfirmInstall,
}: UpdateModalsProps) {
  const bulletNotes = useMemo(
    () => (release ? parseReleaseNotes(release.notes) : []),
    [release]
  );

  return (
    <>
      {/* Background download mini pill (non-blocking) */}
      {isDownloading && release ? (
        <View style={styles.bgPillWrap} pointerEvents="none">
          <View style={styles.bgPill}>
            <ActivityIndicator size="small" color={SP.blue} />
            <Text style={styles.bgPillText}>
              Đang tải bản cập nhật v{release.version}... {downloadProgress}%
            </Text>
          </View>
        </View>
      ) : null}

      {/* Popup 1: Ask user whether to update + structured "What's New" notes */}
      <Modal
        visible={showPromptModal && Boolean(release)}
        transparent
        animationType="fade"
        onRequestClose={onDismissPrompt}
      >
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>BẢN CẬP NHẬT MỚI</Text>
            </View>
            <Text style={styles.title}>
              RubikTrainer v{release?.version} đã sẵn sàng
            </Text>
            <Text style={styles.sub}>
              Hiện tại: v{currentVersion} → Mới nhất: v{release?.version}
            </Text>

            <View style={styles.notesHeader}>
              <Sparkles size={13} color={SP.blue} />
              <Text style={styles.notesHeaderText}>CÓ GÌ MỚI TRONG BẢN NÀY</Text>
            </View>

            <ScrollView style={styles.notesBox} contentContainerStyle={styles.notesContent}>
              {bulletNotes.map((item, idx) => (
                <View key={idx} style={styles.bulletRow}>
                  <View style={styles.bulletDot} />
                  <Text style={styles.notesText}>{item}</Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.actions}>
              <Pressable style={[styles.btn, styles.btnGhost]} onPress={onDismissPrompt}>
                <Text style={styles.btnGhostText}>Để sau</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.btnPrimary]} onPress={onConfirmDownload}>
                <Text style={styles.btnPrimaryText}>Cập nhật ngay</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Popup 2: Download finished -> ask to install */}
      <Modal
        visible={showInstallModal && Boolean(release)}
        transparent
        animationType="fade"
        onRequestClose={onDismissInstall}
      >
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <View
              style={[
                styles.badge,
                { backgroundColor: SP.greenSoft, borderColor: SP.greenBorder },
              ]}
            >
              <Text style={[styles.badgeText, { color: SP.green }]}>TẢI HOÀN TẤT</Text>
            </View>
            <Text style={styles.title}>Ứng dụng đã tải xong cập nhật</Text>
            <Text style={styles.sub}>
              Bản cập nhật v{release?.version} đã sẵn sàng trên máy. Bạn có muốn tiến hành cài đặt ngay không?
            </Text>

            <View style={styles.actions}>
              <Pressable style={[styles.btn, styles.btnGhost]} onPress={onDismissInstall}>
                <Text style={styles.btnGhostText}>Để sau</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.btnGreen]} onPress={onConfirmInstall}>
                <Text style={styles.btnPrimaryText}>Cài đặt ngay</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bgPillWrap: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50,
  },
  bgPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  bgPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: SP.ink,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 18, 20, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: SP.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: SP.border,
    padding: 20,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: SP.orangeSoft,
    borderColor: SP.orangeBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: SP.orange,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: SP.ink,
    marginBottom: 4,
  },
  sub: {
    fontSize: 13,
    lineHeight: 19,
    color: SP.muted,
    marginBottom: 14,
  },
  notesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 7,
  },
  notesHeaderText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: SP.blue,
  },
  notesBox: {
    maxHeight: 170,
    backgroundColor: SP.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SP.border,
    marginBottom: 16,
  },
  notesContent: {
    padding: 12,
    gap: 8,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: SP.blue,
    marginTop: 6,
    flexShrink: 0,
  },
  notesText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18.5,
    color: SP.inkSoft,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhost: {
    backgroundColor: SP.surfaceMuted,
    borderWidth: 1,
    borderColor: SP.border,
  },
  btnGhostText: {
    fontSize: 14,
    fontWeight: '700',
    color: SP.ink,
  },
  btnPrimary: {
    backgroundColor: SP.blue,
  },
  btnGreen: {
    backgroundColor: SP.green,
  },
  btnPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
});
