/**
 * View: Handover (인수인계)
 * 
 * Features:
 * 1. Split 2-Column Layout:
 *    - Left: Daily Attendance Check Summary (인정결석, 인정결과, 미인정결과, 경고, 당일 벌점) with Period Filter & Copy Button.
 *    - Right: Handover Memo Notepad (인수인계 메모장) with Auto-save, Date navigation, Templates.
 * 2. Date-based Persistence:
 *    - Handover notes are persistent per date; changing date loads previous records.
 * 3. PDF Export:
 *    - Single date handover document PDF.
 *    - Compiled all-dates handover history PDF.
 */

import { store } from '../store.js';
import { PERIODS, DAYS, isPeriodEnded, getCurrentActivePeriodId } from '../config.js';
import { PDFGenerator } from '../pdf.js';
import { normalizeResultTime, buildMergedExcusedResults } from './check-attendance.js';

const ATTEND_PERIODS = PERIODS.filter(p => !p.isBreak);

function formatDateLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateAttendanceSummaryText(dateStr, periodFilter = 'all') {
  const dateObj = new Date(dateStr + 'T00:00:00');
  const month = dateObj.getMonth() + 1;
  const day = dateObj.getDate();

  let targetPeriodName = '';
  if (periodFilter !== 'all') {
    const pObj = ATTEND_PERIODS.find(p => p.id === periodFilter);
    if (pObj) targetPeriodName = ` ${pObj.name}`;
  }

  // 1. 인정결석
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
  const resLines = buildMergedExcusedResults(dateStr, periodFilter);

  // 3. 미인정결과
  const allChecks = store.getAttendanceChecks(dateStr);
  const periodsToCheck = periodFilter === 'all' 
    ? ATTEND_PERIODS.filter(p => !isPeriodEnded(dateStr, p.id))
    : ATTEND_PERIODS.filter(p => p.id === periodFilter);
  const unexcusedMap = new Map();
  
  periodsToCheck.forEach(p => {
    const checks = allChecks[p.id] || {};
    Object.keys(checks).forEach(numStr => {
      const item = checks[numStr];
      if (item?.status === '미인정결과' && !unexcusedMap.has(parseInt(numStr, 10))) {
        unexcusedMap.set(parseInt(numStr, 10), item.reason || '');
      }
    });
  });

  const unexcusedLines = Array.from(unexcusedMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([num, reason]) => {
      const st = store.getStudent(num);
      if (!st) return null;
      const padNum = String(st.studentNumber).padStart(2, '0');
      return `${padNum} ${st.name}${reason ? ` - ${reason}` : ''}`;
    }).filter(Boolean);

  // 4. 경고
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

  // 5. 벌점 (당일 벌점)
  const demerits = store.getDemerits()
    .filter(d => d.date === dateStr && (periodFilter === 'all' || !d.isAutoUnexcused || d.periodId !== periodFilter));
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

  let out = `${month}월 ${day}일${targetPeriodName} 출석체크 결과입니다.\n\n\n`;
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

  return out;
}

export class HandoverView {
  constructor(app) {
    this.app = app;
    this.selectedDate = formatDateLocal(new Date());
    this.selectedPeriodFilter = getCurrentActivePeriodId() || 'p1';
    this.saveTimeout = null;
    window.handoverView = this;
  }

