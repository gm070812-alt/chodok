/**
 * View: Class Attendance Sheet (반별 출석부)
 * 
 * Features:
 * 1. 5 Class tabs: P2, C1, P1, I2, I1
 * 2. 10 Periods (Lunch break excluded) with accurate times
 * 3. Weekly Attendance Integration (출석체크 연동 표기):
 *    - 인정결과: 학생 이름 위에 테두리만 있는 세모(△) 표시 (진한 파란색) + 학생 이름 파란색 (#2563eb).
 *                고정 상단 슬롯 구조로 주차 변경 시 학생 이름 위치가 1픽셀도 흔들리지 않음.
 *    - 인정결석: 학생 이름 취소선 (줄 긋기, <s>이름</s>)
 *    - 미인정결과: 학생 이름 빨간색 (Red)
 *    - 출석: 기본 검정 텍스트
 * 4. Weekly Record Storage & Navigation (주 단위 주차 변경):
 *    - Top controls layout: Week Dropdown on top; horizontally below: [이전 주], [이번 주], [다음 주], [전체 반 출석부 PDF].
 *    - When viewing current week, [이번 주] button stays visible but disabled (faded).
 * 5. PDF Export with exact week records and matching annotations.
 */

import { store } from '../store.js';
import { PERIODS, DAYS, ALL_CLASSES } from '../config.js';
import { PDFGenerator } from '../pdf.js';
import { getEffectiveAttendanceStatus } from './check-attendance.js';

