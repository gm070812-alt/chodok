/**
 * PDF Generation Engine
 * Creates clean document layouts (without web chrome) for:
 * 1. Individual Student Schedule
 * 2. Single Class Attendance Sheet
 * 3. All Classes Batch Attendance Sheets
 * 4. Demerit Summary & Ranking Table
 */

import { store } from './store.js';
import { PERIODS, DAYS, ALL_CLASSES, isPeriodEnded } from './config.js';
import { buildMergedExcusedResults, getEffectiveAttendanceStatus, ATTEND_PERIODS } from './views/check-attendance.js';

export class PDFGenerator {
  static getRenderZone() {
    let zone = document.getElementById('pdf-render-zone');
    if (!zone) {
      zone = document.createElement('div');
      zone.id = 'pdf-render-zone';
      document.body.appendChild(zone);
    }
    return zone;
  }

  static async generatePDFFromHTML(element, filename, orientation = 'portrait') {
    const isLandscape = orientation === 'landscape';
    const zone = this.getRenderZone();
    // Position render zone safely for html2canvas capture
    zone.innerHTML = '';
    zone.appendChild(element);
    zone.style.position = 'fixed';
    zone.style.top = '0';
    zone.style.left = '0';
    zone.style.zIndex = '-9999';
    zone.style.opacity = '1';
    zone.style.pointerEvents = 'none';

    // Wait for all base64 images to be fully decoded
    const images = Array.from(element.querySelectorAll('img'));
    await Promise.all(images.map(async img => {
      if (img.complete && img.naturalWidth > 0) return;
      if (img.decode) {
        try { await img.decode(); return; } catch (e) {}
      }
      return new Promise(res => { img.onload = res; img.onerror = res; });
    }));
    await new Promise(res => setTimeout(res, 100));

    const opt = {
      margin: isLandscape ? [5, 6, 5, 6] : [10, 10, 10, 10],
      filename: filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { 
        scale: 2, 
        useCORS: true, 
        allowTaint: true,
        letterRendering: true,
        logging: false 
      },
      jsPDF: { 
        unit: 'mm', 
        format: 'a4', 
        orientation: orientation 
      },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };

    // If html2pdf library is loaded in window
    if (window.html2pdf) {
      try {
        await window.html2pdf().set(opt).from(element).save();
      } catch (err) {
        console.error('html2pdf generation error, fallback to window.print:', err);
        window.print();
      }
    } else {
      // Fallback to native print
      window.print();
    }
  }

