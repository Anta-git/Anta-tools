interface Sample {
  offset: number;
  roundTrip: number;
}

const KEEP = 12;

/**
 * Estimates the room's clock from this computer's. Each ping says what time the
 * room had it, somewhere between sending and hearing back. Assuming halfway is
 * wrong by at most half the round trip, so the quickest ping gives the best answer.
 */
export class RoomClock {
  private samples: Sample[] = [];

  add(sentAt: number, roomTime: number, receivedAt: number): void {
    const roundTrip = receivedAt - sentAt;
    this.samples.push({ offset: roomTime + roundTrip / 2 - receivedAt, roundTrip });
    if (this.samples.length > KEEP) this.samples.shift();
  }

  private best(): Sample | undefined {
    return this.samples.reduce<Sample | undefined>(
      (best, sample) => (best && best.roundTrip <= sample.roundTrip ? best : sample),
      undefined,
    );
  }

  get synced(): boolean {
    return this.samples.length > 0;
  }

  get roundTrip(): number | null {
    return this.best()?.roundTrip ?? null;
  }

  /** The room's time at a given `performance.now()`. */
  roomTime(localTime: number): number {
    return localTime + (this.best()?.offset ?? 0);
  }

  localTime(roomTime: number): number {
    return roomTime - (this.best()?.offset ?? 0);
  }
}
