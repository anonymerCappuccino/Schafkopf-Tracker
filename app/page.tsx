"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Season = { id: string; name: string; createdAt: string };

const KEY_NEW = "schafkopf-tracker:home:v1";
// alte Keys aus unseren früheren Versionen:
const KEY_OLD_1 = "schafkopf-tracker:v1";
const KEY_OLD_2 = "schafkopf-tracker:v1"; // falls du das mal hattest
// (wir lesen einfach aus mehreren und mergen)

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function safeParse(raw: string | null): any {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function Home() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [newSeason, setNewSeason] = useState("");
  const [debugSavedBytes, setDebugSavedBytes] = useState<number>(0);

  // Load once (merge from old + new keys)
  useEffect(() => {
    const merged: Season[] = [];

    const addSeasons = (arr: any) => {
      if (!Array.isArray(arr)) return;
      for (const s of arr) {
        if (!s?.id || !s?.name) continue;
        merged.push({
          id: String(s.id),
          name: String(s.name),
          createdAt: String(s.createdAt ?? new Date().toISOString()),
        });
      }
    };

    const pNew = safeParse(localStorage.getItem(KEY_NEW));
    addSeasons(pNew?.seasons);

    const pOld1 = safeParse(localStorage.getItem(KEY_OLD_1));
    addSeasons(pOld1?.seasons);

    const pOld2 = safeParse(localStorage.getItem(KEY_OLD_2));
    addSeasons(pOld2?.seasons);

    // dedupe by id
    const byId = new Map<string, Season>();
    for (const s of merged) byId.set(s.id, s);

    setSeasons(Array.from(byId.values()));
  }, []);

  // Save on change
  useEffect(() => {
    const payload = JSON.stringify({ seasons });
    localStorage.setItem(KEY_NEW, payload);
    setDebugSavedBytes(payload.length);
  }, [seasons]);

  const sorted = useMemo(
    () => [...seasons].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [seasons]
  );

  const addSeason = () => {
    const name = newSeason.trim();
    if (!name) return;
    setSeasons((prev) => [
      { id: uid(), name, createdAt: new Date().toISOString() },
      ...prev,
    ]);
    setNewSeason("");
  };

  const removeSeason = (id: string) => {
    setSeasons((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <main className="min-h-screen bg-green-900 text-white flex flex-col items-center p-6">
      <header className="w-full max-w-sm mt-10 mb-6">
        <h1 className="text-4xl font-bold">Schafkopf Tracker 🐑</h1>
        <p className="text-white/80 mt-2">Seasons → Runden → Statistik.</p>
      </header>

      <section className="w-full max-w-sm space-y-4">
        <div className="bg-white/10 rounded-2xl p-4 shadow">
          <label className="text-sm text-white/80">Neue Season</label>
          <input
            value={newSeason}
            onChange={(e) => setNewSeason(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addSeason()}
            className="mt-2 w-full p-3 rounded-xl text-black"
            placeholder="z.B. Winter 25/26"
          />
          <button
            onClick={addSeason}
            className="mt-3 w-full bg-yellow-400 text-black font-semibold py-3 rounded-xl shadow-lg active:scale-[0.99]"
          >
            Season erstellen
          </button>
        </div>

        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Deine Seasons</h2>

          {sorted.length === 0 ? (
            <div className="bg-white/10 rounded-2xl p-4 text-white/80">
              Noch keine Season. Leg oben eine an.
            </div>
          ) : (
            sorted.map((s) => (
              <div
                key={s.id}
                className="bg-white text-green-900 rounded-2xl p-4 shadow flex items-center justify-between"
              >
                <Link href={`/season/${s.id}`} className="flex-1">
                  <div className="font-semibold text-lg">{s.name}</div>
                  <div className="text-sm text-green-900/70">
                    {new Date(s.createdAt).toLocaleDateString()}
                  </div>
                </Link>

                <button
                  onClick={() => removeSeason(s.id)}
                  className="ml-3 px-3 py-2 rounded-xl bg-green-900 text-white font-semibold"
                  title="Season löschen"
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>

        <div className="text-xs text-white/60">
          Debug: gespeichert = {debugSavedBytes} bytes · Seasons = {seasons.length}
        </div>
      </section>
    </main>
  );
}