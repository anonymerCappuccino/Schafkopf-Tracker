"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type SuitRuf = "Eichel" | "Blatt" | "Schelle";
type SuitSolo = "Eichel" | "Blatt" | "Schelle" | "Herz";

type GameKind =
  | "Ruf"
  | "Solo"
  | "Wenz"
  | "Geier"
  | "Bettel"
  | "Bettel-Brett"
  | "Solo-Tout"
  | "Ramsch";

type Player = { id: string; name: string };

type RufGame = {
  kind: "Ruf";
  suit: SuitRuf;
  ruferId: string;
  partnerId: string;
  ruferPartyWon: boolean;
  laufende: number;
  klopfen: number;
  schneider: boolean;
  schwarz: boolean;
};

type SoloGame = {
  kind: "Solo";
  suit: SuitSolo;
  soloistId: string;
  soloistWon: boolean;
  laufende: number;
  klopfen: number;
  schneider: boolean;
  schwarz: boolean;
};

type WenzGame = {
  kind: "Wenz";
  soloistId: string;
  soloistWon: boolean;
  laufende: number;
  klopfen: number;
  schneider: boolean;
  schwarz: boolean;
};

type GeierGame = {
  kind: "Geier";
  soloistId: string;
  soloistWon: boolean;
  laufende: number;
  klopfen: number;
  schneider: boolean;
  schwarz: boolean;
};

type BettelGame = {
  kind: "Bettel";
  soloistId: string;
  soloistWon: boolean;
};

type BettelBrettGame = {
  kind: "Bettel-Brett";
  soloistId: string;
  soloistWon: boolean;
};

type SoloToutGame = {
  kind: "Solo-Tout";
  soloistId: string;
  soloistWon: boolean;
  klopfen: number;
  schneider: boolean;
  schwarz: boolean;
};

type RamschGame = {
  kind: "Ramsch";
  durchbruch: boolean;
  // normaler Ramsch: loserId gesetzt
  loserId: string;
  // Durchbruch: winnerId gesetzt
  winnerId: string;
  klopfen: number;
  jungfrauen: number;
};

type Game = RufGame | SoloGame | WenzGame | GeierGame | BettelGame | BettelBrettGame | SoloToutGame | RamschGame;

type RoundEntry = { playerId: string; points: number };

type Round = {
  id: string;
  date: string; // YYYY-MM-DD
  note: string;
  participantIds: string[];
  game: Game;
  entries: RoundEntry[]; // nur Teilnehmer enthalten (alle anderen implizit 0)
};

type SeasonSettings = {
  eurosPerPoint: number;
};

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function storageKey(seasonId: string) {
  return `schafkopf-tracker:season:${seasonId}:v4`;
}

function fmtMoneyEUR(value: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(value);
}

// 0x klopfen => x1, 1x => x2, 2x => x3 ...
function multLinear(klopfenCount: number) {
  return Math.max(1, Math.floor(klopfenCount) + 1);
}

// Laufende zählen ab Threshold:
// 3 Laufende => +1, 4 => +2, ...
function laufendeBonus(laufende: number, threshold: number) {
  const l = Math.max(0, Math.floor(laufende));
  return l >= threshold ? l : 0;
}

