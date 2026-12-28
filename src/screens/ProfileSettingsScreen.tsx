import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowLeft, Cloud, CloudOff, Download, LogOut, RefreshCw } from 'lucide-react-native';
import { api, setAuthTokens } from '../lib/api';
import { getCurrentAppVersion } from '../lib/appUpdater';
import { SP } from '../theme/stackmatPure';
import type { UserDto } from '../types/api';

interface ProfileSettingsScreenProps {
  user: UserDto | null;
  totalSolves: number;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
  onToggleInspection: (v: boolean) => void;
  onToggleHaptic: (v: boolean) => void;
  onToggleHideHud: (v: boolean) => void;
  onAuthSuccess: (user: UserDto) => void;
  onLogout: () => void;
  onSyncNow: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onBack: () => void;
}

export function ProfileSettingsScreen({
  user,
  totalSolves,
  isOnline,
  pendingSyncCount,
  isSyncing,
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
  onToggleInspection,
  onToggleHaptic,
  onToggleHideHud,
  onAuthSuccess,
  onLogout,
  onSyncNow,
  onCheckUpdate,
  onBack,
}: ProfileSettingsScreenProps) {
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleLogin = async () => {
    if (!emailOrUsername.trim() || !password) {
      Alert.alert('Thiếu thông tin', 'Nhập tên đăng nhập/email và mật khẩu.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await api.login({ emailOrUsername: emailOrUsername.trim(), password });
      await setAuthTokens(res.token, res.refreshToken);
      onAuthSuccess(res.user);
      setPassword('');
      Alert.alert('Đăng nhập thành công', `Chào mừng ${res.user.displayName}!`);
    } catch (err) {
      Alert.alert('Đăng nhập thất bại', err instanceof Error ? err.message : 'Kiểm tra kết nối máy chủ.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleManualUpdate = async () => {
    setCheckingUpdate(true);
    try {
      await onCheckUpdate();
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={onBack}>
          <ArrowLeft size={16} color={SP.ink} />
          <Text style={styles.backText}>Quay lại</Text>
        </Pressable>
        <Text style={styles.title}>Hồ sơ &amp; Cài đặt</Text>
        <View style={{ width: 72 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Account Card */}
        {user ? (
          <View style={styles.card}>
            <View style={styles.userRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {user.displayName.slice(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.userName}>{user.displayName}</Text>
                <Text style={styles.userSub}>
                  @{user.username} · {totalSolves} lượt giải
                </Text>
              </View>
              <Pressable style={styles.logoutBtn} onPress={onLogout}>
                <LogOut size={15} color={SP.red} />
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>ĐĂNG NHẬP ĐỒNG BỘ BACKEND</Text>
            <TextInput
              style={styles.input}
              placeholder="Email hoặc Username"
              placeholderTextColor={SP.muted}
              autoCapitalize="none"
              value={emailOrUsername}
              onChangeText={setEmailOrUsername}
            />
            <TextInput
              style={[styles.input, { marginTop: 8 }]}
              placeholder="Mật khẩu"
              placeholderTextColor={SP.muted}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <Pressable style={styles.primaryBtn} onPress={handleLogin} disabled={authLoading}>
              {authLoading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>Đăng nhập RubikTrainer</Text>
              )}
            </Pressable>
          </View>
        )}

        {/* Timer Settings */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>CÀI ĐẶT WCA TIMER</Text>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Đếm ngược Inspection 15s</Text>
              <Text style={styles.toggleSub}>Bắt đầu 15s quan sát chuẩn WCA trước khi bấm</Text>
            </View>
            <Switch value={inspectionEnabled} onValueChange={onToggleInspection} />
          </View>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Rung phản hồi (Haptic)</Text>
              <Text style={styles.toggleSub}>Rung nhẹ khi đồng hồ chuyển xanh sẵn sàng</Text>
            </View>
            <Switch value={hapticEnabled} onValueChange={onToggleHaptic} />
          </View>
          <View style={[styles.toggleRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Ẩn HUD khi đang chạy</Text>
              <Text style={styles.toggleSub}>Làm mờ thanh điều hướng để tập trung tối đa</Text>
            </View>
            <Switch value={hideHudRunning} onValueChange={onToggleHideHud} />
          </View>
        </View>

        {/* Offline Sync Status Card */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>ĐỒNG BỘ NGOẠI TUYẾN</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {isOnline ? (
                <Cloud size={18} color={SP.green} />
              ) : (
                <CloudOff size={18} color={SP.orange} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleTitle}>
                  {isOnline ? 'Đang trực tuyến' : 'Chế độ ngoại tuyến'}
                </Text>
                <Text style={styles.toggleSub}>
                  {pendingSyncCount > 0
                    ? `Còn ${pendingSyncCount} mục chờ tự động đồng bộ`
                    : 'Tất cả lượt giải & CFOP đã đồng bộ ✓'}
                </Text>
              </View>
            </View>
            <Pressable
              style={styles.updateBtn}
              onPress={() => void onSyncNow()}
              disabled={isSyncing}
            >
              {isSyncing ? (
                <ActivityIndicator size="small" color={SP.blue} />
              ) : (
                <>
                  <RefreshCw size={13} color={SP.blue} />
                  <Text style={styles.updateBtnText}>Đồng bộ</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>

        {/* App Update Card */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>PHIÊN BẢN &amp; CẬP NHẬT</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text style={styles.toggleTitle}>RubikTrainer Mobile</Text>
              <Text style={[styles.toggleSub, { fontFamily: SP.mono }]}>
                v{getCurrentAppVersion()} · Stackmat Pure
              </Text>
            </View>
            <Pressable
              style={styles.updateBtn}
              onPress={handleManualUpdate}
              disabled={checkingUpdate}
            >
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={SP.blue} />
              ) : (
                <>
                  <Download size={14} color={SP.blue} />
                  <Text style={styles.updateBtnText}>Kiểm tra</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  backText: { fontSize: 12, fontWeight: '700', color: SP.ink },
  title: { fontSize: 15, fontWeight: '900', color: SP.ink },
  content: { paddingHorizontal: 14, paddingBottom: 24, gap: 12 },
  card: {
    backgroundColor: SP.surface,
    borderWidth: 1,
    borderColor: SP.border,
    borderRadius: 18,
    padding: 15,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: SP.muted,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: SP.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  userName: { fontSize: 15, fontWeight: '800', color: SP.ink },
  userSub: { fontSize: 12, color: SP.muted, marginTop: 2 },
  logoutBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SP.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    minHeight: 42,
    backgroundColor: SP.bg,
    borderWidth: 1,
    borderColor: SP.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: SP.ink,
  },
  primaryBtn: {
    marginTop: 10,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: SP.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '800', color: '#ffffff' },
  saveBtn: {
    minWidth: 58,
    minHeight: 42,
    borderRadius: 11,
    backgroundColor: SP.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontSize: 13, fontWeight: '800', color: '#fff' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#efefe9',
  },
  toggleTitle: { fontSize: 13, fontWeight: '700', color: SP.ink },
  toggleSub: { fontSize: 11, color: SP.muted, marginTop: 2 },
  updateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SP.blueSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 34,
  },
  updateBtnText: { fontSize: 12, fontWeight: '800', color: SP.blue },
});
