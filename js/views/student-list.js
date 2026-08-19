/**
 * View: Student List (학생 목록)
 * Features:
 * - Table: 번호, 이름, 반, 자리번호, 관리 (시간표 / 수정 / 삭제)
 * - Real-time search by Name or Student Number
 * - "+ 학생 등록" button
 * - Edit modal dialog & Delete confirmation
 */

import { store } from '../store.js';
import { findStudentByQuery } from '../config.js';

export class StudentListView {
  constructor(app) {
    this.app = app;
    this.searchQuery = '';
  }

  render(container) {
    const students = store.getStudents();
    const filtered = this.getFilteredStudents(students);

    container.innerHTML = `
      <div style="display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 24px; flex-wrap: wrap; gap: 16px;">
        <div>
          <h1 class="page-title" style="font-size: 24px; font-weight: 800; color: var(--slate-900);">학생 목록</h1>
          <p style="color: var(--slate-500); font-size: 14px; margin-top: 4px;">
            등록된 학생을 검색하고 관리할 수 있습니다.
          </p>
        </div>
        <button class="btn btn-primary" onclick="window.app.navigate('student-register')">
          <i data-lucide="plus"></i> 학생 등록
        </button>
      </div>

      <div class="card" style="padding: 16px 20px 20px; margin-bottom: 20px;">
        <div style="margin-bottom: 16px; max-width: 480px;">
          <div class="search-box">
            <i data-lucide="search"></i>
            <input 
              type="text" 
              id="student-search-input" 
              class="search-input" 
              placeholder="이름 또는 번호로 검색" 
              value="${this.searchQuery}"
            />
          </div>
        </div>

        <div class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 80px; text-align: center;">번호</th>
                <th style="width: 180px;">이름</th>
                <th style="width: 100px; text-align: center;">반</th>
                <th style="width: 140px; text-align: center;">자리번호</th>
                <th style="width: 180px; text-align: center;">관리</th>
              </tr>
            </thead>
            <tbody id="student-table-body">
              ${this.renderRowsHTML(filtered)}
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

  getFilteredStudents(students) {
    if (!this.searchQuery.trim()) return students;
    const q = this.searchQuery.trim().toLowerCase();
    const isNumOnly = /^\d+$/.test(q);

    return students.filter(s => {
      const padNum = String(s.studentNumber).padStart(2, '0');
      const numStr = String(s.studentNumber);

      if (isNumOnly) {
        // When searching purely by number (e.g. "2" or "02")
        // Match: student number contains "2" (e.g. 2, 12, 20...), or name has "2",
        // or seat suffix (e.g. "-02") matches.
        // DO NOT match class prefix (like "P2" or "I2") so class P2 doesn't pollute student number searches!
        const seatSuffix = s.seatNumber ? s.seatNumber.split('-')[1] : '';
        return numStr.includes(q) ||
               padNum.includes(q) ||
               (seatSuffix && seatSuffix.includes(q)) ||
               s.name.toLowerCase().includes(q);
      } else {
        // When searching by text/alphabet (e.g. "김", "P2", "I1-03")
        return s.name.toLowerCase().includes(q) ||
               numStr.includes(q) ||
               padNum.includes(q) ||
               (s.seatNumber && s.seatNumber.toLowerCase().includes(q)) ||
               (s.className && s.className.toLowerCase().includes(q));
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

  renderRowsHTML(students) {
    if (students.length === 0) {
      const q = (this.searchQuery || '').trim();
      const numOnly = q.replace(/[^0-9]/g, '');
      const parsedNum = parseInt(numOnly, 10);
      const isUnregisteredNum = !isNaN(parsedNum) && parsedNum >= 1 && parsedNum <= 85;

      if (isUnregisteredNum) {
        return `
          <tr>
            <td colspan="5" style="text-align: center; padding: 40px 20px;">
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;">
                <div style="font-size: 15px; font-weight: 700; color: var(--slate-700);">
                  <span style="color: var(--primary-600);">${parsedNum}번</span> 학생은 아직 등록되지 않았습니다.
                </div>
                <button type="button" class="btn btn-primary" onclick="window.app.navigate('student-register', { studentNumber: ${parsedNum} })" style="display: inline-flex; align-items: center; gap: 6px; padding: 9px 20px; font-weight: 700; cursor: pointer;">
                  <i data-lucide="user-plus" style="width: 16px; height: 16px;"></i> ${parsedNum}번 신규 학생 등록하기
                </button>
              </div>
            </td>
          </tr>
        `;
      }

      return `
        <tr>
          <td colspan="5" style="text-align: center; padding: 32px; color: var(--slate-400);">
            검색 결과 또는 등록된 학생이 없습니다.
          </td>
        </tr>
      `;
    }

    return students.map(s => {
      const padNum = String(s.studentNumber).padStart(2, '0');
      const badgeCls = `badge-${s.class.toLowerCase()}`;

      return `
        <tr data-num="${s.studentNumber}">
          <td style="text-align: center; font-family: var(--font-mono); font-weight: 700; color: var(--slate-700);">
            ${padNum}
          </td>
          <td style="font-weight: 700; color: var(--slate-900); white-space: nowrap;">
            ${s.name}
          </td>
          <td style="text-align: center;">
            <span class="badge ${badgeCls}">${s.class}</span>
          </td>
          <td style="text-align: center;">
            <span class="badge badge-seat">${s.seatNumber}</span>
          </td>
          <td style="text-align: center;">
            <div class="action-links" style="justify-content: center;">
              <a class="action-link" onclick="window.app.navigate('student-schedule', { studentNumber: ${s.studentNumber} })">
                시간표
              </a>
              <a class="action-link edit" onclick="window.app.editStudentModal(${s.studentNumber})">
                수정
              </a>
              <a class="action-link delete" onclick="window.app.deleteStudentConfirm(${s.studentNumber})">
                삭제
              </a>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  bindEvents(container) {
    const searchInput = container.querySelector('#student-search-input');
    const searchBox = searchInput ? searchInput.closest('.search-box') : null;
    const tbody = container.querySelector('#student-table-body');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        const all = store.getStudents();
        const filtered = this.getFilteredStudents(all);
        tbody.innerHTML = this.renderRowsHTML(filtered);
        if (window.lucide) window.lucide.createIcons({ root: tbody });

        // Remove any open popup on typing
        const existing = searchBox ? searchBox.querySelector('.search-suggest-popup') : null;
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
              this.app.navigate('student-schedule', { studentNumber: exactStudent.studentNumber });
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
            this.app.navigate('student-schedule', { studentNumber: matched.studentNumber });
            return;
          }
        }
      });
    }
  }
}

