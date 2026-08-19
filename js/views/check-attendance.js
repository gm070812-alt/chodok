/**
 * View: Attendance Check (출석체크)
 *
 * Rules:
 * 1. Filtering by Personal Timetable:
 *    - In 저녁A: If schedule is '저녁A' or '없음' -> NOT in attendance check.
 *    - In 저녁B: If schedule is '저녁B' or '없음' -> NOT in attendance check.
 *    - In 5교시: If schedule is '저녁C' or '없음' -> NOT in attendance check.
 *    - In normal periods: If schedule is '없음' -> NOT shown.
 * 2. Range Parser & Normalization for 인정결과:
 *    - Normalizes periods to "1-3교시", "3-5교시", "3교시" etc.
 *    - Normalizes times to "09:00-12:00", "16:00-19:00" etc.
 * 3. 3-State Click Cycle:
 *    - 출석 ➔ 인정결과 (노랑) ➔ 미인정결과 (빨강) ➔ 출석
 * 4. Sleep Warning Upgrade & Daily Reset:
 *    - Receiving warning 1 again automatically upgrades student to warning 2.
 *    - Warning resets on date change.
 *    - Uniform badge design for warning 1 and warning 2.
 *    - Warning deletion popover right below the X button to prevent accidental clicks.
 * 5. Daily Demerit Grouping & Deletion Flow:
 *    - UI: "01 김민수 졸음, 지각 (2점) ✕"
 *    - If 1 demerit: shows inline popover right below X button (identical to warning delete).
 *    - If 2+ demerits: prompts which demerit to delete in a selection modal.
 *    - Reliable event delegation without duplicate listener toasts.
 *    - Clipboard: "01 김민수 - 졸음 벌점 1회, 지각 벌점 1회"
 *    - All student numbers formatted as 2 digits ("01", "02" ...).
 */

import { store } from '../store.js';
import { PERIODS, ALL_CLASSES, DEMERIT_REASONS, EXCUSED_REASONS } from '../config.js';

/* ── Ordered list of attendable periods (no lunch break) ── */
export const ATTEND_PERIODS = PERIODS.filter(p => !p.isBreak);

export const PERIOD_ORDER = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'dinnerA', 'dinnerB', 'p7', 'p8'];

export const PERIOD_TIMES = {
  p1:      { start: 550,  end: 620  }, // 09:10 ~ 10:20
  p2:      { start: 630,  end: 720  }, // 10:30 ~ 12:00
  p3:      { start: 780,  end: 860  }, // 13:00 ~ 14:20
  p4:      { start: 870,  end: 950  }, // 14:30 ~ 15:50
  p5:      { start: 960,  end: 1040 }, // 16:00 ~ 17:20
  p6:      { start: 1050, end: 1080 }, // 17:30 ~ 18:00
  dinnerA: { start: 1080, end: 1140 }, // 18:00 ~ 19:00
  dinnerB: { start: 1140, end: 1200 }, // 19:00 ~ 20:00
  p7:      { start: 1200, end: 1220 }, // 20:00 ~ 20:20
  p8:      { start: 1230, end: 1310 }  // 20:30 ~ 21:50
};

const NAME_TO_ID = {
  '1교시': 'p1', '1': 'p1', 'p1': 'p1',
  '2교시': 'p2', '2': 'p2', 'p2': 'p2',
  '3교시': 'p3', '3': 'p3', 'p3': 'p3',
  '4교시': 'p4', '4': 'p4', 'p4': 'p4',
  '5교시': 'p5', '5': 'p5', 'p5': 'p5',
  '6교시': 'p6', '6': 'p6', 'p6': 'p6',
  '저녁a': 'dinnerA', '저녁A': 'dinnerA', '저녁 a': 'dinnerA', '저녁 A': 'dinnerA', 'dinnera': 'dinnerA',
  '저녁b': 'dinnerB', '저녁B': 'dinnerB', '저녁 b': 'dinnerB', '저녁 B': 'dinnerB', 'dinnerb': 'dinnerB',
  '7교시': 'p7', '7': 'p7', 'p7': 'p7',
  '8교시': 'p8', '8': 'p8', 'p8': 'p8'
};

export function parseTimeToMinutes(raw) {
  if (!raw) return null;
  const s = String(raw).replace(/\s/g, '');
  let m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  m = s.match(/^(\d{1,2})(\d{2})$/);
  if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  m = s.match(/^(\d{1,2})$/);
  if (m) {
    const v = parseInt(m[1], 10);
    if (v >= 9 && v <= 23) return v * 60;
  }
  return null;
}

/**
 * Resolve a regular fixed schedule arrival/departure event to target period and label (등원/복귀, 외출/하원)
 */
export function resolveFixedTimeEvent(student, dayKey, event) {
  if (!event || !event.time) return null;
  const timeMin = parseTimeToMinutes(event.time);
  if (timeMin === null) return null;

  const h = Math.floor(timeMin / 60);
  const m = timeMin % 60;
  const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

  // Find target period
  let targetPeriodId = null;

  // 1. Direct hit inside a period interval
  for (const pid of PERIOD_ORDER) {
    const pt = PERIOD_TIMES[pid];
    if (pt && timeMin >= pt.start && timeMin <= pt.end) {
      targetPeriodId = pid;
      break;
    }
  }

  // 2. If during a break / boundary:
  if (!targetPeriodId) {
    if (timeMin < 550) {
      targetPeriodId = 'p1';
    } else if (timeMin > 1310) {
      targetPeriodId = 'p8';
    } else {
      // Find closest adjacent period
      for (let i = 0; i < PERIOD_ORDER.length - 1; i++) {
        const curr = PERIOD_TIMES[PERIOD_ORDER[i]];
        const next = PERIOD_TIMES[PERIOD_ORDER[i + 1]];
        if (timeMin > curr.end && timeMin < next.start) {
          if (event.type === 'arrival' || event.type === '등원') {
            targetPeriodId = PERIOD_ORDER[i + 1];
          } else {
            targetPeriodId = PERIOD_ORDER[i];
          }
          break;
        }
      }
    }
  }

  if (!targetPeriodId) targetPeriodId = 'p1';

  // Determine action: 등원 vs 복귀, 외출 vs 하원
  const targetIdx = PERIOD_ORDER.indexOf(targetPeriodId);
  const isArrivalType = event.type === 'arrival' || event.type === '등원';

  let action = '';
  if (isArrivalType) {
    // Check if student has attendance in any period BEFORE targetPeriodId on dayKey
    let hasPriorAttendance = false;
    for (let i = 0; i < targetIdx; i++) {
      const pId = PERIOD_ORDER[i];
      const pObj = PERIODS.find(p => p.id === pId);
      if (pObj && studentIsPresentOnDate(student, pObj, dayKey)) {
        hasPriorAttendance = true;
        break;
      }
    }
    action = hasPriorAttendance ? '복귀' : '등원';
  } else {
    // Departure type: Check if student has attendance in any period AFTER targetPeriodId on dayKey
    let hasSubsequentAttendance = false;
    for (let i = targetIdx + 1; i < PERIOD_ORDER.length; i++) {
      const pId = PERIOD_ORDER[i];
      const pObj = PERIODS.find(p => p.id === pId);
      if (pObj && studentIsPresentOnDate(student, pObj, dayKey)) {
        hasSubsequentAttendance = true;
        break;
      }
    }
    action = hasSubsequentAttendance ? '외출' : '하원';
  }

  const badgeText = `${formattedTime} ${action}`;
  return {
    id: event.id,
    periodId: targetPeriodId,
    time: formattedTime,
    timeMin,
    type: event.type,
    action,
    badgeText
  };
}

export function parseRangeToPeriodIds(raw) {
  if (!raw) return [];
  const s = String(raw).trim();

  // 1) 8-digit continuous number (e.g. 14101500, 09101020)
  if (/^\d{8}$/.test(s)) {
    const startMin = parseTimeToMinutes(s.slice(0, 4));
    const endMin = parseTimeToMinutes(s.slice(4));
    if (startMin !== null && endMin !== null) {
      return PERIOD_ORDER.filter(pId => {
        const pt = PERIOD_TIMES[pId];
        return startMin < pt.end && endMin > pt.start;
      });
    }
  }

  // 2) Explicit Time Range (e.g. 1410-1500, 1410~1500, 14:10-15:00, 14:10~15:00, 1410 1500, 14:10 15:00, 0930-1030)
  const mTimeRange = s.match(/^(\d{1,2}:?\d{2})\s*[~\-\s,to]+\s*(\d{1,2}:?\d{2})$/i);
  if (mTimeRange) {
    const startMin = parseTimeToMinutes(mTimeRange[1]);
    const endMin = parseTimeToMinutes(mTimeRange[2]);
    if (startMin !== null && endMin !== null) {
      return PERIOD_ORDER.filter(pId => {
        const pt = PERIOD_TIMES[pId];
        return startMin < pt.end && endMin > pt.start;
      });
    }
  }

  // 3) Period Name & Number Range (Strict whole-string match: e.g. 1-3교시, 5-8교시, 1~3, 1-3)
  const tokens = '(1교시|2교시|3교시|4교시|5교시|6교시|7교시|8교시|저녁A|저녁B|저녁a|저녁b|[1-8])';
  const rangeRegex = new RegExp(`^${tokens}\\s*(?:교시)?\\s*[~\\-\\s,to]+\\s*${tokens}(?:교시)?$`, 'i');
  const m = s.match(rangeRegex);
  if (m) {
    const t1 = m[1].toLowerCase();
    const t2 = m[2].toLowerCase();
    const p1 = NAME_TO_ID[t1] || NAME_TO_ID[m[1]];
    const p2 = NAME_TO_ID[t2] || NAME_TO_ID[m[2]];
    if (p1 && p2) {
      const i1 = PERIOD_ORDER.indexOf(p1);
      const i2 = PERIOD_ORDER.indexOf(p2);
      if (i1 !== -1 && i2 !== -1) {
        const lo = Math.min(i1, i2);
        const hi = Math.max(i1, i2);
        return PERIOD_ORDER.slice(lo, hi + 1);
      }
    }
  }

  // 4) Mixed Time & Period (e.g. 17:10~8교시, 17:10-8, 14:10~5교시, 3교시~16:00)
  const mMixed1 = s.match(/^(\d{1,2}:?\d{2})\s*[~\-\s,to]+\s*([1-8]|저녁[ABab])(?:교시)?$/i);
  if (mMixed1) {
    const startMin = parseTimeToMinutes(mMixed1[1]);
    const endPid = NAME_TO_ID[mMixed1[2].toLowerCase()];
    if (startMin !== null && endPid) {
      const endIdx = PERIOD_ORDER.indexOf(endPid);
      return PERIOD_ORDER.filter((pId, idx) => {
        const pt = PERIOD_TIMES[pId];
        return pt && startMin < pt.end && idx <= endIdx;
      });
    }
  }

  const mMixed2 = s.match(/^([1-8]|저녁[ABab])(?:교시)?\s*[~\-\s,to]+\s*(\d{1,2}:?\d{2})$/i);
  if (mMixed2) {
    const startPid = NAME_TO_ID[mMixed2[1].toLowerCase()];
    const endMin = parseTimeToMinutes(mMixed2[2]);
    if (startPid && endMin !== null) {
      const startIdx = PERIOD_ORDER.indexOf(startPid);
      return PERIOD_ORDER.filter((pId, idx) => {
        const pt = PERIOD_TIMES[pId];
        return pt && idx >= startIdx && pt.start < endMin;
      });
    }
  }

  // 5) Single period check (e.g. '2교시', '2', '3교시')
  const clean = s.replace('교시', '').trim().toLowerCase();
  const singlePid = NAME_TO_ID[clean] || NAME_TO_ID[s];
  if (singlePid) {
    const idx = PERIOD_ORDER.indexOf(singlePid);
    if (idx !== -1) {
      return [singlePid];
    }
  }

  // 6) Open-ended departure (e.g. 17:10~, 17:10부터, 17:10 이후, 17:10 하원, 17:10 조퇴)
  const mLeave = s.match(/^(\d{1,2}:?\d{2})\s*(?:하원|외출|조퇴|퇴원|귀가|부터|이후|~)?$/);
  if (mLeave && (/하원|외출|조퇴|퇴원|귀가|부터|이후|~/.test(s) || s.endsWith('~'))) {
    const startMin = parseTimeToMinutes(mLeave[1]);
    if (startMin !== null) {
      return PERIOD_ORDER.filter(pId => {
        const pt = PERIOD_TIMES[pId];
        return pt && pt.end > startMin;
      });
    }
  }

  // 7) Single time check (e.g. '17:10', '09:30', '14:00', '1710', '930')
  const singleMin = parseTimeToMinutes(s);
  if (singleMin !== null) {
    if (singleMin >= 720) {
      // Afternoon/evening single time: default to departure until end of day (e.g. 17:10 하원)
      return PERIOD_ORDER.filter(pId => {
        const pt = PERIOD_TIMES[pId];
        return pt && pt.end > singleMin;
      });
    }
    // Morning single time (< 12:00): default to arrival (covers 1교시 up to that time)
    const matched = PERIOD_ORDER.filter(pId => {
      const pt = PERIOD_TIMES[pId];
      return pt && pt.start < singleMin;
    });
    if (matched.length > 0) return matched;
    return [PERIOD_ORDER[0]];
  }

  return [];
}

