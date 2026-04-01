function hoursToMs(hours) {
  return hours * 60 * 60 * 1000;
}

function daysToMs(days) {
  return days * 24 * 60 * 60 * 1000;
}

function startOfDay(timestamp = Date.now()) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function addDays(timestamp, days) {
  return timestamp + daysToMs(days);
}

function formatRelativeDate(timestamp) {
  if (!timestamp) {
    return "Unknown";
  }

  const diff = Date.now() - timestamp;
  if (diff < hoursToMs(1)) {
    return "Less than an hour ago";
  }
  if (diff < hoursToMs(24)) {
    const hours = Math.floor(diff / hoursToMs(1));
    return `${hours}h ago`;
  }

  const days = Math.floor(diff / daysToMs(1));
  if (days < 7) {
    return `${days}d ago`;
  }

  return new Date(timestamp).toLocaleDateString();
}

function parseWhatsAppTimeLabel(label, now = new Date()) {
  if (!label) {
    return null;
  }

  const trimmed = label.trim();
  const lower = trimmed.toLowerCase();
  const current = new Date(now);

  const timeMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s?(am|pm))?$/i);
  if (timeMatch) {
    const [, rawHours, rawMinutes, meridiem] = timeMatch;
    let hours = Number(rawHours);
    const minutes = Number(rawMinutes);
    if (meridiem) {
      const meridiemLower = meridiem.toLowerCase();
      if (meridiemLower === "pm" && hours < 12) {
        hours += 12;
      }
      if (meridiemLower === "am" && hours === 12) {
        hours = 0;
      }
    }
    current.setHours(hours, minutes, 0, 0);
    return current.getTime();
  }

  if (lower === "yesterday") {
    current.setDate(current.getDate() - 1);
    current.setHours(12, 0, 0, 0);
    return current.getTime();
  }

  const weekdayIndex = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].findIndex((day) =>
    lower.startsWith(day)
  );
  if (weekdayIndex >= 0) {
    const dayOffset = (current.getDay() - weekdayIndex + 7) % 7 || 7;
    current.setDate(current.getDate() - dayOffset);
    current.setHours(12, 0, 0, 0);
    return current.getTime();
  }

  const dateMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dateMatch) {
    const [, first, second, yearInput] = dateMatch;
    const day = Number(first);
    const month = Number(second) - 1;
    const year = yearInput.length === 2 ? 2000 + Number(yearInput) : Number(yearInput);
    const parsed = new Date(year, month, day, 12, 0, 0, 0);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  return null;
}

if (typeof globalThis !== "undefined") {
  globalThis.ConnectionsCheckInTime = {
    hoursToMs,
    daysToMs,
    startOfDay,
    addDays,
    formatRelativeDate,
    parseWhatsAppTimeLabel
  };
}

export {
  hoursToMs,
  daysToMs,
  startOfDay,
  addDays,
  formatRelativeDate,
  parseWhatsAppTimeLabel
};
