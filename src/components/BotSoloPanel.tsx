import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Bot, FastForward, LogOut, RotateCcw, Swords } from 'lucide-react-native';
import { useMobileWcaTimer } from '../hooks/useMobileWcaTimer';
import { api } from '../lib/api';
import { formatMs, generateScramble3x3 } from '../lib/cubeEngine';
import { useTheme } from '../theme/ThemeContext';
import type { SolvePenalty } from '../types/api';
import {
  generateBotRoundPlan,
  getSoloBotProfile,
  SOLO_BOT_PROFILES,
  type BotMatchFormat,
  type BotPhase,
  type BotRoundPlan,
  type SoloBotId,
} from '../utils/soloBotEngine';

interface BotSoloPanelProps {
  currentUserId: string | null;
  hapticEnabled: boolean;
}

interface BotMatchRound {
  roundNumber: number;
  scramble: string;
  playerEffectiveMs: number | null;
  playerPenalty: SolvePenalty;
  botEffectiveMs: number | null;
  botPenalty: SolvePenalty;
  botEventNote: string | null;
  winner: 'player' | 'bot' | 'draw';
}

const BOT_SESSION_NAME = 'Solo vs Bot';

function calcEffectiveMs(rawMs: number, penalty: SolvePenalty): number | null {
  if (penalty === 'DNF') return null;
  return penalty === 'PLUS2' ? rawMs + 2000 : rawMs;
}

function formatTime(ms: number | null, penalty: SolvePenalty): string {
  if (penalty === 'DNF') return 'DNF';
  if (ms === null) return '—';
  return penalty === 'PLUS2' ? `${formatMs(ms)}+` : formatMs(ms);
}

function phaseLabel(phase: BotPhase): string {
  switch (phase) {
    case 'SCRAMBLING':
      return 'Đang tráo cube...';
    case 'INSPECTING':
      return 'Đang xem đề (15s)...';
    case 'SOLVING':
      return 'Đang giải...';
    case 'REVIEWING':
      return 'Kiểm tra kết quả...';
    case 'DONE':
      return 'Đã xong ✓';
  }
}

function computeTrimmedAvg(times: (number | null)[], size: 5 | 12): { ao5Ms: number | null; isDnf: boolean } {
  if (times.length < size) return { ao5Ms: null, isDnf: false };
  const slice = times.slice(0, size);
  const dnfCount = slice.filter((x) => x === null).length;
  if (dnfCount >= 2) return { ao5Ms: null, isDnf: true };
  const sorted = slice.map((x) => x ?? Number.MAX_SAFE_INTEGER).sort((a, b) => a - b);
  let sum = 0;
  for (let i = 1; i < size - 1; i++) sum += sorted[i];
  return { ao5Ms: Math.round(sum / (size - 2)), isDnf: false };
}