/**
 * Shows small interactive popup below search box: "신규 학생을 추가하시겠습니까?"
 * - Pressing Enter or clicking 확인 triggers onConfirm()
 * - Pressing Escape, clicking 취소, or clicking outside closes popup
 */
export function showUnregisteredStudentPopup(searchBox, studentNumber, onConfirm) {
  const existing = searchBox.querySelector('.search-suggest-popup');
  if (existing) existing.remove();

  const popup = document.createElement('div');
  popup.className = 'search-suggest-popup';
  const numPrefix = studentNumber ? `<strong>${studentNumber}번</strong> ` : '';
  
  popup.innerHTML = `
    <div class="search-suggest-text">
      <i data-lucide="user-plus" style="width: 16px; height: 16px; color: var(--primary-600); margin-right: 6px; flex-shrink: 0;"></i>
      <span>${numPrefix}신규 학생을 추가하시겠습니까?</span>
    </div>
    <div class="search-suggest-actions">
      <button type="button" class="btn btn-primary btn-xs" id="btn-popup-confirm">확인</button>
      <button type="button" class="btn btn-secondary btn-xs" id="btn-popup-cancel">취소</button>
    </div>
  `;

  searchBox.appendChild(popup);
  if (window.lucide) {
    window.lucide.createIcons({ root: popup });
  }

  const confirmBtn = popup.querySelector('#btn-popup-confirm');
  const cancelBtn = popup.querySelector('#btn-popup-cancel');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    popup.remove();
    document.removeEventListener('click', outsideClickListener, true);
    document.removeEventListener('keydown', keydownListener, true);
  };

  const doConfirm = () => {
    cleanup();
    onConfirm();
  };

  const outsideClickListener = (e) => {
    if (!popup.contains(e.target) && !searchBox.contains(e.target)) {
      cleanup();
    }
  };

  const keydownListener = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      doConfirm();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    }
  };

  confirmBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    doConfirm();
  });

  cancelBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    cleanup();
  });

  // Attach keydown listener in capture phase with small delay
  setTimeout(() => {
    if (!cleaned) {
      document.addEventListener('keydown', keydownListener, true);
      document.addEventListener('click', outsideClickListener, true);
    }
  }, 20);
}
