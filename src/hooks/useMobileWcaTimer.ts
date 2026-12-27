import { useCallback, useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import type { SolvePenalty } from '../types/api';

export type TimerPhase = 'idle' | 'inspecting' | 'holding' | 'ready' | 'running';

interface UseMobileWcaTimerOptions {
  inspectionEnabled: boolean;
  hapticEnabled: boolean;
  disabled?: boolean;
  onFinish: (rawMs: number, penalty: SolvePenalty, inspectionMs: number | null) => void;
}

export function useMobileWcaTimer({
  inspectionEnabled,
  hapticEnabled,
  disabled = false,
  onFinish,
}: UseMobileWcaTimerOptions) {
  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [inspectionLeft, setInspectionLeft] = useState(15);
  const [inspectionPenalty, setInspectionPenalty] = useState<SolvePenalty>('OK');

  const phaseRef = useRef<TimerPhase>('idle');
  const startRef = useRef(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const inspStartRef = useRef(0);
  const inspIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inspPenaltyRef = useRef<SolvePenalty>('OK');

  const updatePhase = (next: TimerPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const clearInspection = useCallback(() => {
    if (inspIntervalRef.current) {
      clearInterval(inspIntervalRef.current);
      inspIntervalRef.current = null;
    }
  }, []);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearHold();
    clearInspection();
    stopRaf();
    inspPenaltyRef.current = 'OK';
    setInspectionPenalty('OK');
    setInspectionLeft(15);
    updatePhase('idle');
  }, [clearHold, clearInspection, stopRaf]);

  useEffect(() => reset, [reset]);

  const startInspection = useCallback(() => {
    inspStartRef.current = Date.now();
    inspPenaltyRef.current = 'OK';
    setInspectionPenalty('OK');
    setInspectionLeft(15);
    updatePhase('inspecting');

    clearInspection();
    inspIntervalRef.current = setInterval(() => {
      const elapsedSec = (Date.now() - inspStartRef.current) / 1000;
      const rem = Math.ceil(15 - elapsedSec);
      setInspectionLeft(rem);
      if (elapsedSec >= 17) {
        inspPenaltyRef.current = 'DNF';
        setInspectionPenalty('DNF');
      } else if (elapsedSec >= 15) {
        inspPenaltyRef.current = 'PLUS2';
        setInspectionPenalty('PLUS2');
      }
    }, 100);
  }, [clearInspection]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;

    if (phaseRef.current === 'running') {
      stopRaf();
      const rawMs = Math.max(10, Math.round(Date.now() - startRef.current));
      setElapsedMs(rawMs);
      const pen = inspPenaltyRef.current;
      const inspMs = inspStartRef.current > 0 ? Date.now() - inspStartRef.current : null;
      inspStartRef.current = 0;
      updatePhase('idle');
      if (hapticEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      onFinish(rawMs, pen, inspMs);
      return;
    }

    if (phaseRef.current === 'idle' && inspectionEnabled) {
      startInspection();
      if (hapticEnabled) {
        Haptics.selectionAsync().catch(() => {});
      }
      return;
    }

    // Either idle (no inspection) or currently inspecting -> hold to ready
    updatePhase('holding');
    clearHold();
    holdTimerRef.current = setTimeout(() => {
      if (phaseRef.current === 'holding') {
        updatePhase('ready');
        if (hapticEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
      }
    }, 280);
  }, [clearHold, disabled, hapticEnabled, inspectionEnabled, onFinish, startInspection, stopRaf]);

  const handlePressOut = useCallback(() => {
    clearHold();
    if (phaseRef.current === 'ready') {
      clearInspection();
      startRef.current = Date.now();
      setElapsedMs(0);
      updatePhase('running');
      const tick = () => {
        if (phaseRef.current !== 'running') return;
        setElapsedMs(Date.now() - startRef.current);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } else if (phaseRef.current === 'holding') {
      updatePhase(inspStartRef.current > 0 ? 'inspecting' : 'idle');
    }
  }, [clearHold, clearInspection]);

  return {
    phase,
    elapsedMs,
    setElapsedMs,
    inspectionLeft,
    inspectionPenalty,
    handlePressIn,
    handlePressOut,
    reset,
  };
}
