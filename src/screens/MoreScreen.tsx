import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  Flame,
  FlaskConical,
  Layers,
  ListOrdered,
  RefreshCw,
  Settings,
  Sparkles,
} from 'lucide-react-native';
import { CfopLabPanel } from '../components/CfopLabPanel';
import { CfopSplitPanel } from '../components/CfopSplitPanel';
import { DailyOllPllPanel } from '../components/DailyOllPllPanel';
import { LlComboPanel } from '../components/LlComboPanel';
import { PlayerAnalyticsPanel } from '../components/PlayerAnalyticsPanel';
import { SolvesManagerPanel } from '../components/SolvesManagerPanel';
import { CFOP_HANDBOOK, type CfopCategoryKey } from '../data/cfopHandbook';
import { getCurrentAppVersion } from '../lib/appUpdater';
import { ALL_OLL_CASES, ALL_PLL_CASES } from '../lib/dailyOllPll';
import { getVietnamDateKey } from '../lib/offlineSync';
import { HandbookScreen } from './HandbookScreen';
import { useTheme } from '../theme/ThemeContext';
import type { SessionDto, SolveDto, SolvePenalty, UserDto } from '../types/api';

type ToolView =
  | 'menu'
  | 'handbook'
  | 'zbll'
  | 'daily_oll_pll'
  | 'll_combo'
  | 'cfop_splits'
  | 'cfop_lab'
  | 'solves_manager'
  | 'analytics';

interface MoreScreenProps {
  user: UserDto | null;
  sessions: SessionDto[];
  solves: SolveDto[];
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  hideHudRunning: boolean;
  learnedIds: Set<string>;
  onToggleLearned: (caseId: string, category: CfopCategoryKey) => void;
  onUpdateSolvePenalty: (solveId: string, penalty: SolvePenalty) => Promise<void>;
  onDeleteSolve: (solveId: string) => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onOpenSettings: () => void;
}

const TOOL_TITLES: Record<Exclude<ToolView, 'menu'>, string> = {
  handbook: 'Cẩm nang CFOP',
  zbll: 'Bộ công thức ZBLL',
  daily_oll_pll: 'OLL + PLL Daily',
  ll_combo: 'Combo OLL + PLL',
  cfop_splits: 'Đo 4 pha CFOP',
  cfop_lab: 'CFOP Lab',
  solves_manager: 'Quản lý lượt giải',
  analytics: 'Phân tích người chơi',
};

