/**
 * LocalStorage Data Management, Reactivity, and Seed Data Store
 */

import { 
  getClassByStudentNumber, 
  getSeatNumber, 
  createDefaultSchedule, 
  DEMERIT_REASONS,
  isPeriodEnded
} from './config.js';

const STORAGE_KEYS = {
  SERVICE_NAME: 'ss_service_name_v1',
  STUDENTS: 'ss_students_v1',
  DEMERITS: 'ss_demerits_v1',
  ATTENDANCE_CHECKS: 'ss_attendance_checks_v1',
  EXCUSED_ABSENCES: 'ss_excused_absences_v1',
  EXCUSED_RESULTS: 'ss_excused_results_v1',
  SLEEP_WARNINGS: 'ss_sleep_warnings_v1',
  HANDOVER_NOTES: 'ss_handover_notes_v1',
};

class Store {
  constructor() {
    this.listeners = new Map();
    this.init();
  }

  init() {
    // If first visit, initialize empty students array and default service name
    if (localStorage.getItem(STORAGE_KEYS.STUDENTS) === null) {
      this.saveStudents([]);
      if (!localStorage.getItem(STORAGE_KEYS.SERVICE_NAME)) {
        localStorage.setItem(STORAGE_KEYS.SERVICE_NAME, '썸머스쿨');
      }
    } else {
      // Auto clean-up any accumulated duplicate events in existing localStorage
      try {
        const data = localStorage.getItem(STORAGE_KEYS.STUDENTS);
        if (data) {
          const list = JSON.parse(data);
          let changed = false;
          list.forEach(s => {
            if (s && s.fixedTimeEvents) {
              Object.keys(s.fixedTimeEvents).forEach(day => {
                const arr = s.fixedTimeEvents[day];
                if (Array.isArray(arr)) {
                  const seen = new Set();
                  const dedupled = arr.filter(e => {
                    if (!e || !e.type || !e.time) return false;
                    const key = `${e.type.trim()}__${e.time.trim()}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                  });
                  if (dedupled.length !== arr.length) {
                    s.fixedTimeEvents[day] = dedupled;
                    changed = true;
                  }
                }
              });
            }
          });
          if (changed) {
            this.saveStudents(list);
          }
        }
      } catch (e) {}
    }
  }

  // Event Subscription
  subscribe(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(callback);
    return () => {
      const list = this.listeners.get(event) || [];
      this.listeners.set(event, list.filter(cb => cb !== callback));
    };
  }

  emit(event, data) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach(cb => {
        try { cb(data); } catch (e) { console.error('Listener error:', e); }
      });
    }
    if (this.listeners.has('*')) {
      this.listeners.get('*').forEach(cb => {
        try { cb(event, data); } catch (e) { console.error('Wildcard listener error:', e); }
      });
    }
  }

  // ==========================================
  // Service Name
  // ==========================================
  getServiceName() {
    const val = localStorage.getItem(STORAGE_KEYS.SERVICE_NAME);
    return val !== null && val !== undefined && val !== '' ? val : '썸머스쿨';
  }

  setServiceName(name) {
    const val = name !== undefined && name !== null ? String(name) : '썸머스쿨';
    localStorage.setItem(STORAGE_KEYS.SERVICE_NAME, val);
    this.emit('serviceNameChange', val);
    return val;
  }

  // ==========================================
  // Students CRUD
  // ==========================================
  getStudents() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.STUDENTS);
      const list = data ? JSON.parse(data) : [];
      // Sort by student number ascending
      return list.sort((a, b) => parseInt(a.studentNumber, 10) - parseInt(b.studentNumber, 10));
    } catch (e) {
      console.error('Failed to parse students:', e);
      return [];
    }
  }

  getStudent(studentNumber) {
    const num = parseInt(studentNumber, 10);
    const students = this.getStudents();
    return students.find(s => parseInt(s.studentNumber, 10) === num) || null;
  }

  addStudent(studentData) {
    const num = parseInt(studentData.studentNumber, 10);
    if (isNaN(num) || num < 1 || num > 85) {
      throw new Error('학생 번호는 1 ~ 85 사이의 숫자만 입력 가능합니다.');
    }
    const name = (studentData.name || '').trim();
    if (!name) {
      throw new Error('학생 이름을 입력해 주세요.');
    }

    const students = this.getStudents();
    if (students.some(s => parseInt(s.studentNumber, 10) === num)) {
      throw new Error(`이미 등록된 학생 번호(${num}번)입니다.`);
    }

    const studentClass = getClassByStudentNumber(num);
    const seatNumber = getSeatNumber(num);
    const schedule = studentData.schedule || createDefaultSchedule();

    const newStudent = {
      studentNumber: num,
      name,
      class: studentClass,
      seatNumber,
      schedule,
      createdAt: new Date().toISOString()
    };

    students.push(newStudent);
    this.saveStudents(students);
    this.emit('studentAdded', newStudent);
    return newStudent;
  }

  updateStudent(studentNumber, updateData) {
    const oldNum = parseInt(studentNumber, 10);
    let students = this.getStudents();
    const idx = students.findIndex(s => parseInt(s.studentNumber, 10) === oldNum);
    if (idx === -1) {
      throw new Error('해당 학생을 찾을 수 없습니다.');
    }

    const current = students[idx];
    const newName = updateData.name !== undefined ? updateData.name.trim() : current.name;
    const newSchedule = updateData.schedule ? updateData.schedule : current.schedule;

    let newNum = oldNum;
    if (updateData.studentNumber !== undefined) {
      newNum = parseInt(updateData.studentNumber, 10);
      if (newNum !== oldNum) {
        const duplicate = students.find(s => parseInt(s.studentNumber, 10) === newNum && parseInt(s.studentNumber, 10) !== oldNum);
        if (duplicate) {
          throw new Error(`이미 등록된 학생 번호입니다. (${duplicate.seatNumber} ${duplicate.name})`);
        }
      }
    }

    const newClass = getClassByStudentNumber(newNum);
    const newSeat = getSeatNumber(newNum);

    students[idx] = {
      ...current,
      studentNumber: newNum,
      name: newName,
      class: newClass,
      seatNumber: newSeat,
      schedule: newSchedule,
      updatedAt: new Date().toISOString()
    };

    students.sort((a, b) => a.studentNumber - b.studentNumber);
    this.saveStudents(students);

    if (newNum !== oldNum) {
      // 1. Cascade update Demerits
      let demerits = this.getRawDemerits();
      demerits.forEach(d => {
        if (parseInt(d.studentNumber, 10) === oldNum) {
          d.studentNumber = newNum;
          d.studentName = newName;
          d.studentClass = newClass;
          d.seatNumber = newSeat;
        }
      });
      this.saveDemerits(demerits);

      // 2. Cascade update Excused Absences
      try {
        const data = localStorage.getItem(STORAGE_KEYS.EXCUSED_ABSENCES);
        const allAbs = data ? JSON.parse(data) : {};
        Object.keys(allAbs).forEach(dStr => {
          if (allAbs[dStr] && allAbs[dStr][oldNum]) {
            allAbs[dStr][newNum] = allAbs[dStr][oldNum];
            delete allAbs[dStr][oldNum];
          }
        });
        localStorage.setItem(STORAGE_KEYS.EXCUSED_ABSENCES, JSON.stringify(allAbs));
      } catch (e) {}

      // 3. Cascade update Excused Results
      try {
        const data = localStorage.getItem(STORAGE_KEYS.EXCUSED_RESULTS);
        const allRes = data ? JSON.parse(data) : {};
        Object.keys(allRes).forEach(dStr => {
          if (allRes[dStr] && allRes[dStr][oldNum]) {
            allRes[dStr][newNum] = allRes[dStr][oldNum];
            delete allRes[dStr][oldNum];
          }
        });
        localStorage.setItem(STORAGE_KEYS.EXCUSED_RESULTS, JSON.stringify(allRes));
      } catch (e) {}

      // 4. Cascade update Sleep Warnings
      try {
        const data = localStorage.getItem(STORAGE_KEYS.SLEEP_WARNINGS);
        const allWarn = data ? JSON.parse(data) : {};
        Object.keys(allWarn).forEach(dStr => {
          ['1', '2'].forEach(lvl => {
            if (allWarn[dStr]?.[lvl]) {
              allWarn[dStr][lvl] = allWarn[dStr][lvl].map(n => parseInt(n, 10) === oldNum ? newNum : n);
            }
          });
        });
        localStorage.setItem(STORAGE_KEYS.SLEEP_WARNINGS, JSON.stringify(allWarn));
      } catch (e) {}

      // 5. Cascade update Attendance Checks
      try {
        const data = localStorage.getItem(STORAGE_KEYS.ATTENDANCE_CHECKS);
        const allChecks = data ? JSON.parse(data) : {};
        Object.keys(allChecks).forEach(dStr => {
          Object.keys(allChecks[dStr] || {}).forEach(pId => {
            if (allChecks[dStr][pId] && allChecks[dStr][pId][oldNum]) {
              allChecks[dStr][pId][newNum] = allChecks[dStr][pId][oldNum];
              delete allChecks[dStr][pId][oldNum];
            }
          });
        });
        localStorage.setItem(STORAGE_KEYS.ATTENDANCE_CHECKS, JSON.stringify(allChecks));
      } catch (e) {}
    } else {
      let demerits = this.getRawDemerits();
      let dChanged = false;
      demerits.forEach(d => {
        if (parseInt(d.studentNumber, 10) === oldNum && d.studentName !== newName) {
          d.studentName = newName;
          dChanged = true;
        }
      });
      if (dChanged) this.saveDemerits(demerits);
    }

    const updated = students.find(s => s.studentNumber === newNum);
    this.emit('studentUpdated', updated);
    return updated;
  }

  updateStudentSchedule(studentNumber, day, periodId, status) {
    const num = parseInt(studentNumber, 10);
    const students = this.getStudents();
    const student = students.find(s => parseInt(s.studentNumber, 10) === num);
    if (!student) return null;

    if (!student.schedule) student.schedule = createDefaultSchedule();
    if (!student.schedule[day]) student.schedule[day] = {};

    student.schedule[day][periodId] = status;
    this.saveStudents(students);
    this.emit('scheduleUpdated', { studentNumber: num, day, periodId, status });
    return student;
  }

  addStudentFixedTimeEvent(studentNumber, day, type, time) {
    const num = parseInt(studentNumber, 10);
    const students = this.getStudents();
    const student = students.find(s => parseInt(s.studentNumber, 10) === num);
    if (!student) return null;

    if (!student.fixedTimeEvents) student.fixedTimeEvents = {};
    if (!student.fixedTimeEvents[day]) student.fixedTimeEvents[day] = [];

    const cleanTime = time.trim();

    // Prevent duplicate event with identical day, type, and time
    const existing = student.fixedTimeEvents[day].find(e => e.type === type && e.time === cleanTime);
    if (existing) {
      return existing;
    }

    const newEvent = {
      id: 'fte_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type, // 'arrival' or 'departure'
      time: cleanTime,
      createdAt: new Date().toISOString()
    };

    student.fixedTimeEvents[day].push(newEvent);
    this.saveStudents(students);
    this.emit('fixedTimeEventAdded', { studentNumber: num, day, event: newEvent });
    return newEvent;
  }

  removeStudentFixedTimeEvent(studentNumber, day, eventId) {
    const num = parseInt(studentNumber, 10);
    const students = this.getStudents();
    const student = students.find(s => parseInt(s.studentNumber, 10) === num);
    if (!student || !student.fixedTimeEvents || !student.fixedTimeEvents[day]) return false;

    const initialLen = student.fixedTimeEvents[day].length;
    student.fixedTimeEvents[day] = student.fixedTimeEvents[day].filter(e => e.id !== eventId);
    if (student.fixedTimeEvents[day].length !== initialLen) {
      this.saveStudents(students);
      this.emit('fixedTimeEventRemoved', { studentNumber: num, day, eventId });
      return true;
    }
    return false;
  }

  getStudentFixedTimeEvents(studentNumber, day) {
    const student = this.getStudent(studentNumber);
    if (!student || !student.fixedTimeEvents) return day ? [] : {};
    if (day) {
      return student.fixedTimeEvents[day] || [];
    }
    return student.fixedTimeEvents;
  }

  deleteStudent(studentNumber) {
    const num = parseInt(studentNumber, 10);
    let students = this.getStudents();
    const toDelete = students.find(s => parseInt(s.studentNumber, 10) === num);
    if (!toDelete) return false;

    students = students.filter(s => parseInt(s.studentNumber, 10) !== num);
    this.saveStudents(students);

    // Also delete associated demerits
    let demerits = this.getDemerits();
    demerits = demerits.filter(d => parseInt(d.studentNumber, 10) !== num);
    this.saveDemerits(demerits);

    this.emit('studentDeleted', toDelete);
    return true;
  }

  saveStudents(students) {
    localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
  }

  // ==========================================
  // Demerits CRUD
  // ==========================================
  getRawDemerits() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DEMERITS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      console.error('Failed to parse raw demerits:', e);
      return [];
    }
  }

  syncUnexcusedResultDemerits() {
    let demerits = this.getRawDemerits();
    let hasChanges = false;

    let allChecksByDate = {};
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ATTENDANCE_CHECKS);
      allChecksByDate = data ? JSON.parse(data) : {};
    } catch (e) {
      allChecksByDate = {};
    }

    const activeUnexcusedMap = new Map();

    Object.keys(allChecksByDate).forEach(dateStr => {
      const dateChecks = allChecksByDate[dateStr] || {};
      Object.keys(dateChecks).forEach(periodId => {
        const pChecks = dateChecks[periodId] || {};
        Object.keys(pChecks).forEach(numStr => {
          const item = pChecks[numStr];
          if (item?.status === '미인정결과') {
            if (isPeriodEnded(dateStr, periodId)) {
              const num = parseInt(numStr, 10);
              const key = `dm_auto_${dateStr}_${periodId}_${num}`;
              activeUnexcusedMap.set(key, {
                dateStr,
                periodId,
                studentNumber: num,
                reason: item.reason || ''
              });
            }
          }
        });
      });
    });

    const initialLen = demerits.length;
    demerits = demerits.filter(d => {
      if (d.id && d.id.startsWith('dm_auto_')) {
        return activeUnexcusedMap.has(d.id);
      }
      return true;
    });
    if (demerits.length !== initialLen) hasChanges = true;

    activeUnexcusedMap.forEach((info, key) => {
      const exists = demerits.find(d => d.id === key);
      if (!exists) {
        const student = this.getStudent(info.studentNumber);
        if (student) {
          demerits.push({
            id: key,
            studentNumber: info.studentNumber,
            studentName: student.name,
            studentClass: student.class,
            seatNumber: student.seatNumber,
            date: info.dateStr,
            periodId: info.periodId,
            reason: '결과',
            customReason: info.reason ? info.reason : '',
            points: 1,
            isAutoUnexcused: true,
            createdAt: new Date().toISOString()
          });
          hasChanges = true;
        }
      }
    });

    if (hasChanges) {
      this.saveDemerits(demerits);
    }
  }

  getDemerits() {
    this.syncUnexcusedResultDemerits();
    return this.getRawDemerits().sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
  }

  addDemerit(record) {
    const num = parseInt(record.studentNumber, 10);
    const student = this.getStudent(num);
    if (!student) {
      throw new Error('등록된 학생을 선택해 주세요.');
    }

    const reason = (record.reason || '').trim();
    if (!reason) {
      throw new Error('벌점 사유를 입력해 주세요.');
    }

    const points = parseInt(record.points, 10) || 1;
    const date = record.date || new Date().toISOString().slice(0, 10);

    const demerits = this.getDemerits();
    const newDemerit = {
      id: 'dm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      studentNumber: num,
      studentName: student.name,
      studentClass: student.class,
      seatNumber: student.seatNumber,
      date,
      reason,
      customReason: record.customReason || '',
      points,
      createdAt: new Date().toISOString()
    };

    demerits.push(newDemerit);
    this.saveDemerits(demerits);

    // If reason is '졸음', automatically remove sleep warning level 2 (and 1) for that date
    if (newDemerit.reason === '졸음') {
      this.removeSleepWarningStudent(newDemerit.date, '2', newDemerit.studentNumber);
      this.removeSleepWarningStudent(newDemerit.date, '1', newDemerit.studentNumber);
    }

    this.emit('demeritAdded', newDemerit);
    return newDemerit;
  }

  updateDemerit(id, updateData) {
    const demerits = this.getDemerits();
    const idx = demerits.findIndex(d => d.id === id);
    if (idx === -1) throw new Error('해당 벌점 기록을 찾을 수 없습니다.');

    const current = demerits[idx];
    const num = updateData.studentNumber !== undefined ? parseInt(updateData.studentNumber, 10) : current.studentNumber;
    const student = this.getStudent(num);

    demerits[idx] = {
      ...current,
      studentNumber: num,
      studentName: student ? student.name : current.studentName,
      studentClass: student ? student.class : current.studentClass,
      seatNumber: student ? student.seatNumber : current.seatNumber,
      date: updateData.date || current.date,
      reason: updateData.reason || current.reason,
      customReason: updateData.customReason !== undefined ? updateData.customReason : current.customReason,
      points: updateData.points !== undefined ? parseInt(updateData.points, 10) : current.points,
      updatedAt: new Date().toISOString()
    };

    this.saveDemerits(demerits);
    this.emit('demeritUpdated', demerits[idx]);
    return demerits[idx];
  }

  deleteDemerit(id) {
    let demerits = this.getDemerits();
    const found = demerits.find(d => d.id === id);
    if (!found) return false;

    demerits = demerits.filter(d => d.id !== id);
    this.saveDemerits(demerits);
    this.emit('demeritDeleted', found);
    return true;
  }

  saveDemerits(demerits) {
    localStorage.setItem(STORAGE_KEYS.DEMERITS, JSON.stringify(demerits));
  }

  /**
   * Demerit summary aggregation & ranking
   * Sorting Rules:
   * 1. Total points DESC (벌점 많은 순)
   * 2. If equal, Student Number ASC (학생 번호 오름차순)
   */
  getDemeritSummary() {
    const students = this.getStudents();
    const demerits = this.getDemerits();

    const summaryMap = new Map();

    // Initialize map for all students
    students.forEach(st => {
      summaryMap.set(st.studentNumber, {
        studentNumber: st.studentNumber,
        name: st.name,
        class: st.class,
        seatNumber: st.seatNumber,
        totalPoints: 0,
        count: 0,
        reasons: {
          '태블릿': 0,
          '지각': 0,
          '결과': 0,
          '잡담': 0,
          '졸음': 0,
          '기타': 0
        },
        records: []
      });
    });

    // Aggregate demerits
    demerits.forEach(dm => {
      if (summaryMap.has(dm.studentNumber)) {
        const item = summaryMap.get(dm.studentNumber);
        item.totalPoints += dm.points || 1;
        item.count += 1;
        
        const rKey = DEMERIT_REASONS.includes(dm.reason) ? dm.reason : '기타';
        item.reasons[rKey] = (item.reasons[rKey] || 0) + (dm.points || 1);
        item.records.push(dm);
      }
    });

    const list = Array.from(summaryMap.values());

    // Sort: 1) Total Points DESC, 2) Student Number ASC
    list.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) {
        return b.totalPoints - a.totalPoints;
      }
      return a.studentNumber - b.studentNumber;
    });

    return list;
  }

  // ==========================================
  // Attendance Checks (Daily Live Check)
  // ==========================================
  getAllAttendanceChecks() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ATTENDANCE_CHECKS);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }

  getAttendanceChecks(dateStr) {
    const all = this.getAllAttendanceChecks();
    return all[dateStr] || {};
  }

  setAttendanceCheckStatus(dateStr, periodId, studentNum, status, reason = '', resultTime = '', customReason = '') {
    const all = this.getAllAttendanceChecks();
    if (!all[dateStr]) all[dateStr] = {};
    if (!all[dateStr][periodId]) all[dateStr][periodId] = {};

    const num = parseInt(studentNum, 10);
    all[dateStr][periodId][num] = {
      status,
      reason: (reason || '').trim(),
      customReason: (customReason || '').trim(),
      resultTime: (resultTime || '').trim(),
      updatedAt: new Date().toISOString()
    };

    localStorage.setItem(STORAGE_KEYS.ATTENDANCE_CHECKS, JSON.stringify(all));
    this.emit('attendanceCheckUpdated', { dateStr, periodId, studentNum: num, status, reason, customReason });
    return all[dateStr][periodId][num];
  }

  removeAttendanceCheckStatus(dateStr, periodId, studentNum) {
    const all = this.getAllAttendanceChecks();
    if (!all[dateStr] || !all[dateStr][periodId]) return;
    const num = parseInt(studentNum, 10);
    delete all[dateStr][periodId][num];
    localStorage.setItem(STORAGE_KEYS.ATTENDANCE_CHECKS, JSON.stringify(all));
    this.emit('attendanceCheckUpdated', { dateStr, periodId, studentNum: num });
  }

  // ==========================================
  // Excused Absences (인정결석 - Applies to entire day)
  // ==========================================
  getAllExcusedAbsences() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.EXCUSED_ABSENCES);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }

  getExcusedAbsences(dateStr) {
    const all = this.getAllExcusedAbsences();
    return all[dateStr] || {};
  }

  addExcusedAbsence(dateStr, studentNum, reason = '', customReason = '') {
    const all = this.getAllExcusedAbsences();
    if (!all[dateStr]) all[dateStr] = {};
    const num = parseInt(studentNum, 10);
    all[dateStr][num] = {
      studentNumber: num,
      reason: (reason || '').trim(),
      customReason: (customReason || '').trim(),
      createdAt: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEYS.EXCUSED_ABSENCES, JSON.stringify(all));
    this.emit('excusedAbsenceUpdated', { dateStr, studentNum: num });
    return all[dateStr][num];
  }

  removeExcusedAbsence(dateStr, studentNum) {
    const all = this.getAllExcusedAbsences();
    if (!all[dateStr]) return;
    const num = parseInt(studentNum, 10);
    delete all[dateStr][num];
    localStorage.setItem(STORAGE_KEYS.EXCUSED_ABSENCES, JSON.stringify(all));
    this.emit('excusedAbsenceUpdated', { dateStr, studentNum: num });
  }

  // ==========================================
  // Excused Results (인정결과 - With period/time info)
  // ==========================================
  getAllExcusedResults() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.EXCUSED_RESULTS);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }

  getExcusedResults(dateStr) {
    const all = this.getAllExcusedResults();
    return all[dateStr] || [];
  }

  addExcusedPeriodResult(dateStr, studentNum, reason, resultTime, periodIds = [], customReason = '') {
    const all = this.getAllExcusedResults();
    if (!all[dateStr]) all[dateStr] = [];
    const num = parseInt(studentNum, 10);

    const record = {
      id: 'er_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      studentNumber: num,
      reason: (reason || '').trim(),
      customReason: (customReason || '').trim(),
      resultTime: (resultTime || '').trim(),
      periodIds: periodIds || [],
      createdAt: new Date().toISOString()
    };

    // Prevent duplicate entries of the exact same content for the same student on the same date
    all[dateStr] = all[dateStr].filter(r => !(r.studentNumber === num && r.reason === record.reason && r.resultTime === record.resultTime));
    all[dateStr].push(record);
    localStorage.setItem(STORAGE_KEYS.EXCUSED_RESULTS, JSON.stringify(all));

    // Also auto-mark the designated periods as 인정결과
    if (periodIds && periodIds.length > 0) {
      periodIds.forEach(pId => {
        this.setAttendanceCheckStatus(dateStr, pId, num, '인정결과', reason, resultTime, customReason);
      });
    }

    this.emit('excusedResultAdded', { dateStr, record });
    return record;
  }

  removeExcusedPeriodResult(dateStr, recordId) {
    const all = this.getAllExcusedResults();
    if (!all[dateStr]) return;
    all[dateStr] = all[dateStr].filter(r => r.id !== recordId);
    localStorage.setItem(STORAGE_KEYS.EXCUSED_RESULTS, JSON.stringify(all));
    this.emit('excusedResultUpdated', { dateStr });
  }

  // ==========================================
  // Sleep Warnings (졸음 경고 관리: 1회, 2회 등)
  // ==========================================
  getAllSleepWarnings() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SLEEP_WARNINGS);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }

  getSleepWarnings(dateStr) {
    const all = this.getAllSleepWarnings();
    return all[dateStr] || { '1': [], '2': [] };
  }

  addSleepWarningStudent(dateStr, countLevel, studentNum) {
    const all = this.getAllSleepWarnings();
    if (!all[dateStr]) all[dateStr] = { '1': [], '2': [] };
    const lvl = String(countLevel);
    if (!all[dateStr]['1']) all[dateStr]['1'] = [];
    if (!all[dateStr]['2']) all[dateStr]['2'] = [];
    const num = parseInt(studentNum, 10);

    let resultingLevel = lvl;

    if (lvl === '1') {
      if (all[dateStr]['1'].includes(num)) {
        // Already received 1st warning -> Promote to 2nd warning!
        all[dateStr]['1'] = all[dateStr]['1'].filter(n => n !== num);
        if (!all[dateStr]['2'].includes(num)) {
          all[dateStr]['2'].push(num);
          all[dateStr]['2'].sort((a, b) => a - b);
        }
        resultingLevel = '2';
      } else {
        all[dateStr]['1'].push(num);
        all[dateStr]['1'].sort((a, b) => a - b);
      }
    } else if (lvl === '2') {
      // Remove from level 1 if present and ensure in level 2
      all[dateStr]['1'] = all[dateStr]['1'].filter(n => n !== num);
      if (!all[dateStr]['2'].includes(num)) {
        all[dateStr]['2'].push(num);
        all[dateStr]['2'].sort((a, b) => a - b);
      }
    }

    localStorage.setItem(STORAGE_KEYS.SLEEP_WARNINGS, JSON.stringify(all));
    this.emit('sleepWarningsUpdated', { dateStr });
    return resultingLevel;
  }

  removeSleepWarningStudent(dateStr, countLevel, studentNum) {
    const all = this.getAllSleepWarnings();
    if (!all[dateStr]) return;
    const lvl = String(countLevel);
    if (!all[dateStr][lvl]) return;
    const num = parseInt(studentNum, 10);
    all[dateStr][lvl] = all[dateStr][lvl].filter(n => n !== num);
    localStorage.setItem(STORAGE_KEYS.SLEEP_WARNINGS, JSON.stringify(all));
    this.emit('sleepWarningsUpdated', { dateStr });
  }

  // ==========================================
  // Handover Notes (인수인계 메모장)
  // ==========================================
  getAllHandoverNotes() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.HANDOVER_NOTES);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }

  getHandoverNote(dateStr) {
    const all = this.getAllHandoverNotes();
    return all[dateStr] !== undefined ? all[dateStr] : '';
  }

  saveHandoverNote(dateStr, content) {
    const all = this.getAllHandoverNotes();
    all[dateStr] = content !== undefined ? content : '';
    localStorage.setItem(STORAGE_KEYS.HANDOVER_NOTES, JSON.stringify(all));
    this.emit('handoverNoteUpdated', { dateStr, content });
    return all[dateStr];
  }

  // ==========================================
  // System Backup / Restore / Reset
  // ==========================================
  exportJSON() {
    return JSON.stringify({
      serviceName: this.getServiceName(),
      students: this.getStudents(),
      demerits: this.getDemerits(),
      attendanceChecks: this.getAllAttendanceChecks(),
      excusedAbsences: this.getAllExcusedAbsences(),
      excusedResults: this.getAllExcusedResults(),
      sleepWarnings: this.getAllSleepWarnings(),
      handoverNotes: this.getAllHandoverNotes(),
      exportedAt: new Date().toISOString()
    }, null, 2);
  }

  importJSON(jsonString) {
    try {
      const data = JSON.parse(jsonString);
      if (data.serviceName) this.setServiceName(data.serviceName);
      if (Array.isArray(data.students)) this.saveStudents(data.students);
      if (Array.isArray(data.demerits)) this.saveDemerits(data.demerits);
      if (data.attendanceChecks) localStorage.setItem(STORAGE_KEYS.ATTENDANCE_CHECKS, JSON.stringify(data.attendanceChecks));
      if (data.excusedAbsences) localStorage.setItem(STORAGE_KEYS.EXCUSED_ABSENCES, JSON.stringify(data.excusedAbsences));
      if (data.excusedResults) localStorage.setItem(STORAGE_KEYS.EXCUSED_RESULTS, JSON.stringify(data.excusedResults));
      if (data.sleepWarnings) localStorage.setItem(STORAGE_KEYS.SLEEP_WARNINGS, JSON.stringify(data.sleepWarnings));
      if (data.handoverNotes) localStorage.setItem(STORAGE_KEYS.HANDOVER_NOTES, JSON.stringify(data.handoverNotes));
      this.emit('dataReset', true);
      return true;
    } catch (e) {
      throw new Error('유효하지 않은 백업 데이터 형식입니다: ' + e.message);
    }
  }

  clearAllData() {
    this.saveStudents([]);
    this.saveDemerits([]);
    localStorage.removeItem(STORAGE_KEYS.ATTENDANCE_CHECKS);
    localStorage.removeItem(STORAGE_KEYS.EXCUSED_ABSENCES);
    localStorage.removeItem(STORAGE_KEYS.EXCUSED_RESULTS);
    localStorage.removeItem(STORAGE_KEYS.SLEEP_WARNINGS);
    localStorage.removeItem(STORAGE_KEYS.HANDOVER_NOTES);
    this.emit('dataReset', true);
  }

  loadSampleData() {
    this.seedInitialData();
    this.emit('dataReset', true);
  }

  resetToSeed() {
    this.loadSampleData();
  }

  // ==========================================
  // Pre-populated realistic demo seed data
  // ==========================================
  seedInitialData() {
    localStorage.setItem(STORAGE_KEYS.SERVICE_NAME, '썸머스쿨');

    const seedStudents = [
      // P2 Class (1 ~ 18): 18 students
      { num: 1, name: '김민수' },
      { num: 2, name: '이서윤' },
      { num: 3, name: '박지훈' },
      { num: 4, name: '최유진' },
      { num: 5, name: '정예린' },
      { num: 6, name: '한도윤' },
      { num: 7, name: '장서준' },
      { num: 8, name: '오하늘' },
      { num: 9, name: '신민재' },
      { num: 10, name: '황수아' },
      { num: 11, name: '조벼리' },
      { num: 12, name: '임시우' },
      { num: 13, name: '강하은' },
      { num: 14, name: '윤지안' },
      { num: 15, name: '문태양' },
      { num: 16, name: '배소현' },
      { num: 17, name: '백준호' },
      { num: 18, name: '서지우' },

      // C1 Class (19 ~ 34): 9 students
      { num: 19, name: '이동현' },
      { num: 20, name: '김채원' },
      { num: 21, name: '박민석' },
      { num: 22, name: '최진우' },
      { num: 23, name: '정다은' },
      { num: 24, name: '강민재' },
      { num: 25, name: '윤하은' },
      { num: 26, name: '문승우' },
      { num: 29, name: '김지현' },

      // P1 Class (35 ~ 46): 6 students
      { num: 35, name: '김도현' },
      { num: 36, name: '이지우' },
      { num: 37, name: '박성민' },
      { num: 38, name: '최예나' },
      { num: 39, name: '정현우' },
      { num: 40, name: '한서연' },

      // I2 Class (47 ~ 66): 7 students
      { num: 47, name: '김태민' },
      { num: 48, name: '이혜원' },
      { num: 49, name: '박준서' },
      { num: 50, name: '최민서' },
      { num: 51, name: '정우진' },
      { num: 52, name: '강나연' },
      { num: 53, name: '윤상우' },

      // I1 Class (67 ~ 85): 7 students
      { num: 67, name: '김승현' },
      { num: 68, name: '이유나' },
      { num: 69, name: '박태양' },
      { num: 70, name: '최서진' },
      { num: 71, name: '정민규' },
      { num: 72, name: '홍길동' },
      { num: 73, name: '한지민' },
    ];

    const students = seedStudents.map(s => {
      const schedule = createDefaultSchedule();
      
      // Add realistic schedule variations
      if (s.num === 1) {
        // Kim Min-soo matching sample image
        schedule.wed.p7 = '없음';
        schedule.thu.p5 = '저녁C';
        schedule.thu.p6 = '없음';
        schedule.thu.dinnerA = '없음';
        schedule.thu.p8 = '없음';
        schedule.fri.p6 = '없음';
        schedule.fri.dinnerA = '없음';
        schedule.fri.dinnerB = '저녁B';
        schedule.sat.p7 = '없음';
        schedule.sat.p8 = '없음';
      } else if (s.num === 2) {
        schedule.tue.p5 = '저녁C';
        schedule.fri.p7 = '없음';
      } else if (s.num === 3) {
        schedule.mon.p8 = '없음';
        schedule.wed.p5 = '저녁C';
      }

      return {
        studentNumber: s.num,
        name: s.name,
        class: getClassByStudentNumber(s.num),
        seatNumber: getSeatNumber(s.num),
        schedule,
        createdAt: new Date().toISOString()
      };
    });

    this.saveStudents(students);

    // Initial Demerits sample data
    const today = new Date().toISOString().slice(0, 10);
    const demerits = [
      {
        id: 'dm_1',
        studentNumber: 3,
        studentName: '박지훈',
        studentClass: 'P2',
        seatNumber: 'P2-03',
        date: today,
        reason: '지각',
        customReason: '',
        points: 3,
        createdAt: today
      },
      {
        id: 'dm_2',
        studentNumber: 3,
        studentName: '박지훈',
        studentClass: 'P2',
        seatNumber: 'P2-03',
        date: today,
        reason: '태블릿',
        customReason: '',
        points: 2,
        createdAt: today
      },
      {
        id: 'dm_3',
        studentNumber: 3,
        studentName: '박지훈',
        studentClass: 'P2',
        seatNumber: 'P2-03',
        date: today,
        reason: '잡담',
        customReason: '',
        points: 2,
        createdAt: today
      },
      {
        id: 'dm_4',
        studentNumber: 1,
        studentName: '김민수',
        studentClass: 'P2',
        seatNumber: 'P2-01',
        date: today,
        reason: '지각',
        customReason: '',
        points: 2,
        createdAt: today
      },
      {
        id: 'dm_5',
        studentNumber: 1,
        studentName: '김민수',
        studentClass: 'P2',
        seatNumber: 'P2-01',
        date: today,
        reason: '태블릿',
        customReason: '',
        points: 1,
        createdAt: today
      },
      {
        id: 'dm_6',
        studentNumber: 1,
        studentName: '김민수',
        studentClass: 'P2',
        seatNumber: 'P2-01',
        date: today,
        reason: '결과',
        customReason: '',
        points: 1,
        createdAt: today
      },
      {
        id: 'dm_7',
        studentNumber: 1,
        studentName: '김민수',
        studentClass: 'P2',
        seatNumber: 'P2-01',
        date: today,
        reason: '기타',
        customReason: '자습 중 수면',
        points: 1,
        createdAt: today
      },
      {
        id: 'dm_8',
        studentNumber: 2,
        studentName: '이서윤',
        studentClass: 'P2',
        seatNumber: 'P2-02',
        date: today,
        reason: '지각',
        customReason: '',
        points: 1,
        createdAt: today
      },
      {
        id: 'dm_9',
        studentNumber: 2,
        studentName: '이서윤',
        studentClass: 'P2',
        seatNumber: 'P2-02',
        date: today,
        reason: '태블릿',
        customReason: '',
        points: 2,
        createdAt: today
      },
      {
        id: 'dm_10',
        studentNumber: 2,
        studentName: '이서윤',
        studentClass: 'P2',
        seatNumber: 'P2-02',
        date: today,
        reason: '잡담',
        customReason: '',
        points: 2,
        createdAt: today
      },
      {
        id: 'dm_11',
        studentNumber: 4,
        studentName: '최유진',
        studentClass: 'P2',
        seatNumber: 'P2-04',
        date: today,
        reason: '태블릿',
        customReason: '',
        points: 2,
        createdAt: today
      },
      {
        id: 'dm_12',
        studentNumber: 4,
        studentName: '최유진',
        studentClass: 'P2',
        seatNumber: 'P2-04',
        date: today,
        reason: '지각',
        customReason: '',
        points: 1,
        createdAt: today
      }
    ];

    this.saveDemerits(demerits);
  }
}

export const store = new Store();