export function formatDateLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfDate(d = new Date()) {
  const date = new Date(d);
  const day = date.getDay(); // 0: Sun, 1: Mon, ..., 6: Sat
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(date.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

export function getWeekDates(mondayDate) {
  const dayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const dates = {};
  for (let i = 0; i < dayKeys.length; i++) {
    const d = new Date(mondayDate);
    d.setDate(mondayDate.getDate() + i);
    dates[dayKeys[i]] = formatDateLocal(d);
  }
  return dates;
}

export function formatWeekLabel(mondayDate) {
  const satDate = new Date(mondayDate);
  satDate.setDate(mondayDate.getDate() + 5);

  const mYear = mondayDate.getFullYear();
  const mMonth = mondayDate.getMonth() + 1;
  const mDay = mondayDate.getDate();

  const sMonth = satDate.getMonth() + 1;
  const sDay = satDate.getDate();

  const pad = (n) => String(n).padStart(2, '0');
  return `${mYear}년 ${mMonth}월 (${pad(mMonth)}/${pad(mDay)} ~ ${pad(sMonth)}/${pad(sDay)})`;
}

function studentIsPresentOnDate(student, period, dayKey) {
  const sched = student.schedule || {};
  const daySchedule = sched[dayKey] || {};
  const val = daySchedule[period.id] !== undefined ? daySchedule[period.id] : (period.defaultVal || '출석');

  if (period.id === 'dinnerA') {
    return val === '출석';
  }
  if (period.id === 'dinnerB') {
    return val === '출석';
  }
  if (period.id === 'p5') {
    return val === '출석';
  }
  return val === '출석';
}

export class AttendanceView {
  constructor(app) {
    this.app = app;
    this.activeClass = 'P2';
    this.selectedMonday = getMondayOfDate(new Date());
  }

  setActiveClass(className) {
    if (ALL_CLASSES.includes(className)) {
      this.activeClass = className;
    }
  }

  render(container) {
    const serviceName = store.getServiceName();
    const allStudents = store.getStudents();
    const classStudents = allStudents.filter(s => s.class === this.activeClass);
    const attendPeriods = PERIODS.filter(p => !p.isBreak); // Exclude lunch break

    const currentMonday = getMondayOfDate(new Date());
    const currentMondayStr = formatDateLocal(currentMonday);
    const selectedMondayStr = formatDateLocal(this.selectedMonday);
    const isCurrentWeek = currentMondayStr === selectedMondayStr;

    const weekDates = getWeekDates(this.selectedMonday);

    // Build week options for dropdown (-6 weeks ~ +3 weeks)
    const weekOptions = [];
    for (let offset = -6; offset <= 3; offset++) {
      const optMon = new Date(currentMonday);
      optMon.setDate(currentMonday.getDate() + (offset * 7));
      const optMonStr = formatDateLocal(optMon);
      const isCur = offset === 0 ? ' [이번 주]' : '';
      const isSelected = optMonStr === selectedMondayStr ? 'selected' : '';
      weekOptions.push(`
        <option value="${optMonStr}" ${isSelected}>
          ${formatWeekLabel(optMon)}${isCur}
        </option>
      `);
    }

    // Class selection tabs
    const tabsHTML = ALL_CLASSES.map(cls => {
      const count = allStudents.filter(s => s.class === cls).length;
      const isActive = cls === this.activeClass;
      return `
        <button class="tab-btn ${isActive ? 'active' : ''}" data-class="${cls}">
          ${cls} <span style="font-size: 11px; opacity: 0.85;">(${count})</span>
        </button>
      `;
    }).join('');

    // Attendance table rows with 출석체크 live annotations
    let tableRowsHTML = '';
    attendPeriods.forEach(period => {
      let dayCellsHTML = '';

      DAYS.forEach(day => {
        const dateStr = weekDates[day.key];
        const dateExcusedAbs = store.getExcusedAbsences(dateStr);
        const dateChecks = store.getAttendanceChecks(dateStr);
        const dateExcusedRes = store.getExcusedResults(dateStr);

        // Filter students present in study room for this period on this weekday
        const presentStudents = classStudents.filter(st =>
          studentIsPresentOnDate(st, period, day.key)
        );

        let namesHTML = '';
        if (presentStudents.length === 0) {
          namesHTML = `<span class="cell-empty-text">-</span>`;
        } else {
          namesHTML = `
            <div class="student-cell-flow">
              ${presentStudents.map(s => {
                const statusObj = getEffectiveAttendanceStatus(dateStr, period.id, s.studentNumber);
                const status = statusObj.status;

                if (status === '인정결석') {
                  return `
                    <span class="student-name-tag attend-excused-abs" title="${s.seatNumber} · 인정결석">
                      <span class="attend-name-text"><s>${s.name}</s></span>
                    </span>
                  `;
                }
                if (status === '미인정결과') {
                  return `
                    <span class="student-name-tag attend-unexcused-res" title="${s.seatNumber} · 미인정결과">
                      <svg class="attend-overlay-svg overlay-x" viewBox="0 0 22 20" width="20" height="18">
                        <line x1="2" y1="2" x2="20" y2="18" stroke="#ff4d4d" stroke-width="2.8" stroke-linecap="round" />
                        <line x1="20" y1="2" x2="2" y2="18" stroke="#ff4d4d" stroke-width="2.8" stroke-linecap="round" />
                      </svg>
                      <span class="attend-name-text">${s.name}</span>
                    </span>
                  `;
                }
                if (status === '인정결과') {
                  return `
                    <span class="student-name-tag attend-excused-res" title="${s.seatNumber} · 인정결과">
                      <svg class="attend-overlay-svg" viewBox="0 0 24 22" width="22" height="20">
                        <polygon points="12,2 22.5,20 1.5,20" fill="none" stroke="#5c8aff" stroke-width="2.5" stroke-linejoin="round" />
                      </svg>
                      <span class="attend-name-text">${s.name}</span>
                    </span>
                  `;
                }
                return `
                  <span class="student-name-tag" title="${s.seatNumber}">
                    <span class="attend-name-text">${s.name}</span>
                  </span>
                `;
              }).join('')}
            </div>
          `;
        }

        dayCellsHTML += `<td>${namesHTML}</td>`;
      });

      tableRowsHTML += `
        <tr>
          <td class="time-header-cell">
            <div class="period-name">${period.name}</div>
            <div class="period-time">${period.time}</div>
          </td>
          ${dayCellsHTML}
        </tr>
      `;
    });

    container.innerHTML = `
      <!-- Top Action & Navigation Row -->
      <div style="display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 16px;">
        <div>
          <h1 class="page-title" style="font-size: 24px; font-weight: 800; color: var(--slate-900);">반별 출석부</h1>
          <p style="color: var(--slate-500); font-size: 13.5px; margin-top: 4px;">
            출석체크의 인정결과(△ 파란색), 미인정결과(✕ 빨간색), 인정결석(취소선)이 주 단위로 자동 반영됩니다.
          </p>
        </div>

        <!-- Week Dropdown (Top) & Action Buttons (Bottom) -->
        <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: 100%;">
          <!-- Row 1: Week Dropdown on top -->
          <select id="attendance-week-select" class="form-select" style="width: 100%; min-width: 290px; padding: 6px 12px; font-size: 13.5px; font-weight: 700;">
            ${weekOptions.join('')}
          </select>

          <!-- Row 2: Horizontal Buttons underneath: 이전 주, 이번 주, 다음 주, 전체 반 출석부 PDF -->
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <button class="btn btn-outline btn-sm" id="btn-prev-week" title="이전 주">
              <i data-lucide="chevron-left"></i> 이전 주
            </button>
            <button 
              class="btn btn-secondary btn-sm" 
              id="btn-current-week" 
              style="font-weight: 700; ${isCurrentWeek ? 'opacity: 0.45; cursor: not-allowed;' : ''}" 
              ${isCurrentWeek ? 'disabled' : ''}
              title="이번 주로 이동"
            >
              이번 주
            </button>
            <button class="btn btn-outline btn-sm" id="btn-next-week" title="다음 주">
              다음 주 <i data-lucide="chevron-right"></i>
            </button>
            <button class="btn btn-primary btn-sm" id="btn-export-all-attendance" style="padding: 7px 14px;">
              <i data-lucide="printer"></i> 전체 반 출석부 PDF
            </button>
          </div>
        </div>
      </div>

      <!-- Class Selection Tabs -->
      <div class="attendance-nav-tabs" id="attendance-class-tabs">
        ${tabsHTML}
      </div>

      <!-- Attendance Sheet Card -->
      <div class="card" style="padding: 20px;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 12px;">
          <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
            <span class="badge badge-${this.activeClass.toLowerCase()}" style="font-size: 14px; padding: 4px 10px;">${this.activeClass}반</span>
            <span style="font-size: 13.5px; font-weight: 600; color: var(--slate-600);">총 ${classStudents.length}명</span>
            <span class="badge badge-seat" style="font-size: 12.5px; font-weight: 700; color: var(--primary-700); background-color: var(--primary-50); border: 1px solid var(--primary-200);">
              ${formatWeekLabel(this.selectedMonday)} ${isCurrentWeek ? '(이번 주)' : ''}
            </span>
          </div>

          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <!-- Attendance Legend Badge for Teachers -->
            <div style="display: flex; align-items: center; gap: 10px; font-size: 12px; background: var(--slate-50); padding: 4px 12px; border-radius: var(--radius-sm); border: 1px solid var(--slate-200);">
              <span style="color: var(--slate-600); font-weight: 600;">표기:</span>
              <span style="color: var(--slate-800); font-weight: 600;">출석</span>
              <span style="color: #0055ff; font-weight: 800;"><span style="color: #6895ff; font-weight: 900;">△</span> 인정결과</span>
              <span style="color: #e60000; font-weight: 800;"><span style="color: #ff7070; font-weight: 900;">✕</span> 미인정결과</span>
              <span style="color: #94a3b8; text-decoration: line-through; text-decoration-color: #ef4444; font-weight: 600;">인정결석</span>
            </div>

            <button class="btn btn-outline btn-sm" id="btn-export-single-class-pdf" data-class="${this.activeClass}">
              <i data-lucide="file-down"></i> ${this.activeClass}반 PDF 출력
            </button>
          </div>
        </div>

        <div class="table-wrapper" style="overflow-x: auto;">
          <table class="attendance-table">
            <thead>
              <tr>
                <th class="col-attend-time">시간</th>
                ${DAYS.map(d => {
                  const dayDate = weekDates[d.key];
                  const mDay = dayDate.slice(5).replace('-', '/');
                  return `<th style="width: 14.5%;">${d.label}요일 <span style="font-size: 11px; font-weight: 500; opacity: 0.85;">(${mDay})</span></th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${tableRowsHTML}
            </tbody>
          </table>
        </div>
      </div>
    `;

    this.bindEvents(container);
    if (window.lucide) {
      window.lucide.createIcons({ root: container });
    }
  }

  bindEvents(container) {
    const tabsContainer = container.querySelector('#attendance-class-tabs');
    const weekSelect = container.querySelector('#attendance-week-select');
    const prevWeekBtn = container.querySelector('#btn-prev-week');
    const nextWeekBtn = container.querySelector('#btn-next-week');
    const curWeekBtn = container.querySelector('#btn-current-week');
    const singleExportBtn = container.querySelector('#btn-export-single-class-pdf');
    const allExportBtn = container.querySelector('#btn-export-all-attendance');

    if (tabsContainer) {
      tabsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.tab-btn');
        if (btn) {
          this.activeClass = btn.dataset.class;
          this.render(container);
        }
      });
    }

    if (weekSelect) {
      weekSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val) {
          this.selectedMonday = new Date(val + 'T00:00:00');
          this.render(container);
        }
      });
    }

    if (prevWeekBtn) {
      prevWeekBtn.addEventListener('click', () => {
        const prev = new Date(this.selectedMonday);
        prev.setDate(prev.getDate() - 7);
        this.selectedMonday = prev;
        this.render(container);
      });
    }

    if (nextWeekBtn) {
      nextWeekBtn.addEventListener('click', () => {
        const next = new Date(this.selectedMonday);
        next.setDate(next.getDate() + 7);
        this.selectedMonday = next;
        this.render(container);
      });
    }

    if (curWeekBtn) {
      curWeekBtn.addEventListener('click', () => {
        if (!curWeekBtn.disabled) {
          this.selectedMonday = getMondayOfDate(new Date());
          this.render(container);
        }
      });
    }

    if (singleExportBtn) {
      singleExportBtn.addEventListener('click', () => {
        PDFGenerator.exportClassAttendance(this.activeClass, this.selectedMonday);
      });
    }

    if (allExportBtn) {
      allExportBtn.addEventListener('click', () => {
        PDFGenerator.exportAllAttendance(this.selectedMonday);
      });
    }
  }
}
