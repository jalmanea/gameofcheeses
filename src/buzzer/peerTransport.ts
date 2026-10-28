// Peer-to-peer buzzers with PeerJS: each phone connects straight to the host's browser over
// WebRTC. PeerJS's free public server only introduces them, so no server of our own is needed.
// Limits: some school and office networks block direct connections (there's no relay server),
// and the free introduction server comes with no guarantees.
import type { DataConnection, Peer as PeerType } from 'peerjs';
import type { BuzzerTransport, HostRoom, HostRoomHandlers, PhoneConnection, PhoneHandlers, TransportError } from './transport';

/** Peer ids are global on the public server, so room codes get a prefix of our own. */
const peerId = (code: string) => `game-of-cheeses-${code.toLowerCase()}`;

/** A phone that hasn't connected by now probably never will (blocked network). */
const CONNECT_TIMEOUT_MS = 15000;

// PeerJS is loaded only when buzzers are used, to keep it out of the main bundle.
const loadPeer = () => import('peerjs').then((m) => m.Peer);

function errorKind(type: string): TransportError {
  if (type === 'unavailable-id') return 'codeTaken';
  if (type === 'peer-unavailable') return 'noRoom';
  return 'network';
}

function openRoom(code: string, handlers: HostRoomHandlers): HostRoom {
  let peer: PeerType | null = null;
  let closed = false;
  const phones = new Map<string, DataConnection>();

  void loadPeer()
    .then((Peer) => {
      if (closed) return;
      peer = new Peer(peerId(code));
      peer.on('open', () => handlers.onReady());
      peer.on('connection', (conn) => {
        const id = conn.connectionId;
        const leave = () => {
          if (phones.delete(id)) handlers.onPhoneLeft(id);
        };
        conn.on('open', () => {
          phones.set(id, conn);
          handlers.onPhoneJoined(id);
        });
        conn.on('data', (data) => handlers.onMessage(id, data));
        conn.on('close', leave);
        conn.on('error', leave);
      });
      // Lost touch with the introduction server: phones already in stay connected, but new
      // ones can't join until we're back.
      peer.on('disconnected', () => {
        setTimeout(() => {
          if (!closed && peer && peer.disconnected && !peer.destroyed) peer.reconnect();
        }, 2000);
      });
      peer.on('error', (err) => {
        // A phone that vanished mid-connection isn't the room's problem.
        if (err.type === 'peer-unavailable') return;
        handlers.onError(errorKind(err.type));
      });
    })
    .catch(() => handlers.onError('network'));

  return {
    send(phoneId, message) {
      const conn = phones.get(phoneId);
      if (conn?.open) void conn.send(message);
    },
    close() {
      closed = true;
      phones.clear();
      peer?.destroy();
    },
  };
}

function joinRoom(code: string, handlers: PhoneHandlers): PhoneConnection {
  let peer: PeerType | null = null;
  let conn: DataConnection | null = null;
  let closed = false;
  let opened = false;
  const finish = (error?: TransportError) => {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    peer?.destroy();
    if (error) handlers.onError(error);
    else handlers.onClose();
  };
  const timeout = setTimeout(() => {
    if (!opened) finish('network');
  }, CONNECT_TIMEOUT_MS);

  void loadPeer()
    .then((Peer) => {
      if (closed) return;
      peer = new Peer();
      peer.on('open', () => {
        conn = peer!.connect(peerId(code), { reliable: true });
        conn.on('open', () => {
          opened = true;
          clearTimeout(timeout);
          handlers.onOpen();
        });
        conn.on('data', (data) => handlers.onMessage(data));
        conn.on('close', () => finish());
        conn.on('error', () => finish(opened ? undefined : 'network'));
      });
      peer.on('error', (err) => finish(opened && err.type !== 'peer-unavailable' ? undefined : errorKind(err.type)));
    })
    .catch(() => finish('network'));

  return {
    send(message) {
      if (conn?.open) void conn.send(message);
    },
    close() {
      closed = true;
      clearTimeout(timeout);
      peer?.destroy();
    },
  };
}

export const peerTransport: BuzzerTransport = { openRoom, joinRoom };
