import type { LiveReviewRound } from '../types';

export interface LiveSaveLinkGestureState {
  bound: LiveReviewRound | null;
  /** Set when a press's save was invalidated: keep blocking until its click/auxclick ends. */
  blockActivation: boolean;
}

export const EMPTY_LIVE_SAVE_LINK_GESTURE: LiveSaveLinkGestureState = { bound: null, blockActivation: false };

export type LiveSaveLinkGestureEvent =
  | { type: 'bind'; round: LiveReviewRound; disabled: boolean }
  | { type: 'pointerup'; onLink: boolean; invalidated: boolean }
  | { type: 'pointercancel' }
  | { type: 'focusmove' }
  | { type: 'blur' }
  | { type: 'activate'; disabled: boolean };

function empty(state: LiveSaveLinkGestureState) {
  return state.bound === null && !state.blockActivation ? state : EMPTY_LIVE_SAVE_LINK_GESTURE;
}

/** State transitions for a save link whose source can be republished mid-press. */
export function liveSaveLinkGesture(
  state: LiveSaveLinkGestureState,
  event: LiveSaveLinkGestureEvent,
): LiveSaveLinkGestureState {
  switch (event.type) {
    case 'bind':
      if (event.disabled || state.blockActivation) return state;
      if (state.bound === event.round) return state;
      return { bound: event.round, blockActivation: false };
    case 'pointerup':
      if (!state.bound || !event.invalidated) return state;
      return event.onLink
        ? { ...state, blockActivation: true }
        : EMPTY_LIVE_SAVE_LINK_GESTURE;
    case 'pointercancel':
    case 'focusmove':
    case 'blur':
      return empty(state);
    case 'activate':
      if (!event.disabled && !state.blockActivation) return state;
      return EMPTY_LIVE_SAVE_LINK_GESTURE;
  }
}

/** A press whose save changed during the gesture must not follow either revision. */
export function liveSaveLinkActivationBlocked(state: LiveSaveLinkGestureState, disabled: boolean) {
  return disabled || state.blockActivation;
}
