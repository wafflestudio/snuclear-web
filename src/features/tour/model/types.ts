export type TourStep =
  | 'searchType'
  | 'searchCheck'
  | 'searchAddToCart'
  | 'searchGoToCart'
  | 'cartCount'
  | 'cartGoRegistration'
  | 'registrationStart'
  | 'registrationWaiting'
  | 'registrationCheck'
  | 'registrationCaptcha'
  | 'registrationSubmit'
  | 'registrationGoHistory'
  | 'historyResult';

export interface TourStatusResponse {
  shouldShow: boolean;
  publishedAt: string;
  completedAt?: string | null;
}

export interface TourCompletionRequest {
  publishedAt: string;
}
