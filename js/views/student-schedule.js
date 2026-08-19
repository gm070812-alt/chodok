/**
 * View: Individual Student Schedule Editor (개인 시간표 입력 UI)
 * 
 * Critical Requirements Handled:
 * 1. Mon~Sat 6-day timetable matrix in one single view.
 * 2. Strict Independent Scroll: Left student list scrolls independently; Right schedule matrix stays fixed/independent.
 * 3. Strict Zero-Jitter Layout: Fixed table layout and fixed cell dimensions prevent any screen wobbling on dropdown changes.
 * 4. 5교시 Special 3-Option Dropdown: [출석, 없음, 저녁C] (6교시 및 타 교시와 완전 독립).
 * 5. 저녁A / 저녁B independent handling.
 * 6. Clean vector PDF export button.
 * 7. Regular Fixed Arrival/Departure Schedule Editor (정기 등원·복귀 / 외출·하원 설정 및 배지 표시).
 */

import { store } from '../store.js';
import { PERIODS, DAYS, findStudentByQuery } from '../config.js';
import { PDFGenerator } from '../pdf.js';
import { showUnregisteredStudentPopup } from './student-list.js';
import { resolveFixedTimeEvent, parseTimeToMinutes } from './check-attendance.js';

export class StudentScheduleView {
  constructor(app) {
    this.app = app;
    this.activeStudentNumber = null;
    this.searchQuery = '';
    this.undoStack = [];
    this.redoStack = [];
    this._keydownHandler = this.handleKeyDown.bind(this);
  }

  handleKeyDown(e) {
    if (this.app.currentRoute !== 'student-schedule') return;
    const isZ = e.key.toLowerCase() === 'z';
    const isY = e.key.toLowerCase() === 'y';
    const hasMod = e.ctrlKey || e.metaKey;

    if (!hasMod) return;

    const activeTag = document.activeElement?.tagName?.toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea') {
      return; // Allow native undo/redo inside text inputs
    }