/**
 * Check if a time in minutes falls on a standard period boundary or scheduled break interval
 */
export function isPeriodBoundaryOrBreak(timeMinutes) {
  if (timeMinutes === null || timeMinutes === undefined) return true;
  if (timeMinutes <= 550) return true; // 09:10 및 그 이전 (1교시 시작 시각)
  if (timeMinutes >= 620 && timeMinutes <= 630) return true; // p1 end ~ p2 start (10:20 ~ 10:30)
  if (timeMinutes >= 720 && timeMinutes <= 780) return true; // p2 end ~ p3 start / lunch (12:00 ~ 13:00)
  if (timeMinutes >= 860 && timeMinutes <= 870) return true; // p3 end ~ p4 start (14:20 ~ 14:30)
  if (timeMinutes >= 950 && timeMinutes <= 960) return true; // p4 end ~ p5 start (15:50 ~ 16:00)
  if (timeMinutes >= 1040 && timeMinutes <= 1050) return true; // p5 end ~ p6 start (17:20 ~ 17:30)
  if (timeMinutes === 1080) return true; // 18:00
  if (timeMinutes === 1140) return true; // 19:00
  if (timeMinutes === 1200) return true; // 20:00
  if (timeMinutes >= 1220 && timeMinutes <= 1230) return true; // p7 end ~ p8 start (20:20 ~ 20:30)
  if (timeMinutes >= 1310) return true; // 21:50 및 그 이후 (8교시 종료 시각)
  return false;
}

/**
 * Extract specific non-boundary departure time string (e.g. '17:10', '14:10')
 */
export function getSpecificDepartureTimeInfo(resultTimeStr) {
  if (!resultTimeStr) return null;
  const s = String(resultTimeStr).trim();

  // If explicitly arrival only (e.g. "09:30 등원", "09:30 지각", "09:30 복귀"), no departure time
  if (/등원|지각|복귀|도착/.test(s) && !s.includes('~') && !s.includes('-')) {
    return null;
  }

  // 1. Time range: e.g. "17:10-21:50", "17:10~21:50", "14:10-16:00", "17:10~8교시", "17:10 - 21:50"
  const mRange = s.match(/(\d{1,2}:?\d{2})\s*[~\-\s,to]+/i);
  if (mRange) {
    const startTimeRaw = mRange[1];
    const startMinutes = parseTimeToMinutes(startTimeRaw);
    if (startMinutes !== null && !isPeriodBoundaryOrBreak(startMinutes)) {
      const h = Math.floor(startMinutes / 60);
      const m = startMinutes % 60;
      const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      return { timeStr: formattedTime, minutes: startMinutes };
    }
  }

  // 2. Keyword departure or open-ended departure (e.g. "17:10 하원", "17:10 외출", "17:10 조퇴", "17:10부터", "17:10~")
  const mLeave = s.match(/(\d{1,2}:?\d{2})\s*(?:하원|외출|조퇴|퇴원|귀가|부터|이후|~)/);
  if (mLeave) {
    const startMinutes = parseTimeToMinutes(mLeave[1]);
    if (startMinutes !== null && !isPeriodBoundaryOrBreak(startMinutes)) {
      const h = Math.floor(startMinutes / 60);
      const m = startMinutes % 60;
      const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      return { timeStr: formattedTime, minutes: startMinutes };
    }
  }

  // 3. Single time >= 12:00 (e.g. "17:10", "1710", "14:10")
  const singleMinutes = parseTimeToMinutes(s);
  if (singleMinutes !== null && singleMinutes >= 720 && !isPeriodBoundaryOrBreak(singleMinutes)) {
    const h = Math.floor(singleMinutes / 60);
    const m = singleMinutes % 60;
    const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return { timeStr: formattedTime, minutes: singleMinutes };
  }

  return null;
}

/**
 * Extract specific non-boundary return time string (e.g. '09:30', '14:50')
 */
export function getSpecificReturnTimeInfo(resultTimeStr) {
  if (!resultTimeStr) return null;
  const s = String(resultTimeStr).trim();

  // If explicitly standalone departure (e.g. "17:10 하원", "17:10 조퇴", "17:10 외출"), no return time
  if (/하원|조퇴|외출|퇴원|귀가|부터|이후/.test(s) && !s.includes('~') && !s.includes('-')) {
    return null;
  }

  // 1. Time range e.g. "09:10-09:30", "09:10~09:30", "14:00-14:50", "10:30-14:10", "3교시~16:00"
  const mRange = s.match(/[~\-\s,to]+\s*(\d{1,2}:?\d{2})/i);
  if (mRange) {
    const endTimeRaw = mRange[1];
    const endMinutes = parseTimeToMinutes(endTimeRaw);
    if (endMinutes !== null && !isPeriodBoundaryOrBreak(endMinutes)) {
      const h = Math.floor(endMinutes / 60);
      const m = endMinutes % 60;
      const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      return { timeStr: formattedTime, minutes: endMinutes };
    }
    return null;
  }

  // 2. Single return time < 12:00 (e.g. "09:30", "9:30", "0930", "09:30 등원", "09:30 복귀")
  if (!/하원|조퇴|외출|퇴원|귀가|부터|이후/.test(s)) {
    const singleMinutes = parseTimeToMinutes(s);
    if (singleMinutes !== null && singleMinutes < 720 && !isPeriodBoundaryOrBreak(singleMinutes)) {
      const h = Math.floor(singleMinutes / 60);
      const m = singleMinutes % 60;
      const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      return { timeStr: formattedTime, minutes: singleMinutes };
    }
  }

  return null;
}

/**
 * Check if the student had '출석' in any preceding period on the given date
 */
export function hasPriorAttendanceOnDate(dateStr, currentPeriodId, studentNumber) {
  const currentPeriodIndex = PERIOD_ORDER.indexOf(currentPeriodId);
  if (currentPeriodIndex <= 0) return false;

  for (let i = 0; i < currentPeriodIndex; i++) {
    const prevPid = PERIOD_ORDER[i];
    const st = getEffectiveAttendanceStatus(dateStr, prevPid, studentNumber);
    if (st && st.status === '출석') {
      return true;
    }
  }
  return false;
}

/**
 * Check if the student has '출석' in any subsequent period on the given date (returning later)
 */
export function hasSubsequentAttendanceOnDate(dateStr, currentPeriodId, studentNumber) {
  const currentPeriodIndex = PERIOD_ORDER.indexOf(currentPeriodId);
  if (currentPeriodIndex === -1 || currentPeriodIndex >= PERIOD_ORDER.length - 1) return false;

  const st = store.getStudent(studentNumber);
  const d = new Date(dateStr + 'T00:00:00');
  const map = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const dayKey = map[d.getDay()] || 'mon';

  for (let i = currentPeriodIndex + 1; i < PERIOD_ORDER.length; i++) {
    const nextPid = PERIOD_ORDER[i];
    const periodObj = PERIODS.find(p => p.id === nextPid);
    if (st && periodObj && !studentIsPresentOnDate(st, periodObj, dayKey)) {
      continue;
    }

    const effStatus = getEffectiveAttendanceStatus(dateStr, nextPid, studentNumber);
    if (effStatus && effStatus.status === '출석') {
      return true;
    }
  }
  return false;
}

/**
 * Determine if an excused departure is an outing (외출) returning later vs final departure (하원)
 */
export function isDepartureReturningLater(dateStr, currentPeriodId, studentNumber, resultTimeStr) {
  const s = String(resultTimeStr || '').trim();

  // 1. Explicit keyword check
  if (/외출/.test(s)) return true;
  if (/하원|조퇴|귀가|퇴원/.test(s)) return false;

  // 2. If range has an explicit end time < 21:50 (1310 min), e.g. "15:00-16:00", "14:10-16:00"
  const mRange = s.match(/[~\-\s,to]+\s*(\d{1,2}:?\d{2})/i);
  if (mRange) {
    const endMinutes = parseTimeToMinutes(mRange[1]);
    if (endMinutes !== null && endMinutes < 1310) {
      return true; // Ends before end of day -> student returns today!
    }
  }

  // 3. Fallback to check subsequent periods for attendance
  return hasSubsequentAttendanceOnDate(dateStr, currentPeriodId, studentNumber);
}