function calcEntries(participants: Player[], game: Game): RoundEntry[] {
  const deltas: Record<string, number> = {};
  for (const p of participants) deltas[p.id] = 0;

  const add = (playerId: string, value: number) => {
    deltas[playerId] = (deltas[playerId] ?? 0) + value;
  };

  const ids = new Set(participants.map((p) => p.id));
  const ensureIn = (id: string) => ids.has(id);

  if (game.kind === "Ruf") {
    if (!ensureIn(game.ruferId) || !ensureIn(game.partnerId)) {
      // Wenn jemand nicht Teilnehmer ist, rechnen wir trotzdem, aber es wird komisch.
      // (UI verhindert das meistens.)
    }

    const winners = new Set<string>();
    if (game.ruferPartyWon) {
      winners.add(game.ruferId);
      winners.add(game.partnerId);
    } else {
      for (const p of participants) {
        if (p.id !== game.ruferId && p.id !== game.partnerId) winners.add(p.id);
      }
    }

    const base = game.ruferPartyWon ? 1 : 2;
    const basePlus = base + (game.schneider ? 1 : 0) + (game.schwarz ? 1 : 0);
    const mult = multLinear(game.klopfen);
    const lauf = laufendeBonus(game.laufende, 3);

    // laufende NICHT mitgeklopft
    const perPerson = basePlus * mult + lauf;

    for (const p of participants) {
      add(p.id, winners.has(p.id) ? perPerson : -perPerson);
    }
  }

  if (game.kind === "Solo") {
    const base = 3;
    const basePlus = base + (game.schneider ? 1 : 0) + (game.schwarz ? 1 : 0);
    const mult = multLinear(game.klopfen);
    const lauf = laufendeBonus(game.laufende, 3);

    const opponentPay = basePlus * mult + lauf;
    const soloPay = opponentPay * (participants.length - 1);

    const sign = game.soloistWon ? 1 : -1;
    add(game.soloistId, sign * soloPay);
    for (const p of participants) {
      if (p.id !== game.soloistId) add(p.id, -sign * opponentPay);
    }
  }

  if (game.kind === "Wenz" || game.kind === "Geier") {
    const base = 3;
    const basePlus = base + (game.schneider ? 1 : 0) + (game.schwarz ? 1 : 0);
    const mult = multLinear(game.klopfen);
    const lauf = laufendeBonus(game.laufende, 2);

    const opponentPay = basePlus * mult + lauf;
    const soloPay = opponentPay * (participants.length - 1);

    const soloistId = game.soloistId;
    const soloistWon = game.soloistWon;

    const sign = soloistWon ? 1 : -1;
    add(soloistId, sign * soloPay);
    for (const p of participants) {
      if (p.id !== soloistId) add(p.id, -sign * opponentPay);
    }
  }

  if (game.kind === "Bettel") {
    const base = 3; // laut euch: alle Soli 3, Bettel zählt auch dazu
    const opponentPay = base;
    const soloPay = base * (participants.length - 1);

    const sign = game.soloistWon ? 1 : -1;
    add(game.soloistId, sign * soloPay);
    for (const p of participants) {
      if (p.id !== game.soloistId) add(p.id, -sign * opponentPay);
    }
  }

  if (game.kind === "Bettel-Brett") {
    const base = 4;
    const opponentPay = base;
    const soloPay = base * (participants.length - 1);

    const sign = game.soloistWon ? 1 : -1;
    add(game.soloistId, sign * soloPay);
    for (const p of participants) {
      if (p.id !== game.soloistId) add(p.id, -sign * opponentPay);
    }
  }

  if (game.kind === "Solo-Tout") {
    const base = 4;
    const basePlus = base + (game.schneider ? 1 : 0) + (game.schwarz ? 1 : 0);
    const mult = multLinear(game.klopfen);
    const opponentPay = basePlus * mult;
    const soloPay = opponentPay * (participants.length - 1);

    const sign = game.soloistWon ? 1 : -1;
    add(game.soloistId, sign * soloPay);
    for (const p of participants) {
      if (p.id !== game.soloistId) add(p.id, -sign * opponentPay);
    }
  }

  if (game.kind === "Ramsch") {
    const mult = multLinear(game.klopfen + game.jungfrauen); // Jungfrauen zählen wie geklopft

    if (game.durchbruch) {
      // Durchbruch: 1 Gewinner +9, alle anderen -3
      for (const p of participants) {
        add(p.id, p.id === game.winnerId ? 9 * mult : -3 * mult);
      }
    } else {
      // normaler Ramsch: 1 Verlierer -3, alle anderen +1
      for (const p of participants) {
        add(p.id, p.id === game.loserId ? -3 * mult : 1 * mult);
      }
    }
  }

  return participants.map((p) => ({ playerId: p.id, points: deltas[p.id] ?? 0 }));
}

