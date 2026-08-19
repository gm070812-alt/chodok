/**
 * View: Demerit Management (벌점 관리)
 * 
 * Features:
 * 1. Demerit Record Modal / Form (Student Search Select, Date, Reason, Custom Reason, Points)
 * 2. Summary & Ranking Table (Sorted: 1. Total Points DESC, 2. Student Number ASC)
 * 3. Demerit History Log Table with Edit & Delete actions
 * 4. Dedicated Demerit Summary PDF Export
 */

import { store } from '../store.js';
import { DEMERIT_REASONS } from '../config.js';
import { PDFGenerator } from '../pdf.js';

export class DemeritsView {
  constructor(app) {
    this.app = app;
  }

  render(container) {
    const serviceName = store.getServiceName();
    const summary = store.getDemeritSummary();
    const demerits = store.getDemerits();

    container.innerHTML = `
      <div style="display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 24px; flex-wrap: wrap; gap: 16px;">
        <div>
          <h1 class="page-title" style="font-size: 24px; font-weight: 800; color: var(--slate-900);">벌점 관리</h1>
          <p style="color: var(--slate-500); font-size: 14px; margin-top: 4px;">
            학생별 벌점 등록, 사유별 집계 통계 및 누적 랭킹을 관리합니다.
          </p>
        </div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <button class="btn btn-outline" id="btn-export-demerits-pdf">
            <i data-lucide="file-down"></i> 벌점표 PDF 출력
          </button>
          <button class="btn btn-primary" id="btn-open-demerit-modal">
            <i data-lucide="plus-circle"></i> 벌점 등록
          </button>
        </div>
      </div>

      <!-- Demerit Ranking & Summary Table -->
      <div class="card" style="margin-bottom: 24px; padding: 20px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">학생별 벌점 집계표</h2>
            <div class="card-subtitle">정렬 기준: 1) 벌점 많은 순 → 2) 학생 번호 빠른 순(오름차순)</div>
          </div>
        </div>

        <div class="table-wrapper" style="overflow-x: auto;">
          <table class="data-table demerit-summary-table">
            <thead>
              <tr>
                <th style="width: 60px; text-align: center;">순위</th>
                <th style="width: 80px; text-align: center;">번호</th>
                <th style="width: 160px; text-align: left;">이름</th>
                <th style="width: 80px; text-align: center;">반</th>
                <th style="width: 110px; text-align: center;">자리번호</th>
                <th style="width: 100px; text-align: center; color: var(--danger-700);">총 벌점</th>
                <th style="width: 75px; text-align: center;">지각</th>
                <th style="width: 75px; text-align: center;">태블릿</th>
                <th style="width: 75px; text-align: center;">결과</th>
                <th style="width: 75px; text-align: center;">잡담</th>
                <th style="width: 75px; text-align: center;">졸음</th>
                <th style="width: 75px; text-align: center;">기타</th>
              </tr>
            </thead>
            <tbody>
              ${this.renderSummaryRowsHTML(summary)}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Demerit History Log Table -->
      <div class="card" style="padding: 20px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">벌점 상세 내역</h2>
            <div class="card-subtitle">총 ${demerits.length}건의 기록</div>
          </div>
        </div>

        <div class="table-wrapper" style="overflow-x: auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 80px; text-align: center;">번호</th>
                <th style="width: 140px;">이름</th>
                <th style="width: 80px; text-align: center;">반</th>
                <th style="width: 120px; text-align: center;">날짜</th>
                <th style="width: 180px;">사유</th>
                <th style="width: 80px; text-align: center;">점수</th>
                <th style="width: 120px; text-align: center;">관리</th>
              </tr>
            </thead>
            <tbody>
              ${this.renderHistoryRowsHTML(demerits)}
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

  renderSummaryRowsHTML(summary) {
    if (summary.length === 0) {
      return `<tr><td colspan="11" class="cell-empty-text">등록된 학생이 없습니다.</td></tr>`;
    }

    return summary.map((item, idx) => {
      const padNum = String(item.studentNumber).padStart(2, '0');
      let rankBadgeCls = '';
      if (item.totalPoints > 0) {
        if (idx === 0) rankBadgeCls = 'rank-1';
        else if (idx === 1) rankBadgeCls = 'rank-2';
        else if (idx === 2) rankBadgeCls = 'rank-3';
      }

      return `
        <tr>
          <td style="text-align: center;">
            <span class="demerit-rank-badge ${rankBadgeCls}">${idx + 1}</span>
          </td>
          <td style="text-align: center; font-family: var(--font-mono); font-weight: 700;">
            ${padNum}
          </td>
          <td class="student-info-col" style="font-weight: 700; color: var(--slate-900); white-space: nowrap;">
            ${item.name}
          </td>
          <td style="text-align: center;">
            <span class="badge badge-${item.class.toLowerCase()}">${item.class}</span>
          </td>
          <td style="text-align: center;">
            <span class="badge badge-seat">${item.seatNumber}</span>
          </td>
          <td style="text-align: center;">
            <span class="badge ${item.totalPoints > 0 ? 'badge-demerit' : 'badge-seat'}" style="font-size: 13px; padding: 3px 10px;">
              ${item.totalPoints}점
            </span>
          </td>
          <td style="text-align: center; color: ${item.reasons['지각'] > 0 ? 'var(--slate-800)' : 'var(--slate-300)'}; font-weight: ${item.reasons['지각'] > 0 ? '700' : 'normal'};">
            ${item.reasons['지각'] || 0}
          </td>
          <td style="text-align: center; color: ${item.reasons['태블릿'] > 0 ? 'var(--slate-800)' : 'var(--slate-300)'}; font-weight: ${item.reasons['태블릿'] > 0 ? '700' : 'normal'};">
            ${item.reasons['태블릿'] || 0}
          </td>
          <td style="text-align: center; color: ${item.reasons['결과'] > 0 ? 'var(--slate-800)' : 'var(--slate-300)'}; font-weight: ${item.reasons['결과'] > 0 ? '700' : 'normal'};">
            ${item.reasons['결과'] || 0}
          </td>
          <td style="text-align: center; color: ${item.reasons['잡담'] > 0 ? 'var(--slate-800)' : 'var(--slate-300)'}; font-weight: ${item.reasons['잡담'] > 0 ? '700' : 'normal'};">
            ${item.reasons['잡담'] || 0}
          </td>
          <td style="text-align: center; color: ${item.reasons['졸음'] > 0 ? 'var(--slate-800)' : 'var(--slate-300)'}; font-weight: ${item.reasons['졸음'] > 0 ? '700' : 'normal'};">
            ${item.reasons['졸음'] || 0}
          </td>
          <td style="text-align: center; color: ${item.reasons['기타'] > 0 ? 'var(--slate-800)' : 'var(--slate-300)'}; font-weight: ${item.reasons['기타'] > 0 ? '700' : 'normal'};">
            ${item.reasons['기타'] || 0}
          </td>
        </tr>
      `;
    }).join('');
  }

  renderHistoryRowsHTML(demerits) {
    if (demerits.length === 0) {
      return `<tr><td colspan="7" class="cell-empty-text" style="padding: 24px;">벌점 기록이 없습니다.</td></tr>`;
    }

    return demerits.map(d => {
      const padNum = String(d.studentNumber).padStart(2, '0');
      const reasonDisplay = d.reason === '기타' && d.customReason 
        ? `기타 (${d.customReason})` 
        : d.reason;

      return `
        <tr>
          <td style="text-align: center; font-family: var(--font-mono); font-weight: 700;">
            ${padNum}
          </td>
          <td style="font-weight: 700; white-space: nowrap;">
            ${d.studentName}
          </td>
          <td style="text-align: center;">
            <span class="badge badge-${(d.studentClass || 'p2').toLowerCase()}">${d.studentClass}</span>
          </td>
          <td style="text-align: center; font-family: var(--font-mono); color: var(--slate-600);">
            ${d.date}
          </td>
          <td>
            <span style="font-weight: 600; color: var(--slate-800);">${reasonDisplay}</span>
          </td>
          <td style="text-align: center;">
            <span class="badge badge-demerit">+${d.points || 1}점</span>
          </td>
          <td style="text-align: center;">
            <div class="action-links" style="justify-content: center;">
              <a class="action-link edit" onclick="window.app.editDemeritModal('${d.id}')">수정</a>
              <a class="action-link delete" onclick="window.app.deleteDemeritConfirm('${d.id}')">삭제</a>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  bindEvents(container) {
    const openModalBtn = container.querySelector('#btn-open-demerit-modal');
    const exportPdfBtn = container.querySelector('#btn-export-demerits-pdf');

    if (openModalBtn) {
      openModalBtn.addEventListener('click', () => {
        this.app.openAddDemeritModal();
      });
    }

    if (exportPdfBtn) {
      exportPdfBtn.addEventListener('click', () => {
        PDFGenerator.exportDemeritSummary();
      });
    }
  }
}
