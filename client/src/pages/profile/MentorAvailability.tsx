import React, { useCallback, useEffect, useMemo, useState } from "react";
import AvailabilityDateCard, {
  HourRuler,
  STATUS_COLOR_MAP,
  getLocalDateKey,
  parseSessionsByDate,
  type AvailabilityData,
  type DaySchedule,
} from "../../component/cards/AvailabilityDate.tsx";
import { callApi } from "../../config/api.ts";
import Loading from "../../component/Loading.tsx";

const UPCOMING_DAYS_COUNT = 60;

export interface MentorAvailabilityProps {
  userId: string | number;
}

interface MonthGroup {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "December 2026"
  days: DaySchedule[];
  sessionCount: number;
}

const LEGEND_STATUSES = [
  "SCHEDULED",
  "ONGOING",
  "INITIATED",
  "DONE",
  "CANCELED",
] as const;

const MentorAvailability: React.FC<MentorAvailabilityProps> = ({ userId }) => {
  const [sessions, setSessions] = useState<AvailabilityData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showCanceled, setShowCanceled] = useState<boolean>(true);
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [attempt, setAttempt] = useState<number>(0);

  const fetchAvailability = useCallback(async () => {
    if (userId === undefined || userId === null || userId === "") {
      setError("Invalid user ID.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await callApi<{
        success?: boolean;
        message?: string;
        data?: AvailabilityData[];
      }>(`/bookservice/get-availability/${userId}`, "GET");

      if (Array.isArray(resp)) {
        setSessions(resp);
      } else if (resp?.success === false) {
        throw new Error(resp.message || "Failed to load availability.");
      } else if (Array.isArray(resp?.data)) {
        setSessions(resp.data);
      } else {
        setSessions([]);
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Unable to fetch availability schedule.";
      setError(msg);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    let active = true;

    const run = async () => {
      if (!active) return;
      await fetchAvailability();
    };

    run();
    return () => {
      active = false;
    };
  }, [fetchAvailability, attempt]);

  const filteredSessions = useMemo(() => {
    if (showCanceled) return sessions;
    return sessions.filter(
      (item) => (item.status || "").toUpperCase() !== "CANCELED"
    );
  }, [sessions, showCanceled]);

  // Build 60-day rolling timeline grouped by calendar month in client's local browser timezone
  const { monthGroups, totalSessions, busyDaysCount } = useMemo(() => {
    const byDate = parseSessionsByDate(filteredSessions);

    const now = new Date();
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const todayKey = getLocalDateKey(todayStart);

    const groupsMap = new Map<string, MonthGroup>();
    let sessionsInWindow = 0;
    let daysWithSessions = 0;

    for (let offset = 0; offset < UPCOMING_DAYS_COUNT; offset++) {
      const dayDate = new Date(
        todayStart.getFullYear(),
        todayStart.getMonth(),
        todayStart.getDate() + offset
      );
      const dateKey = getLocalDateKey(dayDate);
      const monthKey = dateKey.slice(0, 7); // YYYY-MM
      const monthLabel = dayDate.toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      });

      const intervals = byDate.get(dateKey) ?? [];
      if (intervals.length > 0) {
        daysWithSessions += 1;
        sessionsInWindow += intervals.length;
      }

      const daySchedule: DaySchedule = {
        dateKey,
        dateObj: dayDate,
        isToday: dateKey === todayKey,
        intervals,
      };

      const existingGroup = groupsMap.get(monthKey);
      if (existingGroup) {
        existingGroup.days.push(daySchedule);
        existingGroup.sessionCount += intervals.length;
      } else {
        groupsMap.set(monthKey, {
          monthKey,
          monthLabel,
          days: [daySchedule],
          sessionCount: intervals.length,
        });
      }
    }

    return {
      monthGroups: Array.from(groupsMap.values()),
      totalSessions: sessionsInWindow,
      busyDaysCount: daysWithSessions,
    };
  }, [filteredSessions]);

  const visibleGroups = useMemo(() => {
    if (selectedMonth === "ALL") return monthGroups;
    const matched = monthGroups.filter((g) => g.monthKey === selectedMonth);
    return matched.length > 0 ? matched : monthGroups;
  }, [monthGroups, selectedMonth]);

  if (loading) {
    return (<Loading/>);
  }

  if (error) {
    return (
      <div className="bg-gray-900 border border-red-900/40 rounded-2xl p-6 shadow-xl text-center">
        <p className="text-red-400 font-semibold mb-1">
          Unable to load availability
        </p>
        <p className="text-sm text-gray-400 mb-4">{error}</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 md:p-6 shadow-xl text-gray-100 space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-gray-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-100">
            Next {UPCOMING_DAYS_COUNT} Days Availability
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            {localTz ? ` Timezone: ${localTz}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-lg bg-gray-950 border border-gray-800 text-gray-300">
            <strong className="text-white">{totalSessions}</strong>{" "}
            {totalSessions === 1 ? "session" : "sessions"}
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-gray-950 border border-gray-800 text-gray-300">
            <strong className="text-white">{busyDaysCount}</strong>{" "}
            {busyDaysCount === 1 ? "busy day" : "busy days"}
          </span>
          <button
            type="button"
            onClick={() => setShowCanceled((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
              showCanceled
                ? "bg-red-500/15 border-red-500/30 text-red-300 hover:bg-red-500/25"
                : "bg-gray-800 border-gray-700 text-gray-400 hover:text-gray-200"
            }`}
          >
            {showCanceled ? "Showing Canceled" : "Canceled Hidden"}
          </button>
        </div>
      </div>

      {/* Legend & Month Filter Tabs */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-300">
          {LEGEND_STATUSES.map((status) => {
            const cfg = STATUS_COLOR_MAP[status];
            if (status === "CANCELED" && !showCanceled) return null;
            return (
              <div key={status} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-sm ${cfg.dotClass}`} />
                <span>{cfg.label}</span>
              </div>
            );
          })}
          <div className="flex items-center gap-1.5 text-gray-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-gray-950 border border-gray-700" />
            <span>Open / Free</span>
          </div>
        </div>

        {/* Month switcher */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedMonth("ALL")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
              selectedMonth === "ALL"
                ? "bg-violet-600 border-violet-500 text-white"
                : "bg-gray-950 border-gray-800 text-gray-400 hover:text-gray-200"
            }`}
          >
            All ({UPCOMING_DAYS_COUNT}d)
          </button>
          {monthGroups.map((group) => (
            <button
              key={group.monthKey}
              type="button"
              onClick={() => setSelectedMonth(group.monthKey)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                selectedMonth === group.monthKey
                  ? "bg-violet-600 border-violet-500 text-white"
                  : "bg-gray-950 border-gray-800 text-gray-400 hover:text-gray-200"
              }`}
            >
              {group.monthLabel.split(" ")[0]} ({group.days.length}d)
            </button>
          ))}
        </div>
      </div>

      {/* Empty Notice (timeline still shows all open days) */}
      {totalSessions === 0 && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs rounded-xl px-4 py-3">
          No scheduled sessions found in this {UPCOMING_DAYS_COUNT}-day window. All
          days below are currently open.
        </div>
      )}

      {/* Month Sections */}
      <div className="space-y-6">
        {visibleGroups.map((group) => (
          <section
            key={group.monthKey}
            className="bg-gray-950/50 border border-gray-800/80 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider text-gray-200">
                {group.monthLabel}
              </h3>
              <span className="text-xs text-gray-400">
                {group.days.length} {group.days.length === 1 ? "day" : "days"} ·{" "}
                {group.sessionCount}{" "}
                {group.sessionCount === 1 ? "session" : "sessions"}
              </span>
            </div>

            <HourRuler />

            <div className="space-y-1">
              {group.days.map((day) => (
                <AvailabilityDateCard key={day.dateKey} day={day} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};

export { MentorAvailability as AvailabilityTimeline };
export default MentorAvailability;
