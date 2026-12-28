import {
  type PlayTurnToken,
  getPlayTurnToken,
} from '../../../shared/constants/preview-instance.ts';

// How long a preview may take to start afterEach after completed.
export const COMPLETED_GRACE_MS = 100;

export class FrameActivity {
  private readonly turns = new Set<PlayTurnToken>();
  private renders = 0;
  private terminalPhase?: 'completed' | 'finished';
  private pendingCompletions = 0;
  private timer?: ReturnType<typeof setTimeout>;

  get hasTurns() {
    return this.turns.size > 0;
  }

  requestTurn(payload: unknown) {
    const token = getPlayTurnToken(payload);
    if (token !== undefined) {
      // Previews that request a play turn always send finished, even when play throws.
      this.expectFinished();
      this.turns.add(token);
    }
  }

  endTurn(payload: unknown) {
    const token = getPlayTurnToken(payload);
    return token !== undefined && this.turns.delete(token);
  }

  isQuiet(phase: string | undefined) {
    return (
      !this.hasTurns &&
      this.renders === 0 &&
      (!phase ||
        phase === 'aborted' ||
        phase === 'errored' ||
        phase === 'finished' ||
        (phase === 'completed' && this.terminalPhase === 'completed'))
    );
  }

  private expectFinished() {
    this.cancelPending();
    this.terminalPhase = 'finished';
  }

  cancelPending() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pendingCompletions = 0;
  }

  resetRenders() {
    this.cancelPending();
    this.renders = 0;
  }

  recordPhase(phase: string) {
    if (phase === 'preparing') {
      this.resetRenders();
    } else if (phase === 'loading') {
      this.renders++;
    } else if (phase === 'completing' || phase === 'afterEach' || phase === 'finished') {
      this.expectFinished();
    }

    if (phase === 'finished' || phase === 'aborted') {
      this.renders = Math.max(0, this.renders - 1);
    }
  }

  // Only the pool can reuse older composed previews. Their last event is completed or a
  // story exception. A single play can emit errored twice, so it cannot count as a render end.
  legacyEnd(onEnd: () => void) {
    if (this.terminalPhase === 'completed') {
      this.renders = Math.max(0, this.renders - 1);
    } else if (!this.terminalPhase) {
      this.pendingCompletions++;
      this.timer ??= setTimeout(() => {
        this.terminalPhase = 'completed';
        this.renders = Math.max(0, this.renders - this.pendingCompletions);
        this.pendingCompletions = 0;
        this.timer = undefined;
        onEnd();
      }, COMPLETED_GRACE_MS);
    }
  }
}
