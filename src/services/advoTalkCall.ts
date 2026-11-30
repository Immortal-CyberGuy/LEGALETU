import type { Socket } from 'socket.io-client';

export type CallPhase = 'idle' | 'incoming' | 'microphone' | 'ringing' | 'connecting' | 'connected';
export type CallView = { phase: CallPhase; muted: boolean; notice: string };
type Envelope = { consultationId: string; callId: string };
type Signal = Envelope & { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
type Call = {
  id: string;
  caller: boolean;
  announced: boolean;
  accepted: boolean;
  peer?: RTCPeerConnection;
  stream?: MediaStream;
  iceServers?: RTCIceServer[];
  waitingSignals: Signal[];
  waitingIce: RTCIceCandidateInit[];
  processing: Promise<void>;
  ringTimer?: ReturnType<typeof setTimeout>;
  connectionTimer?: ReturnType<typeof setTimeout>;
  disconnectTimer?: ReturnType<typeof setTimeout>;
};

const endReasons: Record<string, string> = {
  declined: 'Call declined.',
  cancelled: 'Call cancelled.',
  ended: 'Call ended.',
  disconnected: 'The other participant disconnected.',
  timeout: 'No answer. You can try calling again.',
  'answered-elsewhere': 'Another tab answered this call.',
  'consultation-ended': 'This consultation has ended.',
  left: 'The other participant left the consultation.'
};
const connectionFailure = 'The audio connection failed. Try again or continue by chat.';
const idle: CallView = { phase: 'idle', muted: false, notice: '' };

export function callAvailability() {
  if (!window.isSecureContext) return 'For microphone access, open LegalSetu on localhost or HTTPS.';
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    return 'This browser does not support voice calls. You can continue by chat.';
  }
  return '';
}

function microphoneError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Microphone access was denied. Allow it in your browser to make a voice call.';
    if (error.name === 'NotFoundError') return 'No microphone was found. Connect one and try again.';
    if (error.name === 'NotReadableError') return 'The microphone is busy or unavailable. Check your input device and try again.';
  }
  return 'Could not open the microphone. Check your input device and try again.';
}

