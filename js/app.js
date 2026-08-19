/**
 * Main Application Controller, Router & UI Orchestrator
 */

import { store } from './store.js';
import { DEMERIT_REASONS, getClassByStudentNumber, getSeatNumber } from './config.js';
import { DashboardView } from './views/dashboard.js';
import { StudentRegisterView } from './views/student-register.js';
import { StudentListView } from './views/student-list.js';
import { StudentScheduleView } from './views/student-schedule.js';
import { AttendanceView } from './views/attendance.js';
import { CheckAttendanceView } from './views/check-attendance.js';
import { DemeritsView } from './views/demerits.js';
import { HandoverView } from './views/handover.js';
import { SettingsView } from './views/settings.js';

class App {
  constructor() {
    this.currentRoute = 'dashboard';
    this.routeParams = {};
    
    // View Instances
    this.views = {
      'dashboard': new DashboardView(this),
      'student-register': new StudentRegisterView(this),
      'student-list': new StudentListView(this),
      'student-schedule': new StudentScheduleView(this),
      'attendance': new AttendanceView(this),
      'check-attendance': new CheckAttendanceView(this),
      'handover': new HandoverView(this),
      'demerits': new DemeritsView(this),
      'settings': new SettingsView(this)
    };

    this.init();
  }

  init() {
    this.initServiceNameSync();
    this.initSidebar();
    this.initModals();
    this.initLiveClock();
    const initialRoute = window.location.hash.replace('#', '') || 'dashboard';
    this.navigate(initialRoute);

    // Subscribe to store updates for global reactivity
    store.subscribe('dataReset', () => {
      this.refreshCurrentView();
      this.syncServiceNameUI();
    });

    store.subscribe('serviceNameChange', () => {
      this.syncServiceNameUI();
    });
  }

  // ==========================================
  // Real-time Service Name Synchronization
  // ==========================================
  initServiceNameSync() {
    const input = document.getElementById('service-name-input');
    if (input) {
      input.value = store.getServiceName();
      input.addEventListener('input', (e) => {
        const val = e.target.value;
        store.setServiceName(val);
      });
      input.addEventListener('blur', (e) => {
        if (!e.target.value.trim()) {
          store.setServiceName('썸머스쿨');
          this.syncServiceNameUI();
        }
      });
    }
    this.syncServiceNameUI();
  }

  syncServiceNameUI() {
    const currentName = store.getServiceName();
    const displayName = currentName || '썸머스쿨';
    const input = document.getElementById('service-name-input');
    if (input && document.activeElement !== input && input.value !== currentName) {
      input.value = currentName;
    }

    const logoName = document.getElementById('logo-service-name');
    if (logoName) {
      logoName.textContent = displayName;
    }

    document.querySelectorAll('.dynamic-service-name').forEach(el => {
      el.textContent = displayName;
    });

    document.title = `${displayName} - 학생 및 출석 관리 시스템`;
  }