export function BotSoloPanel({ currentUserId, hapticEnabled }: BotSoloPanelProps) {
  const t = useTheme();

  const [selectedBotId, setSelectedBotId] = useState<SoloBotId>('sub20');
  const [format, setFormat] = useState<BotMatchFormat>('BO5');
  const [recordToSolves, setRecordToSolves] = useState(true);

  const [inMatch, setInMatch] = useState(false);
  const [finished, setFinished] = useState(false);
  const [matchWinner, setMatchWinner] = useState<'player' | 'bot' | 'draw' | null>(null);

  const [roundNumber, setRoundNumber] = useState(1);
  const [scramble, setScramble] = useState(() => generateScramble3x3());
  const [playerScore, setPlayerScore] = useState(0);
  const [botScore, setBotScore] = useState(0);
  const [botStreak, setBotStreak] = useState(0);
  const [rounds, setRounds] = useState<BotMatchRound[]>([]);

  const [draftSolve, setDraftSolve] = useState<{ rawMs: number; penalty: SolvePenalty } | null>(null);
  const [playerSubmitted, setPlayerSubmitted] = useState<{
    rawMs: number;
    penalty: SolvePenalty;
    effectiveMs: number | null;
  } | null>(null);

  const [botPhase, setBotPhase] = useState<BotPhase>('SCRAMBLING');
  const [botPlan, setBotPlan] = useState<BotRoundPlan | null>(null);
  const [botReaction, setBotReaction] = useState<string | null>(null);
  const [lastRoundSummary, setLastRoundSummary] = useState<BotMatchRound | null>(null);

  const botTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const botSessionIdRef = useRef<string | null>(null);
  const botProfile = useMemo(() => getSoloBotProfile(selectedBotId), [selectedBotId]);

  const clearBotTimers = useCallback(() => {
    for (const id of botTimersRef.current) {
      clearTimeout(id);
    }
    botTimersRef.current = [];
  }, []);

  useEffect(() => clearBotTimers, [clearBotTimers]);

  const ensureBotSessionId = useCallback(async (): Promise<string | null> => {
    if (!currentUserId || !recordToSolves) return null;
    if (botSessionIdRef.current) return botSessionIdRef.current;
    try {
      const sessions = await api.getSessions();
      const existing = sessions.find(
        (s) => s.eventType === '333' && s.name === BOT_SESSION_NAME
      );
      if (existing) {
        botSessionIdRef.current = existing.id;
        return existing.id;
      }
      const created = await api.createSession(BOT_SESSION_NAME, '333');
      botSessionIdRef.current = created.id;
      return created.id;
    } catch {
      return null;
    }
  }, [currentUserId, recordToSolves]);

  const persistPlayerSolve = useCallback(
    async (rawMs: number, penalty: SolvePenalty, roundScramble: string, rNum: number) => {
      if (!currentUserId || !recordToSolves) return;
      const sessionId = await ensureBotSessionId();
      if (!sessionId) return;
      try {
        await api.createSolve({
          sessionId,
          rawMs: Math.max(1, rawMs),
          penalty,
          scramble: roundScramble,
          comment: `Solo vs Bot (${botProfile.tierLabel} · ${botProfile.name}) · Ván #${rNum}`,
        });
      } catch {
        // Offline / transient error shouldn't block practice
      }
    },
    [currentUserId, recordToSolves, ensureBotSessionId, botProfile.tierLabel, botProfile.name]
  );

  const startBotForRound = useCallback(
    (
      nextRound: number,
      nextPlayerScore: number,
      nextBotScore: number,
      nextBotStreak: number,
      activeFormat: BotMatchFormat,
      botId: SoloBotId
    ) => {
      clearBotTimers();
      const profile = getSoloBotProfile(botId);
      const plan = generateBotRoundPlan(profile, {
        roundNumber: nextRound,
        format: activeFormat,
        botScore: nextBotScore,
        playerScore: nextPlayerScore,
        botStreak: nextBotStreak,
      });
      setBotPlan(plan);
      setBotPhase('SCRAMBLING');

      const t1 = setTimeout(() => setBotPhase('INSPECTING'), plan.scrambleMs);
      const t2 = setTimeout(() => setBotPhase('SOLVING'), plan.scrambleMs + plan.inspectMs);
      const t3 = setTimeout(
        () => setBotPhase('REVIEWING'),
        plan.scrambleMs + plan.inspectMs + plan.rawMs
      );
      const t4 = setTimeout(() => {
        setBotPhase('DONE');
        if (plan.reaction) {
          setBotReaction(plan.reaction);
          const tReact = setTimeout(() => {
            setBotReaction((cur) => (cur === plan.reaction ? null : cur));
          }, 3000);
          botTimersRef.current.push(tReact);
        }
      }, plan.scrambleMs + plan.inspectMs + plan.rawMs + plan.reviewMs);

      botTimersRef.current.push(t1, t2, t3, t4);
    },
    [clearBotTimers]
  );

  const handleStartMatch = () => {
    setInMatch(true);
    setFinished(false);
    setMatchWinner(null);
    setRoundNumber(1);
    setScramble(generateScramble3x3());
    setPlayerScore(0);
    setBotScore(0);
    setBotStreak(0);
    setRounds([]);
    setDraftSolve(null);
    setPlayerSubmitted(null);
    setLastRoundSummary(null);
    setBotReaction(null);
    startBotForRound(1, 0, 0, 0, format, selectedBotId);
  };

  const handleExitMatch = () => {
    clearBotTimers();
    setInMatch(false);
    setFinished(false);
    setDraftSolve(null);
    setPlayerSubmitted(null);
    setBotPlan(null);
  };

  const handleFastForwardBot = () => {
    if (!botPlan || botPhase === 'DONE') return;
    clearBotTimers();
    setBotPhase('DONE');
    if (botPlan.reaction) {
      setBotReaction(botPlan.reaction);
      setTimeout(() => {
        setBotReaction((cur) => (cur === botPlan.reaction ? null : cur));
      }, 2500);
    }
  };

  useEffect(() => {
    if (!inMatch || finished || !playerSubmitted || botPhase !== 'DONE' || !botPlan) return;

    const pEff = playerSubmitted.effectiveMs;
    const bEff = botPlan.effectiveMs;
    let winner: 'player' | 'bot' | 'draw' = 'draw';
    if (pEff !== null && (bEff === null || pEff < bEff)) winner = 'player';
    else if (bEff !== null && (pEff === null || bEff < pEff)) winner = 'bot';

    const nextPlayerScore = playerScore + (winner === 'player' ? 1 : 0);
    const nextBotScore = botScore + (winner === 'bot' ? 1 : 0);
    const nextBotStreak =
      winner === 'bot'
        ? Math.max(1, botStreak + 1)
        : winner === 'player'
          ? Math.min(-1, botStreak - 1)
          : 0;

    const record: BotMatchRound = {
      roundNumber,
      scramble,
      playerEffectiveMs: pEff,
      playerPenalty: playerSubmitted.penalty,
      botEffectiveMs: bEff,
      botPenalty: botPlan.penalty,
      botEventNote: botPlan.eventNote,
      winner,
    };

    const nextRounds = [...rounds, record];
    setRounds(nextRounds);
    setPlayerScore(nextPlayerScore);
    setBotScore(nextBotScore);
    setBotStreak(nextBotStreak);
    setLastRoundSummary(record);
    setPlayerSubmitted(null);
    setDraftSolve(null);

    let isDone = false;
    let overallWinner: 'player' | 'bot' | 'draw' | null = null;

    if (format === 'FIRST_TO_5' && (nextPlayerScore >= 5 || nextBotScore >= 5)) {
      isDone = true;
      overallWinner = nextPlayerScore >= 5 ? 'player' : 'bot';
    } else if (format === 'BO5' && (nextPlayerScore >= 3 || nextBotScore >= 3)) {
      isDone = true;
      overallWinner = nextPlayerScore >= 3 ? 'player' : 'bot';
    } else if ((format === 'AO5' && nextRounds.length >= 5) || (format === 'AO12' && nextRounds.length >= 12)) {
      isDone = true;
      const size: 5 | 12 = format === 'AO12' ? 12 : 5;
      const pAvg = computeTrimmedAvg(nextRounds.map((r) => r.playerEffectiveMs), size);
      const bAvg = computeTrimmedAvg(nextRounds.map((r) => r.botEffectiveMs), size);
      if (!pAvg.isDnf && pAvg.ao5Ms !== null && (bAvg.isDnf || bAvg.ao5Ms === null || pAvg.ao5Ms < bAvg.ao5Ms)) {
        overallWinner = 'player';
      } else if (!bAvg.isDnf && bAvg.ao5Ms !== null && (pAvg.isDnf || pAvg.ao5Ms === null || bAvg.ao5Ms < pAvg.ao5Ms)) {
        overallWinner = 'bot';
      } else {
        overallWinner = 'draw';
      }
    }

    if (isDone) {
      clearBotTimers();
      setFinished(true);
      setMatchWinner(overallWinner);
      setBotReaction(overallWinner === 'player' ? '👏 GG! Bạn đánh tốt quá!' : '🔥 GG! Làm ván nữa không?');
    } else {
      const nextR = roundNumber + 1;
      setRoundNumber(nextR);
      setScramble(generateScramble3x3());
      startBotForRound(nextR, nextPlayerScore, nextBotScore, nextBotStreak, format, selectedBotId);
    }
  }, [
    inMatch,
    finished,
    playerSubmitted,
    botPhase,
    botPlan,
    playerScore,
    botScore,
    botStreak,
    roundNumber,
    scramble,
    rounds,
    format,
    selectedBotId,
    clearBotTimers,
    startBotForRound,
  ]);

  const timer = useMobileWcaTimer({
    inspectionEnabled: false,
    hapticEnabled,
    disabled: !inMatch || finished || draftSolve !== null || playerSubmitted !== null,
    onFinish: (rawMs, penalty) => {
      if (!inMatch || finished) return;
      setDraftSolve({ rawMs, penalty });
    },
  });

  const confirmPlayerSolve = (rawMs: number, penalty: SolvePenalty) => {
    const effectiveMs = calcEffectiveMs(rawMs, penalty);
    setPlayerSubmitted({ rawMs, penalty, effectiveMs });
    setDraftSolve(null);
    void persistPlayerSolve(rawMs, penalty, scramble, roundNumber);
  };

  if (!inMatch) {
    return (
      <ScrollView contentContainerStyle={styles.lobbyScroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <View style={[styles.iconBox, { backgroundColor: t.surfaceMuted, borderColor: t.border }]}>
              <Bot size={20} color={t.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '900', color: t.ink }}>Solo Luyện Tập Với Bot</Text>
              <Text style={{ fontSize: 11.5, color: t.muted, marginTop: 2 }}>
                Có khựng F2L, vào tay, áp lực match point &amp; +2/DNF như người thật
              </Text>
            </View>
          </View>

          <Text style={[styles.kicker, { color: t.muted }]}>CHỌN ĐỐI THỦ BOT</Text>
          <View style={{ gap: 8, marginBottom: 14 }}>
            {SOLO_BOT_PROFILES.map((bot) => {
              const active = selectedBotId === bot.id;
              return (
                <Pressable
                  key={bot.id}
                  onPress={() => setSelectedBotId(bot.id)}
                  style={[
                    styles.botCard,
                    {
                      backgroundColor: active ? t.surface : t.bg,
                      borderColor: active ? bot.accentColor : t.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 14, fontWeight: '900', color: t.ink }}>{bot.name}</Text>
                    <View style={[styles.tierBadge, { backgroundColor: bot.accentColor }]}>
                      <Text style={{ fontSize: 10.5, fontWeight: '900', color: '#fff' }}>{bot.tierLabel}</Text>
                    </View>
                  </View>
                  <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: '700', color: t.muted, marginTop: 3 }}>
                    Mục tiêu ~{(bot.targetMs / 1000).toFixed(1)}s · Lệch ±{Math.round(bot.baseCv * 100)}%
                  </Text>
                  <Text style={{ fontSize: 11.5, color: t.muted, marginTop: 4 }}>{bot.tagline}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.kicker, { color: t.muted }]}>THỂ THỨC THI ĐẤU</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {(
              [
                { id: 'FIRST_TO_5', label: 'FT5', sub: 'Chạm 5' },
                { id: 'BO5', label: 'BO5', sub: 'Chạm 3' },
                { id: 'AO5', label: 'Ao5', sub: 'TB 5 ván' },
                { id: 'AO12', label: 'Ao12', sub: 'TB 12 ván' },
              ] as const
            ).map((opt) => {
              const active = format === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setFormat(opt.id)}
                  style={[
                    styles.formatBtn,
                    {
                      backgroundColor: active ? t.ink : t.bg,
                      borderColor: active ? t.ink : t.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '900', color: active ? t.bg : t.ink }}>
                    {opt.label}
                  </Text>
                  <Text style={{ fontSize: 10, fontWeight: '600', color: active ? t.bg : t.muted, opacity: 0.85 }}>
                    {opt.sub}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {currentUserId && (
            <Pressable
              onPress={() => setRecordToSolves((v) => !v)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}
            >
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 5,
                  borderWidth: 1.5,
                  borderColor: recordToSolves ? t.green : t.border,
                  backgroundColor: recordToSolves ? t.green : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {recordToSolves && <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>✓</Text>}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '700', color: t.muted }}>
                Lưu lượt giải vào phiên &ldquo;{BOT_SESSION_NAME}&rdquo;
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={handleStartMatch}
            style={[styles.primaryBtn, { backgroundColor: t.ink }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Swords size={16} color={t.bg} />
              <Text style={{ fontSize: 13.5, fontWeight: '900', color: t.bg }}>
                Đấu với {botProfile.name} ({botProfile.tierLabel})
              </Text>
            </View>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, gap: 8 }}>
      {/* Top Bar */}
      <View style={[styles.topBar, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.muted }}>
            Solo vs Bot · {format === 'FIRST_TO_5' ? 'FT5' : format} · Ván #{roundNumber}
          </Text>
          <Text style={{ fontSize: 14, fontWeight: '900', color: t.ink }}>
            {botProfile.name} ({botProfile.tierLabel})
          </Text>
        </View>
        <Pressable
          onPress={handleExitMatch}
          style={[styles.exitBtn, { backgroundColor: t.redSoft, borderColor: t.redBorder }]}
        >
          <LogOut size={14} color={t.red} />
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.red }}>Đổi Bot</Text>
        </Pressable>
      </View>

      {/* Scoreboard */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: t.borderStrong }]}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }}>Bạn</Text>
          <Text style={{ fontFamily: t.mono, fontSize: 28, fontWeight: '900', color: t.ink }}>
            {playerScore}
          </Text>
          <Text style={{ fontSize: 10.5, fontWeight: '700', color: playerSubmitted ? t.green : t.muted }}>
            {playerSubmitted ? 'Đã xong ✓' : draftSolve ? 'Chọn phạt...' : 'Sẵn sàng'}
          </Text>
        </View>

        <Text style={{ fontFamily: t.mono, fontWeight: '900', fontSize: 12, color: t.muted }}>VS</Text>

        <View style={[styles.vsCard, { backgroundColor: t.surface, borderColor: botProfile.accentColor }]}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: t.ink }} numberOfLines={1}>
            {botProfile.name}
          </Text>
          <Text style={{ fontFamily: t.mono, fontSize: 28, fontWeight: '900', color: t.ink }}>
            {botScore}
          </Text>
          <Text style={{ fontSize: 10.5, fontWeight: '700', color: botPhase === 'DONE' ? t.green : t.muted }}>
            {finished ? 'Kết thúc' : phaseLabel(botPhase)}
          </Text>
        </View>
      </View>

      {botReaction && (
        <View style={[styles.reactBanner, { backgroundColor: t.orangeSoft, borderColor: t.orange }]}>
          <Text style={{ fontSize: 12, fontWeight: '900', color: t.ink }}>
            {botProfile.name}: {botReaction}
          </Text>
        </View>
      )}

      {lastRoundSummary && (
        <View style={[styles.summaryBar, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>
            V{lastRoundSummary.roundNumber}:{' '}
            {formatTime(lastRoundSummary.playerEffectiveMs, lastRoundSummary.playerPenalty)} vs{' '}
            {formatTime(lastRoundSummary.botEffectiveMs, lastRoundSummary.botPenalty)}
            {lastRoundSummary.botEventNote ? ` · ${lastRoundSummary.botEventNote}` : ''}
          </Text>
        </View>
      )}

      {/* Scramble */}
      {!finished && (
        <View style={[styles.scrBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '700', color: t.ink, textAlign: 'center' }}>
            {scramble}
          </Text>
        </View>
      )}

      {/* Main Pad */}
      {finished ? (
        <View style={[styles.pad, { backgroundColor: t.surface, borderColor: t.border, gap: 12 }]}>
          <Text style={{ fontSize: 20, fontWeight: '900', color: matchWinner === 'player' ? t.green : t.ink }}>
            {matchWinner === 'player'
              ? `🏆 BẠN THẮNG ${botProfile.tierLabel.toUpperCase()}!`
              : matchWinner === 'bot'
                ? `${botProfile.name} CHIẾN THẮNG!`
                : '🤝 TRẬN ĐẤU HÒA!'}
          </Text>
          <Text style={{ fontFamily: t.mono, fontSize: 14, fontWeight: '800', color: t.muted }}>
            Tỷ số: {playerScore} – {botScore}
          </Text>
          <Pressable
            onPress={handleStartMatch}
            style={[styles.primaryBtn, { backgroundColor: t.green, width: '88%' }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <RotateCcw size={15} color="#fff" />
              <Text style={{ fontSize: 13.5, fontWeight: '900', color: '#fff' }}>Đấu lại ngay</Text>
            </View>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={[styles.pad, { backgroundColor: t.surface, borderColor: t.border }]}
          onPressIn={() => {
            if (draftSolve || playerSubmitted) return;
            timer.handlePressIn();
          }}
          onPressOut={() => {
            if (draftSolve || playerSubmitted) return;
            timer.handlePressOut();
          }}
        >
          <Text
            style={{
              fontFamily: t.mono,
              fontSize: 56,
              fontWeight: '900',
              color: draftSolve
                ? draftSolve.penalty === 'DNF'
                  ? t.red
                  : draftSolve.penalty === 'PLUS2'
                    ? t.orange
                    : t.ink
                : timer.phase === 'holding'
                  ? t.red
                  : timer.phase === 'ready'
                    ? t.green
                    : t.ink,
            }}
          >
            {playerSubmitted
              ? formatTime(playerSubmitted.effectiveMs, playerSubmitted.penalty)
              : draftSolve
                ? formatTime(calcEffectiveMs(draftSolve.rawMs, draftSolve.penalty), draftSolve.penalty)
                : formatMs(timer.elapsedMs || 0)}
          </Text>

          {draftSolve && !playerSubmitted ? (
            <View style={{ alignItems: 'center', gap: 10, marginTop: 12, width: '100%' }}>
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
                {draftSolve.rawMs > 0 && (
                  <>
                    <Pressable
                      onPress={() => setDraftSolve((c) => (c ? { ...c, penalty: 'OK' } : null))}
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: draftSolve.penalty === 'OK' ? t.green : t.surfaceMuted,
                          borderColor: draftSolve.penalty === 'OK' ? t.green : t.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '900', color: draftSolve.penalty === 'OK' ? '#fff' : t.ink }}>
                        OK
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        setDraftSolve((c) =>
                          c ? { ...c, penalty: c.penalty === 'PLUS2' ? 'OK' : 'PLUS2' } : null
                        )
                      }
                      style={[
                        styles.pillBtn,
                        {
                          backgroundColor: draftSolve.penalty === 'PLUS2' ? t.orange : t.surfaceMuted,
                          borderColor: draftSolve.penalty === 'PLUS2' ? t.orange : t.orangeBorder,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '900',
                          color: draftSolve.penalty === 'PLUS2' ? '#fff' : t.orange,
                        }}
                      >
                        +2
                      </Text>
                    </Pressable>
                  </>
                )}
                <Pressable
                  onPress={() =>
                    setDraftSolve((c) =>
                      c ? { ...c, penalty: c.rawMs === 0 ? 'DNF' : c.penalty === 'DNF' ? 'OK' : 'DNF' } : null
                    )
                  }
                  style={[
                    styles.pillBtn,
                    {
                      backgroundColor: draftSolve.penalty === 'DNF' ? t.red : t.surfaceMuted,
                      borderColor: draftSolve.penalty === 'DNF' ? t.red : t.redBorder,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '900', color: draftSolve.penalty === 'DNF' ? '#fff' : t.red }}>
                    DNF
                  </Text>
                </Pressable>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, width: '88%' }}>
                {draftSolve.rawMs === 0 && (
                  <Pressable
                    onPress={() => setDraftSolve(null)}
                    style={[styles.pillBtn, { backgroundColor: t.surfaceMuted, borderColor: t.border, paddingVertical: 10 }]}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: t.ink }}>Hủy</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => confirmPlayerSolve(draftSolve.rawMs, draftSolve.penalty)}
                  style={[styles.primaryBtn, { backgroundColor: t.ink, flex: 1, paddingVertical: 10 }]}
                >
                  <Text style={{ fontSize: 13, fontWeight: '900', color: t.bg }}>Gửi kết quả</Text>
                </Pressable>
              </View>
            </View>
          ) : playerSubmitted ? (
            <View style={{ alignItems: 'center', gap: 8, marginTop: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted }}>
                Đang chờ {botProfile.name} ({phaseLabel(botPhase)})
              </Text>
              {botPhase !== 'DONE' && (
                <Pressable
                  onPress={handleFastForwardBot}
                  style={[styles.pillBtn, { backgroundColor: t.surfaceMuted, borderColor: t.border }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <FastForward size={13} color={t.ink} />
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: t.ink }}>Tua nhanh chờ Bot</Text>
                  </View>
                </Pressable>
              )}
            </View>
          ) : (
            <>
              <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginTop: 8 }}>
                Nhấn giữ 0.3s → thả để bắt đầu ván đấu
              </Text>
              {timer.phase === 'idle' && (
                <Pressable
                  onPress={() => setDraftSolve({ rawMs: 0, penalty: 'DNF' })}
                  style={[
                    styles.pillBtn,
                    { marginTop: 12, backgroundColor: t.redSoft, borderColor: t.redBorder },
                  ]}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '900', color: t.red }}>Bỏ lượt (DNF)</Text>
                </Pressable>
              )}
            </>
          )}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lobbyScroll: { paddingBottom: 24 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  botCard: { borderRadius: 12, padding: 12 },
  tierBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  formatBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  vsCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  reactBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  summaryBar: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  scrBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  pad: {
    flex: 1,
    minHeight: 220,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  pillBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
});
