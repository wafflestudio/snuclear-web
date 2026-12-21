import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@features/auth';
import { WarningModal } from '@shared/ui/Warning';
import { completeTourApi, getTourStatusApi } from '../api/tourApi';
import { useIsDesktop } from '../model/useIsDesktop';
import { TOUR_KEYWORD, tutorialCourse } from '../model/tutorialCourse';
import { useTourStore } from '../model/tourStore';
import type { TourStep } from '../model/types';
import { supportsPracticeWindow } from '@shared/lib/practiceSupport';
import './tour.css';

const search = '1 / 4　강좌 검색';
const cart = '2 / 4　장바구니';
const registration = '3 / 4　수강신청';
const history = '4 / 4　수강신청내역';
const { quota } = tutorialCourse;

const steps: Record<
  Exclude<TourStep, 'searchGoToCart'>,
  [string, string, string]
> = {
  searchType: [
    search,
    'header-search-box',
    `‘${TOUR_KEYWORD}’를 입력한 뒤 Enter를 누르세요.`,
  ],
  searchCheck: [
    search,
    'search-course-check',
    `‘${TOUR_KEYWORD}’ 왼쪽의 체크 버튼을 누르세요.`,
  ],
  searchAddToCart: [
    search,
    'search-add-cart',
    '선택한 강좌를 연습하려면 ‘장바구니 담기’를 누르세요.',
  ],
  cartCount: [
    cart,
    'cart-count',
    `담은 수가 정원(${quota}명)을 넘어야 신청 연습을 할 수 있어요. ${quota + 1}을 입력하고 Enter를 누르세요.`,
  ],
  cartGoRegistration: [
    cart,
    'nav-registration',
    '정원을 넘었어요. 위쪽 메뉴에서 ‘수강신청’을 누르세요.',
  ],
  registrationStart: [
    registration,
    'registration-start',
    '‘연습 모드 (Start)’를 누르면 신청 5초 전부터 시계가 돌아요. 실제 연습에서는 15초, 30초, 60초 전 중에서 선택할 수 있어요.',
  ],
  registrationWaiting: [
    registration,
    'registration-start',
    '시계가 08:30:00을 가리키면 강좌를 선택하세요.',
  ],
  registrationCheck: [
    registration,
    'registration-course-check',
    '신청이 시작됐어요. 강좌 왼쪽의 체크 버튼을 누르세요.',
  ],
  registrationCaptcha: [
    registration,
    'registration-captcha',
    '왼쪽에 보이는 숫자 두 자리를 오른쪽 칸에 입력하세요.',
  ],
  registrationSubmit: [
    registration,
    'registration-submit',
    '‘수강신청’을 눌러 선택한 강좌를 신청하세요.',
  ],
  registrationGoHistory: [
    registration,
    'nav-enrollment-history',
    '신청을 마쳤어요. ‘수강신청내역’을 눌러 결과를 확인하세요.',
  ],
  historyResult: [
    history,
    'enrollment-result',
    `‘${TOUR_KEYWORD}’ 신청에 성공했어요. 튜토리얼을 마치면 예시 강좌는 사라집니다.`,
  ],
};

