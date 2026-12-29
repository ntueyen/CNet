import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceSimulation,
  computeSenderWindowCount,
  createInitialState,
  dropMessageByUid,
  stepToNextEvent,
  updateLiveReceiverWindow,
} from '../engine.ts';
import { getPresetById } from '../presets.ts';

test('normal-sliding completes all 8 packets with zero retransmissions', () => {
  let state = createInitialState(getPresetById('normal-sliding').config);
  for (let i = 0; i < 400 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
  }
  assert.equal(state.isComplete, true);
  assert.equal(state.metrics.packetsDelivered, 8);
  assert.equal(state.metrics.retransmissions, 0);
  assert.equal(state.sendBaseIdx, 8);
  assert.equal(state.recvBaseIdx, 8);
});

test('stop-and-wait never has more than 1 packet inflight at once', () => {
  let state = createInitialState(getPresetById('stop-and-wait').config);
  for (let i = 0; i < 400 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
    const inflightCount = state.senderStates.filter((s) => s === 'inflight').length;
    assert.ok(inflightCount <= 1, `Expected <= 1 inflight, got ${inflightCount}`);
  }
  assert.equal(state.isComplete, true);
  assert.equal(state.metrics.packetsDelivered, 6);
});

test('out-of-order preset reproduces Packet 3 -> 1 -> 2 buffering and 2-slot slide', () => {
  let state = createInitialState(getPresetById('out-of-order').config);

  // Advance until Packet 3 arrives at B (around t = 320*2 + 900 = 1540ms; Packet 1 arrives at 2050ms)
  state = advanceSimulation(state, 1700);
  assert.equal(state.receiverStates[2], 'buffered', 'Packet 3 should be buffered OOO');
  assert.equal(state.recvBaseIdx, 0, 'Receive window should not slide yet');

  // Advance past Packet 1 arrival (t = 2050ms) but before Packet 2 arrival (t = 400 + 2600 = 3000ms)
  state = advanceSimulation(state, 500);
  assert.equal(state.receiverStates[0], 'delivered', 'Packet 1 should be delivered');
  assert.equal(state.recvBaseIdx, 1, 'Receive window should slide 1 slot to Packet 2');
  assert.equal(state.receiverStates[2], 'buffered', 'Packet 3 still buffered waiting for 2');

  // Advance past Packet 2 arrival (t = 3000ms)
  state = advanceSimulation(state, 1000);
  assert.equal(state.receiverStates[1], 'delivered', 'Packet 2 should be delivered');
  assert.equal(state.receiverStates[2], 'delivered', 'Packet 3 should now be delivered too');
  assert.equal(state.recvBaseIdx, 3, 'Receive window should jump 2 slots past 2 & 3');
});

test('loss-congestion preset triggers RTO retransmission with backoff and recovers', () => {
  let state = createInitialState(getPresetById('loss-congestion').config);
  for (let i = 0; i < 600 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
  }
  assert.equal(state.isComplete, true);
  assert.ok(
    state.metrics.retransmissions >= 3,
    `Expected >= 3 retransmissions for dropped packets 3..5, got ${state.metrics.retransmissions}`,
  );
  assert.equal(state.metrics.packetsDelivered, 9);
});

test('byte-stream preset computes SlideWindow.pdf Table 11-2 Seq numbers and byte window bounds', () => {
  let state = createInitialState(getPresetById('byte-stream').config);
  // Segments: [100, 200, 300, 150, 250, 200], ISN=1000, windowBytes=600
  assert.equal(state.segments[0].seq, 1001);
  assert.equal(state.segments[1].seq, 1101);
  assert.equal(state.segments[2].seq, 1301);
  assert.equal(state.segments[3].seq, 1601);

  // Initial window = 600B fits P1(100) + P2(200) + P3(300) = 600B -> 3 packets
  assert.equal(computeSenderWindowCount(state), 3);

  // Complete simulation
  for (let i = 0; i < 500 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
  }
  assert.equal(state.isComplete, true);
  assert.equal(state.metrics.bytesDelivered, 1200);
});

test('manual drop and stepToNextEvent work deterministically', () => {
  let state = createInitialState(getPresetById('normal-sliding').config);
  state = stepToNextEvent(state); // Launches Packet 1
  const flying = state.messages.find((m) => m.status === 'flying');
  assert.ok(flying, 'Expected a flying packet after first step');
  if (!flying) throw new Error('Expected a flying packet');

  state = dropMessageByUid(state, flying.uid);
  const dropped = state.messages.find((m) => m.uid === flying.uid);
  assert.equal(dropped?.status, 'dropped');

  // Step through until complete via timeout retransmission
  for (let i = 0; i < 400 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
  }
  assert.equal(state.isComplete, true);
  assert.ok(state.metrics.retransmissions >= 1);
});

test('live receiver zero window pauses new transmissions until reopened', () => {
  let state = createInitialState(getPresetById('normal-sliding').config);
  state = updateLiveReceiverWindow(state, 0, 0);
  state = advanceSimulation(state, 5000);
  // Initially A had effectiveRwnd=3 so it sent 3 packets, then got ACK with rwnd=0
  assert.equal(state.effectiveRwndPackets, 0);
  assert.equal(state.isComplete, false);

  // Reopen window -> simulation completes
  state = updateLiveReceiverWindow(state, 3, 3000);
  for (let i = 0; i < 400 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
  }
  assert.equal(state.isComplete, true);
});
