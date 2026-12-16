import { create } from 'zustand';
import type { TourStep } from './types';

interface TourState {
  currentStep: TourStep | null;
  hasPrompted: boolean;
  cartCount: number;
  error: string;
  start: () => void;
  stop: () => void;
  setStep: (step: TourStep) => void;
  setError: (error: string) => void;
}

export const useTourStore = create<TourState>((set) => ({
  currentStep: null,
  hasPrompted: false,
  cartCount: 0,
  error: '',
  start: () =>
    set({
      currentStep: 'searchType',
      hasPrompted: true,
      cartCount: 0,
      error: '',
    }),
  stop: () => set({ currentStep: null, error: '' }),
  setStep: (currentStep) => set({ currentStep, error: '' }),
  setError: (error) => set({ error }),
}));