export function normalizeResultTime(raw) {
  if (!raw) return '';
  const s = String(raw).trim();

  // 1. Check 8-digit time: 14101500, 16001900 or 09001200
  const m8 = s.match(/^(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (m8) {
    return `${m8[1]}:${m8[2]}~${m8[3]}:${m8[4]}`;
  }

  // 2. Check time range with separator (:, ~, -, space, ,, to):
  // Handles: 1410-1500, 1410~1500, 14:10-15:00, 14:10~15:00, 1410 1500, 14:10 15:00, 930-1030, 9:30~10:30, 9-10
  const mt = s.match(/^(\d{1,2})(?::?(\d{2}))?\s*[~\-\s,to]+\s*(\d{1,2})(?::?(\d{2}))?$/i);
  if (mt) {
    const h1 = parseInt(mt[1], 10);
    const m1 = mt[2] || '00';
    const h2 = parseInt(mt[3], 10);
    const m2 = mt[4] || '00';
    if (mt[1].length === 2 || mt[3].length === 2 || parseInt(m1, 10) > 0 || parseInt(m2, 10) > 0 || h1 >= 9 || h2 >= 9) {
      const pad2 = n => String(n).padStart(2, '0');
      return `${pad2(h1)}:${m1}~${pad2(h2)}:${m2}`;
    }
  }

  // 3. Departure keyword e.g. "17:10 하원", "17:10 조퇴", "17:10~", "1710 하원"
  const ml = s.match(/^(\d{1,2})(?::?(\d{2}))?\s*(?:하원|조퇴|퇴원|귀가|부터|이후|~)/);
  if (ml) {
    const h1 = parseInt(ml[1], 10);
    const m1 = ml[2] || '00';
    const pad2 = n => String(n).padStart(2, '0');
    return `${pad2(h1)}:${m1}~21:50`;
  }

  // 4. Period range (e.g. 1-3, 1~3, 1-3교시, 5-8교시)
  const tokens = '(1교시|2교시|3교시|4교시|5교시|6교시|7교시|8교시|저녁A|저녁B|저녁a|저녁b|[1-8])';
  const mp = s.match(new RegExp(`^${tokens}\\s*(?:교시)?\\s*[~\\-\\s,to]+\\s*${tokens}\\s*(?:교시)?$`, 'i'));
  if (mp) {
    const t1 = mp[1].replace('교시', '').toUpperCase();
    const t2 = mp[2].replace('교시', '').toUpperCase();
    const l1 = /^\d+$/.test(t1) ? `${t1}교시` : t1;
    const l2 = /^\d+$/.test(t2) ? `${t2}교시` : t2;
    return `${l1}~${l2}`;
  }

  // 5. Single period check
  const singleP = s.match(/^([1-8]|저녁[ABab])\s*(?:교시)?$/i);
  if (singleP) {
    const t = singleP[1].toUpperCase();
    return /^\d+$/.test(t) ? `${t}교시` : t;
  }

  // 6. Single time (e.g. 17:10, 1710, 09:30, 930)
  const st = s.match(/^(\d{1,2})(?::?(\d{2}))?$/);
  if (st) {
    const val = parseInt(st[1], 10);
    const m = st[2] || '00';
    if (val >= 9 && val <= 23) {
      const pad2 = n => String(n).padStart(2, '0');
      if (val >= 12) {
        return `${pad2(val)}:${m}-21:50`;
      }
      return `${pad2(val)}:${m}`;
    }
  }

  return s;
}

/**
 * Clamp a raw time range (e.g. 17:40~20:00) to the bounds of the actually present periods (e.g. p6 -> 17:40~18:00)
 */
export function clampTimeRangeToPeriods(rawTime, presentPeriodIds) {
  if (!rawTime || !presentPeriodIds || presentPeriodIds.length === 0) return normalizeResultTime(rawTime);

  const firstPid = presentPeriodIds[0];
  const lastPid = presentPeriodIds[presentPeriodIds.length - 1];
  const firstPt = PERIOD_TIMES[firstPid];
  const lastPt = PERIOD_TIMES[lastPid];

  let startMin = null;
  let endMin = null;

  const cleanRaw = String(rawTime).trim();
  if (/^\d{8}$/.test(cleanRaw)) {
    startMin = parseTimeToMinutes(cleanRaw.slice(0, 4));
    endMin = parseTimeToMinutes(cleanRaw.slice(4));
  } else {
    const mRange = cleanRaw.match(/(\d{1,2}:?\d{2})\s*[~\-\s,to]+\s*(\d{1,2}:?\d{2})/i);
    if (mRange) {
      startMin = parseTimeToMinutes(mRange[1]);
      endMin = parseTimeToMinutes(mRange[2]);
    } else {
      const mSingle = parseTimeToMinutes(cleanRaw);
      if (mSingle !== null) {
        if (mSingle >= 720) {
          startMin = mSingle;
          endMin = 1310;
        } else {
          startMin = 550;
          endMin = mSingle;
        }
      }
    }
  }

  // If pure period tokens were used (e.g. 1-6교시)
  if (startMin === null || endMin === null) {
    if (presentPeriodIds.length === 1) {
      return PERIOD_LABELS[firstPid] || firstPid;
    }
    return `${PERIOD_LABELS[firstPid] || firstPid}~${PERIOD_LABELS[lastPid] || lastPid}`;
  }

  // Clamp start and end to available period bounds
  let effectiveStartMin = startMin;
  let effectiveEndMin = endMin;

  if (firstPt && effectiveStartMin < firstPt.start) {
    effectiveStartMin = firstPt.start;
  }
  if (lastPt && effectiveEndMin > lastPt.end) {
    effectiveEndMin = lastPt.end;
  }

  const formatMin = (mins) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  return `${formatMin(effectiveStartMin)}~${formatMin(effectiveEndMin)}`;
}

export const PERIOD_LABELS = {
  p1: '1교시', p2: '2교시', p3: '3교시', p4: '4교시',
  p5: '5교시', p6: '6교시', dinnerA: '저녁A', dinnerB: '저녁B',
  p7: '7교시', p8: '8교시'
};

export function formatPeriodIdsToRangeString(periodIds) {
  if (!periodIds || periodIds.length === 0) return '';
  
  const pNums = [];
  const dinners = [];
  
  periodIds.forEach(pid => {
    if (pid.startsWith('p') && /^\d+$/.test(pid.slice(1))) {
      pNums.push(parseInt(pid.slice(1), 10));
    } else if (pid.toLowerCase().includes('dinner')) {
      dinners.push(pid);
    }
  });

  const sortedNums = Array.from(new Set(pNums)).sort((a, b) => a - b);
  const sortedDinners = Array.from(new Set(dinners)).sort();

  const groups = [];
  if (sortedNums.length > 0) {
    let curr = [sortedNums[0]];
    for (let i = 1; i < sortedNums.length; i++) {
      if (sortedNums[i] === curr[curr.length - 1] + 1) {
        curr.push(sortedNums[i]);
      } else {
        groups.push(curr);
        curr = [sortedNums[i]];
      }
    }
    groups.push(curr);
  }

  const parts = [];
  groups.forEach(g => {
    if (g.length === 1) {
      parts.push(`${g[0]}교시`);
    } else {
      parts.push(`${g[0]}-${g[g.length - 1]}교시`);
    }
  });

  // Check if any group bridges across the dinner break (start <= 6 and end >= 7)
  const hasBridgeAcrossDinner = groups.some(g => g[0] <= 6 && g[g.length - 1] >= 7);

  // If there is no period range bridging 6 and 7, show explicit standalone dinner times
  if (!hasBridgeAcrossDinner) {
    sortedDinners.forEach(d => {
      if (d === 'dinnerA') parts.push('저녁A');
      else if (d === 'dinnerB') parts.push('저녁B');
      else parts.push(d);
    });
  }

  return parts.join(', ');
}

export function getEffectiveAttendanceStatus(dateStr, periodId, studentNumber) {
  const num = parseInt(studentNumber, 10);
  const dateExcusedAbs = store.getExcusedAbsences(dateStr);
  const dateChecks = store.getAttendanceChecks(dateStr);
  const dateExcusedRes = store.getExcusedResults(dateStr);

  // 1. Full-day / registered excused absence
  if (dateExcusedAbs && dateExcusedAbs[num]) {
    return {
      status: '인정결석',
      reason: dateExcusedAbs[num].reason || '',
      customReason: dateExcusedAbs[num].customReason || '',
      resultTime: ''
    };
  }

  // 2. Direct card check status in 출석체크 (Highest priority for period-level check)
  if (dateChecks && dateChecks[periodId] && dateChecks[periodId][num]) {
    const item = dateChecks[periodId][num];
    return {
      status: item.status || '출석',
      reason: item.reason || '',
      customReason: item.customReason || '',
      resultTime: item.resultTime || ''
    };
  }

  // 3. Registered daily excused results from schedule / modal
  if (dateExcusedRes && Array.isArray(dateExcusedRes)) {
    const match = dateExcusedRes.find(r => r.studentNumber === num && Array.isArray(r.periodIds) && r.periodIds.includes(periodId));
    if (match) {
      return {
        status: '인정결과',
        reason: match.reason || '',
        customReason: match.customReason || '',
        resultTime: match.resultTime || ''
      };
    }
  }

  // 4. Regular Fixed Schedule arrival/departure events on day of week (e.g. 목 17:00 하원)
  const d = new Date(dateStr + 'T00:00:00');
  const dayMap = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const dayKey = dayMap[d.getDay()] || 'mon';
  const student = store.getStudent(num);
  if (student && student.fixedTimeEvents && student.fixedTimeEvents[dayKey]) {
    const events = student.fixedTimeEvents[dayKey];
    for (const evt of events) {
      const resolved = resolveFixedTimeEvent(student, dayKey, evt);
      if (resolved && resolved.periodId === periodId) {
        return {
          status: '인정결과',
          reason: '',
          customReason: '',
          resultTime: resolved.time,
          badgeText: resolved.badgeText,
          isFixedSchedule: true
        };
      }
    }
  }

  return {
    status: '출석',
    reason: '',
    customReason: '',
    resultTime: ''
  };
}

export function buildMergedExcusedResults(dateStr, periodFilter = 'all') {
  const students = store.getStudents();
  const studentResults = [];
  const d = new Date(dateStr + 'T00:00:00');
  const dayMap = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const dayKey = dayMap[d.getDay()] || 'mon';

  students.forEach(st => {
    const num = st.studentNumber;
    const allExcusedPeriodsForStudent = [];
    const reasonsForStudent = [];

    // Check all periods in the day for this student (only scheduled present periods)
    ATTEND_PERIODS.forEach(p => {
      if (!studentIsPresentOnDate(st, p, dayKey)) {
        return;
      }

      const statusObj = getEffectiveAttendanceStatus(dateStr, p.id, num);
      // Exclude regular fixed schedule events from copied attendance results
      if (statusObj.status === '인정결과' && !statusObj.isFixedSchedule) {
        allExcusedPeriodsForStudent.push(p.id);
        const rsn = (statusObj.reason === '기타' && statusObj.customReason)
          ? statusObj.customReason.trim()
          : (statusObj.reason || '').trim();
        if (rsn && !reasonsForStudent.includes(rsn)) {
          reasonsForStudent.push(rsn);
        }
      }
    });

    if (allExcusedPeriodsForStudent.length === 0) return;

    // If filtering for a specific period (e.g. 'p2'):
    // The student MUST have 인정결과 in that period!
    if (periodFilter !== 'all') {
      if (!allExcusedPeriodsForStudent.includes(periodFilter)) {
        return;
      }
    }

    const startPeriodId = allExcusedPeriodsForStudent[0];
    const endPeriodId = allExcusedPeriodsForStudent[allExcusedPeriodsForStudent.length - 1];

    let startPeriodIndex = PERIOD_ORDER.indexOf(startPeriodId);
    let endPeriodIndex = PERIOD_ORDER.indexOf(endPeriodId);
    if (startPeriodIndex === -1) startPeriodIndex = 999;
    if (endPeriodIndex === -1) endPeriodIndex = 999;

    const padNum = String(num).padStart(2, '0');
    const combinedReason = reasonsForStudent.length > 0 ? reasonsForStudent.join(' 및 ') : '';
    const rangeStr = formatPeriodIdsToRangeString(allExcusedPeriodsForStudent);

    const rsnPart = combinedReason ? ` - ${combinedReason}` : '';
    const timePart = rangeStr ? ` (${rangeStr})` : '';
    const lineText = `${padNum} ${st.name}${rsnPart}${timePart}`;

    studentResults.push({
      studentNumber: num,
      startPeriodIndex,
      endPeriodIndex,
      lineText
    });
  });

  // Multi-tier sorting:
  // 1st: startPeriodIndex ASC (결과가 시작되는 교시 빠른 순)
  // 2nd: endPeriodIndex ASC (끝나는 교시 빠른 순)
  // 3rd: studentNumber ASC (번호 순)
  studentResults.sort((a, b) => {
    if (a.startPeriodIndex !== b.startPeriodIndex) {
      return a.startPeriodIndex - b.startPeriodIndex;
    }
    if (a.endPeriodIndex !== b.endPeriodIndex) {
      return a.endPeriodIndex - b.endPeriodIndex;
    }
    return a.studentNumber - b.studentNumber;
  });

  return studentResults.map(item => item.lineText);
}

function formatDateLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function studentIsPresentOnDate(student, period, dayKey) {
  if (!student) return true;

  const sched = student.schedule || {};
  const daySchedule = sched[dayKey] || {};
  const val = daySchedule[period.id] !== undefined ? daySchedule[period.id] : (period.defaultVal || '출석');

  if (val === '출석') return true;

  // If student has a fixed time event in this period on dayKey, include in attendance check
  if (student.fixedTimeEvents && student.fixedTimeEvents[dayKey]) {
    const events = student.fixedTimeEvents[dayKey];
    const pt = PERIOD_TIMES[period.id];
    for (const evt of events) {
      const tMin = parseTimeToMinutes(evt.time);
      if (tMin !== null && pt && tMin >= pt.start && tMin <= pt.end) {
        return true;
      }
    }
  }

  return false;
}

export class CheckAttendanceView {
  constructor(app) {
    this.app = app;
    this.selectedDate = formatDateLocal(new Date());
    this.hasAutoScrolled = false;
    this._containerClickHandler = null;
    this.undoStack = [];
    this.redoStack = [];
    this._keydownHandler = this.handleKeyDown.bind(this);
    window.checkAttendanceView = this;
  }

  handleKeyDown(e) {
    if (this.app.currentRoute !== 'check-attendance') return;
    const isZ = e.key.toLowerCase() === 'z';
    const isY = e.key.toLowerCase() === 'y';
    const hasMod = e.ctrlKey || e.metaKey;

    if (!hasMod) return;

    const activeTag = document.activeElement?.tagName?.toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea') {
      return; // Allow native undo/redo inside text input elements
    }

    if ((hasMod && e.shiftKey && isZ) || (hasMod && !e.shiftKey && isY)) {
      e.preventDefault();
      this.redo();
    } else if (hasMod && !e.shiftKey && isZ) {
      e.preventDefault();
      this.undo();
    }
  }

  undo() {
    if (!this.undoStack || this.undoStack.length === 0) {
      this.app.showToast('되돌릴 작업이 없습니다.', 'info');
      return;
    }

    const action = this.undoStack.pop();
    this.redoStack.push(action);

    if (action.type === 'toggleCard') {
      if (action.hadPreviousManualCheck) {
        store.setAttendanceCheckStatus(
          action.date,
          action.periodId,
          action.studentNumber,
          action.prevStatus,
          action.prevReason,
          action.prevResultTime,
          action.prevCustomReason
        );
      } else {
        // If there was no manual override before the user toggled it,
        // remove the manual record so it restores the original fixed schedule / default status
        store.removeAttendanceCheckStatus(action.date, action.periodId, action.studentNumber);
      }

      if (action.hadExcusedAbs && action.prevAbsRecord) {
        store.addExcusedAbsence(action.date, action.studentNumber, action.prevAbsRecord.reason, action.prevAbsRecord.customReason);
      }

      const st = store.getStudent(action.studentNumber);
      const nameStr = st ? `${String(action.studentNumber).padStart(2, '0')} ${st.name}` : `${action.studentNumber}번`;
      const label = action.prevDisplayLabel || action.prevStatus;
      this.app.showToast(`[되돌리기] ${nameStr} 학생의 출석 상태를 이전('${label}')으로 복구했습니다.`, 'info');
      this.render(this._container || document.getElementById('main-viewport'));
    } else if (action.type === 'addExcusedRes') {
      if (action.appliedPeriods) {
        action.appliedPeriods.forEach(pId => {
          const prev = action.prevPeriodStates?.[pId] || { status: '출석', reason: '', customReason: '', resultTime: '' };
          store.setAttendanceCheckStatus(action.date, pId, action.studentNumber, prev.status, prev.reason, prev.resultTime, prev.customReason);
        });
      }
      this.app.showToast(`[되돌리기] 등록된 인정결과를 취소했습니다.`, 'info');
      this.render(this._container || document.getElementById('main-viewport'));
    } else if (action.type === 'addExcusedAbs') {
      store.removeExcusedAbsence(action.date, action.studentNumber);
      this.app.showToast(`[되돌리기] 인정결석 등록을 취소했습니다.`, 'info');
      this.render(this._container || document.getElementById('main-viewport'));
    }
  }

  redo() {
    if (!this.redoStack || this.redoStack.length === 0) {
      this.app.showToast('다시 실행할 작업이 없습니다.', 'info');
      return;
    }

    const action = this.redoStack.pop();
    this.undoStack.push(action);

    if (action.type === 'toggleCard') {
      store.setAttendanceCheckStatus(
        action.date,
        action.periodId,
        action.studentNumber,
        action.nextStatus,
        action.nextReason || '',
        action.nextResultTime || '',
        action.nextCustomReason || ''
      );

      if (action.hadExcusedAbs && action.nextStatus === '출석') {
        store.removeExcusedAbsence(action.date, action.studentNumber);
      }

      const st = store.getStudent(action.studentNumber);
      const nameStr = st ? `${String(action.studentNumber).padStart(2, '0')} ${st.name}` : `${action.studentNumber}번`;
      this.app.showToast(`[다시 실행] ${nameStr} 학생의 출석 상태를 '${action.nextStatus}'(으)로 다시 적용했습니다.`, 'info');
      this.render(this._container || document.getElementById('main-viewport'));
    } else if (action.type === 'addExcusedRes') {
      if (action.appliedPeriods) {
        action.appliedPeriods.forEach(pId => {
          store.setAttendanceCheckStatus(action.date, pId, action.studentNumber, '인정결과', action.reason, action.normTime, action.customReason);
        });
        store.addExcusedPeriodResult(
          action.date, action.studentNumber, action.reason, action.normTime, action.appliedPeriods, action.customReason
        );
      }
      this.app.showToast(`[다시 실행] 인정결과를 다시 적용했습니다. (${action.normTime})`, 'info');
      this.render(this._container || document.getElementById('main-viewport'));
    } else if (action.type === 'addExcusedAbs') {
      store.addExcusedAbsence(action.date, action.studentNumber, action.reason, action.customReason);
      this.app.showToast(`[다시 실행] 인정결석을 다시 적용했습니다.`, 'info');
      this.render(this._container || document.getElementById('main-viewport'));
    }
  }

  getCurrentActivePeriodId() {
    const now = new Date();
    const curMin = now.getHours() * 60 + now.getMinutes();

    // Special rule: 점심시간(12:00 ~ 13:00, 720~780분)에는 별도의 출석체크란이 없으므로 2교시('p2')로 이동
    if (curMin >= 720 && curMin < 780) {
      return 'p2';
    }

    for (const p of ATTEND_PERIODS) {
      const pt = PERIOD_TIMES[p.id];
      if (pt && curMin >= pt.start && curMin <= pt.end) {
        return p.id;
      }
    }

    // 쉬는 시간 및 일과 시간 외 처리:
    if (curMin < 630) return 'p1'; // 09:10 이전 또는 1교시 쉬는 시간(10:20~10:30)
    if (curMin < 780) return 'p2'; // 2교시 및 점심시간(12:00~13:00)
    if (curMin < 870) return 'p3'; // 3교시 및 쉬는 시간(14:20~14:30)
    if (curMin < 960) return 'p4'; // 4교시 및 쉬는 시간(15:50~16:00)
    if (curMin < 1050) return 'p5'; // 5교시 및 쉬는 시간(17:20~17:30)
    if (curMin < 1080) return 'p6'; // 6교시(17:30~18:00)
    if (curMin < 1140) return 'dinnerA'; // 저녁A(18:00~19:00)
    if (curMin < 1200) return 'dinnerB'; // 저녁B(19:00~20:00)
    if (curMin < 1230) return 'p7'; // 7교시 및 쉬는 시간(20:20~20:30)
    return 'p8'; // 8교시 및 이후
  }

  getSelectedDayKey() {
    const d = new Date(this.selectedDate + 'T00:00:00');
    const dayIndex = d.getDay();
    const map = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    return map[dayIndex] || 'mon';
  }

  _getStatus(student, period, dateChecks, dateExcusedAbs, dateExcusedRes) {
    return getEffectiveAttendanceStatus(this.selectedDate, period.id, student.studentNumber);
  }

  toggleCardDetail(btn) {
    const card = btn.closest('.student-check-card');
    if (!card) return;
    const drawer = card.querySelector('.check-card-detail-drawer');
    if (!drawer) return;

    const isHidden = drawer.style.display === 'none';
    if (isHidden) {
      drawer.style.display = 'block';
      btn.textContent = '−';
      btn.classList.add('active');
    } else {
      drawer.style.display = 'none';
      btn.textContent = '+';
      btn.classList.remove('active');
    }
  }

  toggleStudentStatus(periodId, studentNumber, cardEl) {
    const num = parseInt(studentNumber, 10);
    const dateChecks = store.getAttendanceChecks(this.selectedDate) || {};
    const hadPreviousManualCheck = !!(dateChecks[periodId] && dateChecks[periodId][num]);
    const prevItem = hadPreviousManualCheck ? { ...dateChecks[periodId][num] } : null;
    const dateExcusedAbs = store.getExcusedAbsences(this.selectedDate) || {};
    const hadExcusedAbs = !!dateExcusedAbs[num];
    const prevAbsRecord = hadExcusedAbs ? { ...dateExcusedAbs[num] } : null;

    // Get current effective status object before toggle
    const currentEffective = getEffectiveAttendanceStatus(this.selectedDate, periodId, num);
    const curStatus = currentEffective.status;
    const prevDisplayLabel = (currentEffective.isFixedSchedule && currentEffective.badgeText)
      ? currentEffective.badgeText
      : (currentEffective.reason ? `${curStatus} · ${currentEffective.reason}` : curStatus);

    let nextStatus = '출석';
    if (curStatus === '출석') {
      nextStatus = '인정결과';
    } else if (curStatus === '인정결과') {
      nextStatus = '미인정결과';
    } else if (curStatus === '미인정결과') {
      nextStatus = '출석';
    } else if (curStatus === '인정결석') {
      nextStatus = '출석';
      store.removeExcusedAbsence(this.selectedDate, num);
    }

    // Save to Undo Stack
    this.undoStack.push({
      type: 'toggleCard',
      date: this.selectedDate,
      periodId,
      studentNumber: num,
      prevStatus: curStatus,
      prevDisplayLabel,
      nextStatus,
      hadPreviousManualCheck,
      prevReason: prevItem?.reason || '',
      nextReason: '',
      prevCustomReason: prevItem?.customReason || '',
      nextCustomReason: '',
      prevResultTime: prevItem?.resultTime || '',
      nextResultTime: '',
      hadExcusedAbs,
      prevAbsRecord
    });
    this.redoStack = [];

    // Clear time/reason on manual toggle
    store.setAttendanceCheckStatus(this.selectedDate, periodId, num, nextStatus, '', '');

    cardEl.setAttribute('data-status', nextStatus);
    const statusEl = cardEl.querySelector('.check-card-status');
    if (statusEl) {
      statusEl.textContent = nextStatus;
    }

    // IMMEDIATELY REMOVE ALL RETURN / DEPARTURE TIME BADGES ON STATUS CHANGE
    cardEl.querySelectorAll('.check-card-return-time').forEach(el => el.remove());

    const drawer = cardEl.querySelector('.check-card-detail-drawer');
    const toggleBtn = cardEl.querySelector('.btn-card-detail-toggle');
    if (drawer) drawer.remove();
    if (toggleBtn) toggleBtn.remove();
  }

  render(container) {
    this._container = container;
    const students = store.getStudents();
    const activePeriodId = this.getCurrentActivePeriodId();
    const dateChecks = store.getAttendanceChecks(this.selectedDate);
    const dateExcusedAbs = store.getExcusedAbsences(this.selectedDate);
    const dateExcusedRes = store.getExcusedResults(this.selectedDate);
    const currentDayKey = this.getSelectedDayKey();

    // Attach global Ctrl+Z listener
    window.removeEventListener('keydown', this._keydownHandler);
    window.addEventListener('keydown', this._keydownHandler);

    const studentOptionsHTML = students
      .slice()
      .sort((a, b) => a.studentNumber - b.studentNumber)
      .map(s => {
        const pad = String(s.studentNumber).padStart(2, '0');
        return `<option value="${s.studentNumber}">[${s.seatNumber}] ${pad} ${s.name}</option>`;
      }).join('');

    const periodJumpOptionsHTML = ATTEND_PERIODS.map(p => {
      return `<option value="${p.id}">${p.name} (${p.time})</option>`;
    }).join('');

    let periodSectionsHTML = '';
    ATTEND_PERIODS.forEach(period => {
      const isCurPeriod = period.id === activePeriodId;

      let classGroupsHTML = '';
      ALL_CLASSES.forEach(className => {
        const classStudents = students.filter(s =>
          s.class === className && studentIsPresentOnDate(s, period, currentDayKey)
        );
        if (classStudents.length === 0) return;

        const studentCardsHTML = classStudents.map(s => {
          const statusObj = this._getStatus(s, period, dateChecks, dateExcusedAbs, dateExcusedRes);
          const { status, reason, customReason, resultTime, badgeText, isFixedSchedule } = statusObj;
          const pad = String(s.studentNumber).padStart(2, '0');
          const hasDetail = (status !== '출석') && (reason === '기타');

          let subText = status;
          if (isFixedSchedule && badgeText) {
            // For regular fixed schedule events: display '17:00 하원' directly in status text on yellow block
            subText = badgeText;
          } else if (reason) {
            subText = `${status} · ${reason}`;
          }

          let returnTimeBadgeHTML = '';
          if (status === '인정결과' && !isFixedSchedule) {
            const pt = PERIOD_TIMES[period.id];
            const returnTimeInfo = getSpecificReturnTimeInfo(resultTime);
            const departureTimeInfo = getSpecificDepartureTimeInfo(resultTime);

            // 1. Departure time badge (하원 or 외출)
            if (departureTimeInfo && pt && departureTimeInfo.minutes >= pt.start && departureTimeInfo.minutes <= pt.end) {
              const isReturning = isDepartureReturningLater(this.selectedDate, period.id, s.studentNumber, resultTime);
              const label = isReturning ? `${departureTimeInfo.timeStr} 외출` : `${departureTimeInfo.timeStr} 하원`;
              returnTimeBadgeHTML += `<div class="check-card-return-time">${label}</div>`;
            }

            // 2. Return time badge (등원 or 복귀)
            if (returnTimeInfo && pt && returnTimeInfo.minutes >= pt.start && returnTimeInfo.minutes <= pt.end) {
              const hasPrior = hasPriorAttendanceOnDate(this.selectedDate, period.id, s.studentNumber);
              const label = hasPrior ? `${returnTimeInfo.timeStr} 복귀` : `${returnTimeInfo.timeStr} 등원`;
              returnTimeBadgeHTML += `<div class="check-card-return-time">${label}</div>`;
            }
          }

          return `
            <div class="student-check-card"
              data-student="${s.studentNumber}"
              data-period="${period.id}"
              data-status="${status}"
              onclick="window.checkAttendanceView.toggleStudentStatus('${period.id}', ${s.studentNumber}, this)"
              title="클릭하여 상태 변경 (출석 ➔ 인정결과 ➔ 미인정결과 ➔ 출석)">
              <div class="check-card-name">${pad} ${s.name}</div>
              <div class="check-card-status">${subText}</div>
              ${returnTimeBadgeHTML}
              ${hasDetail ? `
                <button type="button" class="btn-card-detail-toggle" title="세부 사항 보기" onclick="event.stopPropagation(); window.checkAttendanceView.toggleCardDetail(this);">
                  +
                </button>
                <div class="check-card-detail-drawer" style="display:none;" onclick="event.stopPropagation();">
                  <div class="detail-drawer-content">
                    ${customReason ? `<div class="detail-item"><span class="detail-label">상세:</span> <span class="detail-val">${customReason}</span></div>` : ''}
                    ${resultTime ? `<div class="detail-item"><span class="detail-label">시간:</span> <span class="detail-val">${resultTime}</span></div>` : ''}
                    ${(reason && reason !== '기타' && !customReason && !resultTime) ? `<div class="detail-item"><span class="detail-label">사유:</span> <span class="detail-val">${reason}</span></div>` : ''}
                  </div>
                </div>` : ''}
            </div>`;
        }).join('');

        const allCount = students.filter(s => s.class === className).length;
        classGroupsHTML += `
          <div class="class-check-group">
            <div class="class-check-header">
              <span class="badge badge-${className.toLowerCase()}">${className}반</span>
              <span class="class-check-name">${className} (출석대상 ${classStudents.length} / 전체 ${allCount}명)</span>
            </div>
            <div class="student-check-grid">${studentCardsHTML}</div>
          </div>`;
      });

      if (!classGroupsHTML) {
        classGroupsHTML = `<p style="color:var(--slate-400);font-size:13px;margin:8px 0;">이 교시에 출석 대상 학생이 없습니다.</p>`;
      }

      periodSectionsHTML += `
        <div class="period-check-section ${isCurPeriod ? 'is-active-period' : ''}"
             id="period-section-${period.id}">
          <div class="period-section-header">
            <div class="period-title-group">
              <span class="period-title-text">${period.name} 출석체크</span>
              <span class="period-time-badge">${period.time}</span>
              ${isCurPeriod
                ? '<span class="badge badge-demerit" style="background-color:var(--primary-600);color:#fff;font-size:11px;">현재 교시</span>'
                : ''}
            </div>
          </div>
          ${classGroupsHTML}
        </div>`;
    });

    // Sleep warnings display (Unified badge style matching 경고 2회)
    const sleepWarnings = store.getSleepWarnings(this.selectedDate);
    const has1 = sleepWarnings['1']?.length > 0;
    const has2 = sleepWarnings['2']?.length > 0;
    const warnDisplayHTML = (has1 || has2) ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--slate-200);font-size:12.5px;">
        ${has1 ? `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-weight:700;color:var(--slate-700);min-width:55px;">경고 1회:</span>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              ${sleepWarnings['1'].map(num => {
                const st = store.getStudent(num);
                const padNum = String(num).padStart(2, '0');
                return `<span class="badge badge-demerit warn-badge-item" style="position:relative;display:inline-flex;align-items:center;gap:6px;padding:3px 9px;font-size:12px;font-weight:700;">
                  ${padNum} ${st ? st.name : ''}
                  <span class="remove-warn-btn" data-level="1" data-student="${num}" style="width:14px;height:14px;cursor:pointer;opacity:0.85;font-weight:900;display:inline-flex;align-items:center;justify-content:center;font-size:11px;" title="경고 1회 삭제">✕</span>
                </span>`;
              }).join('')}
            </div>
          </div>` : ''}
        ${has2 ? `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-weight:700;color:var(--danger-600);min-width:55px;">경고 2회:</span>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              ${sleepWarnings['2'].map(num => {
                const st = store.getStudent(num);
                const padNum = String(num).padStart(2, '0');
                return `<span class="badge badge-demerit warn-badge-item" style="position:relative;display:inline-flex;align-items:center;gap:6px;padding:3px 9px;font-size:12px;font-weight:700;">
                  ${padNum} ${st ? st.name : ''}
                  <span class="remove-warn-btn" data-level="2" data-student="${num}" style="width:14px;height:14px;cursor:pointer;opacity:0.85;font-weight:900;display:inline-flex;align-items:center;justify-content:center;font-size:11px;" title="경고 2회 삭제">✕</span>
                </span>`;
              }).join('')}
            </div>
          </div>` : ''}
      </div>` : '';

    // Group today's demerits by student (e.g. 01 김민수 졸음, 지각 (2점)) with a single ✕ button
    const todayDemerits = store.getDemerits().filter(d => d.date === this.selectedDate);
    const demeritsByStudent = new Map();
    todayDemerits.forEach(d => {
      if (!demeritsByStudent.has(d.studentNumber)) {
        demeritsByStudent.set(d.studentNumber, {
          studentNumber: d.studentNumber,
          studentName: d.studentName,
          records: [],
          totalPoints: 0
        });
      }
      const group = demeritsByStudent.get(d.studentNumber);
      group.records.push(d);
      group.totalPoints += d.points || 1;
    });

    const todayDemeritGroups = Array.from(demeritsByStudent.values()).sort((a, b) => a.studentNumber - b.studentNumber);

    const todayDemeritsHTML = todayDemeritGroups.length > 0 ? `
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;padding-top:8px;border-top:1px dashed var(--slate-200);font-size:12.5px;">
        <span style="font-weight:700;color:var(--danger-700);min-width:55px;">당일 벌점:</span>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          ${todayDemeritGroups.map(group => {
            const padNum = String(group.studentNumber).padStart(2, '0');
            const reasonsList = group.records.map(r => (r.reason === '기타' && r.customReason) ? `기타(${r.customReason})` : r.reason).join(', ');
            return `<span class="badge badge-demerit demerit-badge-item" style="position:relative;display:inline-flex;align-items:center;gap:6px;padding:3px 10px;font-size:12px;font-weight:700;">
              <span>${padNum} ${group.studentName} ${reasonsList} (${group.totalPoints}점)</span>
              <span class="remove-student-demerits-btn" data-student="${group.studentNumber}" style="width:14px;height:14px;cursor:pointer;opacity:0.85;font-weight:900;display:inline-flex;align-items:center;justify-content:center;font-size:11px;" title="벌점 삭제">✕</span>
            </span>`;
          }).join('')}
        </div>
      </div>
    ` : '';

    const isToday = this.selectedDate === formatDateLocal(new Date());

    container.innerHTML = `
      <div class="attendance-check-container">
        <!-- ── Sticky Top Area ── -->
        <div class="attendance-check-sticky-top">
          <!-- Row 1: Title, Date, Period Jump, Copy Controls -->
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:10px;">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <h1 class="page-title" style="font-size:22px;font-weight:800;color:var(--slate-900);">출석체크</h1>
              <div style="display:flex;align-items:center;gap:5px;">
                <button class="btn btn-outline btn-sm" id="btn-check-prev-day" title="이전 날짜 (하루 전)" style="padding:4px 10px;font-weight:800;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center;">&lt;</button>
                <input type="date" id="check-date-picker" class="form-input"
                  value="${this.selectedDate}"
                  style="width:145px;padding:6px 10px;font-size:13px;font-weight:700;"/>
                <button class="btn btn-outline btn-sm" id="btn-check-next-day" title="다음 날짜 (하루 후)" style="padding:4px 10px;font-weight:800;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center;">&gt;</button>
                <button class="btn btn-outline btn-sm ${isToday ? 'disabled' : ''}" id="btn-check-today" style="padding:5px 10px;font-size:12px;font-weight:700;${isToday ? 'opacity:0.5;pointer-events:none;' : ''}">
                  오늘
                </button>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-outline btn-sm" id="btn-jump-current-period" data-period="${activePeriodId}" style="padding:6px 12px;font-size:13px;font-weight:700;color:var(--primary-700);border-color:var(--primary-300);background-color:#f0f7ff;display:inline-flex;align-items:center;gap:4px;">
                <i data-lucide="navigation" style="width:13px;height:13px;"></i> 현재 교시
              </button>
              <select id="jump-period-select" class="form-select"
                style="min-width:195px;width:auto;padding:6px 28px 6px 12px;font-size:13px;font-weight:600;">
                <option value="">교시 이동 선택 ▼</option>
                ${periodJumpOptionsHTML}
              </select>
              <select id="copy-period-select" class="form-select" style="min-width:150px;width:auto;padding:6px 26px 6px 10px;font-size:13px;font-weight:700;color:var(--primary-700);border-color:var(--primary-300);">
                <option value="auto">현재 교시 (자동)</option>
                ${ATTEND_PERIODS.map(p => `<option value="${p.id}">${p.name} 복사</option>`).join('')}
              </select>
              <button class="btn btn-primary btn-sm" id="btn-copy-check-result" style="padding:7px 14px;">
                <i data-lucide="copy"></i> 결과 복사
              </button>
            </div>
          </div>

          <!-- Row 2: 인정결석 + 인정결과 Panels -->
          <div class="check-top-grid">
            <!-- Left: 인정결석 -->
            <div class="check-action-card card-excused-abs">
              <div class="check-action-title">
                <span style="color:var(--success-600);font-size:15px;font-weight:900;display:inline-flex;align-items:center;">✓</span>
                인정결석 등록
              </div>
              <form id="form-add-excused-abs" class="check-inline-form">
                <select id="abs-student-select" class="form-select"
                  style="flex:1.2;min-width:130px;padding:6px 8px;font-size:12.5px;" required>
                  <option value="">학생 선택</option>
                  ${studentOptionsHTML}
                </select>
                <select id="abs-reason-select" class="form-select"
                  style="width:95px;padding:6px 8px;font-size:12.5px;" required>
                  ${EXCUSED_REASONS.map(r => `<option value="${r}">${r}</option>`).join('')}
                </select>
                <input type="text" id="abs-custom-reason" class="form-input"
                  placeholder="기타 사유 입력"
                  style="display:none;flex:1.2;min-width:110px;padding:6px 8px;font-size:12.5px;" />
                <button type="submit" class="btn btn-secondary btn-sm"
                  style="background-color:var(--success-50);color:var(--success-700);border-color:var(--success-200);font-weight:700;">
                  인정결석 등록
                </button>
              </form>
            </div>

            <!-- Right: 인정결과 -->
            <div class="check-action-card card-excused-res">
              <div class="check-action-title">
                <span style="color:var(--warning-600);font-size:14px;font-weight:900;display:inline-flex;align-items:center;">⚠️</span>
                인정결과 등록
              </div>
              <form id="form-add-excused-res" class="check-inline-form">
                <select id="res-student-select" class="form-select"
                  style="flex:1.1;min-width:125px;padding:6px 8px;font-size:12.5px;" required>
                  <option value="">학생 선택</option>
                  ${studentOptionsHTML}
                </select>
                <select id="res-reason-select" class="form-select"
                  style="width:95px;padding:6px 8px;font-size:12.5px;" required>
                  ${EXCUSED_REASONS.map(r => `<option value="${r}">${r}</option>`).join('')}
                </select>
                <input type="text" id="res-custom-reason" class="form-input"
                  placeholder="기타 사유 입력"
                  style="display:none;flex:1.1;min-width:105px;padding:6px 8px;font-size:12.5px;" />
                <input type="text" id="res-time-input" class="form-input"
                  placeholder="교시/복귀시각 (예: 1-3, 2교시, 11:00, 1600~1900)"
                  style="flex:1.4;min-width:150px;padding:6px 8px;font-size:12.5px;" required/>
                <button type="submit" class="btn btn-secondary btn-sm"
                  style="background-color:var(--warning-50);color:var(--warning-700);border-color:var(--warning-200);font-weight:700;">
                  인정결과 등록
                </button>
              </form>
            </div>
          </div>

          <!-- Row 3: 졸음 경고 관리 -->
          <div class="check-action-card" style="margin-top:10px;padding:8px 12px;border-left:4px solid var(--primary-500);">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
              <div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--slate-900);">
                <span style="color:var(--primary-600);font-size:14px;display:inline-flex;align-items:center;">🔔</span>
                졸음 경고 관리
              </div>
              <form id="form-add-sleep-warn" class="check-inline-form" style="margin-bottom:0;">
                <select id="warn-level-select" class="form-select"
                  style="width:120px;padding:4px 8px;font-size:12px;" required>
                  <option value="1">졸음 경고 1회</option>
                  <option value="2">졸음 경고 2회</option>
                </select>
                <select id="warn-student-select" class="form-select"
                  style="width:165px;padding:4px 8px;font-size:12px;" required>
                  <option value="">학생 선택</option>
                  ${studentOptionsHTML}
                </select>
                <button type="submit" class="btn btn-outline btn-sm"
                  style="padding:4px 10px;font-size:12px;">+ 경고 등록</button>
              </form>
            </div>
            ${warnDisplayHTML}
          </div>

          <!-- Row 4: 당일 벌점 등록 -->
          <div class="check-action-card" style="margin-top:10px;padding:8px 12px;border-left:4px solid var(--danger-500);">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
              <div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--slate-900);">
                <span style="color:var(--danger-600);font-size:14px;display:inline-flex;align-items:center;">🛡️</span>
                당일 벌점 등록
              </div>
              <form id="form-add-daily-demerit" class="check-inline-form" style="margin-bottom:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <select id="demerit-student-select" class="form-select" style="width:160px;padding:4px 8px;font-size:12px;" required>
                  <option value="">학생 선택</option>
                  ${studentOptionsHTML}
                </select>
                <select id="demerit-reason-select" class="form-select" style="width:95px;padding:4px 8px;font-size:12px;" required>
                  ${DEMERIT_REASONS.map(r => `<option value="${r}" ${r === '졸음' ? 'selected' : ''}>${r}</option>`).join('')}
                </select>
                <input type="text" id="demerit-custom-reason" class="form-input" placeholder="기타 사유" style="display:none;width:110px;padding:4px 8px;font-size:12px;" />
                <input type="number" id="demerit-points-input" class="form-input" value="1" min="1" max="10" style="width:50px;padding:4px 6px;font-size:12px;" title="벌점 점수" />
                <button type="submit" class="btn btn-outline btn-sm" style="padding:4px 10px;font-size:12px;color:var(--danger-700);border-color:var(--danger-300);font-weight:700;">
                  + 벌점 등록
                </button>
              </form>
            </div>
            ${todayDemeritsHTML}
          </div>
        </div>

        <!-- ── Period Sections ── -->
        <div style="display:flex;flex-direction:column;gap:20px;">
          ${periodSectionsHTML}
        </div>
      </div>`;

    this._bindFormEvents(container);

    if (window.lucide) window.lucide.createIcons({ root: container });

    if (!this.hasAutoScrolled && activePeriodId) {
      setTimeout(() => {
        this.scrollToPeriod(activePeriodId);
        this.hasAutoScrolled = true;
      }, 200);
    }
  }

  scrollToPeriod(periodId) {
    const el = document.getElementById(`period-section-${periodId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  handleDeleteStudentDemerits(studentNum, container, demeritBtn) {
    const records = store.getDemerits().filter(d => d.date === this.selectedDate && d.studentNumber === studentNum);
    if (records.length === 0) return;

    const padNum = String(studentNum).padStart(2, '0');
    const stName = records[0].studentName;

    // If single demerit: show inline popover directly right below X button
    if (records.length === 1) {
      // Remove any existing popover first
      const existingPop = document.querySelector('.warn-confirm-popover');
      if (existingPop) existingPop.remove();

      const badgeEl = demeritBtn.closest('.demerit-badge-item');
      if (!badgeEl) return;

      const r = records[0];

      const popover = document.createElement('div');
      popover.className = 'warn-confirm-popover';
      popover.style.cssText = 'position: absolute; top: calc(100% + 5px); right: 0; z-index: 1000; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; box-shadow: 0 4px 14px rgba(0,0,0,0.18); padding: 5px 8px; font-size: 11.5px; white-space: nowrap; display: flex; align-items: center; gap: 5px; color: #1e293b;';
      popover.innerHTML = `
        <span style="font-weight: 700; color: #334155; font-size: 11px;">벌점 삭제?</span>
        <button type="button" class="btn-pop-confirm-del" style="padding: 2px 7px; font-size: 11px; font-weight: 700; background-color: #dc2626; color: #ffffff; border: none; border-radius: 4px; cursor: pointer;">삭제</button>
        <button type="button" class="btn-pop-cancel-del" style="padding: 2px 6px; font-size: 11px; background-color: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; border-radius: 4px; cursor: pointer;">취소</button>
      `;

      badgeEl.appendChild(popover);

      popover.querySelector('.btn-pop-confirm-del').addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        popover.remove();
        store.deleteDemerit(r.id);
        this.app.showToast(`[${padNum} ${stName}] 벌점이 삭제되었습니다.`, 'info');
        this.render(container);
      });

      popover.querySelector('.btn-pop-cancel-del').addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        popover.remove();
      });

      const outsideClick = (ev) => {
        if (!popover.contains(ev.target) && ev.target !== demeritBtn) {
          popover.remove();
          document.removeEventListener('click', outsideClick);
        }
      };
      setTimeout(() => document.addEventListener('click', outsideClick), 10);
      return;
    }

    // Multiple demerits: show selection modal
    this.showDemeritSelectionModal(studentNum, stName, records, container);
  }

  showDemeritSelectionModal(studentNum, studentName, records, container) {
    const padNum = String(studentNum).padStart(2, '0');
    
    // Remove existing modal if any
    const existing = document.getElementById('demerit-select-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'demerit-select-modal';
    modal.className = 'modal-backdrop active';
    modal.innerHTML = `
      <div class="modal-card" style="max-width: 420px; animation: modalFadeIn 0.15s ease;">
        <div class="modal-header">
          <div class="modal-title" style="font-size: 16px; font-weight: 800; color: var(--slate-900);">
            [${padNum} ${studentName}] 삭제할 벌점 선택
          </div>
          <button type="button" class="btn-icon" id="btn-close-demerit-modal">
            <i data-lucide="x"></i>
          </button>
        </div>
        <div class="modal-body" style="padding: 16px;">
          <p style="font-size: 13px; color: var(--slate-600); margin-bottom: 12px;">
            삭제하고자 하는 벌점 항목을 선택해 주세요:
          </p>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            ${records.map(r => {
              const rsn = (r.reason === '기타' && r.customReason) ? `기타(${r.customReason})` : r.reason;
              return `
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background-color: var(--slate-50); border: 1px solid var(--slate-200); border-radius: 8px;">
                  <span style="font-size: 13px; font-weight: 700; color: var(--slate-800);">
                    ${rsn} <span style="color: var(--danger-600); font-weight: 800;">(+${r.points}점)</span>
                  </span>
                  <button type="button" class="btn btn-sm btn-outline btn-delete-single-dm" data-id="${r.id}" style="color: var(--danger-700); border-color: var(--danger-300); padding: 4px 10px; font-size: 12px; font-weight: 700;">
                    이 벌점 삭제
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
        <div class="modal-footer" style="display: flex; justify-content: space-between; padding: 12px 16px; background-color: var(--slate-50); border-top: 1px solid var(--slate-200);">
          <button type="button" class="btn btn-sm btn-outline" id="btn-delete-all-dm" style="color: var(--danger-700); border-color: var(--danger-300); font-weight: 700;">
            전체 벌점 모두 삭제
          </button>
          <button type="button" class="btn btn-sm btn-secondary" id="btn-cancel-demerit-modal">
            닫기
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons({ root: modal });

    const closeModal = () => { modal.remove(); };

    modal.querySelector('#btn-close-demerit-modal').addEventListener('click', closeModal);
    modal.querySelector('#btn-cancel-demerit-modal').addEventListener('click', closeModal);

    modal.querySelectorAll('.btn-delete-single-dm').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        store.deleteDemerit(id);
        closeModal();
        this.app.showToast(`[${padNum} ${studentName}] 벌점이 삭제되었습니다.`, 'info');
        this.render(container);
      });
    });

    modal.querySelector('#btn-delete-all-dm').addEventListener('click', () => {
      if (confirm(`[${padNum} ${studentName}] 학생의 당일 벌점 ${records.length}건을 모두 삭제하시겠습니까?`)) {
        records.forEach(r => store.deleteDemerit(r.id));
        closeModal();
        this.app.showToast(`[${padNum} ${studentName}] 전체 벌점이 삭제되었습니다.`, 'info');
        this.render(container);
      }
    });
  }

  _bindFormEvents(container) {
    const prevDayBtn = container.querySelector('#btn-check-prev-day');
    const nextDayBtn = container.querySelector('#btn-check-next-day');
    const todayBtn = container.querySelector('#btn-check-today');
    const datePicker = container.querySelector('#check-date-picker');
    const jumpSelect = container.querySelector('#jump-period-select');
    const jumpBtn = container.querySelector('#btn-jump-current-period');
    const copyBtn = container.querySelector('#btn-copy-check-result');
    const absForm = container.querySelector('#form-add-excused-abs');
    const resForm = container.querySelector('#form-add-excused-res');
    const warnForm = container.querySelector('#form-add-sleep-warn');
    const demeritForm = container.querySelector('#form-add-daily-demerit');
    const demeritReasonSelect = container.querySelector('#demerit-reason-select');
    const demeritCustomReason = container.querySelector('#demerit-custom-reason');
    const absReasonSelect = container.querySelector('#abs-reason-select');
    const absCustomReason = container.querySelector('#abs-custom-reason');
    const resReasonSelect = container.querySelector('#res-reason-select');
    const resCustomReason = container.querySelector('#res-custom-reason');

    if (prevDayBtn) {
      prevDayBtn.addEventListener('click', () => {
        const d = new Date(this.selectedDate + 'T00:00:00');
        d.setDate(d.getDate() - 1);
        this.selectedDate = formatDateLocal(d);
        this.hasAutoScrolled = false;
        this.render(container);
      });
    }

    if (nextDayBtn) {
      nextDayBtn.addEventListener('click', () => {
        const d = new Date(this.selectedDate + 'T00:00:00');
        d.setDate(d.getDate() + 1);
        this.selectedDate = formatDateLocal(d);
        this.hasAutoScrolled = false;
        this.render(container);
      });
    }

    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        this.selectedDate = formatDateLocal(new Date());
        this.hasAutoScrolled = false;
        this.render(container);
      });
    }

    if (datePicker) {
      datePicker.addEventListener('change', (e) => {
        this.selectedDate = e.target.value;
        this.hasAutoScrolled = false;
        this.render(container);
      });
    }

    if (jumpSelect) {
      jumpSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val) this.scrollToPeriod(val);
      });
    }

    if (jumpBtn) {
      jumpBtn.addEventListener('click', () => {
        const targetPeriod = this.getCurrentActivePeriodId() || 'p1';
        this.scrollToPeriod(targetPeriod);
        if (jumpSelect) jumpSelect.value = targetPeriod;
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        this.copyAttendanceResultsToClipboard();
      });
    }

    if (absReasonSelect && absCustomReason) {
      absReasonSelect.addEventListener('change', (e) => {
        if (e.target.value === '기타') {
          absCustomReason.style.display = 'inline-block';
          absCustomReason.required = true;
          absCustomReason.focus();
        } else {
          absCustomReason.style.display = 'none';
          absCustomReason.required = false;
        }
      });
    }

    if (resReasonSelect && resCustomReason) {
      resReasonSelect.addEventListener('change', (e) => {
        if (e.target.value === '기타') {
          resCustomReason.style.display = 'inline-block';
          resCustomReason.required = true;
          resCustomReason.focus();
        } else {
          resCustomReason.style.display = 'none';
          resCustomReason.required = false;
        }
      });
    }

    if (demeritReasonSelect && demeritCustomReason) {
      demeritReasonSelect.addEventListener('change', (e) => {
        if (e.target.value === '기타') {
          demeritCustomReason.style.display = 'inline-block';
          demeritCustomReason.required = true;
        } else {
          demeritCustomReason.style.display = 'none';
          demeritCustomReason.required = false;
        }
      });
    }

    if (absForm) {
      absForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const studentNum = container.querySelector('#abs-student-select').value;
        const reason = absReasonSelect ? absReasonSelect.value : '개인 일정';
        const customReason = (reason === '기타' && absCustomReason) ? absCustomReason.value.trim() : '';
        if (!studentNum) { alert('학생을 선택해 주세요.'); return; }
        const padNum = String(studentNum).padStart(2, '0');
        const num = parseInt(studentNum, 10);

        this.undoStack.push({
          type: 'addExcusedAbs',
          date: this.selectedDate,
          studentNumber: num,
          reason,
          customReason
        });
        this.redoStack = [];

        store.addExcusedAbsence(this.selectedDate, studentNum, reason, customReason);
        this.app.showToast(`[${padNum}번] 인정결석 등록 완료!`, 'success');
        this.render(container);
      });
    }

    if (resForm) {
      resForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const studentNum = container.querySelector('#res-student-select').value;
        const reason = resReasonSelect ? resReasonSelect.value : '개인 일정';
        const customReason = (reason === '기타' && resCustomReason) ? resCustomReason.value.trim() : '';
        const rawTime = container.querySelector('#res-time-input').value.trim();
        if (!studentNum) { alert('학생을 선택해 주세요.'); return; }
        const num = parseInt(studentNum, 10);

        const matchedPeriodIds = parseRangeToPeriodIds(rawTime);
        if (matchedPeriodIds.length === 0) {
          alert('올바른 교시 또는 시간을 입력해 주세요. (예: 14:10-15:00, 1-3교시, 09:30, 17:10 하원)');
          return;
        }

        const student = store.getStudent(num);
        const dayKey = this.getSelectedDayKey();

        // Separate periods into scheduled present vs fixed scheduled absent ('없음')
        const presentPeriods = [];
        const absentPeriods = [];

        matchedPeriodIds.forEach(pId => {
          const periodObj = PERIODS.find(p => p.id === pId);
          if (periodObj && !studentIsPresentOnDate(student, periodObj, dayKey)) {
            absentPeriods.push(pId);
          } else {
            presentPeriods.push(pId);
          }
        });

        if (presentPeriods.length === 0) {
          const absentNames = absentPeriods.map(pId => PERIOD_LABELS[pId] || pId).join(', ');
          alert(`[안내] 입력하신 시간(${absentNames})은 학생의 고정 시간표상 이미 학원에 없는 시간('없음')입니다.\n인정결과를 등록할 출석 예정 시간이 없습니다.`);
          return;
        }

        let normTime = normalizeResultTime(rawTime);
        if (absentPeriods.length > 0) {
          normTime = clampTimeRangeToPeriods(rawTime, presentPeriods);
        }

        const periodIdsToApply = presentPeriods;
        const padNum = String(studentNum).padStart(2, '0');
        const stName = student ? student.name : '';

        // Capture previous period states for undo
        const dateChecks = store.getAttendanceChecks(this.selectedDate) || {};
        const prevPeriodStates = {};
        periodIdsToApply.forEach(pId => {
          const prev = dateChecks[pId]?.[num];
          prevPeriodStates[pId] = prev ? { ...prev } : { status: '출석', reason: '', customReason: '', resultTime: '' };
        });

        this.undoStack.push({
          type: 'addExcusedRes',
          date: this.selectedDate,
          studentNumber: num,
          appliedPeriods: periodIdsToApply,
          prevPeriodStates,
          reason,
          customReason,
          normTime
        });
        this.redoStack = [];

        // Apply to daily attendance check status for every single period in the range
        periodIdsToApply.forEach(pId => {
          store.setAttendanceCheckStatus(this.selectedDate, pId, studentNum, '인정결과', reason, normTime, customReason);
        });

        store.addExcusedPeriodResult(
          this.selectedDate, studentNum, reason, normTime, periodIdsToApply, customReason
        );

        if (absentPeriods.length > 0) {
          const firstPresentPid = presentPeriods[0];
          const lastPresentPid = presentPeriods[presentPeriods.length - 1];
          const firstPresentLabel = PERIOD_LABELS[firstPresentPid] || firstPresentPid;
          const lastPresentLabel = PERIOD_LABELS[lastPresentPid] || lastPresentPid;

          let msg = '';
          const isAbsentAtEnd = absentPeriods.some(ap => PERIOD_ORDER.indexOf(ap) > PERIOD_ORDER.indexOf(lastPresentPid));
          const isAbsentAtStart = absentPeriods.some(ap => PERIOD_ORDER.indexOf(ap) < PERIOD_ORDER.indexOf(firstPresentPid));

          if (isAbsentAtEnd && !isAbsentAtStart) {
            msg = `${padNum} ${stName} 학생은 ${lastPresentLabel} 이후 고정 스케줄로 하원이므로 ${normTime}이 인정결과로 처리됩니다.`;
          } else if (isAbsentAtStart && !isAbsentAtEnd) {
            msg = `${padNum} ${stName} 학생은 ${firstPresentLabel} 이전 고정 스케줄로 미등원이므로 ${normTime}이 인정결과로 처리됩니다.`;
          } else {
            msg = `${padNum} ${stName} 학생은 고정 스케줄에 따라 ${normTime}이 인정결과로 처리됩니다.`;
          }

          this.app.showToast(msg, 'error', 6000);
        } else {
          this.app.showToast(
            `[${padNum}번] 인정결과 등록 완료! (${normTime})`,
            'success'
          );
        }
        this.render(container);
      });
    }

    if (warnForm) {
      warnForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const lvl = container.querySelector('#warn-level-select').value;
        const studentNum = container.querySelector('#warn-student-select').value;
        if (!studentNum) { alert('학생을 선택해 주세요.'); return; }
        
        const padNum = String(studentNum).padStart(2, '0');
        const st = store.getStudent(studentNum);
        const stName = st ? st.name : '';

        const resultingLvl = store.addSleepWarningStudent(this.selectedDate, lvl, studentNum);
        if (lvl === '1' && resultingLvl === '2') {
          this.app.showToast(`[${padNum} ${stName}] 1회 경고 누적으로 경고 2회로 승급되었습니다!`, 'warning');
        } else {
          this.app.showToast(`[${padNum} ${stName}] 졸음 경고 ${resultingLvl}회 등록 완료!`, 'success');
        }
        this.render(container);
      });
    }

    if (demeritForm) {
      demeritForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const studentNum = container.querySelector('#demerit-student-select').value;
        const reason = container.querySelector('#demerit-reason-select').value;
        const customReason = container.querySelector('#demerit-custom-reason')?.value?.trim() || '';
        const points = container.querySelector('#demerit-points-input').value || 1;
        if (!studentNum) { alert('학생을 선택해 주세요.'); return; }

        const padNum = String(studentNum).padStart(2, '0');
        const st = store.getStudent(studentNum);
        const stName = st ? st.name : '';

        store.addDemerit({
          studentNumber: parseInt(studentNum, 10),
          date: this.selectedDate,
          reason,
          customReason,
          points: parseInt(points, 10)
        });

        this.app.showToast(`[${padNum} ${stName}] 벌점 ${points}점 등록 완료!`, 'success');
        this.render(container);
      });
    }

    // Prevent duplicate event listener accumulation by removing previous handler
    if (this._containerClickHandler) {
      container.removeEventListener('click', this._containerClickHandler);
    }

    this._containerClickHandler = (e) => {
      const warnBtn = e.target.closest('.remove-warn-btn');
      if (warnBtn) {
        e.preventDefault();
        e.stopPropagation();

        // Remove any other existing popovers first
        const existingPop = document.querySelector('.warn-confirm-popover');
        if (existingPop) existingPop.remove();

        const badgeEl = warnBtn.closest('.warn-badge-item');
        if (!badgeEl) return;

        const lvl = warnBtn.dataset.level;
        const studentNum = warnBtn.dataset.student;
        const padNum = String(studentNum).padStart(2, '0');

        const popover = document.createElement('div');
        popover.className = 'warn-confirm-popover';
        popover.style.cssText = 'position: absolute; top: calc(100% + 5px); right: 0; z-index: 1000; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; box-shadow: 0 4px 14px rgba(0,0,0,0.18); padding: 5px 8px; font-size: 11.5px; white-space: nowrap; display: flex; align-items: center; gap: 5px; color: #1e293b;';
        popover.innerHTML = `
          <span style="font-weight: 700; color: #334155; font-size: 11px;">경고 ${lvl}회 삭제?</span>
          <button type="button" class="btn-pop-confirm-del" style="padding: 2px 7px; font-size: 11px; font-weight: 700; background-color: #dc2626; color: #ffffff; border: none; border-radius: 4px; cursor: pointer;">삭제</button>
          <button type="button" class="btn-pop-cancel-del" style="padding: 2px 6px; font-size: 11px; background-color: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; border-radius: 4px; cursor: pointer;">취소</button>
        `;

        badgeEl.appendChild(popover);

        popover.querySelector('.btn-pop-confirm-del').addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          popover.remove();
          store.removeSleepWarningStudent(this.selectedDate, lvl, studentNum);
          this.app.showToast(`[${padNum}번] 경고 ${lvl}회가 삭제되었습니다.`, 'info');
          this.render(container);
        });

        popover.querySelector('.btn-pop-cancel-del').addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          popover.remove();
        });

        const outsideClick = (ev) => {
          if (!popover.contains(ev.target) && ev.target !== warnBtn) {
            popover.remove();
            document.removeEventListener('click', outsideClick);
          }
        };
        setTimeout(() => document.addEventListener('click', outsideClick), 10);
        return;
      }

      const demeritBtn = e.target.closest('.remove-student-demerits-btn');
      if (demeritBtn) {
        e.preventDefault();
        e.stopPropagation();
        const studentNum = parseInt(demeritBtn.dataset.student, 10);
        this.handleDeleteStudentDemerits(studentNum, container, demeritBtn);
        return;
      }
    };

    container.addEventListener('click', this._containerClickHandler);
  }

  copyAttendanceResultsToClipboard() {
    const dateStr = this.selectedDate;
    const dateObj = new Date(dateStr + 'T00:00:00');
    const month = dateObj.getMonth() + 1;
    const day = dateObj.getDate();

    // Check specific period selection from copy dropdown
    const copySelect = this._container?.querySelector('#copy-period-select');
    const copyVal = copySelect ? copySelect.value : 'auto';
    
    let targetPeriodId = this.getCurrentActivePeriodId();
    if (copyVal && copyVal !== 'auto') {
      targetPeriodId = copyVal;
    }
    const periodObj = ATTEND_PERIODS.find(p => p.id === targetPeriodId) || ATTEND_PERIODS[0];
    const periodName = periodObj.name;

    // 1. 인정결석 (01 김민수 - 병원 진료)
    const excusedAbsences = store.getExcusedAbsences(dateStr);
    const absLines = Object.keys(excusedAbsences)
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
      .map(numStr => {
        const num = parseInt(numStr, 10);
        const st = store.getStudent(num);
        if (!st) return null;
        const padNum = String(st.studentNumber).padStart(2, '0');
        const item = excusedAbsences[num];
        const displayReason = (item.reason === '기타' && item.customReason)
          ? item.customReason
          : (item.reason || '');
        const rsn = displayReason ? ` - ${displayReason}` : '';
        return `${padNum} ${st.name}${rsn}`;
      }).filter(Boolean);

    // 2. 인정결과 (동일 학생 통합 및 시간표/사유 병합)
    const resLines = buildMergedExcusedResults(dateStr, periodObj.id);

    // 3. 미인정결과 (01 김민수 - 무단 외출)
    const allChecks = store.getAttendanceChecks(dateStr);
    const unexcusedMap = new Map();
    const checks = allChecks[periodObj.id] || {};
    Object.keys(checks).forEach(numStr => {
      const item = checks[numStr];
      if (item?.status === '미인정결과') {
        unexcusedMap.set(parseInt(numStr, 10), item.reason || '');
      }
    });

    const unexcusedLines = Array.from(unexcusedMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([num, reason]) => {
        const st = store.getStudent(num);
        if (!st) return null;
        const padNum = String(st.studentNumber).padStart(2, '0');
        return `${padNum} ${st.name}${reason ? ` - ${reason}` : ''}`;
      }).filter(Boolean);

    // 4. 경고 (졸음 경고 1회 - 01 김민수, 02 이서윤)
    const sleepWarnings = store.getSleepWarnings(dateStr);
    const warnLines = [];
    if (sleepWarnings['1']?.length > 0) {
      const names = sleepWarnings['1'].map(n => {
        const s = store.getStudent(n);
        const padNum = String(n).padStart(2, '0');
        return s ? `${padNum} ${s.name}` : `${padNum}`;
      }).join(', ');
      warnLines.push(`졸음 경고 1회 - ${names}`);
    }
    if (sleepWarnings['2']?.length > 0) {
      const names = sleepWarnings['2'].map(n => {
        const s = store.getStudent(n);
        const padNum = String(n).padStart(2, '0');
        return s ? `${padNum} ${s.name}` : `${padNum}`;
      }).join(', ');
      warnLines.push(`졸음 경고 2회 - ${names}`);
    }

    // 5. 벌점 (01 김민수 - 졸음 벌점 1회, 지각 벌점 1회)
    const demerits = store.getDemerits()
      .filter(d => d.date === dateStr && (!d.isAutoUnexcused || d.periodId !== periodObj.id));

    const demeritsByStudent = new Map();
    demerits.forEach(d => {
      if (!demeritsByStudent.has(d.studentNumber)) {
        demeritsByStudent.set(d.studentNumber, {
          studentNumber: d.studentNumber,
          studentName: d.studentName,
          reasonsCount: {}
        });
      }
      const group = demeritsByStudent.get(d.studentNumber);
      const rsn = (d.reason === '기타' && d.customReason) ? `기타(${d.customReason})` : d.reason;
      group.reasonsCount[rsn] = (group.reasonsCount[rsn] || 0) + (d.points || 1);
    });

    const demeritLines = Array.from(demeritsByStudent.values())
      .sort((a, b) => a.studentNumber - b.studentNumber)
      .map(g => {
        const padNum = String(g.studentNumber).padStart(2, '0');
        const reasonParts = Object.entries(g.reasonsCount).map(([reason, count]) => {
          return `${reason} 벌점 ${count}회`;
        }).join(', ');
        return `${padNum} ${g.studentName} - ${reasonParts}`;
      });

    let out = `${month}월 ${day}일 ${periodName} 출석체크 결과입니다.\n\n\n`;
    out += `#인정결석\n`;
    if (absLines.length) out += absLines.join('\n') + '\n';
    out += '\n\n';
    out += `#인정결과\n`;
    if (resLines.length) out += resLines.join('\n') + '\n';
    out += '\n';
    out += `#미인정결과\n`;
    if (unexcusedLines.length) out += unexcusedLines.join('\n') + '\n';
    out += '\n\n';
    out += `#경고\n`;
    if (warnLines.length) out += warnLines.join('\n') + '\n';
    out += '\n\n';
    out += `#벌점\n`;
    if (demeritLines.length) out += demeritLines.join('\n') + '\n';

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(out)
        .then(() => this.app.showToast(`${periodName} 출석체크 결과가 복사되었습니다!`, 'success'))
        .catch(() => this._fallbackCopy(out, periodName));
    } else {
      this._fallbackCopy(out, periodName);
    }
  }

  _fallbackCopy(text, periodName = '') {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
    document.body.appendChild(el);
    el.focus(); el.select();
    try {
      document.execCommand('copy');
      this.app.showToast(`${periodName} 출석체크 결과가 복사되었습니다!`, 'success');
    } catch {
      prompt('아래 텍스트를 복사해 주세요:', text);
    }
    document.body.removeChild(el);
  }
}
