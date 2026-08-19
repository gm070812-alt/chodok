/**
 * System Configurations, Constants, and Class Allocation Rules
 */

export const CLASS_RANGES = [
  { min: 1, max: 18, name: 'P2', label: 'P2반', badgeClass: 'badge-p2' },
  { min: 19, max: 34, name: 'C1', label: 'C1반', badgeClass: 'badge-c1' },
  { min: 35, max: 46, name: 'P1', label: 'P1반', badgeClass: 'badge-p1' },
  { min: 47, max: 66, name: 'I2', label: 'I2반', badgeClass: 'badge-i2' },
  { min: 67, max: 85, name: 'I1', label: 'I1반', badgeClass: 'badge-i1' },
];

export const ALL_CLASSES = ['P2', 'C1', 'P1', 'I2', 'I1'];

/**
 * Returns class code for student number (1 ~ 85)
 * @param {number|string} num 
 * @returns {string} e.g. 'P2', 'C1', 'P1', 'I2', 'I1'
 */
export function getClassByStudentNumber(num) {
  const n = parseInt(num, 10);
  if (isNaN(n) || n < 1 || n > 85) return '미배정';
  const found = CLASS_RANGES.find(r => n >= r.min && n <= r.max);
  return found ? found.name : '미배정';
}

/**
 * Returns seat number in the strict format: <Class>-<PaddedNumber>
 * e.g. P2-01, C1-19, I1-85
 * @param {number|string} num 
 * @returns {string}
 */
export function getSeatNumber(num) {
  const n = parseInt(num, 10);
  const className = getClassByStudentNumber(n);
  const padded = String(n).padStart(2, '0');
  return `${className}-${padded}`;
}

/**
 * Period timetable definition with exact times and dropdown option types
 */
export const PERIODS = [
  { 
    id: 'p1', 
    name: '1교시', 
    time: '09:10 ~ 10:20', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'p2', 
    name: '2교시', 
    time: '10:30 ~ 12:00', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'lunch', 
    name: '점심시간', 
    time: '12:00 ~ 13:00', 
    isBreak: true, 
    type: 'lunch',
    options: [],
    defaultVal: ''
  },
  { 
    id: 'p3', 
    name: '3교시', 
    time: '13:00 ~ 14:20', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'p4', 
    name: '4교시', 
    time: '14:30 ~ 15:50', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'p5', 
    name: '5교시', 
    time: '16:00 ~ 17:20', 
    isBreak: false, 
    type: 'p5_special', 
    options: ['출석', '없음', '저녁C'],
    defaultVal: '출석'
  },
  { 
    id: 'p6', 
    name: '6교시', 
    time: '17:30 ~ 18:00', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'dinnerA', 
    name: '저녁A', 
    time: '18:00 ~ 19:00', 
    isBreak: false, 
    type: 'dinnerA', 
    options: ['저녁A', '출석', '없음'],
    defaultVal: '저녁A'
  },
  { 
    id: 'dinnerB', 
    name: '저녁B', 
    time: '19:00 ~ 20:00', 
    isBreak: false, 
    type: 'dinnerB', 
    options: ['저녁B', '출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'p7', 
    name: '7교시', 
    time: '20:00 ~ 20:20', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  },
  { 
    id: 'p8', 
    name: '8교시', 
    time: '20:30 ~ 21:50', 
    isBreak: false, 
    type: 'normal', 
    options: ['출석', '없음'],
    defaultVal: '출석'
  }
];

export const DAYS = [
  { key: 'mon', label: '월' },
  { key: 'tue', label: '화' },
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'fri', label: '금' },
  { key: 'sat', label: '토' }
];

export const DEMERIT_REASONS = [
  '졸음',
  '태블릿',
  '지각',
  '결과',
  '잡담',
  '기타'
];

export const EXCUSED_REASONS = [
  '개인 일정',
  '가족 일정',
  '질병',
  '기타'
];

/**
 * Creates default schedule object for a new student
 */
export function createDefaultSchedule() {
  const schedule = {};
  DAYS.forEach(day => {
    schedule[day.key] = {};
    PERIODS.forEach(period => {
      if (!period.isBreak) {
        schedule[day.key][period.id] = period.defaultVal;
      }
    });
  });
  return schedule;
}

export const PERIOD_END_MINUTES = {
  p1: 10 * 60 + 20, // 10:20 (620)
  p2: 12 * 60 + 0,  // 12:00 (720)
  lunch: 13 * 60 + 0, // 13:00 (780)
  p3: 14 * 60 + 20, // 14:20 (860)
  p4: 15 * 60 + 50, // 15:50 (950)
  p5: 17 * 60 + 20, // 17:20 (1040)
  p6: 18 * 60 + 0,  // 18:00 (1080)
  dinnerA: 19 * 60 + 0, // 19:00 (1140)
  dinnerB: 20 * 60 + 0, // 20:00 (1200)
  p7: 20 * 60 + 20, // 20:20 (1220)
  p8: 21 * 60 + 50  // 21:50 (1310)
};

export function isPeriodEnded(dateStr, periodId) {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;

  if (dateStr < todayStr) return true;
  if (dateStr > todayStr) return false;

  const curMinutes = today.getHours() * 60 + today.getMinutes();
  const endMinutes = PERIOD_END_MINUTES[periodId];
  if (!endMinutes) return true;
  return curMinutes >= endMinutes;
}

export function getCurrentActivePeriodId() {
  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();

  // 점심시간(12:00 ~ 13:00, 720~780분)에는 2교시('p2')
  if (curMin >= 720 && curMin < 780) {
    return 'p2';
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

/**
 * Find student by name or number (e.g. '2', '02', '김민수', '민수')
 */
export function findStudentByQuery(query, students) {
  if (!query || !students || students.length === 0) return null;
  const q = String(query).trim().toLowerCase();
  if (!q) return null;

  // 1. Pure number (e.g. '2', '02', '15')
  if (/^\d+$/.test(q)) {
    const num = parseInt(q, 10);
    const exactNumMatch = students.find(s => parseInt(s.studentNumber, 10) === num);
    if (exactNumMatch) return exactNumMatch;
  }

  // 2. Exact name match
  const exactNameMatch = students.find(s => s.name.toLowerCase() === q);
  if (exactNameMatch) return exactNameMatch;

  // 3. Name starts with query
  const startNameMatch = students.find(s => s.name.toLowerCase().startsWith(q));
  if (startNameMatch) return startNameMatch;

  // 4. Name includes query
  const includesNameMatch = students.find(s => s.name.toLowerCase().includes(q));
  if (includesNameMatch) return includesNameMatch;

  // 5. Fallback pad or seat number
  const fallbackMatch = students.find(s => {
    const padNum = String(s.studentNumber).padStart(2, '0');
    return padNum.includes(q) || (s.seatNumber && s.seatNumber.toLowerCase().includes(q));
  });
  if (fallbackMatch) return fallbackMatch;

  return null;
}