export function MoreScreen({
  user,
  sessions,
  solves,
  isOnline,
  pendingSyncCount,
  isSyncing,
  inspectionEnabled,
  hapticEnabled,
  hideHudRunning,
  learnedIds,
  onToggleLearned,
  onUpdateSolvePenalty,
  onDeleteSolve,
  onRefreshWorkspace,
  onSyncNow,
  onCheckUpdate,
  onOpenSettings,
}: MoreScreenProps) {
  const t = useTheme();
  const [tool, setTool] = useState<ToolView>('menu');
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const todayKey = getVietnamDateKey();

  const unlearnedOll = useMemo(
    () => ALL_OLL_CASES.filter((c) => !learnedIds.has(c.item.id)).length,
    [learnedIds]
  );
  const unlearnedPll = useMemo(
    () => ALL_PLL_CASES.filter((c) => !learnedIds.has(c.item.id)).length,
    [learnedIds]
  );
  const zbllLearnedCount = useMemo(() => {
    let count = 0;
    for (const g of CFOP_HANDBOOK.zbll) {
      for (const c of g.cases) {
        if (learnedIds.has(c.id)) count++;
      }
    }
    return count;
  }, [learnedIds]);

  const handleManualUpdate = async () => {
    setCheckingUpdate(true);
    try {
      await onCheckUpdate();
    } finally {
      setCheckingUpdate(false);
    }
  };

  if (tool !== 'menu') {
    return (
      <View style={styles.root}>
        <View style={styles.subHeader}>
          <Pressable
            style={[styles.backBtn, { backgroundColor: t.surface, borderColor: t.border }]}
            onPress={() => setTool('menu')}
          >
            <ArrowLeft size={15} color={t.ink} />
            <Text style={[styles.backText, { color: t.ink }]}>Luyện tập</Text>
          </Pressable>
          <Text style={[styles.subTitle, { color: t.ink }]} numberOfLines={1}>
            {TOOL_TITLES[tool]}
          </Text>
          <View style={{ width: 72 }} />
        </View>

        {tool === 'handbook' || tool === 'zbll' ? (
          <HandbookScreen
            isLoggedIn={Boolean(user)}
            inspectionEnabled={inspectionEnabled}
            hapticEnabled={hapticEnabled}
            hideHudRunning={hideHudRunning}
            learnedIds={learnedIds}
            initialCategory={tool === 'zbll' ? 'zbll' : 'pll'}
            onToggleLearned={onToggleLearned}
          />
        ) : tool === 'daily_oll_pll' ? (
          <DailyOllPllPanel
            todayKey={todayKey}
            hapticEnabled={hapticEnabled}
            learnedIds={learnedIds}
            onToggleLearned={onToggleLearned}
          />
        ) : tool === 'll_combo' ? (
          <LlComboPanel
            isLoggedIn={Boolean(user)}
            isOnline={isOnline}
            hapticEnabled={hapticEnabled}
            learnedIds={learnedIds}
          />
        ) : tool === 'cfop_splits' ? (
          <CfopSplitPanel
            inspectionEnabled={inspectionEnabled}
            hapticEnabled={hapticEnabled}
            hideHudRunning={hideHudRunning}
          />
        ) : tool === 'cfop_lab' ? (
          <CfopLabPanel hapticEnabled={hapticEnabled} />
        ) : tool === 'solves_manager' ? (
          <SolvesManagerPanel
            user={user}
            isOnline={isOnline}
            sessions={sessions}
            localSolves={solves}
            onMutateLocalPenalty={onUpdateSolvePenalty}
            onDeleteLocalSolve={onDeleteSolve}
            onRemoteMutated={onRefreshWorkspace}
          />
        ) : (
          <PlayerAnalyticsPanel
            isLoggedIn={Boolean(user)}
            isOnline={isOnline}
            onOpenLogin={onOpenSettings}
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Text style={[styles.title, { color: t.ink }]}>Trung tâm Luyện tập</Text>
        <Pressable
          style={[styles.settingsBtn, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={onOpenSettings}
        >
          <Settings size={15} color={t.ink} />
          <Text style={[styles.settingsBtnText, { color: t.ink }]}>Cài đặt</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Công thức & Luyện tập */}
        <Text style={[styles.sectionKicker, { color: t.muted }]}>CÔNG THỨC &amp; LUYỆN TẬP</Text>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('handbook')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.surfaceMuted, borderColor: t.border }]}>
            <BookOpen size={20} color={t.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.featureTitleRow}>
              <Text style={[styles.featureTitle, { color: t.ink }]}>Cẩm nang CFOP</Text>
              <View style={[styles.newBadge, { backgroundColor: t.surfaceMuted }]}>
                <Text style={[styles.newBadgeText, { color: t.ink }]}>119</Text>
              </View>
            </View>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              41 F2L · 57 OLL · 21 PLL kèm hình ảnh, video fingertrick &amp; bấm giờ luyện từng trường hợp
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('zbll')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.surfaceMuted, borderColor: t.border }]}>
            <Layers size={20} color={t.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.featureTitleRow}>
              <Text style={[styles.featureTitle, { color: t.ink }]}>Bộ công thức ZBLL</Text>
              <View style={[styles.newBadge, { backgroundColor: t.greenSoft }]}>
                <Text style={[styles.newBadgeText, { color: t.green }]}>
                  {zbllLearnedCount}/472
                </Text>
              </View>
            </View>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              Đầy đủ 472 trường hợp theo 7 nhóm OCLL (T, U, L, H, Pi, S, AS) với sơ đồ tầng cuối 2D &amp; bộ lọc nhóm
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('daily_oll_pll')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.orangeSoft, borderColor: t.orangeBorder }]}>
            <Sparkles size={20} color={t.orange} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.featureTitleRow}>
              <Text style={[styles.featureTitle, { color: t.ink }]}>OLL + PLL Daily</Text>
              <View style={[styles.newBadge, { backgroundColor: t.blueSoft }]}>
                <Text style={[styles.newBadgeText, { color: t.blue }]}>Hàng ngày</Text>
              </View>
            </View>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              {unlearnedOll === 0 && unlearnedPll === 0
                ? 'Đã thuộc hết 57 OLL & 21 PLL · Chế độ random kiểm tra'
                : `1 cặp chưa thuộc mỗi ngày · Còn ${unlearnedOll} OLL, ${unlearnedPll} PLL`}
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('ll_combo')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.redSoft, borderColor: t.border }]}>
            <Flame size={20} color={t.red} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.featureTitle, { color: t.ink }]}>Combo OLL + PLL</Text>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              Sinh setup nối 2 bước tầng cuối + AUF ngẫu nhiên, đồng bộ lịch sử với Web
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('cfop_splits')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.blueSoft, borderColor: t.border }]}>
            <Layers size={20} color={t.blue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.featureTitle, { color: t.ink }]}>Đo 4 pha CFOP</Text>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              Phân tích thời gian từng pha Cross · F2L · OLL · PLL
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('cfop_lab')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
            <FlaskConical size={20} color={t.green} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.featureTitle, { color: t.ink }]}>CFOP Lab</Text>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              Luyện chuyên sâu Cross ≤8 bước, F2L Back-Slot, OLL, PLL và ZBLL Drill
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        {/* Dữ liệu & Phân tích */}
        <Text style={[styles.sectionKicker, { color: t.muted, marginTop: 6 }]}>DỮ LIỆU &amp; PHÂN TÍCH</Text>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('solves_manager')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.greenSoft, borderColor: t.greenBorder }]}>
            <ListOrdered size={20} color={t.green} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.featureTitle, { color: t.ink }]}>Quản lý lượt giải</Text>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              Xem tất cả lượt giải, sắp xếp nhanh/chậm, lọc &amp; sửa penalty
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        <Pressable
          style={[styles.featureCard, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => setTool('analytics')}
        >
          <View style={[styles.featureIcon, { backgroundColor: t.blueSoft, borderColor: t.border }]}>
            <Activity size={20} color={t.blue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.featureTitle, { color: t.ink }]}>Phân tích người chơi</Text>
            <Text style={[styles.featureSub, { color: t.muted }]}>
              KPI, nhận xét tự động, điểm yếu CFOP và thống kê đối đầu Solo 1v1
            </Text>
          </View>
          <ChevronRight size={18} color={t.muted} />
        </Pressable>

        {/* System & Utility Section */}
        <Text style={[styles.sectionKicker, { color: t.muted, marginTop: 6 }]}>HỆ THỐNG &amp; ĐỒNG BỘ</Text>

        <View style={[styles.utilCard, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={styles.utilRow}>
            <View style={styles.utilLeft}>
              {isOnline ? <Cloud size={18} color={t.green} /> : <CloudOff size={18} color={t.orange} />}
              <View style={{ flex: 1 }}>
                <Text style={[styles.utilTitle, { color: t.ink }]}>
                  {isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}
                  {user ? ` · ${user.displayName}` : ' · Khách'}
                </Text>
                <Text style={[styles.utilSub, { color: t.muted }]}>
                  {pendingSyncCount > 0
                    ? `Còn ${pendingSyncCount} mục chờ đồng bộ`
                    : 'Dữ liệu lượt giải, CFOP & ZBLL đã đồng bộ'}
                </Text>
              </View>
            </View>
            <Pressable
              style={[styles.actionPill, { backgroundColor: t.blueSoft }]}
              onPress={() => void onSyncNow()}
              disabled={isSyncing}
            >
              {isSyncing ? (
                <ActivityIndicator size="small" color={t.blue} />
              ) : (
                <>
                  <RefreshCw size={13} color={t.blue} />
                  <Text style={[styles.actionPillText, { color: t.blue }]}>Đồng bộ</Text>
                </>
              )}
            </Pressable>
          </View>

          <View style={[styles.divider, { backgroundColor: t.border }]} />

          <View style={styles.utilRow}>
            <View style={styles.utilLeft}>
              <Download size={18} color={t.blue} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.utilTitle, { color: t.ink }]}>Cập nhật ứng dụng</Text>
                <Text style={[styles.utilSub, { fontFamily: t.mono, color: t.muted }]}>
                  Phiên bản v{getCurrentAppVersion()}
                </Text>
              </View>
            </View>
            <Pressable
              style={[styles.actionPill, { backgroundColor: t.blueSoft }]}
              onPress={handleManualUpdate}
              disabled={checkingUpdate}
            >
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={t.blue} />
              ) : (
                <Text style={[styles.actionPillText, { color: t.blue }]}>Kiểm tra</Text>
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
  title: { fontSize: 18, fontWeight: '900' },
  settingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  settingsBtnText: { fontSize: 12, fontWeight: '700' },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  backText: { fontSize: 12, fontWeight: '700' },
  subTitle: { fontSize: 15, fontWeight: '900', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  content: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  sectionKicker: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginLeft: 2 },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  featureTitle: { fontSize: 14.5, fontWeight: '800' },
  newBadge: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  newBadgeText: { fontSize: 10, fontWeight: '800' },
  featureSub: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  utilCard: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 12 },
  utilRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  utilLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  utilTitle: { fontSize: 13, fontWeight: '800' },
  utilSub: { fontSize: 11.5, marginTop: 2 },
  divider: { height: 1, width: '100%' },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 34,
  },
  actionPillText: { fontSize: 12, fontWeight: '800' },
});
