// How buzzer messages travel between the host's game and the phones. The game only uses these
// interfaces, so the peer-to-peer version (peerTransport.ts) can be swapped for a hosted
// service such as Firebase or Supabase by writing another BuzzerTransport.

export type TransportError =
  /** Another room already has this code: pick another and try again. */
  | 'codeTaken'
  /** No room with this code (the host closed it, or the code is wrong). */
  | 'noRoom'
  /** Couldn't reach the service, or the network blocked the connection. */
  | 'network';

export interface HostRoomHandlers {
  /** The room is open and phones can join. */
  onReady(): void;
  onPhoneJoined(phoneId: string): void;
  onPhoneLeft(phoneId: string): void;
  /** A message from a phone. Unchecked: phones are other people's devices. */
  onMessage(phoneId: string, data: unknown): void;
  onError(error: TransportError): void;
}

export interface HostRoom {
  send(phoneId: string, message: unknown): void;
  close(): void;
}

export interface PhoneHandlers {
  onOpen(): void;
  onMessage(data: unknown): void;
  /** The connection to the host dropped (it may be possible to join again). */
  onClose(): void;
  onError(error: TransportError): void;
}

export interface PhoneConnection {
  send(message: unknown): void;
  close(): void;
}

export interface BuzzerTransport {
  openRoom(code: string, handlers: HostRoomHandlers): HostRoom;
  joinRoom(code: string, handlers: PhoneHandlers): PhoneConnection;
}
