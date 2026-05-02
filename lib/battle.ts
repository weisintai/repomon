import type { BattleMove, RepomonRosterEntry } from "./repomon";

export type BattleActionLog = {
  actorJobId: string;
  actorName: string;
  targetJobId: string;
  targetName: string;
  move: BattleMove;
  damage: number;
  targetHpAfter: number;
  actorMpAfter: number;
  note: string;
};

export type BattleRoundLog = {
  round: number;
  actions: BattleActionLog[];
};

export type BattleSimulation = {
  seed: number;
  rounds: BattleRoundLog[];
  winnerJobId: string;
  loserJobId: string;
  finalState: Record<
    string,
    {
      hp: number;
      mp: number;
      maxHp: number;
      maxMp: number;
    }
  >;
};

type FighterState = {
  entry: RepomonRosterEntry;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
};

export function simulateBattle(left: RepomonRosterEntry, right: RepomonRosterEntry): BattleSimulation {
  const seed = hashSeed(`${left.jobId}:${right.jobId}:${left.result.lore.name}:${right.result.lore.name}`);
  const fighters: Record<string, FighterState> = {
    [left.jobId]: createFighterState(left),
    [right.jobId]: createFighterState(right),
  };
  const rounds: BattleRoundLog[] = [];
  let cursor = seed;

  for (let round = 1; round <= 30; round += 1) {
    const actions: BattleActionLog[] = [];
    const order = determineOrder(fighters[left.jobId], fighters[right.jobId], cursor);
    cursor = nextSeed(cursor);

    for (const actor of order) {
      const target = actor.entry.jobId === left.jobId ? fighters[right.jobId] : fighters[left.jobId];
      if (actor.hp <= 0 || target.hp <= 0) {
        continue;
      }

      const move = chooseMove(actor, target, round, cursor);
      cursor = nextSeed(cursor);
      const roll = randomUnit(cursor);
      cursor = nextSeed(cursor);
      const damage = computeDamage(actor, target, move, roll);
      const spentMp = move.kind === "power" ? move.cost : 0;
      actor.mp = Math.max(0, actor.mp - spentMp);
      target.hp = Math.max(0, target.hp - damage);
      actor.mp = Math.min(actor.maxMp, actor.mp + manaRegen(actor));

      actions.push({
        actorJobId: actor.entry.jobId,
        actorName: actor.entry.result.lore.name,
        targetJobId: target.entry.jobId,
        targetName: target.entry.result.lore.name,
        move,
        damage,
        targetHpAfter: target.hp,
        actorMpAfter: actor.mp,
        note: buildActionNote(actor, target, move),
      });

      if (target.hp <= 0) {
        break;
      }
    }

    rounds.push({ round, actions });
    if (fighters[left.jobId].hp <= 0 || fighters[right.jobId].hp <= 0) {
      break;
    }
  }

  const winner = pickWinner(fighters[left.jobId], fighters[right.jobId]);
  const loser = winner.entry.jobId === left.jobId ? fighters[right.jobId] : fighters[left.jobId];

  return {
    seed,
    rounds,
    winnerJobId: winner.entry.jobId,
    loserJobId: loser.entry.jobId,
    finalState: {
      [left.jobId]: snapshot(fighters[left.jobId]),
      [right.jobId]: snapshot(fighters[right.jobId]),
    },
  };
}

function createFighterState(entry: RepomonRosterEntry): FighterState {
  return {
    entry,
    hp: entry.result.battle.hp,
    mp: entry.result.battle.mp,
    maxHp: entry.result.battle.hp,
    maxMp: entry.result.battle.mp,
  };
}

function determineOrder(left: FighterState, right: FighterState, seed: number) {
  const leftInitiative = left.entry.result.stats.speed + left.entry.result.stats.attack * 0.15 + randomUnit(seed) * 3;
  const rightInitiative = right.entry.result.stats.speed + right.entry.result.stats.attack * 0.15 + randomUnit(nextSeed(seed)) * 3;
  return leftInitiative >= rightInitiative ? [left, right] : [right, left];
}

function chooseMove(actor: FighterState, target: FighterState, round: number, seed: number): BattleMove {
  const powerMove = actor.entry.result.battle.powerMove;
  const basicMove = actor.entry.result.battle.basicMove;
  const powerLikelyFinishes =
    actor.mp >= powerMove.cost && estimateDamage(actor, target, powerMove) >= target.hp;
  const actorInTrouble = actor.hp <= actor.maxHp * 0.42;
  const scriptedPowerTurn = round % 3 === 0 || randomUnit(seed) > 0.68;

  if (actor.mp >= powerMove.cost && (powerLikelyFinishes || actorInTrouble || scriptedPowerTurn)) {
    return powerMove;
  }

  return basicMove;
}

function computeDamage(actor: FighterState, target: FighterState, move: BattleMove, roll: number) {
  const attackWeight = move.kind === "power" ? 0.62 : 0.44;
  const speedWeight = move.kind === "power" ? 0.16 : 0.12;
  const chaosWeight =
    move.kind === "power"
      ? 0.12
      : 0.05;
  const chaos =
    Math.max(
      actor.entry.result.stats.slop,
      actor.entry.result.stats.ritualComplexity,
      actor.entry.result.stats.forbiddenKnowledge,
    ) * chaosWeight;
  const base =
    move.power +
    actor.entry.result.stats.attack * attackWeight +
    actor.entry.result.stats.speed * speedWeight +
    chaos -
    target.entry.result.stats.defense * 0.28;

  return Math.max(8, Math.round(base * (0.9 + roll * 0.24)));
}

function estimateDamage(actor: FighterState, target: FighterState, move: BattleMove) {
  return computeDamage(actor, target, move, 0.5);
}

function manaRegen(actor: FighterState) {
  return Math.round(6 + actor.entry.result.stats.ritualComplexity * 0.08 + actor.entry.result.stats.speed * 0.03);
}

function buildActionNote(actor: FighterState, target: FighterState, move: BattleMove) {
  if (move.kind === "power") {
    return `${actor.entry.result.lore.ability} flares while ${target.entry.result.metadata.habitat} shakes.`;
  }

  return `${actor.entry.result.metadata.primaryLanguage} sparks fly and ${move.summary.toLowerCase()}`;
}

function snapshot(fighter: FighterState) {
  return {
    hp: fighter.hp,
    mp: fighter.mp,
    maxHp: fighter.maxHp,
    maxMp: fighter.maxMp,
  };
}

function pickWinner(left: FighterState, right: FighterState) {
  if (left.hp !== right.hp) {
    return left.hp > right.hp ? left : right;
  }

  if (left.mp !== right.mp) {
    return left.mp > right.mp ? left : right;
  }

  return left.entry.result.stats.speed >= right.entry.result.stats.speed ? left : right;
}

function hashSeed(input: string) {
  let hash = 0;
  for (const char of input) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return hash || 1;
}

function nextSeed(seed: number) {
  return (seed * 1664525 + 1013904223) >>> 0;
}

function randomUnit(seed: number) {
  return seed / 0xffffffff;
}
