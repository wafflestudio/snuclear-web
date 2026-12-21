import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  usePracticeWindow,
  useCaptcha,
  useCourseSelection,
  usePracticeTimer,
  useRegistrationAttempt,
  PracticeClock,
  WarningModal as RegistrationWarningModal,
  WaitingModal,
  SuccessModal,
  SortableCourseItem,
  type CourseData,
} from '@features/registration-practice';
import { useCartQuery } from '@features/cart-management';
import { createTutorialPreEnroll, useTourStore } from '@features/tour';
import { useModalStore } from '@shared/model/modalStore';
import { WarningModal } from '@shared/ui/Warning';
import './registration.css';

export default function Registration() {
  const tour = useTourStore();
  const isTourActive = tour.currentStep !== null;
  const { pipWindow, openWindow, closeWindow } = usePracticeWindow();
  const { openModal, closeModal } = useModalStore();
  const isPracticeEndOpen = useModalStore((s) =>
    s.openModals.has('registration/practiceEnd')
  );

  // Custom hooks
  const captcha = useCaptcha();
  const courseSelection = useCourseSelection();

  const timer = usePracticeTimer({
    pipWindow,
    openWindow,
    closeWindow,
    onPracticeEnd: () => openModal('registration/practiceEnd'),
  });

  const attempt = useRegistrationAttempt({
    isPracticeRunning: timer.isRunning,
    currentTime: timer.currentTime,
    selectedCourseId: courseSelection.selectedCourseId,
    selectedCourseInfo: courseSelection.selectedCourseInfo,
    validateCaptcha: captcha.validate,
    onCaptchaReset: captcha.reset,
    onSelectionClear: courseSelection.clear,
  });

  // Cart data and local course list management
  const { data: cartData } = useCartQuery(true, !isTourActive);
  const [localCourseList, setLocalCourseList] = useState<CourseData[]>([]);
  const [isDraggingActive, setIsDraggingActive] = useState(false);
  const [isGuideOpen, setGuideOpen] = useState(false);

  const hasUserReordered = useRef(false);

  useEffect(() => {
    if (!cartData || isDraggingActive) return;

    setLocalCourseList((prevList) => {
      if (prevList.length === 0) {
        return cartData.map((item) => ({
          preEnrollId: item.preEnrollId,
          course: item.course,
          cartCount: item.cartCount,
        }));
      }

      if (!hasUserReordered.current) {
        return cartData.map((item) => ({
          preEnrollId: item.preEnrollId,
          course: item.course,
          cartCount: item.cartCount,
        }));
      }

      const serverDataMap = new Map(
        cartData.map((item) => [item.course.id, item])
      );

      const updatedList = prevList
        .filter((local) => serverDataMap.has(local.course.id))
        .map((local) => {
          const serverItem = serverDataMap.get(local.course.id)!;
          return {
            preEnrollId: serverItem.preEnrollId,
            course: serverItem.course,
            cartCount: serverItem.cartCount,
          };
        });

      const existingIds = new Set(updatedList.map((item) => item.course.id));
      const newItems = cartData
        .filter((item) => !existingIds.has(item.course.id))
        .map((item) => ({
          preEnrollId: item.preEnrollId,
          course: item.course,
          cartCount: item.cartCount,
        }));

      return [...updatedList, ...newItems];
    });
  }, [cartData, isDraggingActive]);

  // Reset attempt state when practice starts
  useEffect(() => {
    if (timer.isRunning) {
      attempt.resetAttemptState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.isRunning]);

  const courseList = isTourActive
    ? [createTutorialPreEnroll(tour.cartCount)]
    : localCourseList.length > 0
      ? localCourseList
      : null;

  // Drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const handleDragStart = () => setIsDraggingActive(true);

  const handleDragEnd = (event: DragEndEvent) => {
    setIsDraggingActive(false);
    const { active, over } = event;

    if (over && active.id !== over.id) {
      hasUserReordered.current = true;
      setLocalCourseList((items) => {
        const oldIndex = items.findIndex(
          (item) => item.course.id === active.id
        );
        const newIndex = items.findIndex((item) => item.course.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  const { currentStep, setStep } = tour;
  const handlePracticeStartClick = async () => {
    if (!isTourActive) return timer.handleToggleWithCooldown();
    if (currentStep === 'registrationWaiting') {
      timer.stopClock();
      return;
    }
    if (currentStep !== 'registrationStart') return;

    const started = await timer.startClock(5);
    if (useTourStore.getState().currentStep !== 'registrationStart') return;
    if (!started) {
      tour.setError('팝업을 허용한 뒤 연습 모드를 다시 눌러 주세요.');
      return;
    }
    setStep('registrationWaiting');
  };

  useEffect(() => {
    if (currentStep !== 'registrationWaiting') return;
    const start = new Date(timer.currentTime);
    start.setHours(8, 30, 0, 0);
    if (!timer.isRunning) setStep('registrationStart');
    else if (timer.currentTime >= start) setStep('registrationCheck');
  }, [currentStep, setStep, timer.currentTime, timer.isRunning]);

  const handleCourseSelect = (courseData: CourseData) => {
    if (isTourActive) {
      if (tour.currentStep === 'registrationCheck') {
        tour.setStep('registrationCaptcha');
      }
      return;
    }

    courseSelection.handleSelectCourse(
      courseData.course.id,
      0,
      courseData.course.quota,
      courseData.cartCount,
      courseData.course.courseTitle,
      courseData.course.courseNumber,
      courseData.course.lectureNumber || ''
    );
  };

  const handleCaptchaChange = (value: string) => {
    captcha.setCaptchaInput(value);
    if (currentStep !== 'registrationCaptcha') return;
    const digits = value.replace(/\D/g, '');
    if (digits.length < 2) tour.setError('');
    else if (digits === captcha.captchaDigits.map((d) => d.value).join('')) {
      tour.setStep('registrationSubmit');
    } else {
      tour.setError('숫자가 일치하지 않습니다. 두 자리를 다시 입력해 주세요.');
    }
  };

  const handleSubmit = () => {
    if (isTourActive) {
      if (tour.currentStep === 'registrationSubmit') {
        tour.setStep('registrationGoHistory');
      }
      return;
    }

    attempt.handleRegisterAttempt();
  };

  const inlineClock = timer.isRunning && !pipWindow && (
    <time className="practiceInlineClock" role="timer" aria-label="연습 시각">
      {timer.currentTime.toTimeString().slice(0, 8)}
    </time>
  );

  return (
    <div className="registrationPage">
      <div className="containerX">
        <div className="regHeader">
          <h2 className="regTitle">수강신청</h2>
        </div>

        <div className="regTabs">
          <button className="regTabItem active">장바구니 보류강좌</button>
          <p className="regTabInfoText">
            ※ 장바구니 탭에서 담은 수를 수정할 수 있습니다.
            <br />※ 마우스 드래그를 통해 강의 순서를 변경할 수 있습니다.
            <br />※ 변경한 강의 순서는 페이지를 새로고침 하면 리셋됩니다.
          </p>
        </div>

        <div className="regMobilePracticeArea">
          <div
            className="mobilePracticeControls"
            data-tour-id="registration-clock"
          >
            <button
              data-tour-id="registration-start"
              className={`mobilePracticeToggleBtn ${timer.isRunning ? 'active' : ''}`}
              onClick={handlePracticeStartClick}
              disabled={timer.isCooldown}
              style={{
                cursor: timer.isCooldown ? 'not-allowed' : 'pointer',
                opacity: timer.isCooldown ? 0.6 : 1,
              }}
            >
              {timer.isCooldown
                ? '잠시 대기... (1.5s)'
                : timer.isRunning
                  ? '연습 종료 (Stop)'
                  : '연습 모드 (Start)'}
            </button>
            {inlineClock ||
              (!isTourActive && (
                <select
                  className="mobilePracticeDropdown"
                  value={timer.startOffset}
                  onChange={(e) => timer.setStartOffset(Number(e.target.value))}
                >
                  <option value={0} disabled hidden>
                    연습 시작 설정
                  </option>
                  <option value={60}>60초 전</option>
                  <option value={30}>30초 전</option>
                  <option value={15}>15초 전</option>
                </select>
              ))}
          </div>
          <p className="mobilePracticeInfo">
            {inlineClock
              ? '수강신청 시작 08:30:00'
              : isTourActive
                ? '튜토리얼은 신청 5초 전부터 시작합니다.'
                : '※ 타이머 기본값: 30초전 (8시 29분 30초)'}
          </p>
        </div>

        <div className="regInfoLine">
          신청가능학점 <span className="infoNum">21</span>학점 / 신청학점{' '}
          <span className="infoNum">0</span>학점 / 신청강좌{' '}
          <span className="infoNum">0</span>강좌
        </div>

        <div className="regContent">
          <div className="regLeftColumn">
            <hr className="regDarkSeparator" />
            {!courseList ? (
              <div className="regEmptyState">
                <svg
                  className="regEmptyIcon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="9" cy="21" r="1" />
                  <circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                </svg>

                <p className="regEmptyTitle">
                  담은 수가 정원을 초과한 강좌가 없습니다
                </p>
                <p className="regEmptyDesc">
                  수강신청 연습을 하려면 먼저 장바구니에서 강좌를 담고,
                  <br />
                  담은 수를 정원 이상으로 설정해 주세요.
                </p>

                <Link to="/cart" className="regEmptyCta">
                  장바구니로 가기
                  <svg viewBox="0 0 10 16" fill="none" aria-hidden="true">
                    <path
                      d="M1 1L8 8L1 15"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </Link>

                <button
                  type="button"
                  className="regEmptyGuideToggle"
                  aria-expanded={isGuideOpen}
                  onClick={() => setGuideOpen((prev) => !prev)}
                >
                  연습 시작 방법 {isGuideOpen ? '접기' : '자세히 보기'}
                  <svg
                    className={`regEmptyGuideChevron${isGuideOpen ? ' open' : ''}`}
                    viewBox="0 0 10 6"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M1 1.5L5 4.5L9 1.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {isGuideOpen && (
                  <ol className="regEmptyGuideSteps">
                    <li>
                      <span className="regEmptyStepNum">1</span>
                      <span className="regEmptyStepText">
                        <strong>장바구니에 강좌 담기</strong>
                        강좌 검색에서 연습할 강좌를 장바구니에 담습니다.
                      </span>
                    </li>
                    <li>
                      <span className="regEmptyStepNum">2</span>
                      <span className="regEmptyStepText">
                        <strong>담은 수를 정원 이상으로 설정</strong>
                        담은 수가 정원을 초과한 강좌만 선착순 수강신청 대상이
                        됩니다.
                      </span>
                    </li>
                    <li>
                      <span className="regEmptyStepNum">3</span>
                      <span className="regEmptyStepText">
                        <strong>이 페이지에서 연습 시작</strong>
                        연습 모드 버튼으로 실전처럼 수강신청을 연습합니다.
                      </span>
                    </li>
                  </ol>
                )}
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={courseList?.map((c) => c.course.id) ?? []}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="courseListContainer">
                    {courseList?.map((c) => (
                      <SortableCourseItem
                        key={c.course.id}
                        courseData={c}
                        isSelected={
                          isTourActive
                            ? [
                                'registrationCaptcha',
                                'registrationSubmit',
                                'registrationGoHistory',
                              ].includes(tour.currentStep ?? '')
                            : courseSelection.selectedCourseId === c.course.id
                        }
                        onSelect={() => handleCourseSelect(c)}
                        checkDataTourId={
                          isTourActive ? 'registration-course-check' : undefined
                        }
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>

          <div className="regRightColumn">
            <div className="regFloatingBox">
              <div
                className="regCaptchaRow"
                data-tour-id="registration-captcha"
              >
                <div className="regCaptchaDisplay">
                  {captcha.captchaDigits.map((digit, index) => (
                    <span
                      key={index}
                      className="regCaptchaDigit"
                      style={{
                        transform: `rotate(${digit.rotation}deg) translateY(${digit.yOffset}px) translateX(${digit.xOffset}px)`,
                        color: digit.color,
                        fontSize: `${digit.fontSize}px`,
                      }}
                    >
                      {digit.value}
                    </span>
                  ))}
                </div>
                <div className="regInputWrapper">
                  <input
                    className="regCaptchaInput"
                    placeholder="입 력"
                    name="captchaInput"
                    autoComplete="off"
                    value={captcha.captchaInput}
                    onChange={(e) => handleCaptchaChange(e.target.value)}
                    aria-label="인증번호 두 자리"
                    maxLength={2}
                  />
                </div>
              </div>

              <button
                className="regSubmitBtn"
                onClick={handleSubmit}
                data-tour-id="registration-submit"
              >
                수강신청
              </button>
            </div>

            <div className="practiceArea" data-tour-id="registration-clock">
              <button
                className={`practiceToggleBtn ${timer.isRunning ? 'active' : ''}`}
                onClick={handlePracticeStartClick}
                disabled={timer.isCooldown}
                data-tour-id="registration-start"
                style={{
                  cursor: timer.isCooldown ? 'not-allowed' : 'pointer',
                  opacity: timer.isCooldown ? 0.6 : 1,
                  transition: 'all 0.2s ease',
                }}
              >
                {timer.isCooldown
                  ? '잠시 대기... (1.5s)'
                  : timer.isRunning
                    ? '연습 종료 (Stop)'
                    : '연습 모드 (Start)'}
              </button>
              {inlineClock ||
                (!isTourActive && (
                  <>
                    <select
                      className="timeSettingDropdown"
                      value={timer.startOffset}
                      onChange={(e) =>
                        timer.setStartOffset(Number(e.target.value))
                      }
                    >
                      <option value={0} disabled hidden>
                        연습 시작 설정
                      </option>
                      <option value={60}>60초 전</option>
                      <option value={30}>30초 전</option>
                      <option value={15}>15초 전</option>
                    </select>
                    <p className="timeSettingInfo">
                      ※ 타이머 기본값: 30초전
                      <br />
                      (8시 29분 30초)
                    </p>
                  </>
                ))}
            </div>
          </div>
        </div>
      </div>

      <div className="regMobileBottomBar">
        <div
          data-tour-id="registration-captcha"
          className="regMobileCaptchaGroup"
        >
          <div className="regMobileCaptcha">
            {captcha.captchaDigits.map((digit, index) => (
              <span
                key={index}
                className="regCaptchaDigit"
                style={{
                  transform: `rotate(${digit.rotation}deg) translateY(${digit.yOffset}px) translateX(${digit.xOffset}px)`,
                  color: digit.color,
                  fontSize: `${digit.fontSize}px`,
                }}
              >
                {digit.value}
              </span>
            ))}
          </div>
          <div className="regMobileInput">
            <input
              className="regMobileCaptchaInput"
              placeholder="입 력"
              name="mobileCaptchaInput"
              inputMode="numeric"
              aria-label="인증번호 두 자리"
              autoComplete="off"
              value={captcha.captchaInput}
              onChange={(e) => handleCaptchaChange(e.target.value)}
            />
          </div>
        </div>
        <button
          data-tour-id="registration-submit"
          className="regMobileSubmitBtn"
          onClick={handleSubmit}
        >
          수강신청
        </button>
      </div>

      {pipWindow &&
        createPortal(
          <PracticeClock currentTime={timer.currentTime} />,
          pipWindow.document.body
        )}

      {attempt.waitingInfo &&
        createPortal(
          <WaitingModal
            initialQueueCount={attempt.waitingInfo.count}
            initialWaitSeconds={attempt.waitingInfo.seconds}
            onComplete={attempt.proceedToApiCall}
          />,
          document.body
        )}

      {attempt.showSuccessModal &&
        createPortal(
          <SuccessModal
            onKeep={() => attempt.handleSuccessClose(false)}
            onGoToHistory={() => attempt.handleSuccessClose(true)}
          />,
          document.body
        )}

      {attempt.warningType !== 'none' &&
        createPortal(
          <RegistrationWarningModal
            warningType={attempt.warningType}
            onClose={() => {
              attempt.setWarningType('none');
              courseSelection.clear();
            }}
            courseTitle={courseSelection.selectedCourseInfo?.title ?? null}
            courseNumber={
              courseSelection.selectedCourseInfo?.courseNumber ?? null
            }
            lectureNumber={
              courseSelection.selectedCourseInfo?.lectureNumber ?? null
            }
          />,
          document.body
        )}

      {isPracticeEndOpen &&
        createPortal(
          <WarningModal.Alert
            isOpen={isPracticeEndOpen}
            onClose={() => closeModal('registration/practiceEnd')}
            icon="warning"
            title="연습 시간이 종료되었습니다! (08:33)"
          />,
          document.body
        )}
    </div>
  );
}