function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="px-3 py-2 rounded-xl bg-white/20 font-bold"
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <div className="w-12 text-center font-bold">{value}</div>
      <button
        type="button"
        className="px-3 py-2 rounded-xl bg-white/20 font-bold"
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  );
}
function ButtonGroup<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`py-3 rounded-xl font-semibold shadow ${
              active ? "bg-white text-green-900" : "bg-white/10 text-white"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
function LineChart({
  width = 320,
  height = 180,
  series,
}: {
  width?: number;
  height?: number;
  series: { name: string; values: number[] }[];
}) {
  const padding = 26;

  const allValues = series.flatMap((s) => s.values);
  const minV = allValues.length ? Math.min(...allValues) : 0;
  const maxV = allValues.length ? Math.max(...allValues) : 1;
  const range = maxV - minV || 1;

  const n = Math.max(1, Math.max(...series.map((s) => s.values.length), 1));
  const xFor = (i: number) => padding + (i * (width - 2 * padding)) / Math.max(1, n - 1);
  const yFor = (v: number) => padding + ((maxV - v) * (height - 2 * padding)) / range;

  const makePath = (values: number[]) => {
    if (!values.length) return "";
    return values
      .map((v, i) => `${i === 0 ? "M" : "L"} ${xFor(i).toFixed(2)} ${yFor(v).toFixed(2)}`)
      .join(" ");
  };

  const colors = ["#22c55e","#3b82f6","#f59e0b","#ef4444","#a855f7","#06b6d4","#f97316","#e11d48","#84cc16"];

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="bg-white/10 rounded-2xl" aria-label="Line chart">
      {/* Achsen */}
      <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
      <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />

      {/* min/max labels */}
      <text x={padding} y={padding - 6} fontSize="10" fill="rgba(255,255,255,0.8)">
        {maxV}
      </text>
      <text x={padding} y={height - 6} fontSize="10" fill="rgba(255,255,255,0.8)">
        {minV}
      </text>

      {/* Linien */}
      {series.map((s, idx) => (
        <path
          key={s.name}
          d={makePath(s.values)}
          fill="none"
          stroke={colors[idx % colors.length]}
          strokeWidth="2.5"
          opacity="0.95"
        />
      ))}
    </svg>
  );
}     
function PlayerPicker({
  players,
  value,
  onChange,
}: {
  players: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      {players.map((p) => {
        const active = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id)}
            className={`w-full text-left rounded-xl px-3 py-2 font-semibold shadow ${
              active ? "bg-white text-green-900" : "bg-white/10 text-white"
            }`}
          >
            {active ? "✅ " : "⬜️ "}
            {p.name}
          </button>
        );
      })}
    </div>
  );
}
export default function SeasonPage() {
  const params = useParams<{ id: string }>();
  const seasonId = params.id;
  const deleteRoundById = (roundId: string) => {
    const ok = confirm("Diese Runde wirklich löschen?");
    if (!ok) return;
    setRounds((prev) => prev.filter((r) => r.id !== roundId));
  };
  const deleteLastRound = () => {
  if (rounds.length === 0) return;
  const ok = confirm("Letzte Runde wirklich löschen?");
  if (!ok) return;
  
  setRounds((prev) => prev.slice(1));
};
  const exportCSV = () => {
    const esc = (v: any) => {
      const s = String(v ?? "");
      // CSV: doppelte Quotes
      const q = s.replace(/"/g, '""');
      return `"${q}"`;
    };
    
    const header = [
      "seasonId",
      "roundId",
      "date",
      "note",
      "gameKind",
      "gameJson",
      "participants",
      "entriesJson",
    ];

    const rows = rounds
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .map((r) => {
        const participantsNames = r.participantIds
          .map((id) => players.find((p) => p.id === id)?.name ?? id)
          .join(";");

        const entriesNice = r.entries.map((e) => ({
          player: players.find((p) => p.id === e.playerId)?.name ?? e.playerId,
          points: e.points,
        }));

        return [
          esc(seasonId),
          esc(r.id),
          esc(r.date),
          esc(r.note),
          esc(r.game.kind),
          esc(JSON.stringify(r.game)),
          esc(participantsNames),
          esc(JSON.stringify(entriesNice)),
        ].join(",");
      });

    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });

    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `schafkopf-season-${seasonId}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  };
  const [players, setPlayers] = useState<Player[]>([
    { id: uid(), name: "Spieler 1" },
    { id: uid(), name: "Spieler 2" },
    { id: uid(), name: "Spieler 3" },
    { id: uid(), name: "Spieler 4" },
  ]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [settings, setSettings] = useState<SeasonSettings>({ eurosPerPoint: 0 });

  const [showForm, setShowForm] = useState(false);

  // Spieler-UI
  const [newPlayerName, setNewPlayerName] = useState("");

  // Teilnehmer-Auswahl pro Runde
  const [participantIds, setParticipantIds] = useState<string[]>([]);

  // Datum/Notiz
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate()
  ).padStart(2, "0")}`;

  const [date, setDate] = useState(todayStr);
  const [note, setNote] = useState("");

  // Spieltyp
  const [kind, setKind] = useState<GameKind>("Ruf");

  // Shared knobs (für die Spiele, die es brauchen)
  const [klopfen, setKlopfen] = useState(0);
  const [schneider, setSchneider] = useState(false);
  const [schwarz, setSchwarz] = useState(false);

  // Ruf
  const [rufSuit, setRufSuit] = useState<SuitRuf>("Eichel");
  const [ruferId, setRuferId] = useState<string>("");
  const [partnerId, setPartnerId] = useState<string>("");
  const [ruferPartyWon, setRuferPartyWon] = useState(true);
  const [laufende, setLaufende] = useState(0);

  // Solo
  const [soloSuit, setSoloSuit] = useState<SuitSolo>("Eichel");
  const [soloistId, setSoloistId] = useState<string>("");
  const [soloistWon, setSoloistWon] = useState(true);
  const [laufendeSolo, setLaufendeSolo] = useState(0);

  // Wenz/Geier
  const [wgSoloistId, setWgSoloistId] = useState<string>("");
  const [wgSoloistWon, setWgSoloistWon] = useState(true);
  const [laufendeWG, setLaufendeWG] = useState(0);

  // Bettel/Brett/Tout
  const [bettelSoloistId, setBettelSoloistId] = useState<string>("");
  const [bettelSoloistWon, setBettelSoloistWon] = useState(true);

  // Ramsch
  const [ramschDurchbruch, setRamschDurchbruch] = useState(false);
  const [ramschLoserId, setRamschLoserId] = useState<string>("");
  const [ramschWinnerId, setRamschWinnerId] = useState<string>("");
  const [ramschKlopfen, setRamschKlopfen] = useState(0);
  const [jungfrauen, setJungfrauen] = useState(0);

  // load/save
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey(seasonId));
      if (!raw) return;
      const parsed = JSON.parse(raw) as { players?: Player[]; rounds?: Round[]; settings?: SeasonSettings };
      if (parsed.players?.length) setPlayers(parsed.players);
      if (parsed.rounds) setRounds(parsed.rounds);
      if (parsed.settings) setSettings(parsed.settings);
    } catch {
      // ignore
    }
  }, [seasonId]);

  useEffect(() => {
    localStorage.setItem(storageKey(seasonId), JSON.stringify({ players, rounds, settings }));
  }, [players, rounds, settings, seasonId]);

  // Defaults sobald Spieler da sind
  useEffect(() => {
    if (players.length === 0) return;

    // standard: alle Spieler als Teilnehmer, wenn noch leer
    setParticipantIds((prev) => (prev.length ? prev : players.map((p) => p.id)));

    const a = players[0]?.id ?? "";
    const b = players[1]?.id ?? a;

    setRuferId((prev) => prev || a);
    setPartnerId((prev) => prev || b);

    setSoloistId((prev) => prev || a);
    setWgSoloistId((prev) => prev || a);
    setBettelSoloistId((prev) => prev || a);

    setRamschLoserId((prev) => prev || a);
    setRamschWinnerId((prev) => prev || a);
  }, [players]);

  const participants = useMemo(() => {
    const set = new Set(participantIds);
    return players.filter((p) => set.has(p.id));
  }, [players, participantIds]);

  const totalsPoints = useMemo(() => {
    const t: Record<string, number> = {};
    for (const p of players) t[p.id] = 0;
    for (const r of rounds) {
      for (const e of r.entries) t[e.playerId] = (t[e.playerId] ?? 0) + e.points;
    }
    return t;
  }, [players, rounds]);
  const roundsChrono = useMemo(() => {
    // älteste -> neueste
    return [...rounds].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [rounds]);

  const cumulativeSeries = useMemo(() => {
    // series pro Spieler: kumulierte Punkte je Runde (chronologisch)
    const running: Record<string, number> = {};
    for (const p of players) running[p.id] = 0;

    const valuesByPlayer: Record<string, number[]> = {};
    for (const p of players) valuesByPlayer[p.id] = [];

    for (const r of roundsChrono) {
      // erst: addiere Punkte dieser Runde (nur Teilnehmer haben entries)
      for (const e of r.entries) running[e.playerId] = (running[e.playerId] ?? 0) + e.points;

      // dann: snapshot nach dieser Runde für ALLE Spieler
      for (const p of players) valuesByPlayer[p.id].push(running[p.id] ?? 0);
    }

    return players.map((p) => ({
      name: p.name,
      values: valuesByPlayer[p.id] ?? [],
    }));
  }, [players, roundsChrono]);
  const totalsMoney = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of players) m[p.id] = (totalsPoints[p.id] ?? 0) * (settings.eurosPerPoint ?? 0);
    return m;
  }, [players, totalsPoints, settings.eurosPerPoint]);
  const roundsCount = rounds.length;

  const avgPerPlayer = useMemo(() => {
    const sum: Record<string, number> = {};
    const cnt: Record<string, number> = {};
    for (const p of players) {
      sum[p.id] = 0;
      cnt[p.id] = 0;
    }
    for (const r of rounds) {
      for (const e of r.entries) {
        sum[e.playerId] = (sum[e.playerId] ?? 0) + e.points;
        cnt[e.playerId] = (cnt[e.playerId] ?? 0) + 1;
      }
    }
    const avg: Record<string, number> = {};
    for (const p of players) {
      avg[p.id] = (cnt[p.id] ?? 0) > 0 ? (sum[p.id] ?? 0) / (cnt[p.id] ?? 0) : 0;
    }
    return avg;
  }, [players, rounds]);

  const avgByGameKind = useMemo(() => {
    const sum: Record<string, number> = {};
    const cnt: Record<string, number> = {};
    for (const r of rounds) {
      const k = r.game.kind;
      // "Umsatz" pro Runde: Summe der absoluten Punkte / 2
      sum[k] = (sum[k] ?? 0) + r.entries.reduce((a, e) => a + Math.abs(e.points), 0) / 2;
      cnt[k] = (cnt[k] ?? 0) + 1;
    }
    const out: { kind: string; value: number; count: number }[] = [];
    for (const k of Object.keys(cnt)) {
      out.push({ kind: k, value: (sum[k] ?? 0) / (cnt[k] ?? 1), count: cnt[k] ?? 0 });
    }
    out.sort((a, b) => b.value - a.value);
    return out;
  }, [rounds]);

  const bestRufDuo = useMemo(() => {
    const sum: Record<string, number> = {};
    const cnt: Record<string, number> = {};

    for (const r of rounds) {
      if (r.game.kind !== "Ruf") continue;
      const ruferId = r.game.ruferId;
      const partnerId = r.game.partnerId;
      const key = [ruferId, partnerId].sort().join("|");

      const pointsRufer = r.entries.find((e) => e.playerId === ruferId)?.points ?? 0;
      const pointsPartner = r.entries.find((e) => e.playerId === partnerId)?.points ?? 0;

      sum[key] = (sum[key] ?? 0) + (pointsRufer + pointsPartner);
      cnt[key] = (cnt[key] ?? 0) + 1;
    }

    let best: { a: string; b: string; avg: number; count: number } | null = null;
    for (const key of Object.keys(cnt)) {
      const [a, b] = key.split("|");
      const avg = (sum[key] ?? 0) / (cnt[key] ?? 1);
      const count = cnt[key] ?? 0;
      if (!best || avg > best.avg) best = { a, b, avg, count };
    }
    if (!best) return null;

    const aName = players.find((p) => p.id === best.a)?.name ?? "Unbekannt";
    const bName = players.find((p) => p.id === best.b)?.name ?? "Unbekannt";
    return { aName, bName, avg: best.avg, count: best.count };
  }, [rounds, players]);
  
  const addPlayer = () => {
    const name = newPlayerName.trim();
    if (!name) return;
    const p: Player = { id: uid(), name };
    setPlayers((prev) => [...prev, p]);
    setNewPlayerName("");
  };

  const renamePlayer = (id: string, name: string) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  };

  const removePlayer = (id: string) => {
    const used = rounds.some((r) => r.entries.some((e) => e.playerId === id));
    if (used) {
      alert("Dieser Spieler ist schon in Runden vorhanden. Bitte Name ändern statt löschen.");
      return;
    }
    setPlayers((prev) => prev.filter((p) => p.id !== id));
    setParticipantIds((prev) => prev.filter((x) => x !== id));
  };

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  function buildGame(): Game {
    if (kind === "Ruf") {
      return {
        kind: "Ruf",
        suit: rufSuit,
        ruferId,
        partnerId,
        ruferPartyWon,
        laufende,
        klopfen,
        schneider,
        schwarz,
      };
    }

    if (kind === "Solo") {
      return {
        kind: "Solo",
        suit: soloSuit,
        soloistId,
        soloistWon,
        laufende: laufendeSolo,
        klopfen,
        schneider,
        schwarz,
      };
    }

    if (kind === "Wenz") {
      return {
        kind: "Wenz",
        soloistId: wgSoloistId,
        soloistWon: wgSoloistWon,
        laufende: laufendeWG,
        klopfen,
        schneider,
        schwarz,
      };
    }

    if (kind === "Geier") {
      return {
        kind: "Geier",
        soloistId: wgSoloistId,
        soloistWon: wgSoloistWon,
        laufende: laufendeWG,
        klopfen,
        schneider,
        schwarz,
      };
    }

    if (kind === "Bettel") {
      return { kind: "Bettel", soloistId: bettelSoloistId, soloistWon: bettelSoloistWon };
    }

    if (kind === "Bettel-Brett") {
      return { kind: "Bettel-Brett", soloistId: bettelSoloistId, soloistWon: bettelSoloistWon };
    }

    if (kind === "Solo-Tout") {
      return {
        kind: "Solo-Tout",
        soloistId: bettelSoloistId,
        soloistWon: bettelSoloistWon,
        klopfen,
        schneider,
        schwarz,
      };
    }

    // Ramsch
    return {
      kind: "Ramsch",
      durchbruch: ramschDurchbruch,
      loserId: ramschLoserId,
      winnerId: ramschWinnerId,
      klopfen: ramschKlopfen,
      jungfrauen,
    };
  }

  const addRound = () => {
    if (participants.length < 2) {
      alert("Bitte mindestens 2 Teilnehmer auswählen.");
      return;
    }

    // Für Ruf braucht man typischerweise 4 Teilnehmer; wir erzwingen es nicht,
    // aber warnen damit's nicht aus Versehen falsch wird.
    if (kind === "Ruf" && participants.length < 4) {
      const ok = confirm("Ruf mit weniger als 4 Teilnehmern? (normalerweise spielt man zu viert)");
      if (!ok) return;
    }

    // Sicherstellen, dass ausgewählte IDs in Teilnehmern enthalten sind
    const partIds = new Set(participants.map((p) => p.id));
    if (kind === "Ruf") {
      if (!partIds.has(ruferId) || !partIds.has(partnerId)) {
        alert("Rufer und Partner müssen Teilnehmer sein.");
        return;
      }
      if (ruferId === partnerId) {
        alert("Rufer und Partner dürfen nicht dieselbe Person sein.");
        return;
      }
    }

    if (kind === "Solo") {
      if (!partIds.has(soloistId)) {
        alert("Solo-Spieler muss Teilnehmer sein.");
        return;
      }
    }

    if (kind === "Wenz" || kind === "Geier") {
      if (!partIds.has(wgSoloistId)) {
        alert("Spieler muss Teilnehmer sein.");
        return;
      }
    }

    if (kind === "Bettel" || kind === "Bettel-Brett" || kind === "Solo-Tout") {
      if (!partIds.has(bettelSoloistId)) {
        alert("Spieler muss Teilnehmer sein.");
        return;
      }
    }

    if (kind === "Ramsch") {
      if (ramschDurchbruch) {
        if (!partIds.has(ramschWinnerId)) {
          alert("Durchbrecher muss Teilnehmer sein.");
          return;
        }
      } else {
        if (!partIds.has(ramschLoserId)) {
          alert("Verlierer muss Teilnehmer sein.");
          return;
        }
      }
    }

    const game = buildGame();
    const entries = calcEntries(participants, game);

    const r: Round = {
      id: uid(),
      date,
      note: note.trim(),
      participantIds: participants.map((p) => p.id),
      game,
      entries,
    };

    setRounds((prev) => [r, ...prev]);

    // reset form (minimal)
    setShowForm(false);
    setNote("");
    setDate(todayStr);

    setKlopfen(0);
    setSchneider(false);
    setSchwarz(false);

    setLaufende(0);
    setLaufendeSolo(0);
    setLaufendeWG(0);

    setRamschDurchbruch(false);
    setRamschKlopfen(0);
    setJungfrauen(0);
  };

  const participantsLabel = (r: Round) => {
    const names = r.participantIds
      .map((id) => players.find((p) => p.id === id)?.name ?? "Unbekannt")
      .join(", ");
    return names;
  };

  return (
    
    <main className="min-h-screen bg-green-900 text-white p-6">
      <div className="max-w-sm mx-auto">
        <Link href="/" className="text-white/80">
          ← Zurück
        </Link>

        <h1 className="text-3xl font-bold mt-4">Season</h1>
        <p className="text-white/70 mt-1">ID: {seasonId}</p>
        {/* Statistik (oben) */}
        <div className="mt-4 bg-white/10 rounded-2xl p-4">
          <div className="font-semibold mb-2">Statistik</div>

          <div className="text-sm text-white/80 mb-2">Gesamtpunkte über Zeit</div>
          <LineChart series={cumulativeSeries} />
                    <div className="mt-3 grid grid-cols-2 gap-2">
            {cumulativeSeries.map((s, idx) => (
                <div key={s.name} className="bg-white/10 rounded-xl px-3 py-2 flex items-center gap-2">
                <span
                    className="inline-block w-3 h-3 rounded-full"
                    style={{
                    backgroundColor: ["#22c55e","#3b82f6","#f59e0b","#ef4444","#a855f7","#06b6d4","#f97316","#e11d48","#84cc16"][idx % 9],
                    }}
                />
                <div className="text-sm font-semibold">{s.name}</div>
                </div>
            ))}
            </div>
          <button
            type="button"
            onClick={exportCSV}
            className="mt-3 w-full bg-white text-green-900 font-semibold py-3 rounded-xl shadow active:scale-[0.99]"
          >
            CSV exportieren
          </button>
            
                <button
                type="button"
                onClick={deleteLastRound}
                className="mt-2 w-full bg-white/10 text-white font-semibold py-3 rounded-xl shadow active:scale-[0.99]"
                >
                Letzte Runde löschen
                </button>
          <div className="mt-3 text-xs text-white/70">
            <div className="mt-3 text-xs text-white/70">
  Tipp: Farben in der Legende entsprechen den Linien im Diagramm.
</div>
          </div>
        </div>
        {/* Einstellungen */}
        <div className="mt-6 bg-white/10 rounded-2xl p-4">
          <div className="font-semibold mb-2">Einstellungen</div>
          <label className="text-sm text-white/80">€ pro Punkt (optional)</label>
          <input
            inputMode="decimal"
            value={String(settings.eurosPerPoint ?? 0)}
            onChange={(e) => {
              const v = Number(String(e.target.value).replace(",", "."));
              setSettings((s) => ({ ...s, eurosPerPoint: Number.isFinite(v) ? v : 0 }));
            }}
            className="mt-1 w-full p-3 rounded-xl text-black"
            placeholder="z.B. 0.10 für 10 Cent"
          />
        </div>

        {/* Spieler */}
        <div className="mt-4 bg-white/10 rounded-2xl p-4">
          <div className="font-semibold mb-2">Spieler</div>

          <div className="flex gap-2">
            <input
              value={newPlayerName}
              onChange={(e) => setNewPlayerName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addPlayer()}
              className="flex-1 p-3 rounded-xl text-black"
              placeholder="Spielername hinzufügen…"
            />
            <button
              onClick={addPlayer}
              className="px-4 rounded-xl bg-yellow-400 text-black font-semibold shadow active:scale-[0.99]"
              type="button"
            >
              +
            </button>
          </div>

          <div className="mt-3 space-y-2">
            {players.map((p) => (
              <div key={p.id} className="flex gap-2 items-center">
                <input
                  value={p.name}
                  onChange={(e) => renamePlayer(p.id, e.target.value)}
                  className="flex-1 p-3 rounded-xl text-black"
                />
                <button
                  onClick={() => removePlayer(p.id)}
                  className="px-3 py-2 rounded-xl bg-green-900 text-white font-semibold"
                  title="Spieler löschen (nur wenn noch nie benutzt)"
                  type="button"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Dashboard */}
        <div className="mt-4 bg-white/10 rounded-2xl p-4">
          <div className="font-semibold mb-2">Gesamtstand</div>
          <div className="space-y-2">
            {players.map((p) => (
              <div key={p.id} className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                <div className="font-semibold">{p.name}</div>
                <div className="text-right">
                  <div className="text-lg font-bold">{totalsPoints[p.id] ?? 0} P</div>
                  <div className="text-sm text-white/80">{fmtMoneyEUR(totalsMoney[p.id] ?? 0)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        {/* Statistik */}
        <div className="mt-4 bg-white/10 rounded-2xl p-4">
          <div className="font-semibold mb-2">Statistik</div>

          <div className="bg-white/10 rounded-xl px-3 py-2 flex justify-between">
            <div>Runden</div>
            <div className="font-bold">{roundsCount}</div>
          </div>

          <div className="mt-3">
            <div className="text-sm text-white/80 mb-2">Ø Punkte pro Runde</div>
            <div className="space-y-2">
              {players.map((p) => (
                <div key={p.id} className="bg-white/10 rounded-xl px-3 py-2 flex justify-between">
                  <div className="font-semibold">{p.name}</div>
                  <div className="font-bold">{(avgPerPlayer[p.id] ?? 0).toFixed(2)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <div className="text-sm text-white/80 mb-2">Ø Umsatz pro Spielart</div>
            <div className="space-y-2">
              {avgByGameKind.map((g) => (
                <div key={g.kind} className="bg-white/10 rounded-xl px-3 py-2 flex justify-between">
                  <div className="font-semibold">{g.kind}</div>
                  <div className="text-right">
                    <div className="font-bold">{g.value.toFixed(2)}</div>
                    <div className="text-xs text-white/70">{g.count}x</div>
                  </div>
                </div>
              ))}
              {avgByGameKind.length === 0 && <div className="text-white/70">Noch keine Runden.</div>}
            </div>
          </div>

          <div className="mt-4">
            <div className="text-sm text-white/80 mb-2">Bestes Ruf-Duo</div>
            {bestRufDuo ? (
              <div className="bg-white/10 rounded-xl px-3 py-2">
                <div className="font-semibold">
                  {bestRufDuo.aName} + {bestRufDuo.bName}
                </div>
                <div className="text-sm text-white/80">
                  Ø {bestRufDuo.avg.toFixed(2)} (über {bestRufDuo.count} Ruf-Runden)
                </div>
              </div>
            ) : (
              <div className="text-white/70">Noch keine Ruf-Runden.</div>
            )}
          </div>
        </div>
        {/* Neue Runde */}
        <div className="mt-4">
          <button
            onClick={() => setShowForm((v) => !v)}
            className="w-full bg-yellow-400 text-black font-semibold py-3 rounded-xl shadow-lg active:scale-[0.99]"
            type="button"
          >
            {showForm ? "Abbrechen" : "Neue Runde hinzufügen"}
          </button>

          {showForm && (
            <div className="mt-3 bg-white/10 rounded-2xl p-4 space-y-4">
              {/* Datum */}
              <div>
                <label className="text-sm text-white/80">Datum</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 w-full p-3 rounded-xl text-black"
                />
              </div>

              {/* Teilnehmer */}
              <div>
                <div className="text-sm text-white/80 mb-2">Teilnehmer (antippen)</div>
                <div className="space-y-2">
                  {players.map((p) => {
                    const active = participantIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleParticipant(p.id)}
                        className={`w-full text-left rounded-xl px-3 py-2 font-semibold shadow ${
                          active ? "bg-white text-green-900" : "bg-white/10 text-white"
                        }`}
                      >
                        {active ? "✅ " : "⬜️ "}
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Spielart */}
              <div>
                <label className="text-sm text-white/80">Spielart</label>
                <ButtonGroup
                    value={kind}
                    onChange={setKind}
                    options={[
                        { value: "Ruf", label: "Ruf" },
                        { value: "Bettel", label: "Bettel" },
                        { value: "Geier", label: "Geier" },
                        { value: "Wenz", label: "Wenz" },
                        { value: "Solo", label: "Solo" },
                        { value: "Bettel-Brett", label: "Bettel-Brett" },
                        { value: "Solo-Tout", label: "Solo-Tout" },
                        { value: "Ramsch", label: "Ramsch" },
                    ]}
                    />
              </div>

              {/* Spiel-spezifische Felder */}
              {kind === "Ruf" && (
                <div className="space-y-3">
                  <div>
                    <label className="text-sm text-white/80">Ruf</label>
                    <ButtonGroup
                        value={rufSuit}
                        onChange={setRufSuit}
                        options={[
                            { value: "Eichel", label: "Eichel" },
                            { value: "Blatt", label: "Blatt" },
                            { value: "Schelle", label: "Schelle" },
                        ]}
                        />
                  </div>

                  <div>
                    <label className="text-sm text-white/80">Rufer</label>
                    <select
                      value={ruferId}
                      onChange={(e) => setRuferId(e.target.value)}
                      className="mt-1 w-full p-3 rounded-xl text-black"
                    >
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-sm text-white/80">Partner</label>
                    <select
                      value={partnerId}
                      onChange={(e) => setPartnerId(e.target.value)}
                      className="mt-1 w-full p-3 rounded-xl text-black"
                    >
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        ruferPartyWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setRuferPartyWon(true)}
                    >
                      Rufer-Partei gewinnt
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        !ruferPartyWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setRuferPartyWon(false)}
                    >
                      Gegenpartei gewinnt
                    </button>
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Laufende</div>
                    <Stepper value={laufende} onChange={setLaufende} />
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Klopfen (×{multLinear(klopfen)})</div>
                    <Stepper value={klopfen} onChange={setKlopfen} />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        schneider ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSchneider((v) => !v)}
                    >
                      Schneider +1
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        schwarz ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSchwarz((v) => !v)}
                    >
                      Schwarz +1
                    </button>
                  </div>
                </div>
              )}

              {kind === "Solo" && (
                <div className="space-y-3">
                  <div>
                    <label className="text-sm text-white/80">Solo</label>
                    <ButtonGroup
                        value={soloSuit}
                        onChange={setSoloSuit}
                        options={[
                            { value: "Eichel", label: "Eichel" },
                            { value: "Blatt", label: "Blatt" },
                            { value: "Schelle", label: "Schelle" },
                            { value: "Herz", label: "Herz" },
                        ]}
                        />
                  </div>

                  <div>
                    <label className="text-sm text-white/80">Spieler</label>
                    <select
                      value={soloistId}
                      onChange={(e) => setSoloistId(e.target.value)}
                      className="mt-1 w-full p-3 rounded-xl text-black"
                    >
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        soloistWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSoloistWon(true)}
                    >
                      Gewinnt
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        !soloistWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSoloistWon(false)}
                    >
                      Verliert
                    </button>
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Laufende</div>
                    <Stepper value={laufendeSolo} onChange={setLaufendeSolo} />
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Klopfen (×{multLinear(klopfen)})</div>
                    <Stepper value={klopfen} onChange={setKlopfen} />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        schneider ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSchneider((v) => !v)}
                    >
                      Schneider +1
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        schwarz ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSchwarz((v) => !v)}
                    >
                      Schwarz +1
                    </button>
                  </div>
                </div>
              )}

              {(kind === "Wenz" || kind === "Geier") && (
                <div className="space-y-3">
                  <div>
                    <label className="text-sm text-white/80">Spieler</label>
                    <select
                      value={wgSoloistId}
                      onChange={(e) => setWgSoloistId(e.target.value)}
                      className="mt-1 w-full p-3 rounded-xl text-black"
                    >
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        wgSoloistWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setWgSoloistWon(true)}
                    >
                      Gewinnt
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        !wgSoloistWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setWgSoloistWon(false)}
                    >
                      Verliert
                    </button>
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Laufende</div>
                    <Stepper value={laufendeWG} onChange={setLaufendeWG} />
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Klopfen (×{multLinear(klopfen)})</div>
                    <Stepper value={klopfen} onChange={setKlopfen} />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        schneider ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSchneider((v) => !v)}
                    >
                      Schneider +1
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        schwarz ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setSchwarz((v) => !v)}
                    >
                      Schwarz +1
                    </button>
                  </div>
                </div>
              )}

              {(kind === "Bettel" || kind === "Bettel-Brett" || kind === "Solo-Tout") && (
                <div className="space-y-3">
                  <div>
                    <label className="text-sm text-white/80">Spieler</label>
                    <select
                      value={bettelSoloistId}
                      onChange={(e) => setBettelSoloistId(e.target.value)}
                      className="mt-1 w-full p-3 rounded-xl text-black"
                    >
                      {participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        bettelSoloistWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setBettelSoloistWon(true)}
                    >
                      Gewinnt
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        !bettelSoloistWon ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setBettelSoloistWon(false)}
                    >
                      Verliert
                    </button>
                  </div>

                  {kind === "Solo-Tout" && (
                    <>
                      <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                        <div className="font-semibold">Klopfen (×{multLinear(klopfen)})</div>
                        <Stepper value={klopfen} onChange={setKlopfen} />
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={`flex-1 py-3 rounded-xl font-semibold ${
                            schneider ? "bg-white text-green-900" : "bg-white/10 text-white"
                          }`}
                          onClick={() => setSchneider((v) => !v)}
                        >
                          Schneider +1
                        </button>
                        <button
                          type="button"
                          className={`flex-1 py-3 rounded-xl font-semibold ${
                            schwarz ? "bg-white text-green-900" : "bg-white/10 text-white"
                          }`}
                          onClick={() => setSchwarz((v) => !v)}
                        >
                          Schwarz +1
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {kind === "Ramsch" && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        !ramschDurchbruch ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setRamschDurchbruch(false)}
                    >
                      Normal
                    </button>
                    <button
                      type="button"
                      className={`flex-1 py-3 rounded-xl font-semibold ${
                        ramschDurchbruch ? "bg-white text-green-900" : "bg-white/10 text-white"
                      }`}
                      onClick={() => setRamschDurchbruch(true)}
                    >
                      Durchbruch
                    </button>
                  </div>

                  {!ramschDurchbruch ? (
                    <div>
                      <label className="text-sm text-white/80">Verlierer</label>
                      <select
                        value={ramschLoserId}
                        onChange={(e) => setRamschLoserId(e.target.value)}
                        className="mt-1 w-full p-3 rounded-xl text-black"
                      >
                        {participants.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="text-sm text-white/80">Durchbrecher</label>
                      <select
                        value={ramschWinnerId}
                        onChange={(e) => setRamschWinnerId(e.target.value)}
                        className="mt-1 w-full p-3 rounded-xl text-black"
                      >
                        {participants.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Klopfen (×{multLinear(ramschKlopfen + jungfrauen)})</div>
                    <Stepper value={ramschKlopfen} onChange={setRamschKlopfen} />
                  </div>

                  <div className="flex items-center justify-between bg-white/10 rounded-xl px-3 py-2">
                    <div className="font-semibold">Jungfrauen (wie geklopft)</div>
                    <Stepper value={jungfrauen} onChange={setJungfrauen} />
                  </div>

                  <div className="text-xs text-white/70">
                    Normal: Verlierer −3, andere +1. Durchbruch: Durchbrecher +9, alle anderen −3. Klopfen/Jungfrauen
                    multiplizieren linear.
                  </div>
                </div>
              )}

              {/* Notiz */}
              <div>
                <label className="text-sm text-white/80">Notiz (optional)</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="z.B. Bockrunde 😄"
                  className="mt-1 w-full p-3 rounded-xl text-black"
                />
              </div>

              <button
                onClick={addRound}
                className="w-full bg-white text-green-900 font-semibold py-3 rounded-xl shadow-lg active:scale-[0.99]"
                type="button"
              >
                Runde speichern
              </button>
            </div>
          )}
        </div>

        {/* Rundenliste */}
        <div className="mt-6 space-y-2">
          <h2 className="text-lg font-semibold">Runden</h2>

          {rounds.length === 0 ? (
            <div className="bg-white/10 rounded-2xl p-4 text-white/80">Noch keine Runden. Füg die erste hinzu.</div>
          ) : (
            rounds.map((r) => (
              <div key={r.id} className="bg-white text-green-900 rounded-2xl p-4 shadow">
                <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">
                    {r.date} · {r.game.kind}
                </div>

                <div className="flex items-center gap-2">
                    <div className="text-sm text-green-900/70">{r.note ? "📝" : ""}</div>
                    <button
                    type="button"
                    onClick={() => deleteRoundById(r.id)}
                    className="px-3 py-1 rounded-lg bg-green-900 text-white font-semibold"
                    title="Runde löschen"
                    >
                    Löschen
                    </button>
                </div>
                </div>

                <div className="mt-1 text-sm text-green-900/70">Teilnehmer: {participantsLabel(r)}</div>

                <div className="mt-3 space-y-1">
                  {r.entries.map((e) => {
                    const p = players.find((x) => x.id === e.playerId);
                    const eur = e.points * (settings.eurosPerPoint ?? 0);
                    return (
                      <div key={e.playerId} className="flex justify-between">
                        <div>{p?.name ?? "Unbekannt"}</div>
                        <div className="font-bold">
                          {e.points} P{" "}
                          <span className="text-green-900/70 font-semibold">({fmtMoneyEUR(eur)})</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {r.note && <div className="mt-2 text-sm text-green-900/70">{r.note}</div>}
              </div>
            ))
          )}
        </div>
      </div>
    </main>
  );
}