import type { LiveReviewRound } from '../types';

export interface LiveSaveLinkGestureState {
  bound: LiveReviewRound | null;
  /** Set when a press began on an inert link or its save was invalidated: keep
   * blocking until its click/auxclick ends. `bound` can be null then. */
  blockActivation: boolean;
}

export const EMPTY_LIVE_SAVE_LINK_GESTURE: LiveSaveLinkGestureState = { bound: null, blockActivation: false };

export type LiveSaveLinkGestureEvent =
  /** Pointer down: always the start of a new press. */
  | { type: 'press'; round: LiveReviewRound; disabled: boolean }
  /** Focus. */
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
    case 'press':
      if (event.disabled)
        return state.blockActivation ? state : { bound: state.bound, blockActivation: true };
      // An earlier press that produced no click cannot block this one.
      if (state.bound === event.round && !state.blockActivation) return state;
      return { bound: event.round, blockActivation: false };
    case 'bind':
      if (event.disabled || state.blockActivation) return state;
      if (state.bound === event.round) return state;
      return { bound: event.round, blockActivation: false };
    case 'pointerup':
      if (!event.invalidated || (!state.bound && !state.blockActivation)) return state;
      if (!event.onLink) return EMPTY_LIVE_SAVE_LINK_GESTURE;
      return state.blockActivation ? state : { ...state, blockActivation: true };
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

/** A held Enter repeats after the first keydown released the binding, so every
 * repeat is blocked. Space only counts while the link is inert. */
export function liveSaveLinkKeyBlocked(
  state: LiveSaveLinkGestureState, disabled: boolean, key: string, repeat: boolean,
) {
  if (key === 'Enter' && repeat) return true;
  return (key === 'Enter' || key === ' ') && liveSaveLinkActivationBlocked(state, disabled);
}
