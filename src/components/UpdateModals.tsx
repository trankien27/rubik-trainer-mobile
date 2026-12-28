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
import { useTheme } from '../theme/ThemeContext';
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
  const t = useTheme();
  const bulletNotes = useMemo(
    () => (release ? parseReleaseNotes(release.notes) : []),
    [release]
  );

  return (
    <>
      {isDownloading && release ? (
        <View style={styles.bgPillWrap} pointerEvents="none">
          <View style={[styles.bgPill, { backgroundColor: t.surface, borderColor: t.borderStrong }]}>
            <ActivityIndicator size="small" color={t.blue} />
            <Text style={[styles.bgPillText, { color: t.ink }]}>
              Đang tải bản cập nhật v{release.version}... {downloadProgress}%
            </Text>
          </View>
        </View>
      ) : null}

      <Modal
        visible={showPromptModal && Boolean(release)}
        transparent
        animationType="fade"
        onRequestClose={onDismissPrompt}
      >
        <View style={styles.backdrop}>
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={[styles.badge, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
              <Text style={[styles.badgeText, { color: t.orange }]}>BẢN CẬP NHẬT MỚI</Text>
            </View>
            <Text style={[styles.title, { color: t.ink }]}>
              RubikTrainer v{release?.version} đã sẵn sàng
            </Text>
            <Text style={[styles.sub, { color: t.muted }]}>
              Hiện tại: v{currentVersion} → Mới nhất: v{release?.version}
            </Text>

            <View style={styles.notesHeader}>
              <Sparkles size={13} color={t.blue} />
              <Text style={[styles.notesHeaderText, { color: t.blue }]}>CÓ GÌ MỚI TRONG BẢN NÀY</Text>
            </View>

            <ScrollView
              style={[styles.notesBox, { backgroundColor: t.bg, borderColor: t.border }]}
              contentContainerStyle={styles.notesContent}
            >
              {bulletNotes.map((item, idx) => (
                <View key={idx} style={styles.bulletRow}>
                  <View style={[styles.bulletDot, { backgroundColor: t.blue }]} />
                  <Text style={[styles.notesText, { color: t.inkSoft }]}>{item}</Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.actions}>
              <Pressable
                style={[styles.btn, { backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border }]}
                onPress={onDismissPrompt}
              >
                <Text style={[styles.btnGhostText, { color: t.ink }]}>Để sau</Text>
              </Pressable>
              <Pressable style={[styles.btn, { backgroundColor: t.blue }]} onPress={onConfirmDownload}>
                <Text style={[styles.btnPrimaryText, { color: t.mode === 'dark' ? '#000' : '#fff' }]}>
                  Cập nhật ngay
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showInstallModal && Boolean(release)}
        transparent
        animationType="fade"
        onRequestClose={onDismissInstall}
      >
        <View style={styles.backdrop}>
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={[styles.badge, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
              <Text style={[styles.badgeText, { color: t.green }]}>TẢI HOÀN TẤT</Text>
            </View>
            <Text style={[styles.title, { color: t.ink }]}>Ứng dụng đã tải xong cập nhật</Text>
            <Text style={[styles.sub, { color: t.muted }]}>
              Bản cập nhật v{release?.version} đã sẵn sàng trên máy. Bạn có muốn tiến hành cài đặt ngay không?
            </Text>

            <View style={styles.actions}>
              <Pressable
                style={[styles.btn, { backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border }]}
                onPress={onDismissInstall}
              >
                <Text style={[styles.btnGhostText, { color: t.ink }]}>Để sau</Text>
              </Pressable>
              <Pressable style={[styles.btn, { backgroundColor: t.green }]} onPress={onConfirmInstall}>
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
  bgPillWrap: { position: 'absolute', top: 54, left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  bgPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 4,
  },
  bgPillText: { fontSize: 12, fontWeight: '700' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: { width: '100%', maxWidth: 360, borderRadius: 22, borderWidth: 1, padding: 20 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  sub: { fontSize: 13, lineHeight: 19, marginBottom: 14 },
  notesHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 7 },
  notesHeaderText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  notesBox: { maxHeight: 170, borderRadius: 14, borderWidth: 1, marginBottom: 16 },
  notesContent: { padding: 12, gap: 8 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bulletDot: { width: 6, height: 6, borderRadius: 3, marginTop: 6, flexShrink: 0 },
  notesText: { flex: 1, fontSize: 12.5, lineHeight: 18.5, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnGhostText: { fontSize: 14, fontWeight: '700' },
  btnPrimaryText: { fontSize: 14, fontWeight: '800', color: '#ffffff' },
});
