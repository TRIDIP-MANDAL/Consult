import React from "react";

export interface AvailabilityData {
  status: string;
  scheduled_date: string;
  scheduled_time: string;
  duration: string;
}

interface ParsedInterval {
  id: string;
  status: string;
  startMin: number; // 0..1439
  endMin: number; // 1..1440
  startLabel: string;
  endLabel: string;
  durationMinutes: number;
  isContinuedFromPrevDay?: boolean;
  continuesNextDay?: boolean;
}

export interface DaySchedule {
  dateKey: string; // YYYY-MM-DD
  dateObj: Date; // local midnight Date for formatting
  isToday: boolean;
  intervals: ParsedInterval[];
}

interface StatusStyle {
  label: string;
  blockClass: string;
  dotClass: string;
  badgeClass: string;
}

export const STATUS_COLOR_MAP: Record<string, StatusStyle> = {
  SCHEDULED: {
    label: "Scheduled",
    blockClass:
      "bg-blue-500/85 hover:bg-blue-400 border border-blue-300/60 shadow-[0_0_8px_rgba(59,130,246,0.35)]",
    dotClass: "bg-blue-500",
    badgeClass: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  },
  ONGOING: {
    label: "Ongoing",
    blockClass:
      "bg-violet-500/90 hover:bg-violet-400 border border-violet-300/60 shadow-[0_0_8px_rgba(139,92,246,0.45)]",
    dotClass: "bg-violet-500",
    badgeClass: "bg-violet-500/20 text-violet-300 border-violet-500/30",
  },
  INITIATED: {
    label: "Initiated",
    blockClass:
      "bg-amber-500/80 hover:bg-amber-400 border border-amber-300/60 shadow-[0_0_8px_rgba(245,158,11,0.3)]",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  },
  DONE: {
    label: "Done",
    blockClass:
      "bg-emerald-500/75 hover:bg-emerald-400 border border-emerald-300/50",
    dotClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  },
  CANCELED: {
    label: "Canceled",
    blockClass:
      "bg-red-500/45 hover:bg-red-500/70 border border-red-400/50",
    dotClass: "bg-red-500/70",
    badgeClass: "bg-red-500/15 text-red-400 border-red-500/30",
  },
};

const DEFAULT_STATUS_STYLE: StatusStyle = {
  label: "Busy",
  blockClass: "bg-gray-500/80 hover:bg-gray-400 border border-gray-300/50",
  dotClass: "bg-gray-400",
  badgeClass: "bg-gray-500/20 text-gray-300 border-gray-500/30",
};

function getStatusStyle(status: string): StatusStyle {
  return STATUS_COLOR_MAP[status?.toUpperCase()] ?? DEFAULT_STATUS_STYLE;
}

const MINUTES_IN_DAY = 1440;
const HOUR_MARKS = [0, 4, 8, 12, 16, 20, 24];

export function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function extractDateKey(scheduledDate: string): string | null {
  if (!scheduledDate) return null;
  const isoPrefixMatch = /^(\d{4}-\d{2}-\d{2})/.exec(scheduledDate.trim());
  if (isoPrefixMatch) return isoPrefixMatch[1];

  const parsed = new Date(scheduledDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return getLocalDateKey(parsed);
}

function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const next = new Date(y, m - 1, d + days);
  return getLocalDateKey(next);
}