  // ==========================================
  // Real-time Clock & Active Period Indicator
  // ==========================================
  initLiveClock() {
    const dateEl = document.getElementById('live-header-date');
    const timeEl = document.getElementById('live-header-time');
    const periodTextEl = document.getElementById('live-period-text');
    const periodBadgeEl = document.getElementById('live-period-indicator');
    const clockContainer = document.querySelector('.live-clock-container');

    // Key event boundaries in seconds from midnight (Start & End of all periods)
    const TARGET_EVENT_SECONDS = [
      9 * 3600 + 10 * 60,   // 09:10:00 (1교시 시작)
      10 * 3600 + 20 * 60,  // 10:20:00 (1교시 종료)
      10 * 3600 + 30 * 60,  // 10:30:00 (2교시 시작)
      12 * 3600 + 0 * 60,   // 12:00:00 (2교시 종료 / 점심 시작)
      13 * 3600 + 0 * 60,   // 13:00:00 (3교시 시작)
      14 * 3600 + 20 * 60,  // 14:20:00 (3교시 종료)
      14 * 3600 + 30 * 60,  // 14:30:00 (4교시 시작)
      15 * 3600 + 50 * 60,  // 15:50:00 (4교시 종료)
      16 * 3600 + 0 * 60,   // 16:00:00 (5교시 시작)
      17 * 3600 + 20 * 60,  // 17:20:00 (5교시 종료)
      17 * 3600 + 30 * 60,  // 17:30:00 (6교시 시작)
      18 * 3600 + 0 * 60,   // 18:00:00 (6교시 종료 / 저녁A 시작)
      19 * 3600 + 0 * 60,   // 19:00:00 (저녁B 시작)
      20 * 3600 + 0 * 60,   // 20:00:00 (7교시 시작)
      20 * 3600 + 20 * 60,  // 20:20:00 (7교시 종료)
      20 * 3600 + 30 * 60,  // 20:30:00 (8교시 시작)
      21 * 3600 + 50 * 60   // 21:50:00 (8교시 종료)
    ];

    const updateClock = () => {
      const now = new Date();
      
      // Date formatting: 2026.08.17 (월)
      const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const date = String(now.getDate()).padStart(2, '0');
      const dayName = dayNames[now.getDay()];

      if (dateEl) {
        dateEl.textContent = `${year}.${month}.${date} (${dayName})`;
      }

      // Time formatting: 14:24:14
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const seconds = String(now.getSeconds()).padStart(2, '0');

      if (timeEl) {
        timeEl.textContent = `${hours}:${minutes}:${seconds}`;
      }

      // 10-second alert window check (starts 10s before start or end of every period)
      const curTotalSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const isAlertWindow = TARGET_EVENT_SECONDS.some(evSec => {
        return curTotalSeconds >= (evSec - 10) && curTotalSeconds < evSec;
      });

      if (clockContainer) {
        if (isAlertWindow) {
          clockContainer.classList.add('blinking-alert');
        } else {
          clockContainer.classList.remove('blinking-alert');
        }
      }

      // Active Period Calculation
      if (periodTextEl && periodBadgeEl) {
        const curMinutes = now.getHours() * 60 + now.getMinutes();

        let statusText = '';
        let badgeBg = 'var(--primary-50)';
        let badgeColor = 'var(--primary-700)';
        let borderColor = 'var(--primary-200)';
        let dotColor = 'var(--primary-600)';

        if (curMinutes < 550) { // Before 09:10
          statusText = '일과 시작 전';
          badgeBg = 'var(--slate-100)';
          badgeColor = 'var(--slate-600)';
          borderColor = 'var(--slate-300)';
          dotColor = 'var(--slate-400)';
        } else if (curMinutes >= 550 && curMinutes < 620) { // 09:10 ~ 10:20
          statusText = '1교시 진행 중 (09:10~10:20)';
        } else if (curMinutes >= 620 && curMinutes < 630) { // 10:20 ~ 10:30
          statusText = '1교시 쉬는 시간 (10:20~10:30)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 630 && curMinutes < 720) { // 10:30 ~ 12:00
          statusText = '2교시 진행 중 (10:30~12:00)';
        } else if (curMinutes >= 720 && curMinutes < 780) { // 12:00 ~ 13:00
          statusText = '🍴 점심시간 (12:00~13:00)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 780 && curMinutes < 860) { // 13:00 ~ 14:20
          statusText = '3교시 진행 중 (13:00~14:20)';
        } else if (curMinutes >= 860 && curMinutes < 870) { // 14:20 ~ 14:30
          statusText = '3교시 쉬는 시간 (14:20~14:30)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 870 && curMinutes < 950) { // 14:30 ~ 15:50
          statusText = '4교시 진행 중 (14:30~15:50)';
        } else if (curMinutes >= 950 && curMinutes < 960) { // 15:50 ~ 16:00
          statusText = '4교시 쉬는 시간 (15:50~16:00)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 960 && curMinutes < 1040) { // 16:00 ~ 17:20
          statusText = '5교시 진행 중 (16:00~17:20)';
        } else if (curMinutes >= 1040 && curMinutes < 1050) { // 17:20 ~ 17:30
          statusText = '5교시 쉬는 시간 (17:20~17:30)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 1050 && curMinutes < 1080) { // 17:30 ~ 18:00
          statusText = '6교시 진행 중 (17:30~18:00)';
        } else if (curMinutes >= 1080 && curMinutes < 1140) { // 18:00 ~ 19:00
          statusText = '🍴 저녁A 식사/자습 (18:00~19:00)';
          badgeBg = 'var(--success-50)';
          badgeColor = 'var(--success-700)';
          borderColor = 'var(--success-200)';
          dotColor = 'var(--success-500)';
        } else if (curMinutes >= 1140 && curMinutes < 1200) { // 19:00 ~ 20:00
          statusText = '🍴 저녁B 식사/자습 (19:00~20:00)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 1200 && curMinutes < 1220) { // 20:00 ~ 20:20
          statusText = '7교시 진행 중 (20:00~20:20)';
        } else if (curMinutes >= 1220 && curMinutes < 1230) { // 20:20 ~ 20:30
          statusText = '7교시 쉬는 시간 (20:20~20:30)';
          badgeBg = 'var(--warning-50)';
          badgeColor = 'var(--warning-700)';
          borderColor = 'var(--warning-200)';
          dotColor = 'var(--warning-500)';
        } else if (curMinutes >= 1230 && curMinutes < 1310) { // 20:30 ~ 21:50
          statusText = '8교시 진행 중 (20:30~21:50)';
        } else {
          statusText = '오늘 일과 종료 (야간)';
          badgeBg = 'var(--slate-100)';
          badgeColor = 'var(--slate-600)';
          borderColor = 'var(--slate-300)';
          dotColor = 'var(--slate-400)';
        }

        periodTextEl.textContent = statusText;
        periodBadgeEl.style.backgroundColor = badgeBg;
        periodBadgeEl.style.color = badgeColor;
        periodBadgeEl.style.borderColor = borderColor;
        const dot = periodBadgeEl.querySelector('span:first-child');
        if (dot) dot.style.backgroundColor = dotColor;
      }
    };

    updateClock();
    setInterval(updateClock, 1000);
  }