export function TourController() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const eligible = supportsPracticeWindow && !user?.admin;
  const [hideAgain, setHideAgain] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const { currentStep, hasPrompted, start, stop } = useTourStore();
  const { data } = useQuery({
    queryKey: ['tour', 'status', user?.id],
    queryFn: async () => (await getTourStatusApi()).data,
    enabled: eligible && !!user,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!user) useTourStore.setState(useTourStore.getInitialState());
    if (!eligible) stop();
  }, [eligible, user, stop]);

  useEffect(() => {
    if (!currentStep || !eligible) return;
    const path =
      currentStep === 'searchType'
        ? '/'
        : currentStep.startsWith('search')
          ? '/search'
          : currentStep.startsWith('cart')
            ? '/cart'
            : currentStep === 'historyResult'
              ? '/enrollment-history'
              : '/registration';
    if (pathname !== path) {
      navigate(
        path === '/search'
          ? `/search?query=${encodeURIComponent(TOUR_KEYWORD)}`
          : path,
        { replace: true }
      );
    }
  }, [currentStep, eligible, pathname, navigate]);

  const saveCompletion = async () => {
    if (!user) return;
    if (!data?.publishedAt) {
      setSaveFailed(true);
      return;
    }
    try {
      await completeTourApi({ publishedAt: data.publishedAt });
    } catch {
      setSaveFailed(true);
    }
  };

  if (!eligible) return null;
  return (
    <>
      <WarningModal.Confirm
        isOpen={pathname === '/' && !!data?.shouldShow && !hasPrompted}
        onCancel={() => {
          useTourStore.setState({ hasPrompted: true });
          if (hideAgain) void saveCompletion();
        }}
        onConfirm={start}
        icon="question"
        title="수강신청이 처음이신가요?"
        cancelLabel={hideAgain ? '닫기' : '나중에'}
        confirmLabel="튜토리얼 시작"
      >
        <p className="modal-subtitle">
          예시 강좌를 검색하고 신청해 보세요.
          <br />내 장바구니와 연습 기록은 그대로예요.
        </p>
        <label className="tourIntroCheck">
          <input
            type="checkbox"
            checked={hideAgain}
            onChange={(e) => setHideAgain(e.target.checked)}
          />
          다시 보지 않기
        </label>
      </WarningModal.Confirm>
      <WarningModal.Alert
        isOpen={saveFailed}
        onClose={() => setSaveFailed(false)}
        icon="warning"
      >
        <p className="warningText">
          완료 상태를 저장하지 못했습니다.
          <br />
          다음 로그인 때 안내가 다시 표시될 수 있습니다.
        </p>
      </WarningModal.Alert>
      {currentStep &&
        currentStep !== 'searchGoToCart' &&
        createPortal(
          exiting ? (
            <WarningModal.Confirm
              isOpen
              onCancel={() => setExiting(false)}
              onConfirm={() => {
                setExiting(false);
                stop();
              }}
              icon="question"
              title="튜토리얼을 종료하시겠습니까?"
              subtitle="상단 메뉴의 ‘튜토리얼’에서 다시 시작할 수 있어요."
              cancelLabel="계속하기"
              confirmLabel="종료하기"
            />
          ) : (
            <TourOverlay
              key={pathname + currentStep + isDesktop}
              step={currentStep}
              onExit={() => setExiting(true)}
              onFinish={() => {
                stop();
                void saveCompletion();
              }}
            />
          ),
          document.body
        )}
    </>
  );
}

function TourOverlay({
  step,
  onExit,
  onFinish,
}: {
  step: Exclude<TourStep, 'searchGoToCart'>;
  onExit: () => void;
  onFinish: () => void;
}) {
  const [title, id, message] = steps[step];
  const error = useTourStore((state) => state.error);
  const tooltip = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useLayoutEffect(() => {
    const target = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-tour-id="${id}"]`)
    ).find((element) => element.getClientRects().length > 0);
    if (!target) return;

    // Keep keyboard and pointer interaction on the highlighted control.
    const siblings: HTMLElement[] = [];
    for (
      let node = target;
      node.parentElement && node !== document.body;
      node = node.parentElement
    ) {
      if (node.parentElement === document.body) break;
      for (const sibling of node.parentElement.children) {
        if (
          sibling !== node &&
          sibling instanceof HTMLElement &&
          !sibling.inert
        ) {
          sibling.inert = true;
          siblings.push(sibling);
        }
      }
    }
    const measure = () => setRect(target.getBoundingClientRect());
    const control = target.querySelector('input') ?? target;
    if (step === 'historyResult' || step === 'registrationWaiting') {
      tooltip.current?.querySelector('button')?.focus();
    } else {
      control.focus({ preventScroll: true });
      if (control instanceof HTMLInputElement) control.select();
    }
    const bounds = target.getBoundingClientRect();
    if (
      bounds.bottom > window.innerHeight - 12 ||
      (bounds.top < 170 && !target.closest('header'))
    ) {
      target.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      siblings.forEach((node) => {
        node.inert = false;
      });
      observer.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [id, step]);

  const width = Math.min(312, window.innerWidth - 24);
  const center = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const left = Math.max(
    12,
    Math.min(center - width / 2, window.innerWidth - width - 12)
  );
  const above =
    rect && rect.bottom + 184 > window.innerHeight && rect.top > 184;
  const top = rect ? (above ? rect.top - 14 : rect.bottom + 14) : 180;
  return (
    <div className="tourLayer" data-tour-step={step}>
      {rect && (
        <div
          className="tourFocusRing"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}
      <div
        className={`tourTooltip ${above ? 'above' : ''}`}
        ref={tooltip}
        style={{ left, top, width }}
      >
        <span
          className="tourArrow"
          style={{ left: Math.max(12, Math.min(width - 20, center - left)) }}
        />
        <div role="status">
          <strong>{title}</strong>
          <p>{message}</p>
          {error && <p className="tourError">{error}</p>}
        </div>
        {step === 'historyResult' ? (
          <button className="tourFinish" onClick={onFinish}>
            튜토리얼 마치기
          </button>
        ) : (
          <button
            className="tourExit"
            onClick={onExit}
            aria-label="튜토리얼 종료"
          >
            종료
          </button>
        )}
      </div>
    </div>
  );
}