function formatMinutesLabel(totalMinutes: number): string {
  const normalized = ((totalMinutes % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  if (totalMinutes === MINUTES_IN_DAY) return "24:00";
  const hours = String(Math.floor(normalized / 60)).padStart(2, "0");
  const mins = String(normalized % 60).padStart(2, "0");
  return `${hours}:${mins}`;
}

/**
 * Converts backend availability rows into day-bucketed 24h intervals using
 * the client's local browser timezone for `scheduled_time`.
 */
export function parseSessionsByDate(
  items: AvailabilityData[]
): Map<string, ParsedInterval[]> {
  const byDate = new Map<string, ParsedInterval[]>();

  const pushInterval = (dateKey: string, interval: ParsedInterval) => {
    const existing = byDate.get(dateKey);
    if (existing) {
      existing.push(interval);
    } else {
      byDate.set(dateKey, [interval]);
    }
  };

  items.forEach((item, index) => {
    const dateKey = extractDateKey(item.scheduled_date);
    if (!dateKey) return;

    const timeDate = new Date(item.scheduled_time);
    if (Number.isNaN(timeDate.getTime())) return;

    // Client's local browser timezone hours & minutes
    const startMin = timeDate.getHours() * 60 + timeDate.getMinutes();
    const rawDuration = parseInt(item.duration, 10);
    const durationMinutes = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 30;
    const rawEndMin = startMin + durationMinutes;
    const normalizedStatus = (item.status || "SCHEDULED").toUpperCase();

    const startLabel = formatMinutesLabel(startMin);
    const fullEndLabel = formatMinutesLabel(rawEndMin);

    if (rawEndMin <= MINUTES_IN_DAY) {
      pushInterval(dateKey, {
        id: `${dateKey}-${index}-0`,
        status: normalizedStatus,
        startMin,
        endMin: rawEndMin,
        startLabel,
        endLabel: fullEndLabel,
        durationMinutes,
      });
    } else {
      // Clamp remainder on the start date and carry overflow onto the next day
      pushInterval(dateKey, {
        id: `${dateKey}-${index}-0`,
        status: normalizedStatus,
        startMin,
        endMin: MINUTES_IN_DAY,
        startLabel,
        endLabel: `${fullEndLabel} (+1d)`,
        durationMinutes,
        continuesNextDay: true,
      });

      const overflowMins = Math.min(rawEndMin - MINUTES_IN_DAY, MINUTES_IN_DAY);
      if (overflowMins > 0) {
        const nextDateKey = addDaysToDateKey(dateKey, 1);
        pushInterval(nextDateKey, {
          id: `${nextDateKey}-${index}-1`,
          status: normalizedStatus,
          startMin: 0,
          endMin: overflowMins,
          startLabel: `${startLabel} (-1d)`,
          endLabel: fullEndLabel,
          durationMinutes,
          isContinuedFromPrevDay: true,
        });
      }
    }
  });

  for (const intervals of byDate.values()) {
    intervals.sort((a, b) => a.startMin - b.startMin);
  }

  return byDate;
}

export const HourRuler: React.FC = () => {
  return (
    <div className="flex items-center gap-3 pb-2 border-b border-gray-800/80 text-[10px] font-medium text-gray-500 select-none">
      <div className="w-32 sm:w-36 shrink-0 uppercase tracking-wider">Date</div>
      <div className="relative flex-1 h-4">
        {HOUR_MARKS.map((hour) => {
          const leftPct = (hour / 24) * 100;
          const alignClass =
            hour === 0
              ? "translate-x-0"
              : hour === 24
              ? "-translate-x-full"
              : "-translate-x-1/2";

          return (
            <span
              key={hour}
              style={{ left: `${leftPct}%` }}
              className={`absolute top-0 ${alignClass} tabular-nums whitespace-nowrap`}
            >
              {String(hour).padStart(2, "0")}:00
            </span>
          );
        })}
      </div>
    </div>
  );
};

interface DayStripProps {
  intervals: ParsedInterval[];
  isToday?: boolean;
}

const DayStrip: React.FC<DayStripProps> = ({ intervals, isToday = false }) => {
  return (
    <div
      className={`relative h-6 w-full rounded-md border transition-colors ${
        isToday
          ? "bg-gray-900/90 border-violet-500/40"
          : "bg-gray-950/90 border-gray-800 group-hover:border-gray-700"
      }`}
    >
      {/* Subtle 4-hour vertical gridlines (clipped inside inner track) */}
      <div className="absolute inset-0 overflow-hidden rounded-md pointer-events-none">
        {HOUR_MARKS.slice(1, -1).map((hour) => (
          <div
            key={hour}
            style={{ left: `${(hour / 24) * 100}%` }}
            className="absolute top-0 bottom-0 w-px bg-gray-800/70"
          />
        ))}
      </div>

      {/* Scheduled / Canceled interval blocks positioned left-to-right */}
      {intervals.map((interval) => {
        const leftPct = (interval.startMin / MINUTES_IN_DAY) * 100;
        const rawWidthPct =
          ((interval.endMin - interval.startMin) / MINUTES_IN_DAY) * 100;
        const widthPct = Math.max(rawWidthPct, 0.8);
        const clampedWidthPct = Math.min(widthPct, 100 - leftPct);
        const style = getStatusStyle(interval.status);
        const tooltipNearRightEdge = leftPct > 72;

        return (
          <div
            key={interval.id}
            tabIndex={0}
            style={{
              left: `${leftPct}%`,
              width: `${clampedWidthPct}%`,
            }}
            aria-label={`${style.label}: ${interval.startLabel} to ${interval.endLabel} (${interval.durationMinutes} min)`}
            className={`group/block absolute top-0.5 bottom-0.5 rounded-[3px] cursor-pointer transition-all focus:outline-none focus:ring-1 focus:ring-white/70 hover:z-20 focus:z-20 ${style.blockClass}`}
          >
            {/* Hover / Focus Tooltip */}
            <div
              className={`pointer-events-none opacity-0 group-hover/block:opacity-100 group-focus/block:opacity-100 transition-opacity duration-150 absolute bottom-full mb-1.5 z-30 w-max max-w-[220px] rounded-lg bg-gray-900 border border-gray-700 px-2.5 py-1.5 shadow-xl text-xs text-gray-100 ${
                tooltipNearRightEdge ? "right-0" : "left-1/2 -translate-x-1/2"
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <span className={`w-2 h-2 rounded-full ${style.dotClass}`} />
                <span>{style.label}</span>
              </div>
              <p className="text-[11px] text-gray-300 mt-0.5 tabular-nums">
                {interval.startLabel} – {interval.endLabel} ({interval.durationMinutes} min)
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface AvailabilityDateCardProps {
  day: DaySchedule;
}

const AvailabilityDateCard: React.FC<AvailabilityDateCardProps> = ({ day }) => {
  const formattedDate = day.dateObj.toLocaleDateString(undefined, {
    weekday: "short",
    day: "2-digit",
  });

  const activeCount = day.intervals.filter((i) => i.status !== "CANCELED").length;
  const totalCount = day.intervals.length;

  return (
    <div
      className={`group flex items-center gap-3 py-1 px-2 -mx-2 rounded-lg transition-colors ${
        day.isToday ? "bg-violet-500/10" : "hover:bg-gray-800/40"
      }`}
    >
      {/* Left date label + status indicator */}
      <div className="w-32 sm:w-36 shrink-0 flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`text-xs truncate tabular-nums ${
              day.isToday
                ? "font-bold text-violet-300"
                : totalCount > 0
                ? "font-medium text-gray-200"
                : "text-gray-400"
            }`}
          >
            {formattedDate}
          </span>
          {day.isToday && (
            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-violet-500/20 text-violet-300 border border-violet-500/30 shrink-0">
              Today
            </span>
          )}
        </div>

        {totalCount > 0 && (
          <span
            title={`${activeCount} active, ${totalCount - activeCount} canceled`}
            className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-800 text-gray-300 border border-gray-700 tabular-nums shrink-0"
          >
            {totalCount}
          </span>
        )}
      </div>

      {/* Right 24-hour left-to-right strip */}
      <div className="flex-1 min-w-0">
        <DayStrip intervals={day.intervals} isToday={day.isToday} />
      </div>
    </div>
  );
};

export default AvailabilityDateCard;