export function openCallControls(socket: Socket, consultationId: string, show: (view: CallView) => void, play: (stream: MediaStream | null) => void) {
  let current: Call | undefined;
  let view = idle;
  function update(changes: Partial<CallView>) {
    view = { ...view, ...changes };
    show(view);
  }
  function begin(id: string, caller: boolean) {
    current = { id, caller, announced: !caller, accepted: false, waitingSignals: [], waitingIce: [], processing: Promise.resolve() };
    if (!caller) watchRing(current);
    update({ phase: caller ? 'microphone' : 'incoming', muted: false, notice: '' });
    return current;
  }
  function watchRing(call: Call) {
    // Recover locally if the instance that originated an unanswered invitation goes away.
    call.ringTimer = setTimeout(() => { if (!call.accepted) finish(call, endReasons.timeout, true); }, 40000);
  }
  const envelope = (call: Call): Envelope => ({ consultationId, callId: call.id });
  const matches = (call: Call, event: Envelope) => event?.consultationId === consultationId && event.callId === call.id;
  function finish(call: Call, notice: string, tellPeer = false) {
    if (call !== current) return;
    current = undefined;
    if (tellPeer && call.announced && socket.connected) {
      const event = call.caller || call.accepted ? 'call-end' : 'call-decline';
      socket.emit(event, envelope(call));
    }
    clearTimeout(call.ringTimer);
    clearTimeout(call.connectionTimer);
    clearTimeout(call.disconnectTimer);
    call.peer?.close();
    call.stream?.getTracks().forEach(track => track.stop());
    play(null);
    update({ phase: 'idle', muted: false, notice });
  }
  async function openMic(call: Call) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (current !== call) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      call.stream = stream;
      for (const track of stream.getAudioTracks()) {
        track.onended = () => finish(call, 'The microphone was disconnected.', true);
      }
      return true;
    } catch (error) {
      finish(call, microphoneError(error), true);
      return false;
    }
  }
  async function request(call: Call, event: string, data = {}) {
    if (!socket.connected) throw new Error('Your consultation connection was lost.');
    const reply = await socket.timeout(8000).emitWithAck(event, { ...envelope(call), ...data })
      .catch(() => { throw new Error('The call service did not respond. Try again.'); });
    if (!reply?.ok) throw new Error(reply?.error || 'The call service could not complete this request.');
    return reply;
  }
  async function sendSignal(call: Call, signal: Pick<Signal, 'description' | 'candidate'>) {
    if (current === call) await request(call, 'call-signal', signal);
  }
  function addSignal(call: Call, signal: Signal) {
    // Socket delivery is ordered, but each browser SDP operation is asynchronous.
    call.processing = call.processing.then(async () => {
      const peer = call.peer;
      if (current !== call || !peer) return;
      if (signal.candidate) {
        if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
        else call.waitingIce.push(signal.candidate);
        return;
      }
      if (!signal.description) return;
      await peer.setRemoteDescription(signal.description);
      for (const candidate of call.waitingIce.splice(0)) await peer.addIceCandidate(candidate);
      if (signal.description.type === 'offer' && current === call) {
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        await sendSignal(call, { description: answer });
      }
    }).catch(() => finish(call, connectionFailure, true));
  }
  async function connectPeer(call: Call) {
    // The invite ack and the peer's acceptance can arrive in either order.
    if (current !== call || !call.accepted || !call.iceServers || !call.stream || call.peer) return;
    try {
      const peer = new RTCPeerConnection({ iceServers: call.iceServers });
      call.peer = peer;
      clearTimeout(call.ringTimer);
      update({ phase: 'connecting' });
      call.connectionTimer = setTimeout(() => finish(call, connectionFailure, true), 35000);
      peer.ontrack = ({ streams, track }) => {
        if (current === call) play(streams[0] || new MediaStream([track]));
      };
      peer.onicecandidate = ({ candidate }) => {
        if (candidate) void sendSignal(call, { candidate: candidate.toJSON() }).catch(() => finish(call, connectionFailure, true));
      };
      peer.onconnectionstatechange = () => {
        if (current !== call) return;
        if (peer.connectionState === 'connected') {
          clearTimeout(call.connectionTimer);
          clearTimeout(call.disconnectTimer);
          update({ phase: 'connected', notice: '' });
        } else if (peer.connectionState === 'disconnected') {
          update({ phase: 'connecting' });
          clearTimeout(call.disconnectTimer);
          call.disconnectTimer = setTimeout(() => finish(call, connectionFailure, true), 10000);
        } else if (peer.connectionState === 'failed') finish(call, connectionFailure, true);
      };
      for (const track of call.stream.getAudioTracks()) peer.addTrack(track, call.stream);
      for (const signal of call.waitingSignals.splice(0)) addSignal(call, signal);
      if (call.caller) {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        await sendSignal(call, { description: offer });
      }
    } catch { finish(call, connectionFailure, true); }
  }
  async function start() {
    if (current || !socket.connected || callAvailability()) return;
    const call = begin(crypto.randomUUID(), true);
    if (!await openMic(call) || current !== call) return;
    try {
      call.announced = true;
      update({ phase: 'ringing' });
      watchRing(call);
      const reply = await request(call, 'call-invite');
      call.iceServers = reply.iceServers || [];
      await connectPeer(call);
    } catch (err) { finish(call, err instanceof Error ? err.message : connectionFailure, true); }
  }
  async function answer() {
    const call = current;
    if (!call || view.phase !== 'incoming' || callAvailability()) return;
    update({ phase: 'microphone' });
    if (!await openMic(call) || current !== call) return;
    try {
      call.accepted = true;
      update({ phase: 'connecting' });
      const reply = await request(call, 'call-accept');
      call.iceServers = reply.iceServers || [];
      await connectPeer(call);
    } catch (err) { finish(call, err instanceof Error ? err.message : connectionFailure, true); }
  }
  function onInvite(event: Envelope) {
    if (event?.consultationId !== consultationId) return;
    if (current && matches(current, event)) return;
    // When both participants dial together, the server has already picked the first invite.
    if (current?.caller && !current.accepted) finish(current, '');
    if (!current) begin(event.callId, false);
    else socket.emit('call-decline', event);
  }
  function onAccept(event: Envelope) {
    if (current?.caller && matches(current, event)) {
      current.accepted = true;
      void connectPeer(current);
    }
  }
  function onSignal(event: Signal) {
    if (!current || !matches(current, event)) return;
    if (current.peer) addSignal(current, event);
    else current.waitingSignals.push(event);
  }
  function onEnd(event: Envelope & { reason: string }) {
    if (current && matches(current, event)) finish(current, endReasons[event.reason] || 'Call ended.');
  }
  function onDisconnect() {
    if (current) finish(current, 'Call ended because your consultation disconnected.');
  }
  function hangup() {
    if (current) finish(current, view.phase === 'incoming' ? 'Call declined.' : 'Call ended.', true);
  }
  function mute() {
    if (!current?.stream) return;
    const muted = !view.muted;
    current.stream.getAudioTracks().forEach(track => { track.enabled = !muted; });
    update({ muted });
  }
  socket.on('call-invite', onInvite).on('call-accept', onAccept).on('call-signal', onSignal).on('call-end', onEnd).on('disconnect', onDisconnect);
  function leaveCall() {
    if (current) finish(current, '', current.caller || current.accepted);
  }
  function onPageHide() {
    leaveCall();
    if (socket.connected) socket.emit('leave-consultation', consultationId);
  }
  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted && socket.connected) socket.emit('join-consultation', consultationId);
  }
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  return {
    start, answer, hangup, mute,
    dispose() {
      socket.off('call-invite', onInvite).off('call-accept', onAccept).off('call-signal', onSignal).off('call-end', onEnd).off('disconnect', onDisconnect);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      leaveCall();
    }
  };
}