    if ((hasMod && e.shiftKey && isZ) || (hasMod && !e.shiftKey && isY)) {
      e.preventDefault();
      this.redo();
    } else if (hasMod && !e.shiftKey && isZ) {
      e.preventDefault();
      this.undo();
    }
  }

  _refreshMatrix() {
    const matrixPane = document.getElementById('sched-matrix-pane');
    if (matrixPane && this.activeStudentNumber) {
      const student = store.getStudent(this.activeStudentNumber);
      matrixPane.innerHTML = student ? this.renderTimetableMatrixHTML(student) : this.renderEmptyStateHTML();
      if (window.lucide) window.lucide.createIcons({ root: matrixPane });
    }
  }

  undo() {
    if (!this.undoStack || this.undoStack.length === 0) {
      this.app.showToast('되돌릴 작업이 없습니다.', 'info');
      return;
    }

    const action = this.undoStack.pop();
    this.redoStack.push(action);

    if (action.type === 'scheduleChange') {
      store.updateStudentSchedule(action.studentNum, action.day, action.periodId, action.prevVal);
      const st = store.getStudent(action.studentNum);
      const nameStr = st ? `${String(action.studentNum).padStart(2, '0')} ${st.name}` : `${action.studentNum}번`;
      this.app.showToast(`[되돌리기] ${nameStr} 학생 시간표를 이전('${action.prevVal}')으로 복구했습니다.`, 'info');
      this._refreshMatrix();
    } else if (action.type === 'addFixedEvent') {
      if (Array.isArray(action.addedEvents)) {
        action.addedEvents.forEach(item => {
          store.removeStudentFixedTimeEvent(action.studentNum, item.day, item.eventId);
        });
      }
      this.app.showToast(`[되돌리기] 추가된 정기 시각 설정을 취소했습니다.`, 'info');
      this._refreshMatrix();
    } else if (action.type === 'removeFixedEvent') {
      if (action.event) {
        store.addStudentFixedTimeEvent(action.studentNum, action.day, action.event.type, action.event.time);
      }
      this.app.showToast(`[되돌리기] 삭제된 정기 시각 설정을 복구했습니다.`, 'info');
      this._refreshMatrix();
    }
  }

  redo() {
    if (!this.redoStack || this.redoStack.length === 0) {
      this.app.showToast('다시 실행할 작업이 없습니다.', 'info');
      return;
    }

    const action = this.redoStack.pop();
    this.undoStack.push(action);

    if (action.type === 'scheduleChange') {
      store.updateStudentSchedule(action.studentNum, action.day, action.periodId, action.nextVal);
      const st = store.getStudent(action.studentNum);
      const nameStr = st ? `${String(action.studentNum).padStart(2, '0')} ${st.name}` : `${action.studentNum}번`;
      this.app.showToast(`[다시 실행] ${nameStr} 학생 시간표를 '${action.nextVal}'(으)로 다시 적용했습니다.`, 'info');
      this._refreshMatrix();
    } else if (action.type === 'addFixedEvent') {
      if (Array.isArray(action.addedEvents)) {
        action.addedEvents.forEach(item => {
          store.addStudentFixedTimeEvent(action.studentNum, item.day, item.type, item.time);
        });
      }
      this.app.showToast(`[다시 실행] 정기 시각 설정을 다시 추가했습니다.`, 'info');
      this._refreshMatrix();
    } else if (action.type === 'removeFixedEvent') {
      if (action.event) {
        store.removeStudentFixedTimeEvent(action.studentNum, action.day, action.event.id);
      }
      this.app.showToast(`[다시 실행] 정기 시각 설정을 다시 삭제했습니다.`, 'info');
      this._refreshMatrix();
    }
  }

  setActiveStudent(studentNumber) {
    this.activeStudentNumber = parseInt(studentNumber, 10);
  }

  render(container) {
    window.removeEventListener('keydown', this._keydownHandler);
    window.addEventListener('keydown', this._keydownHandler);

    const students = store.getStudents();
    
    if (!this.activeStudentNumber || !store.getStudent(this.activeStudentNumber)) {
      this.activeStudentNumber = students.length > 0 ? students[0].studentNumber : null;
    }

    const currentStudent = this.activeStudentNumber ? store.getStudent(this.activeStudentNumber) : null;
    const filteredStudents = this.getFilteredStudents(students);

    container.innerHTML = `
      <div class="split-layout-container">
        <div class="split-left-pane">
          <div class="pane-search-header">
            <div class="search-box">
              <i data-lucide="search"></i>
              <input type="text" id="sched-search-input" class="search-input" placeholder="이름 또는 번호 검색" value="${this.searchQuery}" />
            </div>
          </div>
          <div class="student-scroll-list" id="sched-student-list">
            ${this.renderStudentListHTML(filteredStudents)}
          </div>
        </div>
        <div class="split-right-pane" id="sched-matrix-pane">
          ${currentStudent ? this.renderTimetableMatrixHTML(currentStudent) : this.renderEmptyStateHTML()}
        </div>
      </div>
    `;

    this.bindEvents(container);
    if (window.lucide) window.lucide.createIcons({ root: container });
  }

  getFilteredStudents(students) {
    if (!this.searchQuery.trim()) return students;
    const q = this.searchQuery.trim().toLowerCase();
    const isNumOnly = /^\d+$/.test(q);

    return students.filter(s => {
      const padNum = String(s.studentNumber).padStart(2, '0');
      const numStr = String(s.studentNumber);

      if (isNumOnly) {
        const seatSuffix = s.seatNumber ? s.seatNumber.split('-')[1] : '';
        return numStr.includes(q) || padNum.includes(q) || (seatSuffix && seatSuffix.includes(q)) || s.name.toLowerCase().includes(q);
      } else {
        return s.name.toLowerCase().includes(q) || numStr.includes(q) || padNum.includes(q) || (s.seatNumber && s.seatNumber.toLowerCase().includes(q)) || (s.className && s.className.toLowerCase().includes(q));
      }
    }).sort((a, b) => {
      if (isNumOnly) {
        const exactNum = parseInt(q, 10);
        if (a.studentNumber === exactNum && b.studentNumber !== exactNum) return -1;
        if (b.studentNumber === exactNum && a.studentNumber !== exactNum) return 1;
      }
      return a.studentNumber - b.studentNumber;
    });
  }

  renderStudentListHTML(students) {
    if (students.length === 0) {
      const q = (this.searchQuery || '').trim();
      const numOnly = q.replace(/[^0-9]/g, '');
      const parsedNum = parseInt(numOnly, 10);
      const isUnregisteredNum = !isNaN(parsedNum) && parsedNum >= 1 && parsedNum <= 85;

      if (isUnregisteredNum) {
        return `
          <div style="padding: 20px 12px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background-color: #ffffff; border-radius: var(--radius-md); border: 1px dashed var(--slate-300); margin: 8px;">
            <div style="font-size: 13px; font-weight: 700; color: var(--slate-700);">
              <span style="color: var(--primary-600);">${parsedNum}번</span> 학생 미등록
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick="window.app.navigate('student-register', { studentNumber: ${parsedNum} })" style="width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 4px; font-weight: 700; font-size: 12px; padding: 6px 10px; cursor: pointer;">
              <i data-lucide="user-plus" style="width: 14px; height: 14px;"></i> ${parsedNum}번 바로 등록
            </button>
          </div>
        `;
      }

      return `<div class="cell-empty-text" style="padding: 20px;">등록된 학생이 없습니다.</div>`;
    }

    return students.map(s => {
      const isSelected = s.studentNumber === this.activeStudentNumber;
      const padNum = String(s.studentNumber).padStart(2, '0');

      return `
        <div class="student-list-item ${isSelected ? 'selected' : ''}" data-student-num="${s.studentNumber}">
          <div class="student-list-info">
            <div class="student-list-name">${s.name}</div>
            <div class="student-list-meta">${padNum} · ${s.class} · ${s.seatNumber}</div>
          </div>
          <i data-lucide="chevron-right" class="student-list-arrow"></i>
        </div>
      `;
    }).join('');
  }

  renderFixedEventsTagsHTML(student) {
    const eventsMap = student.fixedTimeEvents || {};
    const tags = [];
    const seenTagKeys = new Set();

    DAYS.forEach(d => {
      const list = eventsMap[d.key] || [];
      list.forEach(evt => {
        const resolved = resolveFixedTimeEvent(student, d.key, evt);
        if (!resolved) return;
        const tagKey = `${d.key}__${evt.type}__${evt.time}`;
        if (seenTagKeys.has(tagKey)) return;
        seenTagKeys.add(tagKey);

        tags.push(`
          <span class="fixed-event-tag" style="display: inline-flex; align-items: center; gap: 4px; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 5px; padding: 2px 6px; font-size: 11.5px; font-weight: 600; color: #1e293b; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
            <span style="color: var(--primary-600); font-weight: 700;">[${d.label.replace('요일', '')}]</span>
            <span>${resolved.badgeText}</span>
            <button type="button" class="btn-remove-fixed-event" data-student="${student.studentNumber}" data-day="${d.key}" data-id="${evt.id}" style="background: none; border: none; cursor: pointer; padding: 0; display: inline-flex; color: #94a3b8; margin-left: 2px;" title="삭제">
              <i data-lucide="x" style="width: 12px; height: 12px;"></i>
            </button>
          </span>
        `);
      });
    });

    if (tags.length === 0) {
      return `
        <div class="fixed-events-tags-row" style="min-height: 24px; margin-top: 6px; display: flex; align-items: center; gap: 6px;">
          <span style="font-size: 11.5px; font-weight: 700; color: var(--slate-400);">등록:</span>
          <span style="color: var(--slate-400); font-size: 11.5px;">등록된 정기 등/하원 일정이 없습니다.</span>
        </div>
      `;
    }

    return `
      <div class="fixed-events-tags-row" style="min-height: 24px; margin-top: 6px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
        <span style="font-size: 11.5px; font-weight: 700; color: var(--slate-500);">등록:</span>
        ${tags.join('')}
      </div>
    `;
  }

  getTodayDayKey() {
    const dayIndex = new Date().getDay(); // 0: 일, 1: 월, 2: 화, 3: 수, 4: 목, 5: 금, 6: 토
    const map = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    return map[dayIndex] || 'mon';
  }

  renderTimetableMatrixHTML(student) {
    const padNum = String(student.studentNumber).padStart(2, '0');
    const todayKey = this.getTodayDayKey();
    let rowsHTML = '';

    PERIODS.forEach(period => {
      if (period.isBreak) {
        rowsHTML += `
          <tr class="break-row">
            <td colspan="7" style="text-align: center;">🍱 점심시간 (12:00 ~ 13:00)</td>
          </tr>
        `;
      } else {
        let cellsHTML = '';
        DAYS.forEach(day => {
          const currentVal = (student.schedule && student.schedule[day.key] && student.schedule[day.key][period.id]) || period.defaultVal || '출석';
          const dayEvents = (student.fixedTimeEvents && student.fixedTimeEvents[day.key]) || [];
          const matchedBadges = [];
          const seenBadgeKeys = new Set();
          dayEvents.forEach(evt => {
            const resolved = resolveFixedTimeEvent(student, day.key, evt);
            if (resolved && resolved.periodId === period.id) {
              const bKey = `${resolved.type}__${resolved.time}`;
              if (!seenBadgeKeys.has(bKey)) {
                seenBadgeKeys.add(bKey);
                matchedBadges.push(resolved);
              }
            }
          });

          let displayVal = currentVal;
          let isFixed = false;
          let fixedBadgeText = '';

          if (matchedBadges.length > 0) {
            isFixed = true;
            fixedBadgeText = matchedBadges.map(b => b.badgeText).join(', ');
            displayVal = fixedBadgeText;
          }

          const isToday = day.key === todayKey;

          cellsHTML += `
            <td class="${isToday ? 'is-today-col' : ''}">
              <div class="schedule-block-wrapper">
                <button 
                  type="button" 
                  class="schedule-block-btn ${isFixed ? 'is-fixed-schedule' : ''}" 
                  data-student="${student.studentNumber}" 
                  data-day="${day.key}" 
                  data-period="${period.id}" 
                  data-val="${currentVal}"
                  data-fixed="${isFixed}"
                  title="클릭하여 상태 변경 (정기 시각: ${fixedBadgeText || '없음'})"
                >
                  ${displayVal}
                </button>
              </div>
            </td>
          `;
        });

        rowsHTML += `
          <tr>
            <td style="text-align: center; background-color: var(--slate-50);">
              <div class="period-name">${period.name}</div>
              <div class="period-time">${period.time}</div>
            </td>
            ${cellsHTML}
          </tr>
        `;
      }
    });

    return `
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 12px;">
        <div>
          <div style="font-size: 13px; color: var(--slate-500);">월요일부터 토요일까지 모든 일정을 설정하세요.</div>
        </div>
        <button class="btn btn-outline btn-sm" id="btn-export-student-pdf" data-student-num="${student.studentNumber}">
          <i data-lucide="file-down"></i> 시간표 PDF 출력
        </button>
      </div>

      <!-- Top Row: Left (Student Meta Card) & Right (Regular Arrival/Departure Settings) -->
      <div class="student-schedule-header-card" style="display: flex; align-items: stretch; justify-content: space-between; gap: 14px; margin-bottom: 16px; flex-wrap: wrap;">
        
        <!-- Left: Student Meta Group Card -->
        <div class="student-badge-header" style="min-height: 86px; box-sizing: border-box; margin-bottom: 0; padding: 10px 18px; background-color: #ffffff; border: 1px solid var(--slate-200); border-radius: var(--radius-md); box-shadow: 0 1px 2px rgba(0,0,0,0.03); display: flex; align-items: center;">
          <div class="student-meta-group" style="gap: 16px;">
            <div class="student-meta-item"><span class="student-meta-label">번호</span><span class="student-meta-value font-mono">${padNum}</span></div>
            <div class="student-meta-item"><span class="student-meta-label">이름</span><span class="student-meta-value">${student.name}</span></div>
            <div class="student-meta-item"><span class="student-meta-label">반</span><span class="student-meta-value"><span class="badge badge-${student.class.toLowerCase()}">${student.class}</span></span></div>
            <div class="student-meta-item"><span class="student-meta-label">자리번호</span><span class="student-meta-value font-mono">${student.seatNumber}</span></div>
          </div>
        </div>

        <!-- Right: Regular Arrival/Departure Schedule Card -->
        <div class="fixed-event-control-bar" style="min-height: 86px; box-sizing: border-box; background-color: var(--slate-50); border: 1px solid var(--slate-200); border-radius: var(--radius-md); padding: 8px 14px; display: flex; flex-direction: column; justify-content: center;">
          <div style="font-size: 12.5px; font-weight: 700; color: var(--slate-800); display: flex; align-items: center; gap: 5px; margin-bottom: 5px;">
            <i data-lucide="clock" style="width: 14px; height: 14px; color: var(--primary-600);"></i>
            정기 등/하원 시각 설정
          </div>

          <form id="form-add-fixed-event" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <select id="fixed-event-day" class="form-select form-select-sm" style="width: 76px; font-weight: 600;">
              <option value="mon">월</option>
              <option value="tue">화</option>
              <option value="wed">수</option>
              <option value="thu">목</option>
              <option value="fri">금</option>
              <option value="sat">토</option>
              <option value="all_week">평일(월~금)</option>
              <option value="all">전체(월~토)</option>
            </select>

            <select id="fixed-event-type" class="form-select form-select-sm" style="width: 72px; font-weight: 600;">
              <option value="arrival">등원</option>
              <option value="departure">하원</option>
            </select>

            <input 
              type="text" 
              id="fixed-event-time" 
              class="form-input form-input-sm" 
              placeholder="시각 (예: 17:00, 1410)" 
              style="width: 140px; font-family: var(--font-mono);" 
              required 
            />

            <button type="submit" class="btn btn-sm btn-primary" style="font-weight: 700; padding: 4px 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
              <i data-lucide="plus" style="width: 13px; height: 13px;"></i> 추가
            </button>
          </form>

          ${this.renderFixedEventsTagsHTML(student)}
        </div>

      </div>

      <div style="border: 1px solid var(--slate-200); border-radius: var(--radius-md); overflow: hidden;">
        <table class="timetable-table">
          <thead>
            <tr>
              <th class="col-time">교시 / 시간</th>
              ${DAYS.map(d => {
                const isToday = d.key === todayKey;
                return `<th style="width: 14.5%;" class="${isToday ? 'is-today-col' : ''}">${d.label}${isToday ? ' <span class="today-tag">(오늘)</span>' : ''}</th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>${rowsHTML}</tbody>
        </table>
      </div>
    `;
  }

  bindEvents(container) {
    if (this._currentContainer && this._submitHandler) {
      this._currentContainer.removeEventListener('submit', this._submitHandler);
    }
    this._currentContainer = container;

    const searchInput = container.querySelector('#sched-search-input');
    const studentList = container.querySelector('#sched-student-list');
    const matrixPane = container.querySelector('#sched-matrix-pane');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        studentList.innerHTML = this.renderStudentListHTML(this.getFilteredStudents(store.getStudents()));
        if (window.lucide) window.lucide.createIcons({ root: studentList });

        // Remove any open popup on typing
        const existing = searchInput.closest('.search-box')?.querySelector('.search-suggest-popup');
        if (existing) existing.remove();
      });

      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const query = (this.searchQuery || searchInput.value || '').trim();
          if (!query) return;

          const all = store.getStudents();
          const isNum = /^\d+$/.test(query);
          const numVal = isNum ? parseInt(query, 10) : null;

          if (isNum && numVal !== null) {
            // 1. Check exact student number match
            const exactStudent = all.find(s => parseInt(s.studentNumber, 10) === numVal);
            if (exactStudent) {
              this.activeStudentNumber = exactStudent.studentNumber;
              this._refreshMatrix();
              studentList.querySelectorAll('.student-list-item').forEach(el => el.classList.toggle('selected', parseInt(el.dataset.studentNum, 10) === exactStudent.studentNumber));
              return;
            }

            // 2. Unregistered number:
            if (numVal >= 1 && numVal <= 85) {
              const filtered = this.getFilteredStudents(all);
              if (filtered.length === 0) {
                // No partial collision (e.g. 39 where no other students match): directly navigate
                this.app.navigate('student-register', { studentNumber: numVal });
                return;
              }

              // Partial collision exists (e.g. 6 when 16, 26 exist): show confirmation popup
              const searchBox = searchInput.closest('.search-box') || searchInput.parentElement;
              if (searchBox) {
                showUnregisteredStudentPopup(searchBox, numVal, () => {
                  this.app.navigate('student-register', { studentNumber: numVal });
                });
              }
              return;
            }
          }

          // 3. Name or non-numeric query
          const matched = findStudentByQuery(query, all);
          if (matched) {
            this.activeStudentNumber = matched.studentNumber;
            this._refreshMatrix();
            studentList.querySelectorAll('.student-list-item').forEach(el => el.classList.toggle('selected', parseInt(el.dataset.studentNum, 10) === matched.studentNumber));
          }
        }
      });
    }

    if (studentList) {
      studentList.addEventListener('click', (e) => {
        const item = e.target.closest('.student-list-item');
        if (item) {
          this.activeStudentNumber = parseInt(item.dataset.studentNum, 10);
          this._refreshMatrix();
          studentList.querySelectorAll('.student-list-item').forEach(el => el.classList.toggle('selected', parseInt(el.dataset.studentNum, 10) === this.activeStudentNumber));
        }
      });
    }

    this._submitHandler = (e) => {
      const fixedForm = e.target.closest('#form-add-fixed-event');
      if (!fixedForm) return;

      e.preventDefault();
      const student = store.getStudent(this.activeStudentNumber);
      if (!student) return;

      const dayEl = fixedForm.querySelector('#fixed-event-day');
      const typeEl = fixedForm.querySelector('#fixed-event-type');
      const timeEl = fixedForm.querySelector('#fixed-event-time');
      if (!dayEl || !typeEl || !timeEl) return;

      const dayVal = dayEl.value;
      const typeVal = typeEl.value;
      const rawTime = timeEl.value.trim();
      const timeMin = parseTimeToMinutes(rawTime);
      if (timeMin === null) {
        this.app.showToast('올바른 시각을 입력해 주세요. (예: 17:10, 1410)', 'warning');
        return;
      }

      const h = Math.floor(timeMin / 60);
      const m = timeMin % 60;
      const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const daysToApply = dayVal === 'all_week' ? ['mon', 'tue', 'wed', 'thu', 'fri'] : (dayVal === 'all' ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] : [dayVal]);
      
      const addedEvents = [];
      daysToApply.forEach(dKey => {
        const newEvt = store.addStudentFixedTimeEvent(this.activeStudentNumber, dKey, typeVal, formattedTime);
        if (newEvt) addedEvents.push({ day: dKey, eventId: newEvt.id, type: typeVal, time: formattedTime });
      });

      this.undoStack.push({ type: 'addFixedEvent', studentNum: this.activeStudentNumber, addedEvents });
      this.redoStack = [];
      this.app.showToast(`정기 시각(${formattedTime} ${typeVal === 'arrival' ? '등원' : '하원'})이 등록되었습니다.`, 'success');
      this._refreshMatrix();
    };

    container.addEventListener('submit', this._submitHandler);

    if (matrixPane) {
      matrixPane.addEventListener('click', (e) => {
        const removeBtn = e.target.closest('.btn-remove-fixed-event');
        if (removeBtn) {
          const sNum = parseInt(removeBtn.dataset.student, 10);
          const day = removeBtn.dataset.day;
          const eventId = removeBtn.dataset.id;
          const student = store.getStudent(sNum);
          const existingEvt = (student?.fixedTimeEvents?.[day] || []).find(ev => ev.id === eventId);
          store.removeStudentFixedTimeEvent(sNum, day, eventId);
          this.undoStack.push({ type: 'removeFixedEvent', studentNum: sNum, day, event: existingEvt });
          this.redoStack = [];
          this._refreshMatrix();
          return;
        }

        const blockBtn = e.target.closest('.schedule-block-btn');
        if (blockBtn) {
          const studentNum = parseInt(blockBtn.dataset.student, 10);
          const day = blockBtn.dataset.day;
          const periodId = blockBtn.dataset.period;
          const currentVal = blockBtn.dataset.val || '출석';
          const nextVal = getNextScheduleStatus(periodId, currentVal);

          this.undoStack.push({ type: 'scheduleChange', studentNum, day, periodId, prevVal: currentVal, nextVal });
          this.redoStack = [];
          store.updateStudentSchedule(studentNum, day, periodId, nextVal);
          this._refreshMatrix();
          return;
        }

        const pdfBtn = e.target.closest('#btn-export-student-pdf');
        if (pdfBtn) {
          const studentNum = parseInt(pdfBtn.dataset.studentNum, 10);
          PDFGenerator.exportStudentSchedule(studentNum);
        }
      });
    }
  }

  renderEmptyStateHTML() {
    return `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; min-height: 400px; color: var(--slate-400);">
        <i data-lucide="user-x" style="width: 48px; height: 48px; margin-bottom: 12px; stroke-width: 1.5;"></i>
        <div style="font-size: 15px; font-weight: 600; color: var(--slate-600);">선택된 학생이 없습니다.</div>
        <div style="font-size: 13px; margin-top: 4px;">왼쪽 목록에서 학생을 선택하여 시간표를 확인하거나 수정하세요.</div>
      </div>
    `;
  }
}

/**
 * Computes next status in cycle: 출석 -> 없음 -> 저녁 -> 출석
 * @param {string} periodId 
 * @param {string} currentVal 
 * @returns {string}
 */
export function getNextScheduleStatus(periodId, currentVal) {
  if (periodId === 'p5') {
    const cycle = ['출석', '없음', '저녁C'];
    const idx = cycle.indexOf(currentVal);
    return idx === -1 ? '출석' : cycle[(idx + 1) % cycle.length];
  }
  if (periodId === 'dinnerA') {
    const cycle = ['출석', '없음', '저녁A'];
    const idx = cycle.indexOf(currentVal);
    return idx === -1 ? '출석' : cycle[(idx + 1) % cycle.length];
  }
  if (periodId === 'dinnerB') {
    const cycle = ['출석', '없음', '저녁B'];
    const idx = cycle.indexOf(currentVal);
    return idx === -1 ? '출석' : cycle[(idx + 1) % cycle.length];
  }
  // Normal periods (1~4교시, 6교시, 7~8교시)
  const cycle = ['출석', '없음'];
  const idx = cycle.indexOf(currentVal);
  return idx === -1 ? '출석' : cycle[(idx + 1) % cycle.length];
}
