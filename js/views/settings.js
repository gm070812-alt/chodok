/**
 * View: Schedule & System Settings (시간표 설정)
 * Features:
 * - Period Schedule Reference Overview
 * - Class Assignment Reference Table
 * - Data Backup (JSON Export) & Restore (JSON Import)
 * - Reset to Initial Demo Data
 */

import { store } from '../store.js';
import { CLASS_RANGES, PERIODS } from '../config.js';

export class SettingsView {
  constructor(app) {
    this.app = app;
  }

  render(container) {
    const serviceName = store.getServiceName();
    const students = store.getStudents();

    let classRowsHTML = CLASS_RANGES.map(r => {
      const count = students.filter(s => s.class === r.name).length;
      return `
        <tr>
          <td style="text-align: center;"><span class="badge ${r.badgeClass}">${r.name}</span></td>
          <td style="text-align: center; font-family: var(--font-mono); font-weight: 600;">${r.min} ~ ${r.max}번</td>
          <td style="text-align: center;">${r.max - r.min + 1}명</td>
          <td style="text-align: center; font-weight: 700; color: var(--primary-600);">${count}명</td>
        </tr>
      `;
    }).join('');

    let periodRowsHTML = PERIODS.map(p => {
      return `
        <tr>
          <td style="font-weight: 700; text-align: center;">${p.name}</td>
          <td style="font-family: var(--font-mono); text-align: center;">${p.time}</td>
          <td>
            ${p.isBreak 
              ? '<span class="text-muted">식사 및 휴식 시간</span>' 
              : p.options.map(opt => `<span class="badge badge-seat" style="margin-right: 4px;">${opt}</span>`).join('')}
          </td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div style="margin-bottom: 24px;">
        <h1 class="page-title" style="font-size: 24px; font-weight: 800; color: var(--slate-900);">시간표 및 시스템 설정</h1>
        <p style="color: var(--slate-500); font-size: 14px; margin-top: 4px;">
          학사 일정, 반 배정 기준 및 데이터 백업을 관리합니다.
        </p>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 24px; margin-bottom: 24px;">
        <!-- Class Auto-Assignment Overview -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">반 자동 배정 기준</h2>
              <div class="card-subtitle">학생 번호(1~85)에 따른 자동 배정 규칙</div>
            </div>
          </div>
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 80px; text-align: center;">반</th>
                  <th style="width: 140px; text-align: center;">학생 번호 범위</th>
                  <th style="width: 90px; text-align: center;">정원</th>
                  <th style="width: 90px; text-align: center;">현재 등록</th>
                </tr>
              </thead>
              <tbody>
                ${classRowsHTML}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Period Time Table Config -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">교시별 시간표 기준</h2>
              <div class="card-subtitle">일일 정규 교시 및 선택 가능 상태값</div>
            </div>
          </div>
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 90px; text-align: center;">교시</th>
                  <th style="width: 130px; text-align: center;">시간</th>
                  <th>선택 상태값</th>
                </tr>
              </thead>
              <tbody>
                ${periodRowsHTML}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Data Backup, Restore & Reset -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">데이터 백업 및 초기화</h2>
            <div class="card-subtitle">학생, 시간표, 벌점 데이터를 파일로 내보내거나 복원할 수 있습니다.</div>
          </div>
        </div>

        <div style="display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
          <button class="btn btn-outline" id="btn-export-backup-json">
            <i data-lucide="download"></i> 데이터 백업(JSON) 다운로드
          </button>

          <label class="btn btn-outline" style="cursor: pointer;">
            <i data-lucide="upload"></i> 백업 파일(JSON) 복원
            <input type="file" id="input-import-backup-file" accept=".json" style="display: none;" />
          </label>

          <button class="btn btn-primary" id="btn-load-sample-data">
            <i data-lucide="database"></i> 샘플 데이터 추가
          </button>

          <button class="btn btn-danger" id="btn-clear-all-data">
            <i data-lucide="trash-2"></i> 데이터 전체 초기화
          </button>
        </div>
      </div>
    `;

    this.bindEvents(container);
    if (window.lucide) {
      window.lucide.createIcons({ root: container });
    }
  }

  bindEvents(container) {
    const exportBtn = container.querySelector('#btn-export-backup-json');
    const importInput = container.querySelector('#input-import-backup-file');
    const loadSampleBtn = container.querySelector('#btn-load-sample-data');
    const clearAllBtn = container.querySelector('#btn-clear-all-data');

    // Export JSON
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        const json = store.exportJSON();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `학사데이터_백업_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.app.showToast('데이터 백업 파일이 다운로드되었습니다.', 'success');
      });
    }

    // Import JSON
    if (importInput) {
      importInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            store.importJSON(ev.target.result);
            this.app.showToast('백업 데이터가 성공적으로 복원되었습니다.', 'success');
            this.render(container);
          } catch (err) {
            this.app.showToast(err.message, 'error');
          }
        };
        reader.readAsText(file);
      });
    }

    // Load Sample Demo Data
    if (loadSampleBtn) {
      loadSampleBtn.addEventListener('click', () => {
        if (confirm('46명의 샘플 학생, 시간표 및 벌점 데모 데이터를 불러오시겠습니까?')) {
          store.loadSampleData();
          this.app.showToast('샘플 데이터(46명)가 성공적으로 로드되었습니다.', 'success');
          this.render(container);
        }
      });
    }

    // Clear All Data Completely
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', () => {
        if (confirm('정말로 모든 학생 데이터, 시간표 및 벌점 기록을 완전히 초기화(삭제)하시겠습니까?\n모든 데이터가 사라지며 빈 상태가 됩니다.')) {
          store.clearAllData();
          this.app.showToast('모든 학생 및 학사 데이터가 완전히 초기화되었습니다.', 'success');
          this.render(container);
        }
      });
    }
  }
}
