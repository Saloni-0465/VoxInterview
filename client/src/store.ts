import { create } from 'zustand';

export type InterviewConfig = { topic: string; level: string; duration: number; style: string };
type Store = { config: InterviewConfig; setConfig: (value: Partial<InterviewConfig>) => void; token: string | null; setToken: (token: string | null) => void };
export const useStore = create<Store>((set) => ({
  config: { topic: 'System design', level: 'Intermediate', duration: 30, style: 'Conversational' },
  setConfig: (value) => set((state) => ({ config: { ...state.config, ...value } })),
  token: localStorage.getItem('vox_token'),
  setToken: (token) => { if (token) localStorage.setItem('vox_token', token); else localStorage.removeItem('vox_token'); set({ token }); },
}));
