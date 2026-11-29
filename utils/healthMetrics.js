import moment from "moment";
import { UI, CATEGORY_COLORS } from "../styles/ui";

// Shared definitions for the Health overview and the vital detail screen.
// Backend expects local "YYYY-MM-DD HH:mm"
export const formatDateTime = (date) => moment(date).format("YYYY-MM-DD HH:mm");

export const PERIODS = [
  { key: "24h", hours: 24, label: "health.24h" },
  { key: "week", hours: 24 * 7, label: "health.week" },
  { key: "month", hours: 24 * 30, label: "health.month" },
];

// Vital metrics shown on the screen
export const METRICS = {
  heart: {
    heroIcon: "heart",
    category: "heart",
    icon: "heart-pulse",
    label: "health.activityPulse",
    unit: "bpm",
    tone: { fg: "#E11D48", bg: "#FFF1F3" },
    read: (r) => Number(r.heart_rate),
    latest: (d) => d?.heart?.heart_rate,
    at: (d) => d?.heart?.created_at,
    range: [60, 100],
  },
  oxygen: {
    heroIcon: "water",
    category: "oxygen",
    icon: "water-percent",
    label: "health.freshAirLevel",
    unit: "%",
    tone: CATEGORY_COLORS.calls,
    read: (r) => Number(r.oxygen_level),
    latest: (d) => d?.oxygen?.oxygen_level,
    at: (d) => d?.oxygen?.created_at,
    range: [95, 100],
  },
  blood: {
    heroIcon: "water-plus",
    category: "blood",
    icon: "blood-bag",
    label: "health.energyBalance",
    unit: "",
    tone: CATEGORY_COLORS.reminders,
    read: (r) => Number(r.systolic),
    read2: (r) => Number(r.diastolic),
    latest: (d) => (d?.blood ? `${d.blood.systolic}/${d.blood.diastolic}` : null),
    at: (d) => d?.blood?.created_at,
    range: [90, 130],
  },
  temperature: {
    heroIcon: "thermometer",
    category: "temperature",
    icon: "thermometer",
    label: "health.bodyWarmth",
    unit: "°C",
    tone: { fg: "#D97706", bg: "#FFF6E5" },
    read: (r) => Number(r.temperature),
    latest: (d) => d?.temperature?.temperature,
    at: (d) => d?.temperature?.created_at,
    range: [36, 37.5],
  },
  wellness: {
    category: "emotions",
    icon: "emoticon-happy-outline",
    label: "health.wellnessSnapshot",
    unit: "%",
    tone: CATEGORY_COLORS.health,
  },
};
export const METRIC_ORDER = ["heart", "oxygen", "blood", "temperature", "wellness"];

// Wellness series returned by the "emotions" category
export const WELLNESS = [
  { key: "depression", label: "health.vibeCheck", color: "#E11D48" },
  { key: "energy", label: "health.dailyEnergy", color: "#16A34A" },
  { key: "pressure", label: "health.relaxMeter", color: "#D97706" },
  { key: "fatigue", label: "health.restMeter", color: "#7C3AED" },
];

export const statusOf = (metric, value) => {
  const m = METRICS[metric];
  const n = Number(String(value).split("/")[0]);
  if (!m?.range || value == null || isNaN(n)) return null;
  if (n < m.range[0]) return "low";
  if (n > m.range[1]) return "high";
  return "normal";
};

export const STATUS_STYLE = {
  normal: { fg: UI.success, bg: UI.successSoft },
  high: { fg: UI.danger, bg: UI.dangerSoft },
  low: { fg: UI.warning, bg: "#FFF6E5" },
};
