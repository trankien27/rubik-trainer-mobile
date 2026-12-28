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
import { useTheme, type AppThemeMode } from '../theme/ThemeContext';
import type { UserDto } from '../types/api';

interface ProfileSettingsScreenProps {
  user: UserDto | null;
  totalSolves: number;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  themeMode: AppThemeMode;
  keepAwakeEnabled: boolean;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
  onToggleThemeMode: (mode: AppThemeMode) => void;
  onToggleKeepAwake: (v: boolean) => void;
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
  themeMode,
  keepAwakeEnabled,
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
  onToggleThemeMode,
  onToggleKeepAwake,
  onToggleInspection,
  onToggleHaptic,
  onToggleHideHud,
  onAuthSuccess,
  onLogout,
  onSyncNow,
  onCheckUpdate,
  onBack,
}: ProfileSettingsScreenProps) {
  const t = useTheme();
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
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

  const handleRegister = async () => {
    if (!regEmail.trim() || !regUsername.trim() || !regDisplayName.trim() || !password) {
      Alert.alert('Thiếu thông tin', 'Vui lòng điền đầy đủ Email, Username, Tên hiển thị và Mật khẩu.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await api.register({
        email: regEmail.trim(),
        username: regUsername.trim(),
        displayName: regDisplayName.trim(),
        password,
      });
      await setAuthTokens(res.token, res.refreshToken);
      onAuthSuccess(res.user);
      setPassword('');
      Alert.alert('Đăng ký thành công', `Chào mừng ${res.user.displayName} đến với RubikTrainer!`);
    } catch (err) {
      Alert.alert('Đăng ký thất bại', err instanceof Error ? err.message : 'Không thể tạo tài khoản.');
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
        <Pressable
          style={[styles.backBtn, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={onBack}
        >
          <ArrowLeft size={16} color={t.ink} />
          <Text style={[styles.backText, { color: t.ink }]}>Quay lại</Text>
        </Pressable>
        <Text style={[styles.title, { color: t.ink }]}>Hồ sơ &amp; Cài đặt</Text>
        <View style={{ width: 72 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Account Card */}
        {user ? (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={styles.userRow}>
              <View style={[styles.avatar, { backgroundColor: t.ink }]}>
                <Text style={[styles.avatarText, { color: t.bg }]}>
                  {user.displayName.slice(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.userName, { color: t.ink }]}>{user.displayName}</Text>
                <Text style={[styles.userSub, { color: t.muted }]}>
                  @{user.username} · {totalSolves} lượt giải
                </Text>
              </View>
              <Pressable style={[styles.logoutBtn, { backgroundColor: t.redSoft }]} onPress={onLogout}>
                <LogOut size={15} color={t.red} />
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={[styles.seg, { backgroundColor: t.segmentBg, marginBottom: 12 }]}>
              <Pressable
                style={[styles.segBtn, authTab === 'login' && { backgroundColor: t.surface }]}
                onPress={() => setAuthTab('login')}
              >
                <Text style={[styles.segText, { color: authTab === 'login' ? t.ink : t.muted }]}>
                  Đăng nhập
                </Text>
              </Pressable>
              <Pressable
                style={[styles.segBtn, authTab === 'register' && { backgroundColor: t.surface }]}
                onPress={() => setAuthTab('register')}
              >
                <Text style={[styles.segText, { color: authTab === 'register' ? t.ink : t.muted }]}>
                  Đăng ký mới
                </Text>
              </Pressable>
            </View>

            {authTab === 'login' ? (
              <>
                <TextInput
                  style={[styles.input, { backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink }]}
                  placeholder="Email hoặc Username"
                  placeholderTextColor={t.muted}
                  autoCapitalize="none"
                  value={emailOrUsername}
                  onChangeText={setEmailOrUsername}
                />
                <TextInput
                  style={[styles.input, { marginTop: 8, backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink }]}
                  placeholder="Mật khẩu"
                  placeholderTextColor={t.muted}
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                />
                <Pressable
                  style={[styles.primaryBtn, { backgroundColor: t.blue }]}
                  onPress={handleLogin}
                  disabled={authLoading}
                >
                  {authLoading ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={[styles.primaryBtnText, { color: t.mode === 'dark' ? '#000' : '#fff' }]}>
                      Đăng nhập RubikTrainer
                    </Text>
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <TextInput
                  style={[styles.input, { backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink }]}
                  placeholder="Email"
                  placeholderTextColor={t.muted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={regEmail}
                  onChangeText={setRegEmail}
                />
                <TextInput
                  style={[styles.input, { marginTop: 8, backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink }]}
                  placeholder="Username (viết liền không dấu)"
                  placeholderTextColor={t.muted}
                  autoCapitalize="none"
                  value={regUsername}
                  onChangeText={setRegUsername}
                />
                <TextInput
                  style={[styles.input, { marginTop: 8, backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink }]}
                  placeholder="Tên hiển thị"
                  placeholderTextColor={t.muted}
                  value={regDisplayName}
                  onChangeText={setRegDisplayName}
                />
                <TextInput
                  style={[styles.input, { marginTop: 8, backgroundColor: t.bg, borderColor: t.borderStrong, color: t.ink }]}
                  placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                  placeholderTextColor={t.muted}
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                />
                <Pressable
                  style={[styles.primaryBtn, { backgroundColor: t.blue }]}
                  onPress={handleRegister}
                  disabled={authLoading}
                >
                  {authLoading ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={[styles.primaryBtnText, { color: t.mode === 'dark' ? '#000' : '#fff' }]}>
                      Tạo tài khoản mới
                    </Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
        )}

        {/* Timer & Display Settings */}
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.sectionLabel, { color: t.muted }]}>CÀI ĐẶT TIMER &amp; GIAO DIỆN</Text>

          <View style={[styles.toggleRow, { borderBottomColor: t.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: t.ink }]}>Chế độ tối (Midnight OLED)</Text>
              <Text style={[styles.toggleSub, { color: t.muted }]}>
                Nền đen tuyệt đối tiết kiệm pin khi luyện đêm
              </Text>
            </View>
            <Switch
              value={themeMode === 'dark'}
              onValueChange={(v) => onToggleThemeMode(v ? 'dark' : 'light')}
            />
          </View>

          <View style={[styles.toggleRow, { borderBottomColor: t.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: t.ink }]}>Giữ màn hình luôn sáng</Text>
              <Text style={[styles.toggleSub, { color: t.muted }]}>
                Chống tắt màn hình khi đang tráo hoặc giải Rubik
              </Text>
            </View>
            <Switch value={keepAwakeEnabled} onValueChange={onToggleKeepAwake} />
          </View>

          <View style={[styles.toggleRow, { borderBottomColor: t.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: t.ink }]}>Đếm ngược Inspection 15s</Text>
              <Text style={[styles.toggleSub, { color: t.muted }]}>
                Cảnh báo rung ở mốc 8s và 12s chuẩn thi đấu WCA
              </Text>
            </View>
            <Switch value={inspectionEnabled} onValueChange={onToggleInspection} />
          </View>

          <View style={[styles.toggleRow, { borderBottomColor: t.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: t.ink }]}>Rung phản hồi (Haptic)</Text>
              <Text style={[styles.toggleSub, { color: t.muted }]}>
                Rung khi chuyển xanh sẵn sàng và cảnh báo 8s/12s
              </Text>
            </View>
            <Switch value={hapticEnabled} onValueChange={onToggleHaptic} />
          </View>

          <View style={[styles.toggleRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: t.ink }]}>Ẩn HUD khi đang chạy</Text>
              <Text style={[styles.toggleSub, { color: t.muted }]}>
                Làm mờ thanh điều hướng để tập trung tối đa
              </Text>
            </View>
            <Switch value={hideHudRunning} onValueChange={onToggleHideHud} />
          </View>
        </View>

        {/* Offline Sync Status Card */}
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.sectionLabel, { color: t.muted }]}>ĐỒNG BỘ NGOẠI TUYẾN</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {isOnline ? <Cloud size={18} color={t.green} /> : <CloudOff size={18} color={t.orange} />}
              <View style={{ flex: 1 }}>
                <Text style={[styles.toggleTitle, { color: t.ink }]}>
                  {isOnline ? 'Đang trực tuyến' : 'Chế độ ngoại tuyến'}
                </Text>
                <Text style={[styles.toggleSub, { color: t.muted }]}>
                  {pendingSyncCount > 0
                    ? `Còn ${pendingSyncCount} mục chờ tự động đồng bộ`
                    : 'Tất cả lượt giải & CFOP đã đồng bộ ✓'}
                </Text>
              </View>
            </View>
            <Pressable
              style={[styles.updateBtn, { backgroundColor: t.blueSoft }]}
              onPress={() => void onSyncNow()}
              disabled={isSyncing}
            >
              {isSyncing ? (
                <ActivityIndicator size="small" color={t.blue} />
              ) : (
                <>
                  <RefreshCw size={13} color={t.blue} />
                  <Text style={[styles.updateBtnText, { color: t.blue }]}>Đồng bộ</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>

        {/* App Update Card */}
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.sectionLabel, { color: t.muted }]}>PHIÊN BẢN &amp; CẬP NHẬT</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text style={[styles.toggleTitle, { color: t.ink }]}>RubikTrainer Mobile</Text>
              <Text style={[styles.toggleSub, { fontFamily: t.mono, color: t.muted }]}>
                v{getCurrentAppVersion()} · {themeMode === 'dark' ? 'Midnight OLED' : 'Stackmat Pure'}
              </Text>
            </View>
            <Pressable
              style={[styles.updateBtn, { backgroundColor: t.blueSoft }]}
              onPress={handleManualUpdate}
              disabled={checkingUpdate}
            >
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={t.blue} />
              ) : (
                <>
                  <Download size={14} color={t.blue} />
                  <Text style={[styles.updateBtnText, { color: t.blue }]}>Kiểm tra</Text>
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
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  backText: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 15, fontWeight: '900' },
  content: { paddingHorizontal: 14, paddingBottom: 24, gap: 12 },
  card: { borderWidth: 1, borderRadius: 18, padding: 15 },
  sectionLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginBottom: 10 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  segText: { fontSize: 12, fontWeight: '700' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontWeight: '900', fontSize: 15 },
  userName: { fontSize: 15, fontWeight: '800' },
  userSub: { fontSize: 12, marginTop: 2 },
  logoutBtn: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 42, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, fontSize: 13.5 },
  primaryBtn: { marginTop: 10, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontSize: 14, fontWeight: '800' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  toggleTitle: { fontSize: 13, fontWeight: '700' },
  toggleSub: { fontSize: 11, marginTop: 2 },
  updateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 34,
  },
  updateBtnText: { fontSize: 12, fontWeight: '800' },
});
