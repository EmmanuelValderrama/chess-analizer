import type { OpeningSummary, PlayerProfile, PsychologicalMetrics } from '../types/chess';
import { formatHour12h } from './repertoireCross';

export interface ChecklistItem {
  id: string;
  category: 'openings' | 'behavior';
  title: string;
  detail: string;
  severity: 'target' | 'warning' | 'neutral';
  openingRef?: OpeningSummary;
}

/** Puntos que conviene tener listos antes de jugar contra este rival. */
export function buildPreMatchPlan(
  profile: PlayerProfile,
  metrics: PsychologicalMetrics,
  weaknesses: OpeningSummary[],
  strengths: OpeningSummary[]
): ChecklistItem[] {
  const list: ChecklistItem[] = [];
  const name = profile.username;

  const weakBlack = weaknesses.filter((w) => w.color === 'black');
  const weakWhite = weaknesses.filter((w) => w.color === 'white');
  const topStrength = strengths[0];

  // 1. Opening target when user has White (vs rival Black)
  if (weakBlack.length > 0) {
    const target = weakBlack[0];
    list.push({
      id: 'op-vs-black',
      category: 'openings',
      severity: 'target',
      title: `Si llevas Blancas: busca ${target.eco} · ${target.name}`,
      detail: `${name} con Negras solo logra un ${target.scoreRate.toFixed(1)}% aquí (${target.wins}V-${target.draws}T-${target.losses}D en ${target.games} partidas).`,
      openingRef: target,
    });
  } else {
    list.push({
      id: 'op-vs-black-fallback',
      category: 'openings',
      severity: 'neutral',
      title: `Si llevas Blancas: revisa sus defensas con Negras`,
      detail: `No se detectó una línea con <50% y muestra alta. Revisa el árbol de ${name} con Negras en Estudio antes de elegir apertura.`,
    });
  }

  // 2. Opening target when user has Black (vs rival White)
  if (weakWhite.length > 0) {
    const target = weakWhite[0];
    list.push({
      id: 'op-vs-white',
      category: 'openings',
      severity: 'target',
      title: `Si llevas Negras: llévalo hacia ${target.eco} · ${target.name}`,
      detail: `${name} con Blancas cae al ${target.scoreRate.toFixed(1)}% de efectividad en esta línea (${target.wins}V-${target.draws}T-${target.losses}D).`,
      openingRef: target,
    });
  } else {
    list.push({
      id: 'op-vs-white-fallback',
      category: 'openings',
      severity: 'neutral',
      title: `Si llevas Negras: prepara respuesta contra su esquema principal`,
      detail: `${name} mantiene números sólidos con Blancas (${metrics.whiteScoreRate.toFixed(1)}%). Consulta sus primeras jugadas en Estudio.`,
    });
  }

  // 3. Opening to avoid
  if (topStrength) {
    list.push({
      id: 'op-avoid',
      category: 'openings',
      severity: 'warning',
      title: `Evita entrar en ${topStrength.eco} · ${topStrength.name}`,
      detail: `Es su arma más peligrosa (${topStrength.color === 'white' ? `${name} con Blancas` : `${name} con Negras`}): suma ${topStrength.scoreRate.toFixed(1)}% en ${topStrength.games} partidas.`,
      openingRef: topStrength,
    });
  }

  // 4. Predictability / Repertoire concentration
  list.push({
    id: 'op-predictability',
    category: 'openings',
    severity: metrics.predictabilityScore >= 62 ? 'target' : 'neutral',
    title:
      metrics.predictabilityScore >= 62
        ? `Repertorio muy previsible (${metrics.predictabilityScore}%): prepara 2 líneas concretas`
        : metrics.predictabilityScore >= 36
        ? `Previsibilidad moderada (${metrics.predictabilityScore}%): ten lista una alternativa`
        : `Repertorio versátil (${metrics.predictabilityScore}%): prioriza principios sólidos`,
    detail:
      metrics.predictabilityScore >= 62
        ? `Repite casi siempre sus jugadas iniciales favoritas; es muy probable que juegue exactamente lo que entrenes en el Gemelo.`
        : `Combina varias respuestas iniciales, así que enfócate en planes típicos más que en memorizar una sola trampa.`,
  });

  // 5. Clock management
  const hasClockWeakness = metrics.clockTroubleRate >= 25 || metrics.timeoutLosses >= 3;
  list.push({
    id: 'beh-clock',
    category: 'behavior',
    severity: hasClockWeakness ? 'target' : 'neutral',
    title: hasClockWeakness
      ? `Explota su presión de reloj (${metrics.clockTroubleRate.toFixed(0)}% bajo ≤15s)`
      : `Gestión del reloj estable (${metrics.clockTroubleRate.toFixed(0)}% bajo ≤15s)`,
    detail: hasClockWeakness
      ? `Acumula ${metrics.timeoutLosses} derrotas por tiempo. Complica la posición en el medio juego y evita cambios masivos de piezas.`
      : `Rara vez pierde por tiempo (${metrics.timeoutLosses} veces). Busca ventaja posicional o táctica en el tablero en lugar de jugar rápido sin plan.`,
  });

  // 6. Tilt & Streak vulnerability
  const hasTilt = metrics.tiltRisk === 'Alto' || metrics.tiltRisk === 'Moderado';
  const td = metrics.tiltDetails;
  const scopeText = td.scope === 'session' ? 'jugando en la misma sesión' : 'en la partida siguiente';
  const tiltDetail =
    td.deltaPct !== null && td.postLossScoreRate !== null
      ? td.deltaPct <= -1
        ? `Su efectividad baja del ${td.baselineNoPriorLossRate.toFixed(1)}% al ${td.postLossScoreRate.toFixed(1)}% (${td.deltaPct.toFixed(1)} pts) ${scopeText} (${td.postLossWins}V-${td.postLossDraws}T-${td.postLossLosses}D; racha máx. en sesión: ${td.maxSessionLossStreak}D).`
        : `Mantiene un ${td.postLossScoreRate.toFixed(1)}% tras derrota frente al ${td.baselineNoPriorLossRate.toFixed(1)}% sin derrota previa ${scopeText} (${td.postLossWins}V-${td.postLossDraws}T-${td.postLossLosses}D; peor racha global: ${metrics.maxLossStreak}D).`
      : `Muestra reducida tras derrota (${td.postLossGames} partidas); peor racha registrada: ${metrics.maxLossStreak} derrotas seguidas.`;

  list.push({
    id: 'beh-tilt',
    category: 'behavior',
    severity: hasTilt ? 'target' : 'neutral',
    title: hasTilt
      ? `Riesgo de tilt ${metrics.tiltRisk.toLowerCase()} tras derrota`
      : `Control emocional estable tras perder`,
    detail: tiltDetail,
  });

  // 7. Color vulnerability & game length
  const colorDiff = Math.abs(metrics.whiteScoreRate - metrics.blackScoreRate);
  const weakerColor =
    metrics.whiteScoreRate < metrics.blackScoreRate ? 'Blancas' : 'Negras';
  const weakerRate = Math.min(metrics.whiteScoreRate, metrics.blackScoreRate);

  list.push({
    id: 'beh-color-length',
    category: 'behavior',
    severity: colorDiff >= 6 || weakerRate < 47 ? 'target' : 'neutral',
    title:
      colorDiff >= 4
        ? `Más vulnerable cuando ${name} juega con ${weakerColor} (${weakerRate.toFixed(1)}%)`
        : `Rendimiento equilibrado entre Blancas y Negras`,
    detail: `Blancas: ${metrics.whiteScoreRate.toFixed(1)}% · Negras: ${metrics.blackScoreRate.toFixed(1)}%. Duración media: ${metrics.avgMovesPerGame} jugadas (${metrics.avgMovesPerGame >= 38 ? 'suele llegar a finales largos' : 'partidas que se deciden rápido en el medio juego'}).`,
  });

  // 8. Weakest hour if statistically meaningful
  const qualifiedHours = metrics.hourlyActivity.filter((h) => h.games >= 4);
  if (qualifiedHours.length >= 2) {
    const worstHour = [...qualifiedHours].sort((a, b) => a.scoreRate - b.scoreRate)[0];
    if (worstHour.scoreRate < metrics.baseWinRate - 4) {
      list.push({
        id: 'beh-hour',
        category: 'behavior',
        severity: 'neutral',
        title: `Franja horaria más floja: ${formatHour12h(worstHour.hour)}`,
        detail: `En ${worstHour.games} partidas jugadas a esa hora su efectividad cae al ${worstHour.scoreRate.toFixed(1)}%.`,
      });
    }
  }

  // Las marcas se guardan: si cambia la apertura señalada, el punto vuelve a estar pendiente.
  return list.map((item) =>
    item.openingRef ? { ...item, id: `${item.id}:${item.openingRef.key}` } : item
  );
}
