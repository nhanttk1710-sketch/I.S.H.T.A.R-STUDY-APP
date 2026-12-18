import type { AppData } from "@/components/types";

export type MusicTrack = { id: string; title: string; videoId: string };
export type MusicPlaylist = { id: string; name: string; tracks: MusicTrack[] };

export const EMPTY_CLOUD_STUDY_DATA: {
  study: AppData;
  musicPlaylists: MusicPlaylist[];
  knownWordIds: string[];
  dailySelections: Record<string, string[]>;
  flashcardSessions: Record<string, unknown>;
  pomodoroHistory: { id: string; startedAt: number; durationSeconds: number; subject: string }[];
  pomodoroRounds: number;
} = {
  study: { name: "", avatar: "", subjects: [], dailyGoal: 0, tasks: [], grades: [], sessions: [], resources: [], words: [], goals: [], deadlines: [], events: [] },
  musicPlaylists: [],
  knownWordIds: [],
  dailySelections: {},
  flashcardSessions: {},
  pomodoroHistory: [],
  pomodoroRounds: 0,
};

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasStrings(value: unknown, keys: string[]) {
  return isRecord(value) && keys.every((key) => typeof value[key] === "string");
}

function validArray(value: unknown, check: (item: any) => boolean) {
  return value === undefined || (Array.isArray(value) && value.every(check));
}

export function isStudyData(value: unknown): value is Partial<AppData> {
  if (!isRecord(value)) return false;
  if (value.name !== undefined && typeof value.name !== "string") return false;
  if (value.avatar !== undefined && typeof value.avatar !== "string") return false;
  if (value.subjects !== undefined && (!Array.isArray(value.subjects) || !value.subjects.every((x: unknown) => typeof x === "string"))) return false;
  if (value.dailyGoal !== undefined && (typeof value.dailyGoal !== "number" || !Number.isFinite(value.dailyGoal))) return false;
  if (value.theme !== undefined && value.theme !== "blue" && value.theme !== "dark") return false;
  if (!validArray(value.tasks, (x) => hasStrings(x, ["id", "title", "subject", "due"]) && typeof x.done === "boolean")) return false;
  if (!validArray(value.deadlines, (x) => hasStrings(x, ["id", "title", "date"]) && typeof x.done === "boolean" && (x.taskId === undefined || typeof x.taskId === "string"))) return false;
  if (!validArray(value.events, (x) => hasStrings(x, ["id", "title", "date"]) && (x.repeat === undefined || ["none", "weekly", "yearly"].includes(x.repeat)))) return false;
  if (!validArray(value.grades, (x) => hasStrings(x, ["id", "subject"]) && Number.isFinite(x.score) && Number.isFinite(x.weight))) return false;
  if (!validArray(value.sessions, (x) => hasStrings(x, ["id", "subject", "start", "end"]) && Number.isFinite(x.day))) return false;
  if (!validArray(value.resources, (x) => hasStrings(x, ["id", "title", "url"]) && (x.isStarred === undefined || typeof x.isStarred === "boolean"))) return false;
  if (!validArray(value.words, (x) => hasStrings(x, ["id", "term", "meaning"]) && (x.example === undefined || typeof x.example === "string"))) return false;
  if (!validArray(value.goals, (x) => hasStrings(x, ["id", "exam", "target", "examDate", "createdAt"]) && Number.isFinite(x.scoreMin) && Number.isFinite(x.scoreMax) && Array.isArray(x.scores) && x.scores.every((s: unknown) => isRecord(s) && hasStrings(s, ["id", "date"]) && typeof s.score === "number" && Number.isFinite(s.score)))) return false;
  return true;
}

function isCompleteStudyData(value: unknown): value is AppData {
  if (!isStudyData(value)) return false;
  return typeof value.name === "string" &&
    typeof value.avatar === "string" &&
    Array.isArray(value.subjects) &&
    typeof value.dailyGoal === "number" &&
    Array.isArray(value.tasks) &&
    Array.isArray(value.grades) &&
    Array.isArray(value.sessions) &&
    Array.isArray(value.resources) &&
    Array.isArray(value.words) &&
    Array.isArray(value.goals) &&
    Array.isArray(value.deadlines) &&
    Array.isArray(value.events);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function isMusicPlaylistArray(value: unknown): value is MusicPlaylist[] {
  return Array.isArray(value) && value.every((entry) => {
    if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.name !== "string" || !Array.isArray(entry.tracks)) return false;
    return entry.tracks.every((track: unknown) => isRecord(track) &&
      typeof track.id === "string" && typeof track.title === "string" &&
      typeof track.videoId === "string" && /^[\w-]{11}$/.test(track.videoId));
  });
}

function isStringArrayRecord(value: unknown): value is Record<string, string[]> {
  return isRecord(value) && Object.values(value).every(isStringArray);
}

function isFlashcardSession(value: unknown, date: string): boolean {
  if (!isRecord(value) || value.date !== date || !isStringArray(value.ids) || !isStringArray(value.order)) return false;
  if (!Number.isInteger(value.round) || value.round < 0 || value.round > 2) return false;
  if (!Number.isInteger(value.q) || value.q < 0 || typeof value.val !== "string" || typeof value.done !== "boolean" || typeof value.locked !== "boolean") return false;
  if (!Array.isArray(value.rounds) || value.rounds.length !== 3) return false;
  if (!value.rounds.every((round: unknown) => isRecord(round) &&
    typeof round.passed === "boolean" && Number.isFinite(round.attempts) &&
    (round.score === null || (typeof round.score === "number" && Number.isFinite(round.score))) &&
    Array.isArray(round.answers) && round.answers.every((answer: unknown) => isRecord(answer) && typeof answer.id === "string" && typeof answer.ok === "boolean"))) return false;
  return isRecord(value.choices) && Object.values(value.choices).every(isStringArray);
}

function isFlashcardSessionRecord(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && Object.entries(value).every(([date, session]) => isFlashcardSession(session, date));
}

export function isCloudStudyData(value: unknown): value is {
  study: AppData;
  musicPlaylists?: MusicPlaylist[];
  knownWordIds: string[];
  dailySelections: Record<string, string[]>;
  flashcardSessions: Record<string, unknown>;
  pomodoroHistory: { id: string; startedAt: number; durationSeconds: number; subject: string }[];
  pomodoroRounds: number;
} {
  if (!isRecord(value) || !isCompleteStudyData(value.study)) return false;
  if (value.musicPlaylists !== undefined && !isMusicPlaylistArray(value.musicPlaylists)) return false;
  if (!isStringArray(value.knownWordIds) || !isStringArrayRecord(value.dailySelections) || !isFlashcardSessionRecord(value.flashcardSessions)) return false;
  if (!Array.isArray(value.pomodoroHistory) || value.pomodoroHistory.length > 100 || !value.pomodoroHistory.every((entry: unknown) =>
    isRecord(entry) && typeof entry.id === "string" && Number.isFinite(entry.startedAt) &&
    Number.isFinite(entry.durationSeconds) && typeof entry.subject === "string")) return false;
  return Number.isInteger(value.pomodoroRounds) && value.pomodoroRounds >= 0 && value.pomodoroRounds < 4;
}

export function isWritableCloudStudyData(value: unknown): value is {
  study: AppData;
  musicPlaylists: MusicPlaylist[];
  knownWordIds: string[];
  dailySelections: Record<string, string[]>;
  flashcardSessions: Record<string, unknown>;
  pomodoroHistory: { id: string; startedAt: number; durationSeconds: number; subject: string }[];
  pomodoroRounds: number;
} {
  return isCloudStudyData(value) && Array.isArray(value.musicPlaylists);
}