  // ==========================================
  // Sidebar Navigation & Accordion
  // ==========================================
  initSidebar() {
    // Accordion group toggle
    const studentGroup = document.getElementById('nav-group-student');
    const groupHeader = document.getElementById('nav-group-student-header');

    if (groupHeader && studentGroup) {
      groupHeader.addEventListener('click', () => {
        studentGroup.classList.toggle('open');
      });
    }

    // Direct nav item clicks
    document.querySelectorAll('[data-route]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const route = el.dataset.route;
        this.navigate(route);
      });
    });

    // Support browser back/forward and direct hash changes
    window.addEventListener('hashchange', () => {
      const route = window.location.hash.replace('#', '').split('?')[0] || 'dashboard';
      if (this.currentRoute !== route) {
        this.navigate(route);
      }
    });
  }

  // ==========================================
  // Router
  // ==========================================
  navigate(route, params = {}) {
    if (!this.views[route]) {
      route = 'dashboard';
    }

    this.currentRoute = route;
    this.routeParams = params;

    // Update sidebar active highlights
    document.querySelectorAll('.nav-item, .nav-sub-item').forEach(el => {
      el.classList.remove('active');
    });

    const activeNav = document.querySelector(`[data-route="${route}"]`);
    if (activeNav) {
      activeNav.classList.add('active');
      // If it's a sub-item, ensure group is open
      const parentGroup = activeNav.closest('.nav-group');
      if (parentGroup) {
        parentGroup.classList.add('open');
      }
    }

    // If navigating to schedule with a specific student
    if (route === 'student-schedule' && params.studentNumber) {
      this.views['student-schedule'].setActiveStudent(params.studentNumber);
    }

    // If navigating to student register with a preset student number
    if (route === 'student-register' && params.studentNumber) {
      this.views['student-register'].setInitialStudentNumber(params.studentNumber);
    }

    // If navigating to attendance with a specific class
    if (route === 'attendance' && params.className) {
      this.views['attendance'].setActiveClass(params.className);
    }

    this.renderRoute();
  }

  renderRoute() {
    const mainViewport = document.getElementById('main-viewport');
    if (!mainViewport) return;

    mainViewport.innerHTML = '';
    const viewInstance = this.views[this.currentRoute];
    if (viewInstance) {
      // CheckAttendanceView uses mount() to bind events exactly once
      if (typeof viewInstance.mount === 'function') {
        viewInstance.mount(mainViewport);
      } else if (typeof viewInstance.render === 'function') {
        viewInstance.render(mainViewport);
      }
    }

    this.syncServiceNameUI();

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  refreshCurrentView() {
    this.renderRoute();
  }

  // ==========================================
  // Toast Notifications
  // ==========================================
  showToast(message, type = 'info', duration = 3500) {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
    
    let iconName = 'info';
    if (type === 'success') iconName = 'check-circle';
    else if (type === 'error') iconName = 'alert-circle';

    toast.innerHTML = `
      <i data-lucide="${iconName}"></i>
      <span>${message}</span>
    `;

    container.appendChild(toast);

    if (window.lucide) {
      window.lucide.createIcons({ root: toast });
    }

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(12px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, duration);
  }

  // ==========================================
  // Global Modals System
  // ==========================================
  initModals() {
    const backdrop = document.getElementById('app-modal-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          this.closeModal();
        }
      });
    }
  }

  openModal(title, bodyHTML, footerHTML = '') {
    const backdrop = document.getElementById('app-modal-backdrop');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    const footerEl = document.getElementById('modal-footer');

    if (!backdrop) return;

    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHTML;
    footerEl.innerHTML = footerHTML;

    backdrop.classList.add('active');

    if (window.lucide) {
      window.lucide.createIcons({ root: backdrop });
    }
  }

  closeModal() {
    const backdrop = document.getElementById('app-modal-backdrop');
    if (backdrop) {
      backdrop.classList.remove('active');
    }
  }

  // Edit Student Modal
  editStudentModal(studentNumber) {
    const student = store.getStudent(studentNumber);
    if (!student) return;

    const currentNum = student.studentNumber;

    const bodyHTML = `
      <form id="form-edit-student">
        <div class="form-group">
          <label class="form-label" for="edit-student-number">학생 번호 (1 ~ 85) <span class="required-star">*</span></label>
          <input type="number" id="edit-student-number" class="form-input" value="${currentNum}" min="1" max="85" required />
          <div id="edit-seat-preview" style="font-size: 12.5px; margin-top: 6px; font-weight: 600; color: var(--primary-700);">
            배정 반: ${student.class}반 | 자리번호: ${student.seatNumber}
          </div>
          <div id="edit-seat-warning" style="font-size: 12px; margin-top: 4px; color: var(--danger-600); font-weight: 700; display: none;"></div>
        </div>
        <div class="form-group">
          <label class="form-label" for="edit-student-name">학생 이름 <span class="required-star">*</span></label>
          <input type="text" id="edit-student-name" class="form-input" value="${student.name}" required />
        </div>
      </form>
    `;

    const footerHTML = `
      <button type="button" class="btn btn-secondary" onclick="window.app.closeModal()">취소</button>
      <button type="button" class="btn btn-primary" id="btn-save-edit-student">저장</button>
    `;

    this.openModal(`학생 정보 수정 - ${student.name}`, bodyHTML, footerHTML);

    const form = document.getElementById('form-edit-student');
    const numInput = document.getElementById('edit-student-number');
    const nameInput = document.getElementById('edit-student-name');
    const previewEl = document.getElementById('edit-seat-preview');
    const warningEl = document.getElementById('edit-seat-warning');
    const saveBtn = document.getElementById('btn-save-edit-student');

    const validateNumber = () => {
      const val = parseInt(numInput.value, 10);
      if (isNaN(val) || val < 1 || val > 85) {
        previewEl.innerHTML = `<span style="color:var(--danger-500);">1 ~ 85 사이의 번호를 입력해 주세요.</span>`;
        warningEl.style.display = 'none';
        return false;
      }

      const assignedClass = getClassByStudentNumber(val);
      const seatNo = getSeatNumber(val);
      previewEl.innerHTML = `배정 반: <strong>${assignedClass}반</strong> | 자리번호: <strong>${seatNo}</strong>`;

      if (val !== currentNum) {
        const existing = store.getStudent(val);
        if (existing) {
          warningEl.textContent = `⚠️ 이미 등록된 좌석입니다. (등록 학생: ${existing.name})`;
          warningEl.style.display = 'block';
          return false;
        }
      }

      warningEl.style.display = 'none';
      return true;
    };

    numInput.addEventListener('input', validateNumber);

    const doSave = () => {
      const newNum = parseInt(numInput.value, 10);
      const newName = nameInput.value.trim();

      if (isNaN(newNum) || newNum < 1 || newNum > 85) {
        this.showToast('1 ~ 85 사이의 유효한 학생 번호를 입력해 주세요.', 'danger');
        numInput.focus();
        return;
      }

      if (!newName) {
        this.showToast('학생 이름을 입력해 주세요.', 'danger');
        nameInput.focus();
        return;
      }

      if (newNum !== currentNum) {
        const existing = store.getStudent(newNum);
        if (existing) {
          this.showToast(`이미 선택된 좌석입니다. (${existing.seatNumber} ${existing.name})`, 'danger');
          warningEl.textContent = `⚠️ 이미 등록된 좌석입니다. (등록 학생: ${existing.name})`;
          warningEl.style.display = 'block';
          numInput.focus();
          return;
        }
      }

      try {
        store.updateStudent(currentNum, {
          studentNumber: newNum,
          name: newName
        });
        this.showToast(`학생 정보(${newName})가 수정되었습니다.`, 'success');
        this.closeModal();
        this.refreshCurrentView();
      } catch (err) {
        this.showToast(err.message || '학생 정보 수정 실패', 'danger');
      }
    };

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        doSave();
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener('click', (e) => {
        e.preventDefault();
        doSave();
      });
    }

    // Support pressing Enter inside inputs
    [numInput, nameInput].forEach(inp => {
      if (inp) {
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            doSave();
          }
        });
      }
    });

    setTimeout(() => {
      if (nameInput) {
        nameInput.focus();
        nameInput.select();
      }
    }, 80);
  }

  // Delete Student Modal
  deleteStudentConfirm(studentNumber) {
    const student = store.getStudent(studentNumber);
    if (!student) return;

    const bodyHTML = `
      <div style="padding: 10px 0;">
        <p style="font-size: 14px; color: var(--slate-700); line-height: 1.6;">
          정말로 <strong>${student.seatNumber} ${student.name}</strong> 학생을 삭제하시겠습니까?
        </p>
        <p style="font-size: 13px; color: var(--danger-600); margin-top: 8px;">
          ※ 학생의 시간표 및 모든 벌점 기록도 함께 영구 삭제됩니다.
        </p>
      </div>
    `;

    const footerHTML = `
      <button type="button" class="btn btn-secondary" onclick="window.app.closeModal()">취소</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-delete-student">삭제하기</button>
    `;

    this.openModal(`학생 삭제 확인`, bodyHTML, footerHTML);

    document.getElementById('btn-confirm-delete-student').addEventListener('click', () => {
      store.deleteStudent(studentNumber);
      this.showToast(`학생 [${student.name}]이(가) 삭제되었습니다.`, 'success');
      this.closeModal();
      this.refreshCurrentView();
    });
  }

  // Add Demerit Modal
  openAddDemeritModal() {
    const students = store.getStudents();
    const today = new Date().toISOString().slice(0, 10);

    let studentOptionsHTML = students.map(s => {
      const padNum = String(s.studentNumber).padStart(2, '0');
      return `<option value="${s.studentNumber}">[${s.seatNumber}] ${padNum}번 ${s.name}</option>`;
    }).join('');

    let reasonOptionsHTML = DEMERIT_REASONS.map(r => `<option value="${r}" ${r === '졸음' ? 'selected' : ''}>${r}</option>`).join('');

    const bodyHTML = `
      <form id="form-add-demerit">
        <div class="form-group">
          <label class="form-label" for="dm-student-select">대상 학생 <span class="required-star">*</span></label>
          <select id="dm-student-select" class="form-select" required>
            <option value="">학생을 선택하세요</option>
            ${studentOptionsHTML}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="dm-date">날짜 <span class="required-star">*</span></label>
          <input type="date" id="dm-date" class="form-input" value="${today}" required />
        </div>

        <div class="form-group">
          <label class="form-label" for="dm-reason-select">벌점 사유 <span class="required-star">*</span></label>
          <select id="dm-reason-select" class="form-select" required>
            ${reasonOptionsHTML}
          </select>
        </div>

        <div class="form-group" id="dm-custom-reason-group" style="display: none;">
          <label class="form-label" for="dm-custom-reason">직접 입력 사유 <span class="required-star">*</span></label>
          <input type="text" id="dm-custom-reason" class="form-input" placeholder="사유를 직접 입력하세요" />
        </div>

        <div class="form-group">
          <label class="form-label" for="dm-points">벌점 점수 <span class="required-star">*</span></label>
          <input type="number" id="dm-points" class="form-input" value="1" min="1" max="10" required />
        </div>
      </form>
    `;

    const footerHTML = `
      <button type="button" class="btn btn-secondary" onclick="window.app.closeModal()">취소</button>
      <button type="button" class="btn btn-primary" id="btn-submit-add-demerit">벌점 등록</button>
    `;

    this.openModal(`벌점 등록`, bodyHTML, footerHTML);

    const reasonSelect = document.getElementById('dm-reason-select');
    const customGroup = document.getElementById('dm-custom-reason-group');
    const customInput = document.getElementById('dm-custom-reason');

    reasonSelect.addEventListener('change', () => {
      if (reasonSelect.value === '기타') {
        customGroup.style.display = 'flex';
        customInput.required = true;
      } else {
        customGroup.style.display = 'none';
        customInput.required = false;
      }
    });

    document.getElementById('btn-submit-add-demerit').addEventListener('click', () => {
      const studentNum = document.getElementById('dm-student-select').value;
      const date = document.getElementById('dm-date').value;
      const reason = reasonSelect.value;
      const customReason = customInput.value.trim();
      const points = parseInt(document.getElementById('dm-points').value, 10) || 1;

      if (!studentNum) {
        alert('학생을 선택해 주세요.');
        return;
      }

      if (reason === '기타' && !customReason) {
        alert('기타 사유를 직접 입력해 주세요.');
        return;
      }

      try {
        store.addDemerit({
          studentNumber: studentNum,
          date,
          reason,
          customReason,
          points
        });

        this.showToast('벌점이 등록되었습니다.', 'success');
        this.closeModal();
        this.refreshCurrentView();
      } catch (err) {
        alert(err.message);
      }
    });
  }

  // Edit Demerit Modal
  editDemeritModal(demeritId) {
    const demerits = store.getDemerits();
    const dm = demerits.find(d => d.id === demeritId);
    if (!dm) return;

    let reasonOptionsHTML = DEMERIT_REASONS.map(r => `
      <option value="${r}" ${r === dm.reason ? 'selected' : ''}>${r}</option>
    `).join('');

    const bodyHTML = `
      <form id="form-edit-demerit">
        <div class="form-group">
          <label class="form-label">대상 학생</label>
          <input type="text" class="form-input" value="[${dm.seatNumber}] ${dm.studentNumber}번 ${dm.studentName}" disabled style="background-color: var(--slate-100);" />
        </div>

        <div class="form-group">
          <label class="form-label" for="edit-dm-date">날짜 <span class="required-star">*</span></label>
          <input type="date" id="edit-dm-date" class="form-input" value="${dm.date}" required />
        </div>

        <div class="form-group">
          <label class="form-label" for="edit-dm-reason-select">벌점 사유 <span class="required-star">*</span></label>
          <select id="edit-dm-reason-select" class="form-select" required>
            ${reasonOptionsHTML}
          </select>
        </div>

        <div class="form-group" id="edit-dm-custom-group" style="${dm.reason === '기타' ? 'display: flex;' : 'display: none;'}">
          <label class="form-label" for="edit-dm-custom">직접 입력 사유</label>
          <input type="text" id="edit-dm-custom" class="form-input" value="${dm.customReason || ''}" />
        </div>

        <div class="form-group">
          <label class="form-label" for="edit-dm-points">벌점 점수 <span class="required-star">*</span></label>
          <input type="number" id="edit-dm-points" class="form-input" value="${dm.points || 1}" min="1" max="10" required />
        </div>
      </form>
    `;

    const footerHTML = `
      <button type="button" class="btn btn-secondary" onclick="window.app.closeModal()">취소</button>
      <button type="button" class="btn btn-primary" id="btn-save-edit-demerit">수정 저장</button>
    `;

    this.openModal(`벌점 수정 - ${dm.studentName}`, bodyHTML, footerHTML);

    const reasonSelect = document.getElementById('edit-dm-reason-select');
    const customGroup = document.getElementById('edit-dm-custom-group');
    const customInput = document.getElementById('edit-dm-custom');

    reasonSelect.addEventListener('change', () => {
      if (reasonSelect.value === '기타') {
        customGroup.style.display = 'flex';
      } else {
        customGroup.style.display = 'none';
      }
    });

    document.getElementById('btn-save-edit-demerit').addEventListener('click', () => {
      const date = document.getElementById('edit-dm-date').value;
      const reason = reasonSelect.value;
      const customReason = customInput.value.trim();
      const points = parseInt(document.getElementById('edit-dm-points').value, 10) || 1;

      store.updateDemerit(demeritId, {
        date,
        reason,
        customReason,
        points
      });

      this.showToast('벌점 기록이 수정되었습니다.', 'success');
      this.closeModal();
      this.refreshCurrentView();
    });
  }

  // Delete Demerit Modal
  deleteDemeritConfirm(demeritId) {
    const demerits = store.getDemerits();
    const dm = demerits.find(d => d.id === demeritId);
    if (!dm) return;

    const bodyHTML = `
      <div style="padding: 10px 0;">
        <p style="font-size: 14px; color: var(--slate-700);">
          <strong>${dm.studentName}</strong> 학생의 [${dm.date} / ${dm.reason} / +${dm.points}점] 벌점 기록을 삭제하시겠습니까?
        </p>
      </div>
    `;

    const footerHTML = `
      <button type="button" class="btn btn-secondary" onclick="window.app.closeModal()">취소</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-delete-dm">삭제하기</button>
    `;

    this.openModal(`벌점 기록 삭제`, bodyHTML, footerHTML);

    document.getElementById('btn-confirm-delete-dm').addEventListener('click', () => {
      store.deleteDemerit(demeritId);
      this.showToast('벌점 기록이 삭제되었습니다.', 'success');
      this.closeModal();
      this.refreshCurrentView();
    });
  }
}

// Global initialization (handles both loading and already-loaded readyStates)
function bootstrap() {
  if (!window.app) {
    window.app = new App();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