  /**
   * Export Individual Student Schedule PDF
   */
  static async exportStudentSchedule(studentNumber) {
    const student = store.getStudent(studentNumber);
    if (!student) return;

    const serviceName = store.getServiceName();
    const zone = this.getRenderZone();
    zone.innerHTML = '';

    const doc = document.createElement('div');
    doc.className = 'pdf-document';

    let tableRowsHTML = '';
    PERIODS.forEach(period => {
      if (period.isBreak) {
        tableRowsHTML += `
          <tr class="break-row">
            <td class="time-col">
              <div>${period.name}</div>
              <div style="font-size: 10px; color: #64748b;">${period.time}</div>
            </td>
            <td colspan="6" class="break-cell" style="text-align: center; color: #64748b; font-weight: 600;">
              ${period.name} (${period.time})
            </td>
          </tr>
        `;
      } else {
        let cellsHTML = '';
        DAYS.forEach(day => {
          const val = (student.schedule && student.schedule[day.key] && student.schedule[day.key][period.id]) || period.defaultVal || '출석';
          let style = 'font-weight: 600;';
          if (val === '출석') style += ' color: #0284c7; background-color: #f0f9ff;';
          else if (val === '저녁C') style += ' color: #7c3aed; background-color: #f5f3ff;';
          else if (val === '저녁A') style += ' color: #0d9488; background-color: #f0fdfa;';
          else if (val === '저녁B') style += ' color: #d97706; background-color: #fffbeb;';
          else style += ' color: #94a3b8; background-color: #f8fafc;';

          cellsHTML += `<td style="${style}"><span style="white-space: nowrap;">${val}</span></td>`;
        });

        tableRowsHTML += `
          <tr>
            <td class="time-col">
              <div class="period-name">${period.name}</div>
              <div class="period-time">${period.time}</div>
            </td>
            ${cellsHTML}
          </tr>
        `;
      }
    });

    doc.innerHTML = `
      <div class="pdf-header">
        <div>
          <div class="pdf-service-title">${serviceName} 개인 시간표</div>
          <div class="pdf-doc-subtitle">학생 개별 맞춤 시간표 및 자습 현황</div>
        </div>
        <div class="pdf-meta-badge-box">
          <div class="pdf-meta-item">이름: <span style="white-space: nowrap;">${student.name}</span></div>
          <div class="pdf-meta-item">반: <span style="white-space: nowrap;">${student.class}</span></div>
          <div class="pdf-meta-item">자리번호: <span style="white-space: nowrap;">${student.seatNumber}</span></div>
        </div>
      </div>

      <table class="pdf-table">
        <thead>
          <tr>
            <th style="width: 110px;">교시 / 시간</th>
            ${DAYS.map(d => `<th style="width: 14%;">${d.label}요일</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${tableRowsHTML}
        </tbody>
      </table>

      <div class="pdf-footer">
        <div>${serviceName} 학사관리 시스템</div>
        <div>출력일시: ${new Date().toLocaleDateString('ko-KR')}</div>
      </div>
    `;

    zone.appendChild(doc);
    const filename = `${serviceName}_시간표_${student.seatNumber}_${student.name}.pdf`;
    await this.generatePDFFromHTML(doc, filename, 'portrait');
  }

  /**
   * Helper to build single class attendance sheet HTML with weekly check annotations
   */
  static buildClassAttendanceHTML(className, serviceName, selectedMonday = null) {
    const monday = selectedMonday ? new Date(selectedMonday) : new Date();
    
    function formatLocalDate(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    // Week dates calculation
    const dayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const weekDates = {};
    for (let i = 0; i < dayKeys.length; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      weekDates[dayKeys[i]] = formatLocalDate(d);
    }

    const satDate = new Date(monday);
    satDate.setDate(monday.getDate() + 5);
    const pad = (n) => String(n).padStart(2, '0');
    const weekRangeText = `${monday.getFullYear()}.${pad(monday.getMonth() + 1)}.${pad(monday.getDate())} ~ ${pad(satDate.getMonth() + 1)}.${pad(satDate.getDate())}`;

    const students = store.getStudents().filter(s => s.class === className);
    const attendPeriods = PERIODS.filter(p => !p.isBreak); // Exclude lunch break
    const isDense = students.length >= 14; // e.g. P2 (18 students)

    const TRIANGLE_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAsCAYAAAAjFjtnAAAFH0lEQVR4nO2Yv28cVRDHv/N273bX54BxESkRUtJR5B+gIDFtCtKgs5QEN0GyEXLSGTsIdF4lEnFME4cmJ1EldqScQMIUaTkH0SDRpaPBICNROILY3h+3+wbNW59/KSYn3zthI77yNSvfezPzZr6fdwv8r/+ymMl8jrrYJHGEEqk+Ykcqf2mWz498zovyrFZj1Yu9FHolIkaOjyqv4p2RW/xWGIJNYoc9gaEau40q9MgMD5V8nEs2kGvgJkCMHkjZXvD4GbBUXxNCpaDSGFwOMHTpMz7XGKZcErS5H9lcTFpEgrw8wxdKHr7JEuQgcKkMJ2vhewbOJ6cQywmZFjtUJ8BMjWHoao0HSeFhnslJmAK5SYwsOIazrDEhCY7WYe0UlK2FiqCIvQquej4CnSNrr68IbrQGTQpXJcH6GDJbfFA2FpFgTqwgf7/GgyBcSxPTm9tVJpDOkXsBBiVBcDvhQ5KABBOGpGMf434fBk31i/bZmjJJSAaaCNdGpxHUR5HBAhuUjcGVYC7P8NlSgAmxzXb1GdBgk4yWhDiHdssYXAvwUIa4eqZ7E7HTQuIohBvKQT9LyACckrk7/MYad/wKFBeJOK0EuV/BBeFEQ4a+S7gpW9AqexhKIhOkVF+TtBBhPI3wcbSGH8o+HAibZWI0WDNCG3BTtqAlgZlzYOQlH6oVo/lggr5thJQy4foO5ritGNoW3JQVaJUxJEFJi8gFWoJVhJr8nwS3MEFLaYSmJAYYexWx4+Lme7NcMYU4oK0qa9CStRiZF8BNEzTvT1Jzu7/ZJETKnIK0liPtFliAm7IILUiAOscaGJ+2K9oMKas+gpKE4nUslrxiFmzBTdmCFgOZ1wenFWF2fpKeSJJSWflK42nRIv0RLmYpVskp9tUW4KasQEsWcuDGG1j1Y3whP14MqNoKScv36tOImDFX9o39ZDbgpmxAS4Ipe4Zcc1+GtPr7STh7b5smOAKSddxNIqwqB2Y+uoWbsgEtqX4SI5LgZGB3VX/H90bvwW2EtMoad4N+KG0BbsoGtBwXxBoXJTgZ2P3u+pKYBEcKs9FzPBHH6hZuygq0UjTnJ2mxzYZ9FyHiP56CHkzQep7hExtwU1agxaiJy0hwL1ursFV2Fq7bgZuyBq0GlATXSUFswk3ZhFankuBswU3ZhlbHSViCm7IOrU5lCW6qF9DqVHULcFM9gVanou7h9sLMxIOb08hHbuOc6+O7NEZOYpuALvtQ2QbeXY6wePo0XC81IDqwnq2A+qSQA/DzDI9LHt5sRcWaYrFphKX5KXp7P8a4/wit21xASx4y8nIAJ43w1fwUfS2Pmtv+bUPxyC2+Ao2fQCiBza+6LbgtDNOSKeweq6aXvh4sKmxsTuyuleIxgB+NczNyllQLoB1ILE3aDobMdWLKUfA3W1bLKWTp/q8ldycgnktAtYbXvH78SoRgcyEzK8xA2Qcc17wysftiVVQMtNmnLa3R6h9Aaf1PhPOTND16j0v1MWq9sIWMrYFaXoUNtOINZCTHuSkiIE2gEXfX9/uKzN/WfqI9cJurj+FZUejiFLZdiJkksyszfIyBD9PEeDIzo7Xzs3l77I3YVH/XfmLbOkfiBXil3IcP5FawE25bXSBHI9T9uYI7A8cxHv1lLPNQiLmIJYkATnHq/hQtG7iFpLcykepXayyM+uX5KqZ1auynqwG1JS5e1Od+ACdJ8TqAZXlnIxZ55EV7H4jXvnHSvsHY0okV5HI/+7fjsKa/Ac2cyokvzKjTAAAAAElFTkSuQmCC';
    const X_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACwAAAAoCAYAAACFFRgXAAAGB0lEQVR4nMVZ22obVxRd+8xNJtSB0PxEXvXYgPoQEsXySIlBFFIa+hctpMEltA/tNxQKLaGhatPYQolzgVYvffNroP2BvAUiKNbczi77zEUX6zKy5PaAsTyamb3OOmuvs/cxMGMwQLy/r/A/DZb42U+ZGwug/wdongK5EDTXarb57fuHvLv7kflcr3vnD3MUv2D39u0uNxo38uvZLWNsttsW9fsx7+w04Dg+LOshNxo7dHQUCOtLl2fNwVl8SJxW6wk8bxeW9XlBYhafips7nYTr9auoVH6H1gzAAXMMoq/w7t3XZjKAIkBvHGy16tDxccSNxjU4zmdQ6hrCcAjXrSAIutTrNfPYqbDbbYXh8H0Q/QKlPkAcaxAJ+4xKRb7roVJpodPhbJb6HMDuwLa7UEohjoVpYTaGZdlIkjvodh9hf5+UgBV2QXQFlnUVWudLL78Jw2EA121gODxAu03TmloLbL3uGbAiQ9s+BDPGwBpyYNsA81202w5ev6YUAGARkPDOTh2u+xDAJcSxTMLK3h3BdR2EYQ/dblMYzmV0JqBIyTDvEbCu+wRaK2gtVxWYGUoxLEvY7mIw2EO/b2IViZRrhK9fvwTX/QGe10AYRkbLOWjHcaD1K0TRN9TrvcqXc0WwysSRVbp48R6YvwCRDa1TGTJrKAUopcG8RwcH3cxqmQAuXKJg7cWLt9jaahk2hVUBmg5hWFi/Btt+bhxElrNadVYBiyzJsb0tTvClcSphdBwsESMMbxmwgkmSLZPIKasqNg7Rq+hW9BsEAlRl94tzKPPSKGrR06c9o8Wjo2Ah2FrNRr+vJ94bhvKMa97LnMCyRIJJ8d4ZK3hqJyscQBxhMLiFMOzCcSwDUJiQhBCtMZNoTzS4zKt55LEYAytAvAKsbUuMt4jj5jywMxmemRitlg+ix1OJIcunlnk1z/LYKJrMDZFeEPQQhndFkosSem6tIJopdH1w0BVNGZZFYwI2z2Z5h2hxe/uJ0ea4VqsTHvvc6F/yYBqs5MvWVmsZ2IUMT7CdB0637QMAFpIkty0BHcJ1PRM432BqNZf6/WHxjEhIJpp7rHz2PGvimRKbUun6YIItx/lxoVcPBreMPHxf6oHfSnisLruDrlTQFDXHIq9OQb8A858g2gcRlfXYMhhWrsAK0KLXyYxPQQsox1EGWBiaK5kTjDw2t60z7JZnKhlPeXXKtIDNbmCRSq5XicGwbWF6oceWGWfqKMa8WqNS2UMY/mQ8NL3Oma6F8ZyQBFr/vcxjzw1wAfrKFYc6nRBR9B2U+ssk02ktspmI1ofU6z01bdfxcbJG3LONKas7NEkVx8Ju/s5Uu+mQlVAIgmfwPH+dulqtXcfmHptaXKpXg4bSLTePc3ISwnFurltXrwQ476pN7ZDXsQJWWirRbVp1pawyD0x9kG4WMgHXuEneDMgl8epsdyw76Fzq2Djeg1J/QOuf4Xn1TdbVdCYbq1SEJV20UTM81jzXnuvViakAZbJx7JtkLAl6qSQKnY3XsdLnjcBKHTtZH1erjnGDTkea2FEzkGo6lY/0buLbtn1oSlTJiRJnIFRqV5OJ+f7hTKZEp8BbRNEn00xxTkitprC9/Ri27SNJxOIoS8qRjKTDkMku2arn18MbqmN5Q3X1Qklsso6lDdTVCxnO+7NN17Fr1NWqaK8mztbme6x8bWceyya7pc+Tfm/FHYuyLtu4SBw3Tf2RenWSkect8+r8IEU0xpkN3Qdwb5WzAqw4uExdnXr1S0TRt8arJ87W5Mf3L4Poe3jezWUeu86pzwp1dQLXTSWTJB+jWu3I5fRsTZZUztaIbmA4PCnApodxpzx2XbAyCrtc5NVRFBgHAT7FmzfW6Gxt5Ar3ceHCA5ycRGBWizx2U4Pne7X0faLvf+B5l6nTOcmkm3llrWaZDPW8R7AssTNV9qxgA6BpwquBX80XREMEwR08e9YrTlmnZyq2xs1mwr7/svDDFSuqMwNvZ/EajRvcbjPv7j4wf887v5P939hbo/EhN5vvjU/kvxqc/4ugXq9xvX45x1Tu4XP+v8bcuAtW9F+Gp+aawOK8HwAAAABJRU5ErkJggg==';

    let rowsHTML = '';
    attendPeriods.forEach(period => {
      let dayCellsHTML = '';

      DAYS.forEach(day => {
        const dateStr = weekDates[day.key];
        const dateExcusedAbs = store.getExcusedAbsences(dateStr);
        const dateChecks = store.getAttendanceChecks(dateStr);
        const dateExcusedRes = store.getExcusedResults(dateStr);

        // Collect students present in this period
        const presentStudents = students.filter(st => {
          const status = (st.schedule && st.schedule[day.key] && st.schedule[day.key][period.id]) || period.defaultVal;
          if (period.type === 'dinnerA') {
            return status === '출석';
          }
          if (period.type === 'dinnerB') {
            return status === '출석';
          }
          return status === '출석';
        });

        let namesHTML = '';
        if (presentStudents.length === 0) {
          namesHTML = `<span style="color: #cbd5e1; font-size: 9px; font-style: italic;">-</span>`;
        } else {
          namesHTML = `
            <div class="pdf-attendance-flow" style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; line-height: 1.25;">
              ${presentStudents.map(s => {
                const statusObj = getEffectiveAttendanceStatus(dateStr, period.id, s.studentNumber);
                const status = statusObj.status;

                if (status === '인정결석') {
                  return `
                    <span class="pdf-student-item attend-excused-abs" style="position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0 2px; margin: 0 1px;">
                      <span class="pdf-name-text" style="position: relative; z-index: 2; color: #94a3b8; text-decoration: line-through; text-decoration-color: #ef4444; font-size: 9.5px; font-weight: 700; white-space: nowrap;">${s.name}</span>
                    </span>
                  `;
                }
                if (status === '미인정결과') {
                  return `
                    <span class="pdf-student-item attend-unexcused-res" style="position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0 2px; margin: 0 1px;">
                      <img class="pdf-overlay-img overlay-x" src="${X_PNG}" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 16px; height: 14px; pointer-events: none; z-index: 1; display: block;" alt="" />
                      <span class="pdf-name-text" style="position: relative; z-index: 2; color: #e60000; font-weight: 800; font-size: 9.5px; white-space: nowrap;">${s.name}</span>
                    </span>
                  `;
                }
                if (status === '인정결과') {
                  return `
                    <span class="pdf-student-item attend-excused-res" style="position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0 2px; margin: 0 1px;">
                      <img class="pdf-overlay-img" src="${TRIANGLE_PNG}" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 17px; height: 15px; pointer-events: none; z-index: 1; display: block;" alt="" />
                      <span class="pdf-name-text" style="position: relative; z-index: 2; color: #0055ff; font-weight: 800; font-size: 9.5px; white-space: nowrap;">${s.name}</span>
                    </span>
                  `;
                }
                return `
                  <span class="pdf-student-item" style="position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0 2px; margin: 0 1px;">
                    <span class="pdf-name-text" style="position: relative; z-index: 2; color: #0f172a; font-weight: 700; font-size: 9.5px; white-space: nowrap;">${s.name}</span>
                  </span>
                `;
              }).join(' ')}
            </div>
          `;
        }

        dayCellsHTML += `<td style="vertical-align: middle; padding: 2px 3px;">${namesHTML}</td>`;
      });

      rowsHTML += `
        <tr>
          <td class="time-col-compact">
            <div class="period-title">${period.name}</div>
            <div class="period-time-text">${period.time}</div>
          </td>
          ${dayCellsHTML}
        </tr>
      `;
    });

    return `
      <div class="pdf-document landscape-doc">
        <div class="pdf-header-compact">
          <div class="pdf-service-title-compact">${serviceName} 주간 출석부 (${weekRangeText})</div>
          <div class="pdf-class-tag-compact">${className}반</div>
        </div>

        <table class="pdf-table ${isDense ? 'dense-table' : ''}">
          <thead>
            <tr>
              <th class="time-head-col">시간</th>
              ${DAYS.map(d => {
                const dayDate = weekDates[d.key];
                const mDay = dayDate.slice(5).replace('-', '/');
                return `<th>${d.label}요일 (${mDay})</th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${rowsHTML}
          </tbody>
        </table>

        <div class="pdf-footer-compact">
          <div>${serviceName} 학사관리 시스템 · ${className}반 (△: 인정결과, ✕: 미인정결과, <s>취소선</s>: 인정결석)</div>
          <div>출력일: ${new Date().toLocaleDateString('ko-KR')}</div>
        </div>
      </div>
    `;
  }

  /**
   * Export Single Class Attendance Sheet PDF
   */
  static async exportClassAttendance(className, selectedMonday = null) {
    const serviceName = store.getServiceName();
    const zone = this.getRenderZone();
    zone.innerHTML = '';

    const container = document.createElement('div');
    container.innerHTML = this.buildClassAttendanceHTML(className, serviceName, selectedMonday);
    zone.appendChild(container);

    const filename = `${serviceName}_${className}반_주간출석부.pdf`;
    await this.generatePDFFromHTML(container, filename, 'landscape');
  }

  /**
   * Export All Classes Batch Attendance Sheet PDF
   */
  static async exportAllAttendance(selectedMonday = null) {
    const serviceName = store.getServiceName();
    const zone = this.getRenderZone();
    zone.innerHTML = '';

    const container = document.createElement('div');
    ALL_CLASSES.forEach(className => {
      const pageDiv = document.createElement('div');
      pageDiv.innerHTML = this.buildClassAttendanceHTML(className, serviceName, selectedMonday);
      container.appendChild(pageDiv);
    });

    zone.appendChild(container);
    const filename = `${serviceName}_전체반_주간출석부_통합.pdf`;
    await this.generatePDFFromHTML(container, filename, 'landscape');
  }

  /**
   * Export Demerit Summary & Ranking Table PDF
   */
  static async exportDemeritSummary() {
    const serviceName = store.getServiceName();
    const summary = store.getDemeritSummary();
    const zone = this.getRenderZone();
    zone.innerHTML = '';

    const doc = document.createElement('div');
    doc.className = 'pdf-document';

    let tableRowsHTML = '';
    summary.forEach((item, index) => {
      const padNum = String(item.studentNumber).padStart(2, '0');
      tableRowsHTML += `
        <tr>
          <td style="font-weight: 700; width: 45px;">${index + 1}</td>
          <td style="font-family: monospace; width: 50px; font-weight: 600;">${padNum}</td>
          <td style="font-weight: 700; text-align: left; padding-left: 12px; white-space: nowrap;">${item.name}</td>
          <td style="width: 50px;"><span style="white-space: nowrap;">${item.class}</span></td>
          <td style="font-family: monospace; width: 70px;"><span style="white-space: nowrap;">${item.seatNumber}</span></td>
          <td style="font-weight: 800; color: #b91c1c; background-color: #fef2f2; width: 60px;">${item.totalPoints}</td>
          <td style="color: ${item.reasons['지각'] > 0 ? '#1e293b' : '#cbd5e1'};">${item.reasons['지각'] || 0}</td>
          <td style="color: ${item.reasons['태블릿'] > 0 ? '#1e293b' : '#cbd5e1'};">${item.reasons['태블릿'] || 0}</td>
          <td style="color: ${item.reasons['결과'] > 0 ? '#1e293b' : '#cbd5e1'};">${item.reasons['결과'] || 0}</td>
          <td style="color: ${item.reasons['잡담'] > 0 ? '#1e293b' : '#cbd5e1'};">${item.reasons['잡담'] || 0}</td>
          <td style="color: ${item.reasons['졸음'] > 0 ? '#1e293b' : '#cbd5e1'};">${item.reasons['졸음'] || 0}</td>
          <td style="color: ${item.reasons['기타'] > 0 ? '#1e293b' : '#cbd5e1'};">${item.reasons['기타'] || 0}</td>
        </tr>
      `;
    });

    doc.innerHTML = `
      <div class="pdf-header">
        <div>
          <div class="pdf-service-title">${serviceName} 벌점 관리 현황</div>
          <div class="pdf-doc-subtitle">학생별 누적 벌점 및 사유별 집계표 (벌점순 / 번호순 정렬)</div>
        </div>
        <div class="pdf-meta-badge-box">
          <div class="pdf-meta-item">총 학생 수: <span style="white-space: nowrap;">${summary.length}명</span></div>
          <div class="pdf-meta-item">벌점 대상자: <span style="white-space: nowrap; color: #b91c1c;">${summary.filter(s => s.totalPoints > 0).length}명</span></div>
        </div>
      </div>

      <table class="pdf-table">
        <thead>
          <tr>
            <th style="width: 45px;">순위</th>
            <th style="width: 50px;">번호</th>
            <th style="width: 120px; text-align: left; padding-left: 12px;">이름</th>
            <th style="width: 50px;">반</th>
            <th style="width: 70px;">자리번호</th>
            <th style="width: 60px; color: #b91c1c;">총벌점</th>
            <th>지각</th>
            <th>태블릿</th>
            <th>결과</th>
            <th>잡담</th>
            <th>졸음</th>
            <th>기타</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHTML}
        </tbody>
      </table>

      <div class="pdf-footer">
        <div>${serviceName} 학생생활지도부</div>
        <div>출력일시: ${new Date().toLocaleDateString('ko-KR')}</div>
      </div>
    `;

    zone.appendChild(doc);
    const filename = `${serviceName}_벌점관리_집계표.pdf`;
    await this.generatePDFFromHTML(doc, filename, 'portrait');
  }

  /**
   * Helper: Generate structured attendance summary data for a date
   */
  static getAttendanceSummaryForDate(dateStr) {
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

    // 2. 인정결과 (전체 교시 종합, 시작/종료/번호 다중 정렬, 온전한 교시 범위)
    const resLines = buildMergedExcusedResults(dateStr, 'all');

    // 3. 미인정결과
    const allChecks = store.getAttendanceChecks(dateStr);
    const unexcusedMap = new Map();
    ATTEND_PERIODS.filter(p => !isPeriodEnded(dateStr, p.id)).forEach(p => {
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

    // 4. 졸음 경고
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

    // 5. 당일 벌점
    const demerits = store.getDemerits().filter(d => d.date === dateStr);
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

    return { absLines, resLines, unexcusedLines, warnLines, demeritLines };
  }

  /**
   * Export Single Date Handover Sheet to PDF
   */
  static async exportHandover(dateStr) {
    const serviceName = store.getServiceName();
    const zone = this.getRenderZone();
    zone.innerHTML = '';

    const doc = document.createElement('div');
    doc.className = 'pdf-document';
    doc.style.fontFamily = `'Pretendard', sans-serif`;

    const dateObj = new Date(dateStr + 'T00:00:00');
    const dayMap = ['일', '월', '화', '수', '목', '금', '토'];
    const dayLabel = dayMap[dateObj.getDay()];

    const noteContent = store.getHandoverNote(dateStr) || '';
    const { absLines, resLines, unexcusedLines, warnLines, demeritLines } = this.getAttendanceSummaryForDate(dateStr);

    doc.innerHTML = `
      <div class="pdf-header">
        <div>
          <div class="pdf-service-title">${serviceName} 일일 인수인계서</div>
          <div class="pdf-doc-subtitle">출석체크 전체 교시 종합 현황 및 인수인계 전달사항</div>
        </div>
        <div class="pdf-meta-badge-box">
          <div class="pdf-meta-item">일자: <span style="white-space: nowrap; font-weight: 700;">${dateStr} (${dayLabel}요일)</span></div>
          <div class="pdf-meta-item">출력일시: <span style="white-space: nowrap;">${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span></div>
        </div>
      </div>

      <!-- Top Section: 당일 출석체크 결과 (전체 교시 종합) -->
      <div style="border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; background-color: #f8fafc; margin-top: 14px; margin-bottom: 16px;">
        <div style="font-size: 13.5px; font-weight: 800; color: #0f172a; border-bottom: 2px solid #0284c7; padding-bottom: 6px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between;">
          <span>📋 당일 출석체크 결과 (전체 교시 종합)</span>
          <span style="font-size: 11.5px; color: #64748b; font-weight: 600;">기준일: ${dateStr} (${dayLabel})</span>
        </div>
        <div style="font-size: 12px; line-height: 1.65; color: #334155; display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
          <div>
            <div style="margin-bottom: 8px;">
              <strong style="color: #0369a1; font-size: 12.5px;"># 인정결석 (${absLines.length}명)</strong><br/>
              ${absLines.length ? absLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
            </div>
            <div style="margin-bottom: 8px;">
              <strong style="color: #b45309; font-size: 12.5px;"># 인정결과 (${resLines.length}명)</strong><br/>
              ${resLines.length ? resLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
            </div>
            <div style="margin-bottom: 8px;">
              <strong style="color: #b91c1c; font-size: 12.5px;"># 미인정결과 (${unexcusedLines.length}명)</strong><br/>
              ${unexcusedLines.length ? unexcusedLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
            </div>
          </div>
          <div>
            <div style="margin-bottom: 8px;">
              <strong style="color: #4338ca; font-size: 12.5px;"># 졸음 경고 (${(store.getSleepWarnings(dateStr)['1']?.length || 0) + (store.getSleepWarnings(dateStr)['2']?.length || 0)}명)</strong><br/>
              ${warnLines.length ? warnLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
            </div>
            <div style="margin-bottom: 8px;">
              <strong style="color: #dc2626; font-size: 12.5px;"># 당일 벌점 (${demeritLines.length}명)</strong><br/>
              ${demeritLines.length ? demeritLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Section: 인수인계 메모장 -->
      <div style="border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; background-color: #ffffff; margin-bottom: 16px; min-height: 300px;">
        <div style="font-size: 13.5px; font-weight: 800; color: #0f172a; border-bottom: 2px solid #7c3aed; padding-bottom: 6px; margin-bottom: 12px;">
          📝 인수인계 및 업무 전달사항
        </div>
        <div style="font-size: 12.5px; line-height: 1.7; color: #1e293b;">
          ${noteContent ? (noteContent.includes('<') && noteContent.includes('>') ? noteContent : noteContent.replace(/\n/g, '<br/>')) : '<span style="color:#94a3b8;">- 작성된 인수인계 내용이 없습니다.</span>'}
        </div>
      </div>

      <div class="pdf-footer" style="margin-top: 20px;">
        <div>${serviceName} 학생생활지도 및 관리부</div>
        <div>인수인계 확인자: ________________ (서명)</div>
      </div>
    `;

    zone.appendChild(doc);
    const filename = `${serviceName}_인수인계서_${dateStr}.pdf`;
    await this.generatePDFFromHTML(doc, filename, 'portrait');
  }

  /**
   * Export All Handover Sheets to Compiled Multi-Page PDF
   */
  static async exportAllHandovers() {
    const serviceName = store.getServiceName();
    const allNotes = store.getAllHandoverNotes();
    const dates = Object.keys(allNotes).sort();

    if (dates.length === 0) {
      alert('저장된 인수인계 내역이 없습니다.');
      return;
    }

    const zone = this.getRenderZone();
    zone.innerHTML = '';

    const doc = document.createElement('div');
    doc.className = 'pdf-document';
    doc.style.fontFamily = `'Pretendard', sans-serif`;

    const dayMap = ['일', '월', '화', '수', '목', '금', '토'];

    const sectionsHTML = dates.map((dateStr, idx) => {
      const dateObj = new Date(dateStr + 'T00:00:00');
      const dayLabel = dayMap[dateObj.getDay()];
      const note = allNotes[dateStr] || '';
      const { absLines, resLines, unexcusedLines, warnLines, demeritLines } = this.getAttendanceSummaryForDate(dateStr);

      return `
        <div style="${idx > 0 ? 'page-break-before: always;' : ''} margin-bottom: 24px;">
          <!-- Date Header -->
          <div style="background: linear-gradient(135deg, #1e293b, #0f172a); color: #ffffff; padding: 10px 16px; border-radius: 6px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <strong style="font-size: 14px;">📅 ${dateStr} (${dayLabel}요일) 인수인계서</strong>
            <span style="font-size: 11.5px; opacity: 0.85;">${serviceName}</span>
          </div>

          <!-- Top Attendance Summary for Date -->
          <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px 14px; background-color: #f8fafc; margin-bottom: 12px;">
            <div style="font-size: 12.5px; font-weight: 800; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 8px;">
              📋 당일 출석체크 결과 (전체 교시 종합)
            </div>
            <div style="font-size: 11.5px; line-height: 1.6; color: #334155; display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div>
                <div style="margin-bottom: 6px;">
                  <strong style="color: #0369a1;"># 인정결석 (${absLines.length}명)</strong><br/>
                  ${absLines.length ? absLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
                </div>
                <div style="margin-bottom: 6px;">
                  <strong style="color: #b45309;"># 인정결과 (${resLines.length}명)</strong><br/>
                  ${resLines.length ? resLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
                </div>
                <div style="margin-bottom: 6px;">
                  <strong style="color: #b91c1c;"># 미인정결과 (${unexcusedLines.length}명)</strong><br/>
                  ${unexcusedLines.length ? unexcusedLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
                </div>
              </div>
              <div>
                <div style="margin-bottom: 6px;">
                  <strong style="color: #4338ca;"># 졸음 경고 (${(store.getSleepWarnings(dateStr)['1']?.length || 0) + (store.getSleepWarnings(dateStr)['2']?.length || 0)}명)</strong><br/>
                  ${warnLines.length ? warnLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
                </div>
                <div style="margin-bottom: 6px;">
                  <strong style="color: #dc2626;"># 당일 벌점 (${demeritLines.length}명)</strong><br/>
                  ${demeritLines.length ? demeritLines.join('<br/>') : '<span style="color:#94a3b8;">- 없음</span>'}
                </div>
              </div>
            </div>
          </div>

          <!-- Handover Memo for Date -->
          <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; background-color: #ffffff; min-height: 180px; margin-bottom: 16px;">
            <div style="font-size: 12.5px; font-weight: 800; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 8px;">
              📝 인수인계 및 전달사항
            </div>
            <div style="font-size: 12px; line-height: 1.65; color: #1e293b;">
              ${note ? (note.includes('<') && note.includes('>') ? note : note.replace(/\n/g, '<br/>')) : '<span style="color:#94a3b8;">- 작성된 인수인계 내용이 없습니다.</span>'}
            </div>
          </div>
        </div>
      `;
    }).join('');

    doc.innerHTML = `
      <div class="pdf-header">
        <div>
          <div class="pdf-service-title">${serviceName} 전체 인수인계서</div>
          <div class="pdf-doc-subtitle">기간별 전체 출석체크 종합 및 인수인계 기록 (${dates[0]} ~ ${dates[dates.length - 1]})</div>
        </div>
        <div class="pdf-meta-badge-box">
          <div class="pdf-meta-item">총 기록일수: <span style="white-space: nowrap; font-weight: 700;">${dates.length}일</span></div>
        </div>
      </div>

      <div style="margin-top: 16px;">
        ${sectionsHTML}
      </div>

      <div class="pdf-footer" style="margin-top: 24px; text-align: right;">
        <div>출력일시: ${new Date().toLocaleDateString('ko-KR')}</div>
      </div>
    `;

    zone.appendChild(doc);
    const filename = `${serviceName}_전체_인수인계서.pdf`;
    await this.generatePDFFromHTML(doc, filename, 'portrait');
  }
}
