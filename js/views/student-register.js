/**
 * View: Student Registration (학생 등록)
 * Registration Flow:
 * Form Submit -> Validation -> Store addStudent -> Toast -> Immediately navigate to Student Schedule Editor
 */

import { store } from '../store.js';
import { getClassByStudentNumber, getSeatNumber } from '../config.js';

export class StudentRegisterView {
  constructor(app) {
    this.app = app;
    this.initialStudentNumber = null;
  }

  setInitialStudentNumber(num) {
    this.initialStudentNumber = num;
  }

  render(container) {
    const presetNum = this.initialStudentNumber || '';
    this.initialStudentNumber = null;

    container.innerHTML = `
      <div style="max-width: 560px; margin: 20px auto 40px;">
        <div style="margin-bottom: 24px; text-align: center;">
          <h1 class="page-title" style="font-size: 24px; font-weight: 800; color: var(--slate-900);">학생 등록</h1>
          <p style="color: var(--slate-500); font-size: 14px; margin-top: 6px;">
            학생 번호와 이름을 입력하면 반과 자리번호가 자동으로 배정됩니다.
          </p>
        </div>

        <div class="card" style="padding: 28px;">
        <form id="student-reg-form">
          <div class="form-group">
            <label class="form-label" for="reg-student-number">
              학생 번호 <span class="required-star">*</span>
            </label>
            <input 
              type="number" 
              id="reg-student-number" 
              class="form-input" 
              placeholder="1 ~ 85 사이의 숫자를 입력하세요" 
              min="1" 
              max="85" 
              value="${presetNum}"
              required
              autocomplete="off"
            />
            <div class="form-hint">1~85 사이의 숫자만 입력하세요.</div>
            <div id="reg-number-error" class="form-error" style="display: none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="reg-student-name">
              학생 이름 <span class="required-star">*</span>
            </label>
            <input 
              type="text" 
              id="reg-student-name" 
              class="form-input" 
              placeholder="학생 이름을 입력하세요" 
              required
              autocomplete="off"
            />
            <div id="reg-name-error" class="form-error" style="display: none;"></div>
          </div>

          <!-- Live Automatic Assignment Preview Box -->
          <div id="auto-assign-preview" style="background-color: var(--slate-50); border: 1px dashed var(--slate-300); border-radius: var(--radius-md); padding: 14px 16px; margin-bottom: 20px; display: none; transition: all var(--transition-fast);">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
              <div style="font-size: 12px; font-weight: 700; color: var(--slate-600);">자동 배정 정보 미리보기</div>
              <div id="preview-status-badge"></div>
            </div>
            <div style="display: flex; gap: 16px; align-items: center; flex-wrap: wrap;">
              <div>
                <span style="font-size: 12px; color: var(--slate-500);">배정 반:</span>
                <span id="preview-class" class="badge badge-p2" style="margin-left: 4px;">P2반</span>
              </div>
              <div>
                <span style="font-size: 12px; color: var(--slate-500);">자리번호:</span>
                <span id="preview-seat" class="badge badge-seat" style="margin-left: 4px;">P2-01</span>
              </div>
              <div id="preview-student-group" style="display: none;">
                <span style="font-size: 12px; color: var(--slate-500);">등록 학생:</span>
                <strong id="preview-student-name" style="margin-left: 4px; font-size: 13px; color: #b91c1c; font-weight: 700;">-</strong>
              </div>
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: 12px; margin-top: 24px;">
            <button type="button" class="btn btn-secondary" onclick="window.app.navigate('student-list')">
              취소
            </button>
            <button type="submit" id="btn-submit-reg" class="btn btn-primary" style="flex: 1; padding: 10px 20px;">
              등록 및 시간표 설정 이동
            </button>
          </div>
        </form>
      </div>
    </div>
    `;

    this.bindEvents(container);
  }

  bindEvents(container) {
    const numInput = container.querySelector('#reg-student-number');
    const nameInput = container.querySelector('#reg-student-name');
    const form = container.querySelector('#student-reg-form');
    const previewBox = container.querySelector('#auto-assign-preview');
    const previewStatusBadge = container.querySelector('#preview-status-badge');
    const previewClass = container.querySelector('#preview-class');
    const previewSeat = container.querySelector('#preview-seat');
    const previewStudentGroup = container.querySelector('#preview-student-group');
    const previewStudentName = container.querySelector('#preview-student-name');
    const numError = container.querySelector('#reg-number-error');
    const nameError = container.querySelector('#reg-name-error');

    // Live preview update
    const updatePreview = () => {
      const val = parseInt(numInput.value, 10);
      numError.style.display = 'none';

      if (!isNaN(val) && val >= 1 && val <= 85) {
        const cls = getClassByStudentNumber(val);
        const seat = getSeatNumber(val);
        const existingStudent = store.getStudent(val);

        previewClass.textContent = cls + '반';
        previewClass.className = `badge badge-${cls.toLowerCase()}`;
        previewSeat.textContent = seat;

        if (existingStudent) {
          previewBox.style.backgroundColor = '#fef2f2';
          previewBox.style.borderColor = '#fca5a5';
          previewStatusBadge.innerHTML = `<span style="font-size: 12px; font-weight: 700; color: #dc2626;">이미 선택된 좌석입니다.</span>`;
          previewStudentGroup.style.display = 'block';
          previewStudentName.textContent = existingStudent.name;
        } else {
          previewBox.style.backgroundColor = '#f8fafc';
          previewBox.style.borderColor = 'var(--slate-300)';
          previewStatusBadge.innerHTML = `<span style="font-size: 12px; font-weight: 700; color: #16a34a;">✓ 등록 가능한 좌석입니다</span>`;
          previewStudentGroup.style.display = 'none';
          previewStudentName.textContent = '';
        }

        previewBox.style.display = 'block';
      } else {
        previewBox.style.display = 'none';
      }
    };

    numInput.addEventListener('input', updatePreview);

    // Initial check if number is prefilled
    if (numInput.value) {
      updatePreview();
      setTimeout(() => {
        nameInput.focus();
      }, 50);
    }

    // Form submission
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      numError.style.display = 'none';
      nameError.style.display = 'none';

      const numVal = parseInt(numInput.value, 10);
      const nameVal = nameInput.value.trim();

      if (isNaN(numVal) || numVal < 1 || numVal > 85) {
        numError.textContent = '학생 번호는 1부터 85 사이의 숫자를 입력해야 합니다.';
        numError.style.display = 'block';
        numInput.focus();
        return;
      }

      if (!nameVal) {
        nameError.textContent = '학생 이름을 입력해 주세요.';
        nameError.style.display = 'block';
        nameInput.focus();
        return;
      }

      try {
        const created = store.addStudent({
          studentNumber: numVal,
          name: nameVal
        });

        this.app.showToast(`학생 [${created.seatNumber} ${created.name}] 등록 완료! 시간표 설정으로 이동합니다.`, 'success');

        // Immediate automatic navigation to the newly created student's schedule page
        this.app.navigate('student-schedule', { studentNumber: created.studentNumber });

      } catch (err) {
        numError.textContent = err.message;
        numError.style.display = 'block';
      }
    });
  }
}