  render(container) {
    this._container = container;
    const dateStr = this.selectedDate;
    const dateObj = new Date(dateStr + 'T00:00:00');
    const dayMap = ['일', '월', '화', '수', '목', '금', '토'];
    const dayLabel = dayMap[dateObj.getDay()];
    const isToday = dateStr === formatDateLocal(new Date());

    const curPeriodId = getCurrentActivePeriodId() || 'p1';
    if (!this.selectedPeriodFilter) {
      this.selectedPeriodFilter = curPeriodId;
    }

    const summaryText = generateAttendanceSummaryText(dateStr, this.selectedPeriodFilter);
    const currentNote = store.getHandoverNote(dateStr);

    const curPeriodObj = ATTEND_PERIODS.find(p => p.id === curPeriodId);

    const periodFilterOptionsHTML = `
      <option value="${curPeriodId}" ${this.selectedPeriodFilter === curPeriodId ? 'selected' : ''}>${curPeriodObj ? curPeriodObj.name : '현재 교시'} (현재 교시)</option>
      <option value="all" ${this.selectedPeriodFilter === 'all' ? 'selected' : ''}>전체 교시 종합</option>
      ${ATTEND_PERIODS.filter(p => p.id !== curPeriodId).map(p => `
        <option value="${p.id}" ${this.selectedPeriodFilter === p.id ? 'selected' : ''}>${p.name} (${p.time})</option>
      `).join('')}
    `;

    container.innerHTML = `
      <div class="handover-container">
        <!-- ── Top Action & Date Bar ── -->
        <div class="card" style="padding: 14px 20px;">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
            <div style="display: flex; align-items: center; gap: 14px; flex-wrap: wrap;">
              <h1 class="page-title" style="font-size: 22px; font-weight: 800; color: var(--slate-900);">
                인수인계
              </h1>
              <div style="display: flex; align-items: center; gap: 6px;">
                <button class="btn btn-outline btn-sm" id="btn-prev-day" title="이전 날짜" style="padding: 4px 10px; font-weight: 800; font-size: 14px; line-height: 1; display: inline-flex; align-items: center; justify-content: center;">&lt;</button>
                <input type="date" id="handover-date-picker" class="form-input"
                  value="${dateStr}"
                  style="width: 145px; padding: 6px 10px; font-size: 13px; font-weight: 700;" />
                <button class="btn btn-outline btn-sm" id="btn-next-day" title="다음 날짜" style="padding: 4px 10px; font-weight: 800; font-size: 14px; line-height: 1; display: inline-flex; align-items: center; justify-content: center;">&gt;</button>
                <button class="btn btn-outline btn-sm ${isToday ? 'disabled' : ''}" id="btn-today" style="${isToday ? 'opacity: 0.5; pointer-events: none;' : ''}">
                  오늘
                </button>
              </div>
              <span class="badge badge-seat" style="font-size: 13px; font-weight: 700; padding: 5px 10px;">
                ${dateStr} (${dayLabel}요일)
              </span>
            </div>

            <!-- PDF Export Action Buttons -->
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <button class="btn btn-outline btn-sm" id="btn-export-handover-pdf" style="font-weight: 700; color: var(--primary-700); border-color: var(--primary-300); background-color: #f0f7ff;">
                <i data-lucide="file-down"></i> 당일 인수인계서 PDF
              </button>
              <button class="btn btn-secondary btn-sm" id="btn-export-all-handovers-pdf" style="font-weight: 700;">
                <i data-lucide="printer"></i> 전체 인수인계서 PDF
              </button>
            </div>
          </div>
        </div>

        <!-- ── Main 2-Column Grid ── -->
        <div class="handover-grid">
          <!-- Left Column: Attendance Check Summary -->
          <div class="handover-card">
            <div class="handover-card-header">
              <div class="handover-card-title">
                <i data-lucide="clipboard-check" style="color: var(--primary-600);"></i>
                당일 출석체크 결과
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <select id="handover-period-filter" class="form-select" style="width: 140px; padding: 4px 8px; font-size: 12px; font-weight: 600;">
                  ${periodFilterOptionsHTML}
                </select>
                <button class="btn btn-primary btn-sm" id="btn-copy-handover-attend" style="padding: 4px 10px; font-size: 12px;">
                  <i data-lucide="copy"></i> 결과 복사
                </button>
              </div>
            </div>
            <div class="handover-card-body">
              <div class="handover-result-box" id="handover-summary-box">${summaryText}</div>
              <div style="font-size: 12px; color: var(--slate-500); display: flex; align-items: center; justify-content: space-between;">
                <span>* 출석체크 페이지에서 등록된 실시간 결과가 자동 연동됩니다.</span>
                <button class="btn btn-outline btn-sm" id="btn-jump-check-attendance" style="padding: 3px 8px; font-size: 11.5px;">
                  출석체크로 이동 →
                </button>
              </div>
            </div>
          </div>

          <!-- Right Column: Handover Memo Notepad -->
          <div class="handover-card">
            <div class="handover-card-header">
              <div class="handover-card-title">
                <i data-lucide="file-text" style="color: #7c3aed;"></i>
                인수인계 메모장
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span id="handover-save-status" style="font-size: 12px; color: #16a34a; font-weight: 600;">
                  ● 자동 저장됨
                </span>
                <button class="btn btn-outline btn-sm" id="btn-manual-save-note" style="padding: 4px 10px; font-size: 12px; font-weight: 700;">
                  <i data-lucide="save"></i> 저장
                </button>
              </div>
            </div>
            <div class="handover-card-body">
              <!-- Text Styling & Formatting Toolbar (빠른 서식 위쪽에 배치) -->
              <div class="handover-format-toolbar">
                <span style="font-size: 12px; font-weight: 700; color: var(--slate-600);">텍스트 서식:</span>
                <button type="button" class="handover-format-btn btn-red" id="btn-format-red" title="선택 영역 빨간색으로 변경">
                  <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: #ef4444;"></span>
                  빨강
                </button>
                <button type="button" class="handover-format-btn btn-blue" id="btn-format-blue" title="선택 영역 파란색으로 변경">
                  <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: #3b82f6;"></span>
                  파랑
                </button>
                <button type="button" class="handover-format-btn" id="btn-format-black" title="선택 영역 기본 검정색으로 복구">
                  <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: #1e293b;"></span>
                  검정 (기본)
                </button>
                <button type="button" class="handover-format-btn btn-done" id="btn-format-complete" title="선택 영역 완료 처리 (취소선 + 회색)">
                  <s style="color: #94a3b8; font-weight: 800;">✓ 완료 (취소선+회색)</s>
                </button>
                <button type="button" class="handover-format-btn" id="btn-format-bold" title="굵게 (Bold)">
                  <b>B</b>
                </button>
              </div>

              <!-- Quick Template Insertion Tags -->
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span style="font-size: 12px; font-weight: 700; color: var(--slate-600);">빠른 서식:</span>
                <button type="button" class="handover-tag-btn" data-template="[출석/지각 특이사항]\n- ">+ 출석 특이사항</button>
                <button type="button" class="handover-tag-btn" data-template="[자습실/시설 전달사항]\n- ">+ 자습실 시설</button>
                <button type="button" class="handover-tag-btn" data-template="[학생 상담/요청사항]\n- ">+ 학생 상담/요청</button>
                <button type="button" class="handover-tag-btn" data-template="[다음 근무자 확인사항]\n- ">+ 다음 근무자 확인</button>
              </div>

              <!-- Note Rich Text Editor -->
              <div id="handover-editor" class="handover-editor" contenteditable="true"
                placeholder="당일 인수인계 내용 및 전달사항을 자유롭게 작성해 주세요. (자동 저장됩니다)">${currentNote && (currentNote.includes('<') && currentNote.includes('>')) ? currentNote : (currentNote ? currentNote.replace(/\n/g, '<br>') : '')}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    this._bindEvents(container);
    if (window.lucide) window.lucide.createIcons({ root: container });
  }

  _bindEvents(container) {
    const datePicker = container.querySelector('#handover-date-picker');
    const prevBtn = container.querySelector('#btn-prev-day');
    const nextBtn = container.querySelector('#btn-next-day');
    const todayBtn = container.querySelector('#btn-today');
    const periodFilter = container.querySelector('#handover-period-filter');
    const copyBtn = container.querySelector('#btn-copy-handover-attend');
    const jumpCheckBtn = container.querySelector('#btn-jump-check-attendance');
    const editor = container.querySelector('#handover-editor');
    const saveBtn = container.querySelector('#btn-manual-save-note');
    const exportSinglePdfBtn = container.querySelector('#btn-export-handover-pdf');
    const exportAllPdfBtn = container.querySelector('#btn-export-all-handovers-pdf');

    const btnRed = container.querySelector('#btn-format-red');
    const btnBlue = container.querySelector('#btn-format-blue');
    const btnBlack = container.querySelector('#btn-format-black');
    const btnComplete = container.querySelector('#btn-format-complete');
    const btnBold = container.querySelector('#btn-format-bold');

    const triggerAutoSave = () => {
      if (!editor) return;
      const statusEl = container.querySelector('#handover-save-status');
      if (statusEl) {
        statusEl.textContent = '○ 저장 중...';
        statusEl.style.color = '#d97706';
      }
      if (this.saveTimeout) clearTimeout(this.saveTimeout);
      this.saveTimeout = setTimeout(() => {
        store.saveHandoverNote(this.selectedDate, editor.innerHTML);
        if (statusEl) {
          const now = new Date();
          const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
          statusEl.textContent = `● 자동 저장됨 (${timeStr})`;
          statusEl.style.color = '#16a34a';
        }
      }, 300);
    };

    const applyFormat = (cmd, val = null) => {
      if (!editor) return;
      editor.focus();
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(cmd, false, val);
      triggerAutoSave();
    };

    // Prevent losing text selection on format button click
    [btnRed, btnBlue, btnBlack, btnComplete, btnBold].forEach(btn => {
      if (btn) {
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
        });
      }
    });

    if (btnRed) {
      btnRed.addEventListener('click', () => {
        applyFormat('foreColor', '#dc2626');
      });
    }

    if (btnBlue) {
      btnBlue.addEventListener('click', () => {
        applyFormat('foreColor', '#2563eb');
      });
    }

    if (btnBlack) {
      btnBlack.addEventListener('click', () => {
        applyFormat('foreColor', '#0f172a');
      });
    }

    if (btnBold) {
      btnBold.addEventListener('click', () => {
        applyFormat('bold');
      });
    }

    if (btnComplete) {
      btnComplete.addEventListener('click', () => {
        if (!editor) return;
        editor.focus();
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          if (sel.isCollapsed) {
            document.execCommand('insertHTML', false, '<span style="color:#94a3b8;text-decoration:line-through;">[완료] </span>&nbsp;');
          } else {
            document.execCommand('styleWithCSS', false, true);
            document.execCommand('strikeThrough', false, null);
            document.execCommand('foreColor', false, '#94a3b8');
          }
          triggerAutoSave();
        }
      });
    }

    if (datePicker) {
      datePicker.addEventListener('change', (e) => {
        this.selectedDate = e.target.value;
        this.render(container);
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        const d = new Date(this.selectedDate + 'T00:00:00');
        d.setDate(d.getDate() - 1);
        this.selectedDate = formatDateLocal(d);
        this.render(container);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const d = new Date(this.selectedDate + 'T00:00:00');
        d.setDate(d.getDate() + 1);
        this.selectedDate = formatDateLocal(d);
        this.render(container);
      });
    }

    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        this.selectedDate = formatDateLocal(new Date());
        this.render(container);
      });
    }

    if (periodFilter) {
      periodFilter.addEventListener('change', (e) => {
        this.selectedPeriodFilter = e.target.value;
        const box = container.querySelector('#handover-summary-box');
        if (box) {
          box.textContent = generateAttendanceSummaryText(this.selectedDate, this.selectedPeriodFilter);
        }
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const text = generateAttendanceSummaryText(this.selectedDate, this.selectedPeriodFilter);
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text)
            .then(() => this.app.showToast('출석체크 결과가 클립보드에 복사되었습니다!', 'success'))
            .catch(() => this._fallbackCopy(text));
        } else {
          this._fallbackCopy(text);
        }
      });
    }

    if (jumpCheckBtn) {
      jumpCheckBtn.addEventListener('click', () => {
        this.app.navigate('check-attendance');
      });
    }

    // Auto-save on editor input
    if (editor) {
      editor.addEventListener('input', () => {
        triggerAutoSave();
      });
    }

    if (saveBtn && editor) {
      saveBtn.addEventListener('click', () => {
        store.saveHandoverNote(this.selectedDate, editor.innerHTML);
        this.app.showToast('인수인계 메모가 저장되었습니다.', 'success');
        const statusEl = container.querySelector('#handover-save-status');
        if (statusEl) {
          const now = new Date();
          const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
          statusEl.textContent = `● 저장 완료 (${timeStr})`;
          statusEl.style.color = '#16a34a';
        }
      });
    }

    // Template quick insert buttons
    container.querySelectorAll('.handover-tag-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!editor) return;
        editor.focus();
        const template = btn.dataset.template;
        const parts = template.split('\n');
        const headerText = parts[0];
        const htmlToInsert = `<div style="margin-top:10px;font-weight:700;color:#0f172a;">${headerText}</div><div>- </div>`;
        document.execCommand('insertHTML', false, htmlToInsert);
        triggerAutoSave();
        this.app.showToast('서식이 추가되었습니다.', 'info');
      });
    });

    if (exportSinglePdfBtn) {
      exportSinglePdfBtn.addEventListener('click', () => {
        PDFGenerator.exportHandover(this.selectedDate);
      });
    }

    if (exportAllPdfBtn) {
      exportAllPdfBtn.addEventListener('click', () => {
        PDFGenerator.exportAllHandovers();
      });
    }
  }

  _fallbackCopy(text) {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
    document.body.appendChild(el);
    el.focus(); el.select();
    try {
      document.execCommand('copy');
      this.app.showToast('클립보드에 복사되었습니다!', 'success');
    } catch {
      prompt('아래 텍스트를 복사해 주세요:', text);
    }
    document.body.removeChild(el);
  }
}
