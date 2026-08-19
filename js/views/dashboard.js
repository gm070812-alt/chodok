/**
 * View: Dashboard (대시보드)
 */

import { store } from '../store.js';
import { ALL_CLASSES } from '../config.js';

export class DashboardView {
  constructor(app) {
    this.app = app;
  }

  render(container) {
    const serviceName = store.getServiceName();
    const students = store.getStudents();
    const totalCount = students.length;

    // Count per class
    const classCounts = {};
    ALL_CLASSES.forEach(cls => {
      classCounts[cls] = students.filter(s => s.class === cls).length;
    });

    // Demerits summary
    const demerits = store.getDemerits();
    const totalDemeritPoints = demerits.reduce((sum, d) => sum + (d.points || 1), 0);

    let statCardsHTML = `
      <div class="stat-card">
        <div class="stat-card-label">전체 학생</div>
        <div class="stat-card-value">${totalCount}</div>
        <div class="stat-card-sub">명 등록</div>
      </div>
    `;

    ALL_CLASSES.forEach(cls => {
      statCardsHTML += `
        <div class="stat-card">
          <div class="stat-card-label">${cls}반</div>
          <div class="stat-card-value">${classCounts[cls]}</div>
          <div class="stat-card-sub">명</div>
        </div>
      `;
    });

    let distRowsHTML = '';
    ALL_CLASSES.forEach(cls => {
      const count = classCounts[cls];
      const percent = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
      distRowsHTML += `
        <div class="dist-item">
          <div class="dist-label">${cls}</div>
          <div class="dist-bar-wrapper">
            <div class="dist-bar-fill" style="width: ${percent}%;"></div>
          </div>
          <div class="dist-count">${count}명 (${percent}%)</div>
        </div>
      `;
    });

    container.innerHTML = `
      <div style="margin-bottom: 24px;">
        <h1 class="page-title" style="font-size: 24px; font-weight: 800; color: var(--slate-900);">대시보드</h1>
        <p style="color: var(--slate-500); font-size: 14px; margin-top: 4px;">
          <span class="dynamic-service-name">${serviceName}</span> 학생 및 출석 현황 개요
        </p>
      </div>

      <div class="stats-grid">
        ${statCardsHTML}
      </div>

      <div class="card" style="margin-bottom: 24px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">반별 학생 분포</h2>
            <div class="card-subtitle">총 ${totalCount}명의 반별 등록 비율</div>
          </div>
        </div>
        <div style="padding-top: 8px;">
          ${distRowsHTML}
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px;">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">빠른 바로가기</h2>
              <div class="card-subtitle">주요 업무 기능 바로가기</div>
            </div>
          </div>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <button class="btn btn-primary" style="justify-content: flex-start; padding: 12px 16px;" onclick="window.app.navigate('student-register')">
              <i data-lucide="user-plus"></i> 신규 학생 등록하기
            </button>
            <button class="btn btn-secondary" style="justify-content: flex-start; padding: 12px 16px;" onclick="window.app.navigate('attendance')">
              <i data-lucide="calendar-check"></i> 반별 출석부 확인 및 PDF 출력
            </button>
            <button class="btn btn-secondary" style="justify-content: flex-start; padding: 12px 16px;" onclick="window.app.navigate('demerits')">
              <i data-lucide="shield-alert"></i> 학생 벌점 관리 및 랭킹표
            </button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">벌점 현황 요약</h2>
              <div class="card-subtitle">총 누적 벌점 ${totalDemeritPoints}점 (${demerits.length}건)</div>
            </div>
            <button class="btn btn-outline btn-sm" onclick="window.app.navigate('demerits')">전체보기</button>
          </div>
          <div>
            ${demerits.slice(0, 4).map(d => `
              <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--slate-100);">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span class="badge badge-seat">${d.seatNumber || d.studentNumber}</span>
                  <span style="font-weight: 700;">${d.studentName}</span>
                  <span style="font-size: 12px; color: var(--slate-500);">${d.reason}${d.customReason ? ` (${d.customReason})` : ''}</span>
                </div>
                <span class="badge badge-demerit">+${d.points || 1}점</span>
              </div>
            `).join('') || '<div class="cell-empty-text">벌점 기록이 없습니다.</div>'}
          </div>
        </div>
      </div>
    `;

    if (window.lucide) {
      window.lucide.createIcons({ root: container });
    }
  }
}
